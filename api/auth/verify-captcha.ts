import type { ApiRequest, ApiResponse } from "../calendar/ics-fetch.js";
import {
  extractClientIp,
  normalizeTurnstileAction,
  resolveTurnstileSecret,
  verifyTurnstileToken,
} from "../_lib/turnstile.js";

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

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const body = parseBody(req.body);
  const action = normalizeTurnstileAction(body.action);
  if (!action) {
    res.status(400).json({ ok: false, error: "Invalid CAPTCHA action." });
    return;
  }

  const resolvedSecret = resolveTurnstileSecret(process.env);
  if (!resolvedSecret) {
    res.status(503).json({
      ok: false,
      error: "CAPTCHA verification is not configured on the server.",
    });
    return;
  }

  const result = await verifyTurnstileToken({
    token: body.token,
    expectedAction: action,
    remoteIp: extractClientIp(req.headers),
    secretKey: resolvedSecret.secretKey,
  });

  if (!result.ok) {
    res.status(result.status).json({
      ok: false,
      error: result.error,
    });
    return;
  }

  res.status(200).json({ ok: true });
}
