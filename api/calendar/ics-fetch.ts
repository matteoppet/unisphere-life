import { requireVerifiedFirebaseUser } from "../_lib/firebaseAuthGuard.js";
import { safeServerFetchText } from "../_lib/ssrfGuard.js";

export interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
  send: (body: string) => void;
}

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

  const authCheck = await requireVerifiedFirebaseUser(req, res);
  if (!authCheck.ok) return;

  const body = parseBody(req.body);
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!url) {
    res.status(400).json({ ok: false, error: "Calendar URL is required." });
    return;
  }

  try {
    const result = await safeServerFetchText(url, { method: "GET" });
    if (result.status < 200 || result.status >= 300) {
      res.status(502).json({
        ok: false,
        error: `Calendar server returned HTTP ${result.status}.`,
      });
      return;
    }

    if (!result.text.includes("BEGIN:VCALENDAR")) {
      res.status(422).json({
        ok: false,
        error: "The provided URL did not return a valid iCalendar (.ics) feed.",
      });
      return;
    }

    res.status(200).json({
      ok: true,
      icsText: result.text,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : "Could not fetch calendar feed.",
    });
  }
}
