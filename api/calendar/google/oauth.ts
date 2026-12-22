import { requireVerifiedFirebaseUser } from "../../_lib/firebaseAuthGuard.js";
import {
  GOOGLE_CALENDAR_OAUTH_SCOPES,
  decryptGoogleRefreshToken,
  encryptGoogleRefreshToken,
  getGoogleOAuthConfig,
  isAllowedOAuthOrigin,
  isGoogleOfflineOAuthConfigured,
  signOAuthState,
  type GoogleOAuthServerEnv,
} from "../../_lib/googleOAuthCrypto.js";
import type { ApiRequest, ApiResponse } from "../ics-fetch.js";

function parseBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

function readHeader(headers: ApiRequest["headers"], name: string): string {
  if (!headers) return "";
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? String(v[0] || "") : String(v || "");
    }
  }
  return "";
}

export interface GoogleOAuthHandlerDeps {
  fetchImpl?: typeof fetch;
  env?: GoogleOAuthServerEnv;
  requireUser?: typeof requireVerifiedFirebaseUser;
}

export async function handleGoogleCalendarOAuthRequest(
  req: ApiRequest,
  res: ApiResponse,
  deps: GoogleOAuthHandlerDeps = {}
): Promise<void> {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const requireUser = deps.requireUser ?? requireVerifiedFirebaseUser;
  const authCheck = await requireUser(req, res);
  if (!authCheck.ok || !authCheck.uid) return;

  const env = deps.env ?? (process.env as GoogleOAuthServerEnv);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const body = parseBody(req.body);
  const action = typeof body.action === "string" ? body.action.trim() : "";

  if (action === "auth-url") {
    if (!isGoogleOfflineOAuthConfigured(env)) {
      res.status(200).json({
        ok: false,
        configured: false,
        fallbackToFirebase: true,
        error: "Server offline Google OAuth is not configured.",
      });
      return;
    }

    const origin = typeof body.origin === "string" ? body.origin.trim() : "";
    const reqHost =
      readHeader(req.headers, "x-forwarded-host") || readHeader(req.headers, "host");
    if (
      !origin ||
      !isAllowedOAuthOrigin(origin, reqHost, env.GOOGLE_OAUTH_ALLOWED_ORIGINS)
    ) {
      res.status(400).json({ ok: false, error: "Untrusted redirect origin." });
      return;
    }

    const cfg = getGoogleOAuthConfig(env);
    const state = signOAuthState({ uid: authCheck.uid, origin }, env);
    const redirectUri = `${origin}/api/calendar/google/callback`;
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", cfg.clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("access_type", "offline");
    authUrl.searchParams.set("include_granted_scopes", "true");
    authUrl.searchParams.set("prompt", "select_account consent");
    authUrl.searchParams.set("scope", GOOGLE_CALENDAR_OAUTH_SCOPES.join(" "));
    authUrl.searchParams.set("state", state);

    res.status(200).json({
      ok: true,
      configured: true,
      authUrl: authUrl.toString(),
    });
    return;
  }

  if (action === "refresh") {
    if (!isGoogleOfflineOAuthConfigured(env)) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: "Server offline Google OAuth is not configured.",
      });
      return;
    }

    const encryptedRefreshToken =
      typeof body.encryptedRefreshToken === "string"
        ? body.encryptedRefreshToken.trim()
        : "";
    if (!encryptedRefreshToken || encryptedRefreshToken.length > 2048) {
      res.status(400).json({
        ok: false,
        revoked: true,
        error: "Saved Google Calendar credential is missing or invalid.",
      });
      return;
    }

    let refreshToken: string;
    try {
      refreshToken = decryptGoogleRefreshToken(
        encryptedRefreshToken,
        authCheck.uid,
        env
      );
    } catch {
      res.status(401).json({
        ok: false,
        revoked: true,
        error: "Saved Google Calendar credential is invalid. Please reconnect.",
      });
      return;
    }

    const cfg = getGoogleOAuthConfig(env);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const form = new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      });

      const resp = await fetchImpl("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: controller.signal,
      });

      const json = (await resp.json().catch(() => ({}))) as {
        access_token?: unknown;
        expires_in?: unknown;
        refresh_token?: unknown;
        error?: unknown;
        error_description?: unknown;
      };

      if (!resp.ok || typeof json.access_token !== "string" || !json.access_token) {
        const oauthErr = typeof json.error === "string" ? json.error : "";
        const isRevoked =
          oauthErr === "invalid_grant" ||
          oauthErr === "unauthorized_client" ||
          resp.status === 400 ||
          resp.status === 401;
        if (isRevoked) {
          res.status(401).json({
            ok: false,
            revoked: true,
            error: "Google Calendar access expired or was revoked. Please reconnect.",
          });
          return;
        }
        res.status(502).json({
          ok: false,
          revoked: false,
          error: "Could not reach Google to refresh calendar session.",
        });
        return;
      }

      const expiresInRaw = Number(json.expires_in);
      const expiresIn =
        Number.isFinite(expiresInRaw) && expiresInRaw > 0
          ? Math.round(expiresInRaw)
          : 3600;
      const rotatedRefreshToken =
        typeof json.refresh_token === "string" && json.refresh_token.trim()
          ? encryptGoogleRefreshToken(json.refresh_token.trim(), authCheck.uid, env)
          : undefined;

      res.status(200).json({
        ok: true,
        accessToken: json.access_token,
        expiresIn,
        ...(rotatedRefreshToken ? { encryptedRefreshToken: rotatedRefreshToken } : {}),
      });
    } catch {
      res.status(502).json({
        ok: false,
        revoked: false,
        error: "Could not reach Google to refresh calendar session.",
      });
    } finally {
      clearTimeout(timer);
    }
    return;
  }

  if (action === "revoke") {
    if (!isGoogleOfflineOAuthConfigured(env)) {
      res.status(200).json({ ok: true });
      return;
    }

    const encryptedRefreshToken =
      typeof body.encryptedRefreshToken === "string"
        ? body.encryptedRefreshToken.trim()
        : "";
    if (encryptedRefreshToken && encryptedRefreshToken.length <= 2048) {
      try {
        const refreshToken = decryptGoogleRefreshToken(
          encryptedRefreshToken,
          authCheck.uid,
          env
        );
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        await fetchImpl("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: refreshToken }).toString(),
          signal: controller.signal,
        })
          .catch(() => {})
          .finally(() => clearTimeout(timer));
      } catch {
        // Ignore invalid/stale token during disconnect
      }
    }
    res.status(200).json({ ok: true });
    return;
  }

  res.status(400).json({ ok: false, error: "Unsupported OAuth action." });
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleGoogleCalendarOAuthRequest(req, res);
}
