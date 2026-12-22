import { extractCoursesFromMoodleIcs, parseIcsText } from "../utils/icsUtils.js";
import { getFirebaseAuthHeaders } from "./firebaseAuthHeader";
import type {
  Course,
  MoodleCourseCandidate,
  UnifiedCalendarEvent,
} from "@/types/academic";

const COURSE_HUES = [258, 155, 45, 205, 30, 330];

export interface MoodlePreviewResult {
  ok: boolean;
  siteName?: string;
  normalizedBaseUrl?: string;
  candidates: MoodleCourseCandidate[];
  events: UnifiedCalendarEvent[];
  error?: string;
}

export async function fetchMoodlePreview(params: {
  mode: "api" | "ics";
  siteUrl: string;
  token?: string;
  calendarIcsUrl?: string;
  defaultCredits: number;
  existingCourses: readonly Course[];
  rangeStartIso?: string;
  rangeEndIso?: string;
}): Promise<MoodlePreviewResult> {
  const {
    mode,
    siteUrl,
    token = "",
    calendarIcsUrl = "",
    defaultCredits,
    existingCourses,
    rangeStartIso = "2025-01-01",
    rangeEndIso = "2030-12-31",
  } = params;

  const existingMoodleIds = new Set(
    existingCourses
      .map((c) => c.moodleCourseId)
      .filter((id): id is number => typeof id === "number")
  );
  const existingNames = new Set(
    existingCourses.map((c) => c.name.trim().toLowerCase())
  );
  const existingCodes = new Set(
    existingCourses.map((c) => c.code.trim().toLowerCase())
  );

  if (mode === "ics") {
    if (!calendarIcsUrl.trim()) {
      return {
        ok: false,
        candidates: [],
        events: [],
        error: "Enter your Moodle calendar .ics URL.",
      };
    }
    try {
      const authHeaders = await getFirebaseAuthHeaders();
      const resp = await fetch("/api/calendar/ics-fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ url: calendarIcsUrl.trim() }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        icsText?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok || !json.icsText) {
        return {
          ok: false,
          candidates: [],
          events: [],
          error: json.error || "Could not fetch Moodle calendar feed.",
        };
      }
      const candidates = extractCoursesFromMoodleIcs(json.icsText, {
        defaultCredits,
        existingCourses,
        baseSiteUrl: siteUrl.trim(),
      });
      const events = parseIcsText(json.icsText, {
        rangeStartIso,
        rangeEndIso,
        provider: "moodle",
        colorHue: 32,
        providerLabel: "Moodle",
      });
      return {
        ok: true,
        siteName: siteUrl.trim() ? new URL(siteUrl.trim().replace(/^webcal:\/\//i, "https://")).hostname : "Moodle",
        candidates,
        events,
      };
    } catch (err) {
      return {
        ok: false,
        candidates: [],
        events: [],
        error: err instanceof Error ? err.message : "Could not load Moodle .ics feed.",
      };
    }
  }

  // API Token mode
  if (!siteUrl.trim() || !token.trim()) {
    return {
      ok: false,
      candidates: [],
      events: [],
      error: "Enter your Moodle site URL and security token.",
    };
  }

  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const resp = await fetch("/api/moodle/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({
        siteUrl: siteUrl.trim(),
        token: token.trim(),
        includeEvents: true,
      }),
    });
    const json = (await resp.json()) as {
      ok?: boolean;
      siteName?: string;
      baseUrl?: string;
      courses?: Array<{
        moodleCourseId: number | null;
        code: string;
        name: string;
        instructor: string;
        year: number;
        semester: 1 | 2;
        url: string;
        termStartDate?: string;
        termEndDate?: string;
      }>;
      events?: UnifiedCalendarEvent[];
      error?: string;
    };

    if (!resp.ok || !json.ok) {
      return {
        ok: false,
        candidates: [],
        events: [],
        error: json.error || "Could not connect to Moodle API.",
      };
    }

    const candidates: MoodleCourseCandidate[] = (json.courses || []).map((c) => {
      const alreadyImported =
        (c.moodleCourseId !== null && existingMoodleIds.has(c.moodleCourseId)) ||
        existingNames.has(c.name.trim().toLowerCase()) ||
        existingCodes.has(c.code.trim().toLowerCase());
      return {
        moodleCourseId: c.moodleCourseId,
        code: c.code,
        name: c.name,
        instructor: c.instructor || "Staff",
        year: c.year || 1,
        semester: c.semester === 2 ? 2 : 1,
        credits: defaultCredits,
        url: c.url,
        termStartDate: c.termStartDate,
        termEndDate: c.termEndDate,
        alreadyImported,
      };
    });

    return {
      ok: true,
      siteName: json.siteName || "Moodle",
      normalizedBaseUrl: json.baseUrl,
      candidates,
      events: Array.isArray(json.events) ? json.events : [],
    };
  } catch (err) {
    return {
      ok: false,
      candidates: [],
      events: [],
      error: err instanceof Error ? err.message : "Network error connecting to Moodle.",
    };
  }
}

/**
 * Converts confirmed MoodleCourseCandidates into UniSphere Course objects
 * with NO weekly schedule (ready for the user to log class hours & toggle Sync to Calendar).
 */
export function buildCoursesFromMoodleCandidates(
  selected: readonly MoodleCourseCandidate[],
  existingCount = 0
): Omit<Course, "id">[] {
  return selected.map((cand, idx) => ({
    code: cand.code,
    name: cand.name,
    instructor: cand.instructor || "Staff",
    credits: cand.credits || 6,
    year: cand.year || 1,
    semester: cand.semester === 2 ? 2 : 1,
    status: "active",
    weeklyTargetHours: Math.max(3, Math.round((cand.credits || 6) * 0.8)),
    url: cand.url || "",
    colorHue: COURSE_HUES[(existingCount + idx) % COURSE_HUES.length],
    schedule: "Schedule TBA",
    scheduleSlots: [],
    syncToCalendar: false,
    ...(typeof cand.moodleCourseId === "number"
      ? { moodleCourseId: cand.moodleCourseId }
      : {}),
    ...(cand.termStartDate ? { termStartDate: cand.termStartDate } : {}),
    ...(cand.termEndDate ? { termEndDate: cand.termEndDate } : {}),
  }));
}
