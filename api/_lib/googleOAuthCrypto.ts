import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

export const GOOGLE_CALENDAR_OAUTH_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.app.created",
  "https://www.googleapis.com/auth/calendar.events.readonly",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
] as const;

export interface GoogleOAuthServerEnv {
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  GOOGLE_TOKEN_ENCRYPTION_KEY?: string;
  GOOGLE_OAUTH_ALLOWED_ORIGINS?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  encryptionKeySeed: string;
  projectId: string;
}

function readEnvSource(env?: GoogleOAuthServerEnv): GoogleOAuthServerEnv {
  return env ?? (process.env as GoogleOAuthServerEnv);
}

export function getGoogleOAuthConfig(env?: GoogleOAuthServerEnv): GoogleOAuthConfig {
  const src = readEnvSource(env);
  const clientId = String(src.GOOGLE_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = String(src.GOOGLE_OAUTH_CLIENT_SECRET || "").trim();
  const explicitEncKey = String(src.GOOGLE_TOKEN_ENCRYPTION_KEY || "").trim();
  const projectId = String(src.VITE_FIREBASE_PROJECT_ID || "").trim() || "unisphere-gcal";
  return {
    clientId,
    clientSecret,
    encryptionKeySeed: explicitEncKey || clientSecret,
    projectId,
  };
}

export function isGoogleOfflineOAuthConfigured(env?: GoogleOAuthServerEnv): boolean {
  const cfg = getGoogleOAuthConfig(env);
  return Boolean(cfg.clientId && cfg.clientSecret);
}

function deriveKey(seed: string, salt: string, info: string): Buffer {
  if (!seed) {
    throw new Error("Server Google OAuth secret is not configured.");
  }
  const raw = hkdfSync(
    "sha256",
    Buffer.from(seed, "utf8"),
    Buffer.from(salt, "utf8"),
    Buffer.from(info, "utf8"),
    32
  );
  return Buffer.from(raw);
}

export function isAllowedOAuthOrigin(
  rawOrigin: string,
  reqHost?: string | null,
  extraAllowedOrigins?: string
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(String(rawOrigin || "").trim());
  } catch {
    return false;
  }

  if (parsed.origin !== String(rawOrigin || "").trim()) {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol === "http:") {
    if (host !== "localhost" && host !== "127.0.0.1") {
      return false;
    }
  } else if (parsed.protocol !== "https:") {
    return false;
  }

  if (
    host === "www.unispherelife.me" ||
    host === "unispherelife.me" ||
    host === "localhost" ||
    host === "127.0.0.1"
  ) {
    return true;
  }

  const normalizedReqHost = String(reqHost || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (normalizedReqHost && parsed.host.toLowerCase() === normalizedReqHost) {
    return true;
  }

  const extrasRaw =
    extraAllowedOrigins ?? process.env.GOOGLE_OAUTH_ALLOWED_ORIGINS ?? "";
  const extras = extrasRaw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return extras.includes(parsed.origin);
}

export function encryptGoogleRefreshToken(
  refreshToken: string,
  uid: string,
  env?: GoogleOAuthServerEnv
): string {
  const cleanToken = String(refreshToken || "").trim();
  const cleanUid = String(uid || "").trim();
  if (!cleanToken || !cleanUid) {
    throw new Error("Refresh token and user UID are required for encryption.");
  }
  const cfg = getGoogleOAuthConfig(env);
  const key = deriveKey(
    cfg.encryptionKeySeed,
    cfg.projectId,
    "unisphere-gcal-refresh-token-v1"
  );
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`unisphere-gcal-rt-v1:${cleanUid}`, "utf8"));
  const encrypted = Buffer.concat([
    cipher.update(cleanToken, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptGoogleRefreshToken(
  encryptedPayload: string,
  uid: string,
  env?: GoogleOAuthServerEnv
): string {
  const cleanUid = String(uid || "").trim();
  const parts = String(encryptedPayload || "").trim().split(".");
  if (!cleanUid || parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Malformed encrypted refresh token.");
  }
  const [, ivB64, tagB64, ctB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(ctB64, "base64url");
  if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
    throw new Error("Invalid encrypted refresh token structure.");
  }

  const cfg = getGoogleOAuthConfig(env);
  const key = deriveKey(
    cfg.encryptionKeySeed,
    cfg.projectId,
    "unisphere-gcal-refresh-token-v1"
  );
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(`unisphere-gcal-rt-v1:${cleanUid}`, "utf8"));
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
  if (!plaintext) {
    throw new Error("Decrypted refresh token is empty.");
  }
  return plaintext;
}

export interface SignedOAuthStatePayload {
  uid: string;
  origin: string;
  nonce: string;
  exp: number;
}

export function signOAuthState(
  params: { uid: string; origin: string; ttlMs?: number },
  env?: GoogleOAuthServerEnv
): string {
  const cleanUid = String(params.uid || "").trim();
  const cleanOrigin = String(params.origin || "").trim();
  if (!cleanUid || !cleanOrigin) {
    throw new Error("UID and origin are required to sign OAuth state.");
  }
  const ttlMs =
    typeof params.ttlMs === "number" && Number.isFinite(params.ttlMs)
      ? Math.max(1000, params.ttlMs)
      : 10 * 60 * 1000;
  const payload: SignedOAuthStatePayload = {
    uid: cleanUid,
    origin: cleanOrigin,
    nonce: randomBytes(16).toString("hex"),
    exp: Date.now() + ttlMs,
  };
  const payloadSegment = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const cfg = getGoogleOAuthConfig(env);
  const hmacKey = deriveKey(
    cfg.encryptionKeySeed,
    cfg.projectId,
    "unisphere-gcal-oauth-state-v1"
  );
  const sig = createHmac("sha256", hmacKey)
    .update(payloadSegment)
    .digest("base64url");
  return `${payloadSegment}.${sig}`;
}

export function verifyOAuthState(
  state: string,
  env?: GoogleOAuthServerEnv,
  nowMs: number = Date.now()
): SignedOAuthStatePayload | null {
  const parts = String(state || "").trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }
  const [payloadSegment, sigSegment] = parts;
  let hmacKey: Buffer;
  try {
    const cfg = getGoogleOAuthConfig(env);
    hmacKey = deriveKey(
      cfg.encryptionKeySeed,
      cfg.projectId,
      "unisphere-gcal-oauth-state-v1"
    );
  } catch {
    return null;
  }

  const expectedSig = createHmac("sha256", hmacKey)
    .update(payloadSegment)
    .digest("base64url");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  const actualBuf = Buffer.from(sigSegment, "utf8");
  if (
    expectedBuf.length !== actualBuf.length ||
    !timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadSegment, "base64url").toString("utf8")
    ) as Partial<SignedOAuthStatePayload>;
    if (
      !decoded ||
      typeof decoded.uid !== "string" ||
      !decoded.uid.trim() ||
      typeof decoded.origin !== "string" ||
      !decoded.origin.trim() ||
      typeof decoded.nonce !== "string" ||
      typeof decoded.exp !== "number"
    ) {
      return null;
    }
    if (nowMs >= decoded.exp) {
      return null;
    }
    return {
      uid: decoded.uid.trim(),
      origin: decoded.origin.trim(),
      nonce: decoded.nonce,
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

export function decodeJwtEmailUnsafe(idToken: string): string | undefined {
  const parts = String(idToken || "").trim().split(".");
  if (parts.length !== 3 || !parts[1]) return undefined;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as { email?: unknown };
    return typeof payload?.email === "string" && payload.email.trim()
      ? payload.email.trim()
      : undefined;
  } catch {
    return undefined;
  }
}
