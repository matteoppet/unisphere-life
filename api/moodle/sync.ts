import { requireVerifiedFirebaseUser } from "../_lib/firebaseAuthGuard.js";
import { safeServerFetchText, validateExternalHttpsUrl } from "../_lib/ssrfGuard.js";
import type { ApiRequest, ApiResponse } from "../calendar/ics-fetch.js";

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

function normalizeMoodleBaseUrl(rawSiteUrl: string): string {
  const check = validateExternalHttpsUrl(rawSiteUrl);
  if (!check.ok) {
    throw new Error(check.error);
  }
  const u = new URL(check.url);
  const cleanPath = u.pathname
    .replace(/\/webservice\/rest\/server\.php.*$/i, "")
    .replace(/\/+$/, "");
  return `${u.origin}${cleanPath}`;
}

async function callMoodleWs(
  baseUrl: string,
  token: string,
  wsfunction: string,
  extraParams: Record<string, string> = {}
): Promise<unknown> {
  const endpoint = new URL(`${baseUrl}/webservice/rest/server.php`);
  endpoint.searchParams.set("wstoken", token);
  endpoint.searchParams.set("wsfunction", wsfunction);
  endpoint.searchParams.set("moodlewsrestformat", "json");
  for (const [k, v] of Object.entries(extraParams)) {
    endpoint.searchParams.set(k, v);
  }

  const resp = await safeServerFetchText(endpoint.toString(), { method: "GET" });
  if (resp.status < 200 || resp.status >= 300) {
    throw new Error(`Moodle returned HTTP ${resp.status}.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(resp.text);
  } catch {
    throw new Error("Moodle did not return valid JSON (verify Web Services are enabled).");
  }
  if (
    parsed &&
    typeof parsed === "object" &&
    !Array.isArray(parsed) &&
    "exception" in parsed
  ) {
    const msg = (parsed as { message?: string }).message || "Moodle API error";
    throw new Error(msg);
  }
  return parsed;
}

function unixSecondsToIsoDate(sec: unknown): string | undefined {
  const num = Number(sec);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const dt = new Date(num * 1000);
  if (Number.isNaN(dt.getTime())) return undefined;
  return dt.toISOString().slice(0, 10);
}

function unixSecondsToHHMM(sec: unknown): string | undefined {
  const num = Number(sec);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const dt = new Date(num * 1000);
  if (Number.isNaN(dt.getTime())) return undefined;
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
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
  const rawSiteUrl = typeof body.siteUrl === "string" ? body.siteUrl.trim() : "";
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const includeEvents = body.includeEvents !== false;

  if (!rawSiteUrl || !token) {
    res.status(400).json({ ok: false, error: "Moodle site URL and security token are required." });
    return;
  }

  try {
    const baseUrl = normalizeMoodleBaseUrl(rawSiteUrl);
    const siteInfo = (await callMoodleWs(baseUrl, token, "core_webservice_get_site_info")) as {
      userid?: number;
      sitename?: string;
    };

    const userId = Number(siteInfo?.userid);
    if (!Number.isFinite(userId) || userId <= 0) {
      throw new Error("Could not determine Moodle user ID from token.");
    }

    const rawCourses = (await callMoodleWs(baseUrl, token, "core_enrol_get_users_courses", {
      userid: String(userId),
    })) as Array<Record<string, unknown>>;

    const coursesList = Array.isArray(rawCourses) ? rawCourses : [];

    // Best-effort instructor lookup via core_course_get_courses_by_field (never fails whole sync)
    const instructorsByCourseId = new Map<number, string>();
    try {
      const courseIds = coursesList
        .map((c) => Number(c.id))
        .filter((id) => Number.isFinite(id) && id > 0)
        .slice(0, 60);
      if (courseIds.length > 0) {
        const details = (await callMoodleWs(baseUrl, token, "core_course_get_courses_by_field", {
          field: "ids",
          value: courseIds.join(","),
        })) as { courses?: Array<Record<string, unknown>> };
        for (const item of details?.courses || []) {
          const cid = Number(item.id);
          const contacts = Array.isArray(item.contacts)
            ? (item.contacts as Array<{ fullname?: string }>)
            : [];
          const teacherNames = contacts
            .map((ct) => String(ct?.fullname || "").trim())
            .filter(Boolean)
            .slice(0, 2);
          if (Number.isFinite(cid) && teacherNames.length > 0) {
            instructorsByCourseId.set(cid, teacherNames.join(", "));
          }
        }
      }
    } catch {
      // Optional enrichment only; some Moodle sites restrict get_courses_by_field
    }

    const normalizedCourses = coursesList
      .filter((c) => c && c.visible !== 0)
      .map((c) => {
        const moodleId = Number(c.id);
        const startDateIso = unixSecondsToIsoDate(c.startdate);
        const endDateIso = unixSecondsToIsoDate(c.enddate);
        const startMonth = startDateIso ? Number(startDateIso.slice(5, 7)) : 9;
        const semester: 1 | 2 = startMonth >= 2 && startMonth <= 7 ? 2 : 1;

        return {
          moodleCourseId: Number.isFinite(moodleId) ? moodleId : null,
          code: String(c.shortname || c.fullname || "COURSE").trim().slice(0, 20),
          name: String(c.fullname || c.shortname || "Moodle Course").trim().slice(0, 120),
          instructor: instructorsByCourseId.get(moodleId) || "Staff",
          year: 1,
          semester,
          url: Number.isFinite(moodleId)
            ? `${baseUrl}/course/view.php?id=${moodleId}`
            : baseUrl,
          ...(startDateIso ? { termStartDate: startDateIso } : {}),
          ...(endDateIso ? { termEndDate: endDateIso } : {}),
        };
      });

    const normalizedEvents: Array<Record<string, unknown>> = [];
    if (includeEvents) {
      try {
        const upcoming = (await callMoodleWs(
          baseUrl,
          token,
          "core_calendar_get_calendar_upcoming_view"
        )) as { events?: Array<Record<string, unknown>> };
        for (const ev of upcoming?.events || []) {
          const date = unixSecondsToIsoDate(ev.timestart);
          if (!date) continue;
          const startTime = unixSecondsToHHMM(ev.timestart);
          const durationSec = Number(ev.timeduration) || 0;
          const endTime =
            durationSec > 0
              ? unixSecondsToHHMM(Number(ev.timestart) + durationSec)
              : undefined;
          normalizedEvents.push({
            id: `moodle-ev-${String(ev.id || `${date}-${ev.name}`)}`,
            externalId: String(ev.id || ""),
            source: "moodle",
            title: String(ev.name || "Moodle Event").trim().slice(0, 140),
            date,
            ...(startTime ? { startTime } : {}),
            ...(endTime ? { endTime } : {}),
            ...(typeof ev.location === "string" && ev.location.trim()
              ? { location: ev.location.trim().slice(0, 100) }
              : {}),
            ...(typeof ev.url === "string" && ev.url.startsWith("https://")
              ? { url: ev.url }
              : {}),
            providerLabel: "Moodle",
          });
        }
      } catch {
        // Optional calendar events; courses already succeeded
      }
    }

    res.status(200).json({
      ok: true,
      siteName: String(siteInfo?.sitename || "Moodle"),
      baseUrl,
      courses: normalizedCourses,
      events: normalizedEvents,
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : "Could not connect to Moodle.",
    });
  }
}
