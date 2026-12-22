export const TURNSTILE_SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";
export const TURNSTILE_ALLOWED_ACTIONS = ["register", "password_reset"] as const;

export type TurnstileAction = (typeof TURNSTILE_ALLOWED_ACTIONS)[number];

export interface VerifyTurnstileOptions {
  token: unknown;
  expectedAction?: unknown;
  remoteIp?: string;
  secretKey?: string;
  isProduction?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export type VerifyTurnstileResult =
  | { ok: true; hostname?: string; action?: string }
  | { ok: false; status: number; error: string; codes?: string[] };

interface CloudflareSiteVerifyResponse {
  success?: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: unknown;
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) continue;
    if (Array.isArray(value)) {
      return value.find((item) => typeof item === "string" && item.trim())?.trim();
    }
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

export function extractClientIp(
  headers?: Record<string, string | string[] | undefined>
): string | undefined {
  const cfIp = getHeaderValue(headers, "cf-connecting-ip");
  if (cfIp) return cfIp.slice(0, 64);

  const forwardedFor = getHeaderValue(headers, "x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = getHeaderValue(headers, "x-real-ip");
  if (realIp) return realIp.slice(0, 64);

  return undefined;
}

export function isProductionEnvironment(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}
): boolean {
  return (
    env.NODE_ENV === "production" ||
    env.VERCEL === "1" ||
    env.VERCEL_ENV === "production" ||
    env.VERCEL_ENV === "preview"
  );
}

export function resolveTurnstileSecret(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}
): { secretKey: string; usingTestKey: boolean } | null {
  const configured = typeof env.TURNSTILE_SECRET_KEY === "string"
    ? env.TURNSTILE_SECRET_KEY.trim()
    : "";
  if (configured) {
    return { secretKey: configured, usingTestKey: false };
  }
  if (!isProductionEnvironment(env)) {
    return { secretKey: TURNSTILE_TEST_SECRET_KEY, usingTestKey: true };
  }
  return null;
}

export function normalizeTurnstileAction(raw: unknown): TurnstileAction | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (cleaned === "register" || cleaned === "password_reset") {
    return cleaned;
  }
  return null;
}

export async function verifyTurnstileToken(
  options: VerifyTurnstileOptions
): Promise<VerifyTurnstileResult> {
  const cleanToken = typeof options.token === "string" ? options.token.trim() : "";
  if (!cleanToken || cleanToken.length > 2048) {
    return {
      ok: false,
      status: 400,
      error: "Please complete the CAPTCHA verification.",
    };
  }

  let expectedAction: TurnstileAction | null = null;
  if (
    options.expectedAction !== undefined &&
    options.expectedAction !== null &&
    options.expectedAction !== ""
  ) {
    expectedAction = normalizeTurnstileAction(options.expectedAction);
    if (!expectedAction) {
      return {
        ok: false,
        status: 400,
        error: "Invalid CAPTCHA action.",
      };
    }
  }

  let secretKey = typeof options.secretKey === "string" ? options.secretKey.trim() : "";
  if (!secretKey) {
    if (options.isProduction === true) {
      return {
        ok: false,
        status: 503,
        error: "CAPTCHA verification is not configured on the server.",
      };
    }
    const resolved = resolveTurnstileSecret(
      typeof process !== "undefined" ? process.env : {}
    );
    if (!resolved) {
      return {
        ok: false,
        status: 503,
        error: "CAPTCHA verification is not configured on the server.",
      };
    }
    secretKey = resolved.secretKey;
  }

  const formParams = new URLSearchParams();
  formParams.set("secret", secretKey);
  formParams.set("response", cleanToken);
  if (options.remoteIp && options.remoteIp.trim()) {
    formParams.set("remoteip", options.remoteIp.trim().slice(0, 64));
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let resp: Response;
  try {
    resp = await fetchImpl(TURNSTILE_SITEVERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formParams.toString(),
      signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
    });
  } catch {
    return {
      ok: false,
      status: 503,
      error: "Could not reach CAPTCHA verification service. Please try again.",
    };
  }

  if (!resp.ok) {
    return {
      ok: false,
      status: 502,
      error: "CAPTCHA verification service returned an invalid response.",
    };
  }

  let data: CloudflareSiteVerifyResponse;
  try {
    data = (await resp.json()) as CloudflareSiteVerifyResponse;
  } catch {
    return {
      ok: false,
      status: 502,
      error: "CAPTCHA verification service returned an invalid response.",
    };
  }

  if (data?.success !== true) {
    const codes = Array.isArray(data?.["error-codes"])
      ? data["error-codes"].filter((code): code is string => typeof code === "string")
      : [];
    if (codes.includes("timeout-or-duplicate")) {
      return {
        ok: false,
        status: 403,
        error: "CAPTCHA expired or was already used. Please complete it again.",
        codes,
      };
    }
    return {
      ok: false,
      status: 403,
      error: "CAPTCHA verification failed. Please try again.",
      codes,
    };
  }

  const returnedAction =
    typeof data.action === "string" && data.action.trim() ? data.action.trim() : undefined;
  if (expectedAction && returnedAction && returnedAction !== expectedAction) {
    return {
      ok: false,
      status: 403,
      error: "CAPTCHA action mismatch. Please complete the challenge again.",
    };
  }

  const hostname =
    typeof data.hostname === "string" && data.hostname.trim()
      ? data.hostname.trim()
      : undefined;

  return {
    ok: true,
    ...(hostname ? { hostname } : {}),
    ...(returnedAction ? { action: returnedAction } : {}),
  };
}
