export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export type TurnstileClientAction = "register" | "password_reset";

export interface ResolvedTurnstileSiteKey {
  siteKey: string;
  usingTestKey: boolean;
}

export function resolveTurnstileSiteKey(
  envSiteKey?: string,
  hostname?: string
): ResolvedTurnstileSiteKey | null {
  const configured = String(envSiteKey || "").trim();
  if (configured) {
    return { siteKey: configured, usingTestKey: false };
  }

  const normalizedHost = String(hostname || "").trim().toLowerCase();
  if (
    normalizedHost === "localhost" ||
    normalizedHost === "127.0.0.1" ||
    normalizedHost === "[::1]"
  ) {
    return { siteKey: TURNSTILE_TEST_SITE_KEY, usingTestKey: true };
  }

  return null;
}

export async function verifyCaptchaWithServer(
  token: string,
  action: TurnstileClientAction,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) {
    return { ok: false, error: "Please complete the CAPTCHA verification." };
  }

  let resp: Response;
  try {
    resp = await fetchImpl("/api/auth/verify-captcha", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        token: cleanToken,
        action,
      }),
    });
  } catch {
    return {
      ok: false,
      error: "Could not verify CAPTCHA. Check your connection and try again.",
    };
  }

  let payload: { ok?: unknown; error?: unknown } | null = null;
  try {
    payload = (await resp.json()) as { ok?: unknown; error?: unknown };
  } catch {
    return {
      ok: false,
      error: "Unexpected response while verifying CAPTCHA. Please try again.",
    };
  }

  if (!resp.ok || payload?.ok !== true) {
    const serverError =
      typeof payload?.error === "string" && payload.error.trim()
        ? payload.error.trim()
        : "CAPTCHA verification failed. Please try again.";
    return { ok: false, error: serverError };
  }

  return { ok: true };
}
