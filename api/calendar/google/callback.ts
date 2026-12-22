import {
  decodeJwtEmailUnsafe,
  encryptGoogleRefreshToken,
  getGoogleOAuthConfig,
  isAllowedOAuthOrigin,
  isGoogleOfflineOAuthConfigured,
  verifyOAuthState,
  type GoogleOAuthServerEnv,
} from "../../_lib/googleOAuthCrypto.js";
import type { ApiRequest, ApiResponse } from "../ics-fetch.js";

function readQueryParam(
  query: ApiRequest["query"],
  key: string
): string {
  if (!query) return "";
  const raw = query[key];
  return (Array.isArray(raw) ? raw[0] : raw || "").trim();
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

function escapeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function renderCallbackHtml(data: {
  targetOrigin: string | null;
  payload: {
    ok: boolean;
    accessToken?: string;
    expiresIn?: number;
    email?: string;
    encryptedRefreshToken?: string;
    error?: string;
  };
}): string {
  const statusText = data.payload.ok
    ? "Google Calendar connected. Returning to UniSphere…"
    : data.payload.error || "Could not connect Google Calendar.";
  const safeStatus = statusText
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>UniSphere — Google Calendar</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #0d1117;
        color: #e6edf3;
        padding: 24px;
        text-align: center;
      }
      .card {
        max-width: 360px;
        border: 1px solid #30363d;
        border-radius: 12px;
        background: #161b22;
        padding: 20px 24px;
        font-size: 14px;
        line-height: 1.5;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <p id="status">${safeStatus}</p>
    </main>
    <script type="application/json" id="unisphere-gcal-oauth-payload">${escapeJsonForHtmlScript(data)}</script>
    <script src="/gcal-callback.js"></script>
  </body>
</html>`;
}

export interface GoogleOAuthCallbackDeps {
  fetchImpl?: typeof fetch;
  env?: GoogleOAuthServerEnv;
}

export async function handleGoogleCalendarCallbackRequest(
  req: ApiRequest,
  res: ApiResponse,
  deps: GoogleOAuthCallbackDeps = {}
): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Content-Type", "text/html; charset=utf-8");

  if (req.method !== "GET") {
    res.status(405).send(
      renderCallbackHtml({
        targetOrigin: null,
        payload: { ok: false, error: "Method not allowed." },
      })
    );
    return;
  }

  const env = deps.env ?? (process.env as GoogleOAuthServerEnv);
  const fetchImpl = deps.fetchImpl ?? fetch;

  if (!isGoogleOfflineOAuthConfigured(env)) {
    res.status(503).send(
      renderCallbackHtml({
        targetOrigin: null,
        payload: { ok: false, error: "Server Google OAuth is not configured." },
      })
    );
    return;
  }

  const stateParam = readQueryParam(req.query, "state");
  const verifiedState = verifyOAuthState(stateParam, env);
  const reqHost =
    readHeader(req.headers, "x-forwarded-host") || readHeader(req.headers, "host");

  if (
    !verifiedState ||
    !isAllowedOAuthOrigin(
      verifiedState.origin,
      reqHost,
      env.GOOGLE_OAUTH_ALLOWED_ORIGINS
    )
  ) {
    res.status(400).send(
      renderCallbackHtml({
        targetOrigin: null,
        payload: {
          ok: false,
          error: "Google authorization session expired or invalid. Please try again.",
        },
      })
    );
    return;
  }

  const targetOrigin = verifiedState.origin;
  const oauthError = readQueryParam(req.query, "error");
  if (oauthError) {
    const msg =
      oauthError === "access_denied"
        ? "Google Calendar authorization was cancelled."
        : `Google Calendar authorization failed (${oauthError}).`;
    res.status(200).send(
      renderCallbackHtml({
        targetOrigin,
        payload: { ok: false, error: msg },
      })
    );
    return;
  }

  const code = readQueryParam(req.query, "code");
  if (!code) {
    res.status(400).send(
      renderCallbackHtml({
        targetOrigin,
        payload: { ok: false, error: "Missing authorization code from Google." },
      })
    );
    return;
  }

  const cfg = getGoogleOAuthConfig(env);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const tokenResp = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: `${targetOrigin}/api/calendar/google/callback`,
        grant_type: "authorization_code",
      }).toString(),
      signal: controller.signal,
    });

    const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: unknown;
      expires_in?: unknown;
      refresh_token?: unknown;
      id_token?: unknown;
      error_description?: unknown;
      error?: unknown;
    };

    if (
      !tokenResp.ok ||
      typeof tokenJson.access_token !== "string" ||
      !tokenJson.access_token
    ) {
      const errMsg =
        typeof tokenJson.error_description === "string" &&
        tokenJson.error_description.trim()
          ? tokenJson.error_description.trim()
          : "Could not exchange Google authorization code.";
      res.status(400).send(
        renderCallbackHtml({
          targetOrigin,
          payload: { ok: false, error: errMsg },
        })
      );
      return;
    }

    const accessToken = tokenJson.access_token;
    const expiresInRaw = Number(tokenJson.expires_in);
    const expiresIn =
      Number.isFinite(expiresInRaw) && expiresInRaw > 0
        ? Math.round(expiresInRaw)
        : 3600;

    let email =
      typeof tokenJson.id_token === "string"
        ? decodeJwtEmailUnsafe(tokenJson.id_token)
        : undefined;

    if (!email) {
      const userInfoResp = await fetchImpl(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        }
      ).catch(() => null);
      if (userInfoResp && userInfoResp.ok) {
        const userJson = (await userInfoResp.json().catch(() => ({}))) as {
          email?: unknown;
        };
        if (typeof userJson.email === "string" && userJson.email.trim()) {
          email = userJson.email.trim();
        }
      }
    }

    const encryptedRefreshToken =
      typeof tokenJson.refresh_token === "string" && tokenJson.refresh_token.trim()
        ? encryptGoogleRefreshToken(
            tokenJson.refresh_token.trim(),
            verifiedState.uid,
            env
          )
        : undefined;

    res.status(200).send(
      renderCallbackHtml({
        targetOrigin,
        payload: {
          ok: true,
          accessToken,
          expiresIn,
          ...(email ? { email } : {}),
          ...(encryptedRefreshToken ? { encryptedRefreshToken } : {}),
        },
      })
    );
  } catch {
    res.status(502).send(
      renderCallbackHtml({
        targetOrigin,
        payload: {
          ok: false,
          error: "Could not complete Google Calendar sign-in. Please try again.",
        },
      })
    );
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleGoogleCalendarCallbackRequest(req, res);
}
