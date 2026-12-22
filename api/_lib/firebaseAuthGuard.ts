import { createVerify } from "node:crypto";
import type { ApiRequest, ApiResponse } from "../calendar/ics-fetch.js";

const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const CERT_MIN_REFRESH_INTERVAL_MS = 30_000;

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;
let lastCertFetchAt = 0;

const rateBuckets = new Map<string, number[]>();

function checkApiRateLimit(uid: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const active = (rateBuckets.get(uid) || []).filter((ts) => ts > cutoff);
  if (active.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(uid, active);
    const retryAfterSeconds = Math.max(1, Math.ceil((active[0] + RATE_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }
  active.push(now);
  rateBuckets.set(uid, active);
  return { allowed: true, retryAfterSeconds: 0 };
}

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedCerts).length > 0 && now < certsExpiresAt) {
    return cachedCerts;
  }
  if (forceRefresh && now - lastCertFetchAt < CERT_MIN_REFRESH_INTERVAL_MS && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  lastCertFetchAt = now;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(FIREBASE_CERTS_URL, { signal: controller.signal });
    if (!resp.ok) {
      throw new Error(`Could not fetch Firebase signing certificates (${resp.status}).`);
    }
    const json = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get("cache-control") || "";
    const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
    const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
    cachedCerts = json;
    certsExpiresAt = Date.now() + maxAgeSec * 1000;
    return cachedCerts;
  } finally {
    clearTimeout(timer);
  }
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
    const jsonStr = Buffer.from(padded, "base64").toString("utf8");
    const parsed = JSON.parse(jsonStr);
    return parsed && typeof parsed === "object" ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export interface VerifyFirebaseJwtResult {
  ok: boolean;
  uid?: string;
  email?: string;
  error?: string;
}

interface FirebaseJwtHeader {
  alg?: unknown;
  kid?: unknown;
}

interface FirebaseJwtPayload {
  aud?: unknown;
  iss?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  auth_time?: unknown;
  email?: unknown;
  email_verified?: unknown;
  firebase?: { sign_in_provider?: unknown };
}

export async function verifyFirebaseIdTokenJwt(
  token: string,
  options: {
    projectId: string;
    getCerts?: (forceRefresh?: boolean) => Promise<Record<string, string>>;
    nowSeconds?: number;
  }
): Promise<VerifyFirebaseJwtResult> {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 3) {
    return { ok: false, error: "Malformed authentication token." };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<FirebaseJwtHeader>(headerB64);
  const payload = decodeBase64UrlJson<FirebaseJwtPayload>(payloadB64);
  if (!header || !payload) {
    return { ok: false, error: "Invalid authentication token encoding." };
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid.trim()) {
    return { ok: false, error: "Unsupported authentication token header." };
  }

  const projectId = String(options.projectId || "").trim();
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = options.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    return { ok: false, error: "Authentication token audience or issuer mismatch." };
  }
  if (typeof payload.sub !== "string" || !payload.sub.trim() || payload.sub.length > 128) {
    return { ok: false, error: "Authentication token subject is missing." };
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    return { ok: false, error: "Authentication token has expired." };
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) {
    return { ok: false, error: "Authentication token issued-at time is invalid." };
  }

  const provider = payload.firebase?.sign_in_provider;
  if (provider === "password" && payload.email_verified !== true) {
    return { ok: false, error: "Verify your email address before using integrations." };
  }

  const getCertsFn = options.getCerts ?? getFirebasePublicCerts;
  let certs = await getCertsFn(false);
  let keyOrCert = certs[header.kid];
  if (!keyOrCert) {
    certs = await getCertsFn(true);
    keyOrCert = certs[header.kid];
  }
  if (!keyOrCert) {
    return { ok: false, error: "Unknown authentication token signing key." };
  }

  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureBuf = Buffer.from(sigB64.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (!verifier.verify(keyOrCert, signatureBuf)) {
    return { ok: false, error: "Authentication token signature verification failed." };
  }

  return {
    ok: true,
    uid: payload.sub.trim(),
    email: typeof payload.email === "string" ? payload.email.trim().toLowerCase() : undefined,
  };
}

function readHeaderValue(
  headers: ApiRequest["headers"],
  name: string
): string {
  if (!headers) return "";
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? String(v[0] || "") : String(v || "");
    }
  }
  return "";
}

export async function requireVerifiedFirebaseUser(
  req: ApiRequest,
  res: ApiResponse
): Promise<{ ok: boolean; uid?: string; email?: string }> {
  const projectId = String(process.env.VITE_FIREBASE_PROJECT_ID || "").trim();
  if (!projectId) {
    if (process.env.VERCEL !== "1" && process.env.NODE_ENV !== "production") {
      return { ok: true, uid: "local-dev-user" };
    }
    res.status(503).json({
      ok: false,
      error: "Authentication service is not configured.",
    });
    return { ok: false };
  }

  const authHeader = readHeaderValue(req.headers, "authorization").trim();
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match || !match[1]) {
    res.status(401).json({
      ok: false,
      error: "Sign in to your verified UniSphere account to use this endpoint.",
    });
    return { ok: false };
  }

  try {
    const verified = await verifyFirebaseIdTokenJwt(match[1], { projectId });
    if (!verified.ok || !verified.uid) {
      res.status(401).json({
        ok: false,
        error: verified.error || "Invalid authentication token.",
      });
      return { ok: false };
    }

    const rate = checkApiRateLimit(verified.uid);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        error: `Too many requests. Try again in ${rate.retryAfterSeconds}s.`,
      });
      return { ok: false };
    }

    return { ok: true, uid: verified.uid, email: verified.email };
  } catch {
    res.status(401).json({
      ok: false,
      error: "Could not verify authentication token.",
    });
    return { ok: false };
  }
}
