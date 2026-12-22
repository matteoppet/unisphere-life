import {
  deleteCalendarFeedSnapshot,
  publishCalendarFeedSnapshot,
  type SanitizedFeedEventRecord,
} from "./firestoreAdapter";
import { getFirebaseAuthHeaders } from "./firebaseAuthHeader";
import { generateIcsFeed, parseIcsText } from "../utils/icsUtils.js";
import { isSplitEsoneroExam } from "../utils/examEsoneri.js";
import type {
  Course,
  Exam,
  ExternalCalendarFeed,
  StudySession,
  UnifiedCalendarEvent,
  UserPreferences,
} from "@/types/academic";

const ICS_BYDAY: Record<string, string> = {
  mon: "MO",
  tue: "TU",
  wed: "WE",
  thu: "TH",
  fri: "FR",
  sat: "SA",
  sun: "SU",
};

const JS_WEEKDAY_FROM_KEY: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function generateFeedToken(): string {
  const bytes = new Uint8Array(32);
  if (typeof crypto === "undefined" || typeof crypto.getRandomValues !== "function") {
    throw new Error("Cryptographically secure random generator is unavailable.");
  }
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function getAppleSubscriptionUrls(token: string): {
  webcalUrl: string;
  httpsUrl: string;
} {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://www.unispherelife.me";
  const httpsUrl = `${origin}/api/calendar/feed?token=${encodeURIComponent(token)}`;
  const webcalUrl = httpsUrl.replace(/^https?:\/\//i, "webcal://");
  return { webcalUrl, httpsUrl };
}

function nextIsoForWeekday(weekdayKey: string, startIso?: string): string {
  const base =
    startIso && /^\d{4}-\d{2}-\d{2}$/.test(startIso)
      ? new Date(`${startIso}T00:00:00Z`)
      : new Date();
  const target = JS_WEEKDAY_FROM_KEY[weekdayKey] ?? 1;
  const diff = (target - base.getUTCDay() + 7) % 7;
  base.setUTCDate(base.getUTCDate() + diff);
  return base.toISOString().slice(0, 10);
}

function addMinutes(hhmm: string, mins: number): string {
  const [hh, mm] = hhmm.split(":").map(Number);
  const total = ((hh || 0) * 60 + (mm || 0) + Math.max(1, mins)) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function buildSanitizedFeedEvents(params: {
  courses: readonly Course[];
  exams: readonly Exam[];
  sessions: readonly StudySession[];
  preferences: Pick<
    UserPreferences,
    "calendarSyncClasses" | "calendarSyncExams" | "calendarSyncSessions"
  >;
}): SanitizedFeedEventRecord[] {
  const { courses, exams, sessions, preferences } = params;
  const out: SanitizedFeedEventRecord[] = [];
  const courseById = new Map(courses.map((c) => [c.id, c]));

  if (preferences.calendarSyncClasses) {
    for (const c of courses) {
      if (c.status !== "active" || c.syncToCalendar === false) continue;
      for (const slot of c.scheduleSlots || []) {
        const byDay = ICS_BYDAY[slot.day];
        if (!byDay) continue;
        const date = nextIsoForWeekday(slot.day, c.termStartDate);
        if (c.termEndDate && date > c.termEndDate) continue;
        out.push({
          uid: `class-${c.id}-${slot.day}`,
          kind: "class",
          title: c.code ? `${c.code} · ${c.name}` : c.name,
          date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          byDay,
          ...(c.instructor ? { location: `Prof. ${c.instructor}` } : {}),
          ...(c.termEndDate ? { untilDate: c.termEndDate } : {}),
        });
      }
    }
  }

  if (preferences.calendarSyncExams) {
    for (const ex of exams) {
      if (ex.syncToCalendar === false) continue;
      const c = courseById.get(ex.courseId);
      const prefix = c?.code ? `${c.code}: ` : "";
      if (isSplitEsoneroExam(ex) && ex.examParts) {
        ex.examParts.forEach((p, idx) => {
          if (!p.date) return;
          const start = p.time || ex.time || "09:00";
          out.push({
            uid: `exam-${ex.id}-p${idx}`,
            kind: "exam",
            title: `${prefix}${ex.title} (${p.label || `Part ${idx + 1}`})`,
            date: p.date,
            startTime: start,
            endTime: addMinutes(start, 120),
            ...(p.room || ex.room ? { location: p.room || ex.room } : {}),
          });
        });
      } else if (ex.date) {
        const start = ex.time || "09:00";
        out.push({
          uid: `exam-${ex.id}`,
          kind: "exam",
          title: `${prefix}${ex.title}`,
          date: ex.date,
          startTime: start,
          endTime: addMinutes(start, 120),
          ...(ex.room ? { location: ex.room } : {}),
        });
      }
    }
  }

  if (preferences.calendarSyncSessions) {
    for (const s of sessions.slice(-100)) {
      if (s.syncToCalendar === false || !s.date) continue;
      const c = courseById.get(s.courseId);
      const start = s.startTime || "14:00";
      out.push({
        uid: `session-${s.id}`,
        kind: "session",
        title: c?.code ? `${c.code}: ${s.topic}` : s.topic || "Study session",
        date: s.date,
        startTime: start,
        endTime: addMinutes(start, s.durationMinutes || 45),
      });
    }
  }

  return out.slice(0, 500);
}

export async function syncAppleFeedSnapshot(params: {
  uid: string;
  token: string;
  courses: readonly Course[];
  exams: readonly Exam[];
  sessions: readonly StudySession[];
  preferences: Pick<
    UserPreferences,
    "calendarSyncClasses" | "calendarSyncExams" | "calendarSyncSessions"
  >;
}): Promise<void> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const events = buildSanitizedFeedEvents(params);
  await publishCalendarFeedSnapshot({
    ownerUid: params.uid,
    token: params.token,
    timezone,
    events,
  });
}

export async function revokeAppleFeedSnapshot(token: string): Promise<void> {
  await deleteCalendarFeedSnapshot(token);
}

export function downloadUniSphereIcs(params: {
  courses: readonly Course[];
  exams: readonly Exam[];
  sessions: readonly StudySession[];
  preferences: Pick<
    UserPreferences,
    "calendarSyncClasses" | "calendarSyncExams" | "calendarSyncSessions"
  >;
}): void {
  const ics = generateIcsFeed({
    courses: params.courses,
    exams: params.exams,
    sessions: params.sessions,
    includeClasses: params.preferences.calendarSyncClasses,
    includeExams: params.preferences.calendarSyncExams,
    includeSessions: params.preferences.calendarSyncSessions,
    calendarName: "UniSphere",
  });
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "unisphere-calendar.ics";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function fetchInboundExternalIcsFeed(
  feed: ExternalCalendarFeed,
  rangeStartIso: string,
  rangeEndIso: string
): Promise<{ ok: boolean; events: UnifiedCalendarEvent[]; error?: string }> {
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    const resp = await fetch("/api/calendar/ics-fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({ url: feed.url }),
    });
    const json = (await resp.json()) as {
      ok?: boolean;
      icsText?: string;
      error?: string;
    };
    if (!resp.ok || !json.ok || !json.icsText) {
      return {
        ok: false,
        events: [],
        error: json.error || "Could not load external calendar feed.",
      };
    }
    const source =
      feed.provider === "google"
        ? "google"
        : feed.provider === "moodle"
          ? "moodle"
          : "apple";
    const events = parseIcsText(json.icsText, {
      rangeStartIso,
      rangeEndIso,
      provider: source,
      colorHue: feed.colorHue,
      providerLabel: feed.name,
    });
    return { ok: true, events };
  } catch (err) {
    return {
      ok: false,
      events: [],
      error: err instanceof Error ? err.message : "Network error loading feed.",
    };
  }
}
