import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { db as rawDb } from "./firebase.js";
import type { Firestore } from "firebase/firestore";
import {
  getEmailDocId,
  hashEmailForLookup,
  sanitizeAssignmentItem,
  sanitizeCourseItem,
  sanitizeResourceUrl,
  sanitizeStudyLogItem,
  sanitizeTextInput,
  stripUndefinedDeep,
} from "./authService.js";
import {
  acceptFriendRequest,
  addSquadFeedNote,
  clearMemberLiveStatus,
  createSquadInvite,
  declineOrRemoveFriendship,
  fetchFriendProfileTelemetry,
  fetchUserFriendships,
  fetchUserSquads,
  joinSquadInCloud,
  leaveSquadCleanly,
  resolveSquadByInviteCode,
  saveSquadMemberToCloud,
  sendFriendRequest,
  setMemberLiveStatus,
  syncFriendProfileAndLookup,
  syncSquadToUserDoc,
} from "./squadService.js";
import {
  buildFriendProfilePayload,
  normalizeUserId,
} from "../utils/telemetry.js";
import { sanitizeCustomGrading } from "../utils/gradingSystems.js";
import { sanitizePreferences } from "../utils/settingsPreferences.js";
import { isSplitEsoneroExam, resolveNextExamSchedule } from "../utils/examEsoneri.js";
import { sanitizeCourseNotesMarkdown } from "../utils/courseMarkdown.js";
import {
  formatScheduleSlots,
  parseScheduleStringToSlots,
  sanitizeScheduleSlots,
} from "../utils/courseMetadata.js";
import { getWeekBounds, isValidISODateString, toISODate } from "@/lib/dateUtils";

const cleanCustomGrading = sanitizeCustomGrading as (
  raw: unknown
) => Record<string, unknown> | null;

const db = rawDb as Firestore | null;
const fn = {
  syncFriendProfileAndLookup: syncFriendProfileAndLookup as (p: Record<string, unknown>) => Promise<void>,
  buildFriendProfilePayload: buildFriendProfilePayload as (p: Record<string, unknown>) => Record<string, unknown>,
  createSquadInvite: createSquadInvite as (p: Record<string, unknown>) => Promise<unknown>,
  joinSquadInCloud: joinSquadInCloud as (p: Record<string, unknown>) => Promise<void>,
  resolveSquadByInviteCode: resolveSquadByInviteCode as (code: string) => Promise<Record<string, unknown> | null>,
  leaveSquadCleanly: leaveSquadCleanly as (email: string, uid: string, squadId: string, nextId?: string | null) => Promise<void>,
  addSquadFeedNote: addSquadFeedNote as unknown as (squadId: string, note: Record<string, unknown>) => Promise<unknown>,
  sendFriendRequest: sendFriendRequest as (p: Record<string, unknown>) => Promise<{ ok: boolean; status?: string; error?: string }>,
  acceptFriendRequest: acceptFriendRequest as (id: string, uid?: string, name?: string) => Promise<unknown>,
  declineOrRemoveFriendship: declineOrRemoveFriendship as (id: string, uid?: string) => Promise<boolean>,
};
import type {
  CalendarIntegrationsConfig,
  Course,
  CourseStatus,
  Exam,
  ExamPart,
  ExamPrepStatus,
  ExternalCalendarFeed,
  Friend,
  FriendRequestItem,
  GroupActivityItem,
  GroupMemberSummary,
  SchoolLink,
  SchoolLinkCategory,
  StudyGroup,
  StudySession,
} from "@/types/academic";

const COURSE_HUES = [258, 155, 45, 205, 30, 330];

const ALLOWED_USER_DOC_KEYS = new Set([
  "uid", "authUid", "email", "name", "studentId",
  "authProvider", "emailVerified", "country", "customGrading",
  "preferences", "calendarIntegrations", "degreeLevel", "degreeName",
  "degreeType", "totalTargetCFU", "enrolledYear", "academicYear",
  "institution", "status", "currentSession", "weeklyGoalHours",
  "avatarUrl", "logoUrl", "thesisPointsExpected", "courses",
  "studyLogs", "assignments", "quickNotes", "checklist",
  "resourceLinks", "activeSquadId", "squadIds", "xp",
  "currentStreak", "minutesStudiedThisWeek", "tasksCompletedThisWeek",
  "lastActiveDate", "createdAt", "updatedAt", "updatedBy",
  "migratedFromEmailId", "migratedAt",
]);

export const DEFAULT_CALENDAR_INTEGRATIONS: CalendarIntegrationsConfig = {
  googleConnected: false,
  googleIncludeInbound: true,
  appleFeedEnabled: false,
  externalFeeds: [],
  moodle: {
    connected: false,
    mode: "api",
    siteUrl: "",
    autoImportCourses: true,
  },
};

export function sanitizeCalendarIntegrations(
  raw: unknown
): CalendarIntegrationsConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ...DEFAULT_CALENDAR_INTEGRATIONS,
      externalFeeds: [],
      moodle: { ...DEFAULT_CALENDAR_INTEGRATIONS.moodle },
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawFeeds = Array.isArray(obj.externalFeeds) ? obj.externalFeeds : [];
  const externalFeeds: ExternalCalendarFeed[] = rawFeeds
    .slice(0, 20)
    .map((item, idx): ExternalCalendarFeed | null => {
      if (!item || typeof item !== "object") return null;
      const f = item as Record<string, unknown>;
      const rawUrl = String(f.url || "").trim().replace(/^webcal:\/\//i, "https://");
      const safeUrl = sanitizeResourceUrl(rawUrl);
      if (!safeUrl) return null;
      const prov =
        f.provider === "apple" ||
        f.provider === "google" ||
        f.provider === "moodle"
          ? f.provider
          : "ics";
      return {
        id: sanitizeTextInput(String(f.id || `feed-${idx}`), 80) || `feed-${idx}`,
        provider: prov,
        name: sanitizeTextInput(String(f.name || "External calendar"), 80) || "External calendar",
        url: safeUrl,
        colorHue: clampInt(f.colorHue, 0, 360, 205),
        enabled: f.enabled !== false,
        ...(typeof f.lastSyncedAt === "string" && f.lastSyncedAt
          ? { lastSyncedAt: f.lastSyncedAt.slice(0, 64) }
          : {}),
      };
    })
    .filter((f): f is ExternalCalendarFeed => f !== null);

  const rawMoodle =
    obj.moodle && typeof obj.moodle === "object" && !Array.isArray(obj.moodle)
      ? (obj.moodle as Record<string, unknown>)
      : {};
  const rawSiteUrl = String(rawMoodle.siteUrl || "").trim();
  const safeSiteUrl = rawSiteUrl ? sanitizeResourceUrl(rawSiteUrl) || "" : "";
  const rawIcsUrl = String(rawMoodle.calendarIcsUrl || "").trim().replace(/^webcal:\/\//i, "https://");
  const safeIcsUrl = rawIcsUrl ? sanitizeResourceUrl(rawIcsUrl) || "" : "";

  const appleFeedToken =
    typeof obj.appleFeedToken === "string" &&
    /^[a-f0-9]{48,128}$/i.test(obj.appleFeedToken.trim())
      ? obj.appleFeedToken.trim().toLowerCase()
      : undefined;

  return {
    googleConnected: Boolean(obj.googleConnected),
    ...(typeof obj.googleEmail === "string" && obj.googleEmail.trim()
      ? { googleEmail: sanitizeTextInput(obj.googleEmail, 254) }
      : {}),
    ...(typeof obj.googleCalendarId === "string" && obj.googleCalendarId.trim()
      ? { googleCalendarId: obj.googleCalendarId.trim().slice(0, 254) }
      : {}),
    googleIncludeInbound: obj.googleIncludeInbound !== false,
    appleFeedEnabled: Boolean(obj.appleFeedEnabled),
    ...(appleFeedToken ? { appleFeedToken } : {}),
    ...(typeof obj.appleFeedUpdatedAt === "string" && obj.appleFeedUpdatedAt
      ? { appleFeedUpdatedAt: obj.appleFeedUpdatedAt.slice(0, 64) }
      : {}),
    externalFeeds,
    moodle: {
      connected: Boolean(rawMoodle.connected),
      mode: rawMoodle.mode === "ics" ? "ics" : "api",
      siteUrl: safeSiteUrl,
      ...(typeof rawMoodle.siteName === "string" && rawMoodle.siteName.trim()
        ? { siteName: sanitizeTextInput(rawMoodle.siteName, 120) }
        : {}),
      ...(safeIcsUrl ? { calendarIcsUrl: safeIcsUrl } : {}),
      ...(typeof rawMoodle.lastSyncAt === "string" && rawMoodle.lastSyncAt
        ? { lastSyncAt: rawMoodle.lastSyncAt.slice(0, 64) }
        : {}),
      autoImportCourses: rawMoodle.autoImportCourses !== false,
    },
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function parseStoredGrade(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.round(raw * 100) / 100 : null;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(",", ".");
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

export function fromFirestoreCourses(rawCourses: unknown): Course[] {
  if (!Array.isArray(rawCourses)) return [];
  return rawCourses
    .map((item: any, idx: number): Course | null => {
      if (!item || typeof item !== "object") return null;
      const name = String(item.name || item.title || "").trim();
      if (!name) return null;
      const rawStatus = String(item.status || "active");
      const status: CourseStatus =
        rawStatus === "completed"
          ? "completed"
          : rawStatus === "archived" || rawStatus === "planned"
            ? "archived"
            : "active";
      const credits = clampInt(item.credits ?? item.cfu, 1, 60, 6);
      const year = clampInt(item.year, 1, 6, 1);
      const semester: 1 | 2 = Number(item.semester) === 2 ? 2 : 1;
      const weeklyTargetHours = clampInt(
        item.weeklyTargetHours ?? Math.max(3, Math.round(credits * 0.8)),
        1,
        40,
        6
      );
      const rawScheduleText = String(item.schedule || item.officeHours || "").trim();
      const scheduleSlots = Array.isArray(item.scheduleSlots)
        ? sanitizeScheduleSlots(item.scheduleSlots)
        : parseScheduleStringToSlots(rawScheduleText);
      const schedule =
        scheduleSlots.length > 0
          ? formatScheduleSlots(scheduleSlots)
          : rawScheduleText || "Schedule TBA";
      const rawUrl = String(item.url || "").trim();
      const safeUrl =
        rawUrl && !/^https?:\/\/example\.edu(?:\/|$)/i.test(rawUrl)
          ? sanitizeResourceUrl(rawUrl) || ""
          : "";

      const moodleCourseId =
        typeof item.moodleCourseId === "number" && Number.isFinite(item.moodleCourseId)
          ? Math.round(item.moodleCourseId)
          : null;
      const syncToCalendar =
        typeof item.syncToCalendar === "boolean"
          ? item.syncToCalendar
          : scheduleSlots.length > 0;
      const termStartDate = isValidISODateString(String(item.termStartDate || ""))
        ? String(item.termStartDate)
        : undefined;
      const termEndDate = isValidISODateString(String(item.termEndDate || ""))
        ? String(item.termEndDate)
        : undefined;
      const notesMarkdown = sanitizeCourseNotesMarkdown(item.notesMarkdown);

      return {
        id: String(item.id || `course-${idx}`),
        code: String(item.code || name.slice(0, 6).toUpperCase()),
        name,
        instructor: String(item.instructor || item.email || "Faculty"),
        credits,
        year,
        semester,
        status,
        weeklyTargetHours,
        url: safeUrl,
        colorHue: Number(item.colorHue ?? COURSE_HUES[idx % COURSE_HUES.length]),
        schedule,
        scheduleSlots,
        syncToCalendar,
        ...(moodleCourseId !== null ? { moodleCourseId } : {}),
        ...(termStartDate ? { termStartDate } : {}),
        ...(termEndDate ? { termEndDate } : {}),
        ...(notesMarkdown ? { notesMarkdown } : {}),
      };
    })
    .filter((c): c is Course => c !== null);
}

export function toFirestoreCourses(
  courses: Course[],
  rawCoursesMap: Map<string, Record<string, unknown>>
): Record<string, unknown>[] {
  return courses
    .slice(0, 200)
    .map((c) => {
      const prev = rawCoursesMap.get(c.id) || {};
      const { notesMarkdown: _staleNotes, ...prevClean } = prev;
      const cleanNotes = sanitizeCourseNotesMarkdown(c.notesMarkdown);
      const legacyStatus =
        c.status === "archived" ? "planned" : c.status;
      const cleanCredits = clampInt(c.credits, 1, 60, 6);
      const cleanYear = clampInt(c.year, 1, 6, 1);
      const cleanSemester: 1 | 2 = c.semester === 2 ? 2 : 1;
      const cleanTarget = clampInt(c.weeklyTargetHours, 1, 40, 6);
      const cleanSlots = sanitizeScheduleSlots(c.scheduleSlots);
      const formattedSchedule =
        cleanSlots.length > 0
          ? formatScheduleSlots(cleanSlots)
          : sanitizeTextInput(c.schedule || "Schedule TBA", 200) || "Schedule TBA";
      const cleanProgress =
        c.status === "completed"
          ? 100
          : typeof prev.progress === "number"
            ? prev.progress
            : 0;
      const sanitized = sanitizeCourseItem({
        ...prevClean,
        id: c.id,
        code: c.code,
        title: c.name,
        shortTitle: c.name,
        cfu: cleanCredits,
        year: cleanYear,
        semester: cleanSemester,
        status: legacyStatus,
        progress: cleanProgress,
        officeHours: formattedSchedule,
        email: c.instructor.includes("@") ? c.instructor : prev.email || "",
      });
      if (!sanitized) return null;
      const rawCourseUrl = String(c.url || "").trim();
      const cleanUrl =
        rawCourseUrl && !/^https?:\/\/example\.edu(?:\/|$)/i.test(rawCourseUrl)
          ? sanitizeResourceUrl(rawCourseUrl)
          : null;
      const out = stripUndefinedDeep({
        ...sanitized,
        instructor: sanitizeTextInput(c.instructor, 120),
        weeklyTargetHours: cleanTarget,
        schedule: formattedSchedule,
        scheduleSlots: cleanSlots,
        ...(typeof c.syncToCalendar === "boolean"
          ? { syncToCalendar: c.syncToCalendar }
          : {}),
        ...(typeof c.moodleCourseId === "number" && Number.isFinite(c.moodleCourseId)
          ? { moodleCourseId: Math.round(c.moodleCourseId) }
          : {}),
        ...(c.termStartDate && isValidISODateString(c.termStartDate)
          ? { termStartDate: c.termStartDate }
          : {}),
        ...(c.termEndDate && isValidISODateString(c.termEndDate)
          ? { termEndDate: c.termEndDate }
          : {}),
        ...(cleanNotes ? { notesMarkdown: cleanNotes } : {}),
        ...(cleanUrl ? { url: cleanUrl } : {}),
        colorHue: c.colorHue,
      }) as Record<string, unknown>;
      rawCoursesMap.set(c.id, out);
      return out;
    })
    .filter((c): c is Record<string, unknown> => c !== null);
}

export function fromFirestoreStudyLogs(
  rawLogs: unknown,
  courses: Course[]
): StudySession[] {
  if (!Array.isArray(rawLogs)) return [];
  const byName = new Map<string, string>();
  for (const c of courses) {
    byName.set(c.name.toLowerCase(), c.id);
    byName.set(c.code.toLowerCase(), c.id);
  }

  return rawLogs
    .map((item: any, idx: number): StudySession | null => {
      if (!item || typeof item !== "object") return null;
      const rawDateStr = String(item.date || "").trim();
      const date = isValidISODateString(rawDateStr)
        ? rawDateStr
        : toISODate(new Date());
      const courseName = String(item.courseName || "").trim();
      const matchedCourseId =
        (item.courseId && courses.some((c) => c.id === item.courseId)
          ? String(item.courseId)
          : byName.get(courseName.toLowerCase())) ||
        courses[0]?.id ||
        "general";

      let startTime = "14:00";
      if (/^\d{2}:\d{2}$/.test(String(item.startTime || ""))) {
        startTime = String(item.startTime);
      } else if (typeof item.timestamp === "number" && Number.isFinite(item.timestamp)) {
        const d = new Date(item.timestamp);
        startTime = `${String(d.getHours()).padStart(2, "0")}:${String(
          d.getMinutes()
        ).padStart(2, "0")}`;
      }

      return {
        id: String(item.id || `sess-${idx}-${date}`),
        courseId: matchedCourseId,
        date,
        startTime,
        durationMinutes: Math.max(1, Number(item.durationMinutes) || 45),
        topic: String(item.topic || item.tag || courseName || "Study session"),
        notes: String(item.notes || ""),
        ...(typeof item.syncToCalendar === "boolean"
          ? { syncToCalendar: item.syncToCalendar }
          : {}),
      };
    })
    .filter((s): s is StudySession => s !== null);
}

export function toFirestoreStudyLogs(
  sessions: StudySession[],
  courses: Course[]
): Record<string, unknown>[] {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  return sessions
    .slice(0, 2000)
    .map((s) => {
      const course = courseById.get(s.courseId);
      const courseName = course ? course.name : s.courseId;
      const sanitized = sanitizeStudyLogItem({
        id: s.id,
        courseId: s.courseId,
        courseName,
        durationMinutes: s.durationMinutes,
        date: s.date,
        tag: "Deep Work",
        notes: s.notes,
        timestamp: Date.parse(`${s.date}T${s.startTime || "14:00"}:00`) || Date.now(),
      });
      if (!sanitized) return null;
      return stripUndefinedDeep({
        ...sanitized,
        startTime: s.startTime,
        topic: sanitizeTextInput(s.topic, 160),
        ...(typeof s.syncToCalendar === "boolean"
          ? { syncToCalendar: s.syncToCalendar }
          : {}),
      });
    })
    .filter((x): x is Record<string, unknown> => x !== null);
}

export function fromFirestoreAssignments(
  rawAssignments: unknown,
  courses: Course[]
): Exam[] {
  if (!Array.isArray(rawAssignments)) return [];
  const byName = new Map<string, string>();
  for (const c of courses) {
    byName.set(c.name.toLowerCase(), c.id);
    byName.set(c.code.toLowerCase(), c.id);
  }

  return rawAssignments
    .map((item: any, idx: number): Exam | null => {
      if (!item || typeof item !== "object") return null;
      const courseName = String(item.courseName || "").trim();
      const matchedCourseId =
        (item.courseId && courses.some((c) => c.id === item.courseId)
          ? String(item.courseId)
          : byName.get(courseName.toLowerCase())) ||
        courses[0]?.id ||
        "general";
      const completed = item.status === "completed" || Boolean(item.completed);
      const rawPrep = String(item.prepStatus || "");
      const prepStatus: ExamPrepStatus =
        rawPrep === "ready" || rawPrep === "reviewing" || rawPrep === "not_started"
          ? rawPrep
          : completed
            ? "ready"
            : item.status === "in-progress"
              ? "reviewing"
              : "not_started";
      const rawDueStr = String(item.dueDate || item.date || "").trim();
      const date = isValidISODateString(rawDueStr)
        ? rawDueStr
        : toISODate(new Date());
      const time = /^\d{2}:\d{2}$/.test(String(item.time || ""))
        ? String(item.time)
        : "09:00";
      const room = String(item.room || "TBA");
      const grade = parseStoredGrade(item.grade);

      let examParts: [ExamPart, ExamPart] | undefined;
      let finalCompleted = completed;
      let finalDate = date;
      let finalTime = time;
      let finalRoom = room;

      if (Array.isArray(item.examParts) && item.examParts.length > 0) {
        const buildPart = (idx: 0 | 1): ExamPart => {
          const rawPart = item.examParts[idx] as Record<string, unknown> | undefined;
          const rawPartDate = String(rawPart?.date || "").trim();
          const partDate = isValidISODateString(rawPartDate)
            ? rawPartDate
            : idx === 0
              ? date
              : "";
          const rawPartTime = String(rawPart?.time || "").trim();
          const partTime = /^\d{2}:\d{2}$/.test(rawPartTime) ? rawPartTime : time;
          const partRoom = String(rawPart?.room || "").trim() || room;
          const partGrade = parseStoredGrade(rawPart?.grade);
          const partCompleted =
            typeof rawPart?.completed === "boolean"
              ? rawPart.completed
              : completed;

          return {
            label: String(
              rawPart?.label || (idx === 0 ? "Esonero 1" : "Esonero 2")
            ),
            date: partDate,
            time: partTime,
            room: partRoom,
            grade: partGrade,
            completed: partCompleted,
          };
        };

        examParts = [buildPart(0), buildPart(1)];
        const hasExplicitPartCompletion = item.examParts
          .slice(0, 2)
          .some((p: unknown) => typeof (p as Record<string, unknown>)?.completed === "boolean");
        if (hasExplicitPartCompletion) {
          finalCompleted = examParts[0].completed && examParts[1].completed;
        }
        const nextSchedule = resolveNextExamSchedule({
          date,
          time,
          room,
          completed: finalCompleted,
          examParts,
        });
        finalDate = nextSchedule.date || date;
        finalTime = nextSchedule.time;
        finalRoom = nextSchedule.room;
      }

      return {
        id: String(item.id || `exam-${idx}`),
        courseId: matchedCourseId,
        title: String(item.title || `${courseName || "Course"} Exam`),
        date: finalDate,
        time: finalTime,
        room: finalRoom,
        weightPercent: Math.min(100, Math.max(0, Number(item.weightPercent ?? 25) || 25)),
        prepStatus,
        completed: finalCompleted,
        ...(grade !== null && !examParts ? { grade } : {}),
        ...(examParts ? { examParts } : {}),
        ...(typeof item.syncToCalendar === "boolean"
          ? { syncToCalendar: item.syncToCalendar }
          : {}),
      };
    })
    .filter((e): e is Exam => e !== null);
}

export function toFirestoreAssignments(
  exams: Exam[],
  courses: Course[],
  rawAssignmentsMap: Map<string, Record<string, unknown>>,
  gradingSystem?: unknown
): Record<string, unknown>[] {
  const courseById = new Map(courses.map((c) => [c.id, c]));
  return exams
    .slice(0, 500)
    .map((ex) => {
      const prev = rawAssignmentsMap.get(ex.id) || {};
      const {
        grade: _staleGrade,
        examParts: _staleParts,
        ...prevClean
      } = prev;
      const course = courseById.get(ex.courseId);
      const courseName = course ? course.name : String(prev.courseName || "Course");
      const status = ex.completed
        ? "completed"
        : ex.prepStatus === "reviewing"
          ? "in-progress"
          : "todo";
      const isSplit = isSplitEsoneroExam(ex);
      const sanitized = sanitizeAssignmentItem(
        {
          ...prevClean,
          id: ex.id,
          title: ex.title,
          courseName,
          type: isSplit
            ? "Midterm"
            : prev.type === "Midterm"
              ? "Exam"
              : prev.type || "Exam",
          dueDate: ex.date,
          status,
          ...(isSplit
            ? { examParts: ex.examParts }
            : { grade: ex.grade ?? undefined }),
        },
        { gradingSystem, clampOutOfRange: false }
      );
      if (!sanitized) return null;
      const out = stripUndefinedDeep({
        ...sanitized,
        courseId: ex.courseId,
        time: ex.time,
        room: sanitizeTextInput(ex.room, 80),
        weightPercent: ex.weightPercent,
        prepStatus: ex.prepStatus,
        ...(typeof ex.syncToCalendar === "boolean"
          ? { syncToCalendar: ex.syncToCalendar }
          : {}),
      }) as Record<string, unknown>;
      rawAssignmentsMap.set(ex.id, out);
      return out;
    })
    .filter((x): x is Record<string, unknown> => x !== null);
}

export function fromFirestoreResourceLinks(rawLinks: unknown): SchoolLink[] {
  if (!Array.isArray(rawLinks)) return [];
  const validCategories: SchoolLinkCategory[] = [
    "Portal",
    "Courses",
    "Mail",
    "Library",
    "Schedule",
  ];
  return rawLinks
    .map((item: any, idx: number): SchoolLink | null => {
      if (!item || typeof item !== "object") return null;
      const label = String(item.label || item.title || "").trim();
      const url = sanitizeResourceUrl(item.url);
      if (!label || !url) return null;
      const rawCat = String(item.category || "Portal");
      const category: SchoolLinkCategory = validCategories.includes(
        rawCat as SchoolLinkCategory
      )
        ? (rawCat as SchoolLinkCategory)
        : rawCat === "Notes"
          ? "Courses"
          : "Portal";
      return {
        id: String(item.id || `link-${idx}`),
        label,
        url,
        category,
      };
    })
    .filter((l): l is SchoolLink => l !== null);
}

export function toFirestoreResourceLinks(
  links: SchoolLink[]
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const l of links.slice(0, 200)) {
    const cleanUrl = sanitizeResourceUrl(l.url);
    if (!cleanUrl) continue;
    out.push({
      id: l.id,
      title: sanitizeTextInput(l.label, 80),
      label: sanitizeTextInput(l.label, 80),
      url: cleanUrl,
      category: l.category,
    });
  }
  return out;
}

export function computeWeeklyMinutes(sessions: StudySession[]): number {
  const { start, end } = getWeekBounds(new Date());
  const startIso = toISODate(start);
  const endIso = toISODate(end);
  return Math.min(
    10080,
    sessions
      .filter((s) => s.date >= startIso && s.date <= endIso)
      .reduce((acc, s) => acc + s.durationMinutes, 0)
  );
}

const STRING_META_LIMITS: Record<string, number> = {
  name: 120,
  studentId: 64,
  authProvider: 32,
  country: 16,
  degreeLevel: 64,
  degreeName: 160,
  degreeType: 64,
  academicYear: 64,
  institution: 160,
  status: 64,
  currentSession: 64,
  avatarUrl: 2048,
  logoUrl: 2048,
  activeSquadId: 128,
  migratedFromEmailId: 254,
};

const TEXT_META_KEYS = new Set([
  "name",
  "studentId",
  "degreeLevel",
  "degreeName",
  "degreeType",
  "academicYear",
  "institution",
  "status",
  "currentSession",
]);

const PROFILE_META_SYNC_KEYS = [
  "institution",
  "degreeName",
  "degreeType",
  "degreeLevel",
  "studentId",
  "country",
  "customGrading",
  "totalTargetCFU",
  "thesisPointsExpected",
  "weeklyGoalHours",
  "preferences",
  "calendarIntegrations",
] as const;

const NUMBER_META_LIMITS: Record<string, [number, number]> = {
  totalTargetCFU: [0, 1000],
  weeklyGoalHours: [0, 168],
  thesisPointsExpected: [0, 100],
  xp: [0, 100000000],
};

function sanitizeUserMetaForRules(
  userMeta: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(userMeta || {})) {
    if (!ALLOWED_USER_DOC_KEYS.has(k) || v === undefined) continue;
    if (k === "email") {
      if (typeof v === "string") {
        const clean = v.toLowerCase().trim();
        if (clean.length > 3 && clean.length <= 254) {
          out[k] = clean;
        }
      }
      continue;
    }
    if (v === null) {
      out[k] = null;
      continue;
    }
    if (k in STRING_META_LIMITS) {
      if (typeof v === "string") {
        const limit = STRING_META_LIMITS[k];
        out[k] = TEXT_META_KEYS.has(k)
          ? sanitizeTextInput(v, limit)
          : v.slice(0, limit);
      }
      continue;
    }
    if (k in NUMBER_META_LIMITS) {
      if (typeof v === "string" && v.trim() === "") continue;
      const [minVal, maxVal] = NUMBER_META_LIMITS[k];
      const num = Number(v);
      if (Number.isFinite(num)) {
        out[k] = Math.min(maxVal, Math.max(minVal, num));
      }
      continue;
    }
    if (k === "emailVerified") {
      if (typeof v === "boolean") out[k] = v;
      continue;
    }
    if (k === "customGrading") {
      out[k] = cleanCustomGrading(v);
      continue;
    }
    if (k === "preferences") {
      out[k] = sanitizePreferences(v);
      continue;
    }
    if (k === "calendarIntegrations") {
      out[k] = stripUndefinedDeep(sanitizeCalendarIntegrations(v));
      continue;
    }
    if (k === "enrolledYear") {
      if (typeof v === "string") {
        out[k] = v.slice(0, 32);
      } else if (typeof v === "number" && Number.isFinite(v)) {
        out[k] = Math.min(3000, Math.max(0, v));
      }
      continue;
    }
    if (k === "quickNotes" || k === "checklist") {
      if (typeof v === "string") {
        out[k] = v.slice(0, 20000);
      } else if (Array.isArray(v)) {
        out[k] = v.slice(0, 500);
      }
      continue;
    }
    if (k === "squadIds") {
      if (Array.isArray(v)) {
        out[k] = v.slice(0, 50);
      }
      continue;
    }
    if (k === "createdAt" || k === "migratedAt") {
      if (
        (typeof v === "string" && v.length <= 64) ||
        (typeof v === "number" && Number.isFinite(v) && v >= 0) ||
        (typeof v === "object" && v !== null)
      ) {
        out[k] = v;
      }
    }
  }
  return out;
}

export async function pushUserWorkspaceToCloud(params: {
  uid: string;
  email: string;
  displayName: string;
  userMeta: Record<string, unknown>;
  courses: Course[];
  sessions: StudySession[];
  exams: Exam[];
  schoolLinks: SchoolLink[];
  rawCoursesMap: Map<string, Record<string, unknown>>;
  rawAssignmentsMap: Map<string, Record<string, unknown>>;
  streakDays: number;
  isStudying?: boolean;
  presenceStatus?: "online" | "studying" | "offline";
}): Promise<number> {
  const writeTimestamp = Date.now();
  if (!db || !params.uid) return writeTimestamp;
  const userRef = doc(db, "users", params.uid);
  const weeklyMins = computeWeeklyMinutes(params.sessions);
  const sanitizedMeta = sanitizeUserMetaForRules(params.userMeta || {});
  const fsCourses = toFirestoreCourses(params.courses, params.rawCoursesMap);
  const fsLogs = toFirestoreStudyLogs(params.sessions, params.courses);
  const fsAssignments = toFirestoreAssignments(
    params.exams,
    params.courses,
    params.rawAssignmentsMap,
    {
      country: sanitizedMeta.country ?? params.userMeta.country,
      customGrading: sanitizedMeta.customGrading ?? params.userMeta.customGrading,
    }
  );
  const fsLinks = toFirestoreResourceLinks(params.schoolLinks);
  const metaName =
    typeof sanitizedMeta.name === "string" ? sanitizedMeta.name.trim() : "";
  const safeName = sanitizeTextInput(
    metaName || params.displayName || "",
    120
  );
  const safeEmail = params.email.toLowerCase().trim().slice(0, 254);

  const profilePatch: Record<string, unknown> = {};
  for (const key of PROFILE_META_SYNC_KEYS) {
    if (Object.prototype.hasOwnProperty.call(sanitizedMeta, key)) {
      profilePatch[key] = sanitizedMeta[key];
    }
  }

  const payload = stripUndefinedDeep({
    uid: params.uid,
    authUid: params.uid,
    ...(safeEmail.length > 3 ? { email: safeEmail } : {}),
    ...profilePatch,
    name: safeName,
    courses: fsCourses,
    studyLogs: fsLogs,
    assignments: fsAssignments,
    resourceLinks: fsLinks,
    minutesStudiedThisWeek: clampInt(weeklyMins, 0, 10080, 0),
    currentStreak: clampInt(params.streakDays, 0, 10000, 0),
    tasksCompletedThisWeek: clampInt(
      params.exams.filter((e) => e.completed).length,
      0,
      10000,
      0
    ),
    lastActiveDate: toISODate(new Date()),
    updatedAt: writeTimestamp,
    updatedBy: "react-web",
  }) as Record<string, unknown>;

  try {
    // Tier 1: standard incremental merge write
    await setDoc(userRef, payload, { merge: true });
  } catch (tier1Err: any) {
    if (tier1Err?.code !== "permission-denied") {
      throw tier1Err;
    }

    // Tier 2: non-merge write replacing disallowed legacy fields (e.g. passwordHash)
    const cleanFullDoc = stripUndefinedDeep({
      ...sanitizedMeta,
      ...payload,
    }) as Record<string, unknown>;

    try {
      await setDoc(userRef, cleanFullDoc);
    } catch (tier2Err: any) {
      if (tier2Err?.code !== "permission-denied") {
        throw tier2Err;
      }

      // Tier 3: minimal universal payload + createdAt in case live rules predate recent schema keys
      const { preferences: _omitPreferences, ...minimalBase } = payload;
      const minimalDoc: Record<string, unknown> = { ...minimalBase };
      if (
        params.userMeta &&
        params.userMeta.createdAt !== undefined &&
        params.userMeta.createdAt !== null
      ) {
        minimalDoc.createdAt = params.userMeta.createdAt;
      }
      await setDoc(userRef, stripUndefinedDeep(minimalDoc));
    }
  }

  const prefsObj =
    sanitizedMeta.preferences && typeof sanitizedMeta.preferences === "object"
      ? (sanitizedMeta.preferences as Record<string, unknown>)
      : null;

  if (prefsObj?.socialDiscoveryEnabled === true) {
    const hideLiveStatus = prefsObj.hideLiveStatus === true;
    const resolvedPresenceStatus = hideLiveStatus
      ? "offline"
      : params.presenceStatus ?? (params.isStudying ? "studying" : "online");

    const friendProfile = fn.buildFriendProfilePayload({
      uid: params.uid,
      profile: {
        ...params.userMeta,
        ...sanitizedMeta,
        name: safeName || params.displayName || params.userMeta.name,
        minutesStudiedThisWeek: weeklyMins,
        currentStreak: clampInt(params.streakDays, 0, 10000, 0),
      },
      courses: fsCourses,
      studyLogs: fsLogs,
      assignments: fsAssignments,
      presenceStatus: resolvedPresenceStatus,
    });

    await fn.syncFriendProfileAndLookup({
      uid: params.uid,
      email: params.email,
      friendProfile,
    }).catch(() => {});
  }

  return writeTimestamp;
}

export async function enableSocialDiscoveryInCloud(params: {
  uid: string;
  email: string;
  displayName: string;
  userMeta: Record<string, unknown>;
  courses: Course[];
  sessions: StudySession[];
  exams: Exam[];
  streakDays: number;
  hideLiveStatus: boolean;
}): Promise<void> {
  if (!db || !params.uid) return;
  const weeklyMins = computeWeeklyMinutes(params.sessions);
  const sanitizedMeta = sanitizeUserMetaForRules(params.userMeta || {});
  const rawCoursesMap = new Map<string, Record<string, unknown>>();
  const rawAssignmentsMap = new Map<string, Record<string, unknown>>();
  const fsCourses = toFirestoreCourses(params.courses, rawCoursesMap);
  const fsLogs = toFirestoreStudyLogs(params.sessions, params.courses);
  const fsAssignments = toFirestoreAssignments(
    params.exams,
    params.courses,
    rawAssignmentsMap,
    {
      country: sanitizedMeta.country ?? params.userMeta.country,
      customGrading: sanitizedMeta.customGrading ?? params.userMeta.customGrading,
    }
  );
  const metaName =
    typeof sanitizedMeta.name === "string" ? sanitizedMeta.name.trim() : "";
  const safeName = sanitizeTextInput(
    metaName || params.displayName || "",
    120
  );

  const friendProfile = fn.buildFriendProfilePayload({
    uid: params.uid,
    profile: {
      ...params.userMeta,
      ...sanitizedMeta,
      name: safeName || params.displayName || params.userMeta.name,
      minutesStudiedThisWeek: weeklyMins,
      currentStreak: clampInt(params.streakDays, 0, 10000, 0),
    },
    courses: fsCourses,
    studyLogs: fsLogs,
    assignments: fsAssignments,
    presenceStatus: params.hideLiveStatus ? "offline" : "online",
  });

  await fn.syncFriendProfileAndLookup({
    uid: params.uid,
    email: params.email,
    friendProfile,
  });
}

export async function disableSocialDiscoveryInCloud(
  uid: string,
  email: string
): Promise<void> {
  if (!db || !uid) return;
  const cleanUid = normalizeUserId(uid);
  const cleanEmail = String(email || "").trim().toLowerCase();
  const tasks: Promise<unknown>[] = [];
  if (cleanUid) {
    tasks.push(deleteDoc(doc(db, "friendProfiles", cleanUid)).catch(() => {}));
  }
  if (cleanEmail) {
    const emailHash = await hashEmailForLookup(cleanEmail).catch(() => "");
    if (/^[a-f0-9]{64}$/.test(emailHash)) {
      tasks.push(deleteDoc(doc(db, "friendLookups", emailHash)).catch(() => {}));
    }
  }
  await Promise.all(tasks);
}

export async function loadSquadsAndFriends(
  uid: string,
  email: string,
  displayName: string
): Promise<{
  studyGroups: StudyGroup[];
  friends: Friend[];
  friendRequests: FriendRequestItem[];
}> {
  if (!db || !uid) {
    return { studyGroups: [], friends: [], friendRequests: [] };
  }
  const cloudDb = db;

  const [{ squads }, friendships] = await Promise.all([
    fetchUserSquads(uid, email),
    fetchUserFriendships(uid, displayName),
  ]);

  const studyGroups: StudyGroup[] = await Promise.all(
    squads.map(async (sq: any) => {
      const squadId = String(sq.id || "");
      let members: GroupMemberSummary[] = [];
      let recentActivity: GroupActivityItem[] = [];
      let totalMinutes = 0;

      if (cloudDb && squadId) {
        try {
          const [memSnap, actSnap] = await Promise.all([
            getDocs(collection(cloudDb, "squads", squadId, "members")),
            getDocs(
              query(
                collection(cloudDb, "squads", squadId, "activities"),
                orderBy("createdAt", "desc")
              )
            ).catch(() => getDocs(collection(cloudDb, "squads", squadId, "activities"))),
          ]);

          memSnap.forEach((d) => {
            const m = d.data() as any;
            const mins = Number(m.minutesThisWeek) || 0;
            totalMinutes += mins;
            members.push({
              uid: String(m.uid || d.id),
              name: String(m.displayName || "Student"),
              status:
                m.status === "studying" || m.status === "live"
                  ? "studying"
                  : m.status === "online"
                    ? "online"
                    : "offline",
              weeklyHours: mins / 60,
              weeklyMinutes: mins,
              currentActivity: m.liveSubject ? String(m.liveSubject) : undefined,
            });
          });

          const rawActs: GroupActivityItem[] = [];
          actSnap.forEach((d) => {
            const a = d.data() as any;
            if (a.type === "member_removed" || a.type === "member_rejoined") return;
            rawActs.push({
              id: String(a.id || d.id),
              memberName: String(a.displayName || "Squadmate"),
              text: String(a.text || a.title || "Logged study activity"),
              durationMinutes: Number(a.durationMinutes) || 0,
              when: a.createdAt
                ? String(a.createdAt).slice(0, 10)
                : "Recently",
            });
          });
          recentActivity = rawActs.slice(0, 12);
        } catch {
          // Keep empty subcollections cleanly
        }
      }

      return {
        id: squadId,
        code: String(sq.code || ""),
        name: String(sq.name || "Study Group"),
        description: String(sq.description || "Shared study workspace."),
        courseCode: String(sq.code || "SQUAD"),
        weeklyGoalHours: Number(sq.weeklyGoalHours) || 25,
        loggedHoursThisWeek: totalMinutes / 60,
        loggedMinutesThisWeek: totalMinutes,
        joined: true,
        memberIds: Array.isArray(sq.memberUids)
          ? sq.memberUids.map(String)
          : members.map((m) => m.uid),
        members,
        recentActivity,
      };
    })
  );

  const normUid = normalizeUserId(uid);
  const friends: Friend[] = [];
  const friendRequests: FriendRequestItem[] = [];

  await Promise.all(
    (friendships as any[]).map(async (f) => {
      const reqUid = normalizeUserId(f.requesterUid || "");
      const recUid = normalizeUserId(f.recipientUid || "");
      const otherUid = reqUid === normUid ? recUid : reqUid;
      const otherName =
        reqUid === normUid
          ? String(f.recipientName || "Friend")
          : String(f.requesterName || "Friend");

      if (f.status === "pending") {
        friendRequests.push({
          friendshipId: String(f.id),
          requesterUid: reqUid,
          requesterName: String(f.requesterName || "Student"),
          recipientUid: recUid,
          recipientName: String(f.recipientName || "Student"),
          direction: recUid === normUid ? "incoming" : "outgoing",
        });
        return;
      }

      if (f.status === "accepted" && otherUid) {
        const telemetry: any = await fetchFriendProfileTelemetry(otherUid, {
          uid: otherUid,
          name: otherName,
        }).catch(() => ({}));

        const mins = Number(telemetry?.minutesThisWeek) || 0;
        const coursesList = Array.isArray(telemetry?.courses)
          ? telemetry.courses.slice(0, 3).map((c: any) => String(c.code || c.title || ""))
          : [];

        friends.push({
          id: otherUid,
          friendshipId: String(f.id),
          name: String(telemetry?.displayName || telemetry?.name || otherName),
          handle: otherUid.slice(0, 8),
          major: String(telemetry?.degreeName || telemetry?.institution || "Student"),
          status:
            telemetry?.status === "studying" || telemetry?.status === "live"
              ? "studying"
              : telemetry?.status === "online"
                ? "online"
                : "offline",
          weeklyHours: mins / 60,
          weeklyMinutes: mins,
          mutualCourses: coursesList.filter(Boolean),
        });
      }
    })
  );

  return { studyGroups, friends, friendRequests };
}

function generateInviteCode(prefix = "UNI"): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  if (typeof crypto === "undefined" || typeof crypto.getRandomValues !== "function") {
    throw new Error("Cryptographically secure random generator is unavailable.");
  }
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `${prefix.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 4) || "UNI"}-${suffix}`;
}

export async function syncLivePresenceToCloud(params: {
  uid: string;
  displayName?: string;
  squadIds?: readonly string[];
  hideLiveStatus: boolean;
  isStudying: boolean;
  liveSubject?: string;
  startedAt?: string;
}): Promise<void> {
  if (!db || !params.uid) return;
  const cleanUid = normalizeUserId(params.uid);
  if (!cleanUid) return;

  const hide = Boolean(params.hideLiveStatus);
  const studying = !hide && Boolean(params.isStudying);
  const nextFriendStatus: "offline" | "studying" | "online" = hide
    ? "offline"
    : studying
      ? "studying"
      : "online";
  const nowIso = new Date().toISOString();
  const cleanDisplayName = sanitizeTextInput(params.displayName || "", 120);
  const cleanSubject =
    sanitizeTextInput(params.liveSubject || "General Study", 120) ||
    "General Study";

  const friendPatch = stripUndefinedDeep({
    uid: cleanUid,
    status: nextFriendStatus,
    updatedAt: nowIso,
    ...(cleanDisplayName
      ? {
          name: cleanDisplayName.slice(0, 100),
          displayName: cleanDisplayName.slice(0, 100),
        }
      : {}),
  });

  const uniqueSquadIds = Array.from(
    new Set(
      (Array.isArray(params.squadIds) ? params.squadIds : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    )
  );

  await Promise.all([
    setDoc(doc(db, "friendProfiles", cleanUid), friendPatch, {
      merge: true,
    }).catch(() => {}),
    ...uniqueSquadIds.map((squadId) =>
      studying
        ? setMemberLiveStatus(squadId, {
            uid: cleanUid,
            displayName: cleanDisplayName || "Student",
            subject: cleanSubject,
            startedAt: params.startedAt || nowIso,
          })
        : clearMemberLiveStatus(
            squadId,
            cleanUid,
            hide ? "offline" : "online"
          )
    ),
  ]);
}

export async function createCloudStudyGroup(params: {
  uid: string;
  email: string;
  displayName: string;
  name: string;
  courseCode: string;
  description: string;
  weeklyGoalHours: number;
  hideLiveStatus?: boolean;
}): Promise<string | null> {
  if (!db || !params.uid) return null;
  const squadId = `sq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const inviteCode = generateInviteCode(params.courseCode);
  const nowIso = new Date().toISOString();

  const newSquad = stripUndefinedDeep({
    id: squadId,
    name: sanitizeTextInput(params.name, 100),
    code: inviteCode,
    description: sanitizeTextInput(params.description, 500),
    weeklyGoalHours: Math.min(1000, Math.max(1, params.weeklyGoalHours)),
    createdAt: nowIso,
    createdBy: params.uid,
    creatorName: sanitizeTextInput(params.displayName || "Student", 120),
    memberCount: 1,
    memberUids: [params.uid],
    updatedAt: nowIso,
  });

  await setDoc(doc(db, "squads", squadId), newSquad);
  await fn.createSquadInvite({ code: inviteCode, squadId, createdBy: params.uid });
  await saveSquadMemberToCloud(squadId, {
    uid: params.uid,
    displayName: params.displayName || "Student",
    status: params.hideLiveStatus ? "offline" : "online",
    joinedAt: nowIso,
    updatedAt: nowIso,
    minutesThisWeek: 0,
    tasksThisWeek: 0,
    currentStreak: 0,
  });
  await syncSquadToUserDoc(params.email, params.uid, squadId, true);
  return squadId;
}

export async function joinCloudStudyGroupByCode(params: {
  uid: string;
  email: string;
  displayName: string;
  code: string;
  weeklyMinutes: number;
  streak: number;
  hideLiveStatus?: boolean;
}): Promise<{ ok: boolean; error?: string; squadId?: string }> {
  const cleanCode = params.code.trim().toUpperCase();
  if (!cleanCode) return { ok: false, error: "Enter an invite code." };
  const squad = await fn.resolveSquadByInviteCode(cleanCode);
  if (!squad || !squad.id) {
    return { ok: false, error: "No study group found for that invite code." };
  }
  const nowIso = new Date().toISOString();
  await fn.joinSquadInCloud({
    squadId: String(squad.id),
    uid: params.uid,
    inviteCode: cleanCode,
    member: {
      uid: params.uid,
      displayName: params.displayName || "Student",
      status: params.hideLiveStatus ? "offline" : "online",
      joinedAt: nowIso,
      updatedAt: nowIso,
      minutesThisWeek: params.weeklyMinutes,
      currentStreak: params.streak,
    },
  });
  await syncSquadToUserDoc(params.email, params.uid, String(squad.id), true);
  return { ok: true, squadId: String(squad.id) };
}

export async function leaveCloudStudyGroup(params: {
  uid: string;
  email: string;
  squadId: string;
  nextActiveSquadId?: string | null;
}) {
  await fn.leaveSquadCleanly(
    params.email,
    params.uid,
    params.squadId,
    params.nextActiveSquadId ?? null
  );
}

export async function postCloudGroupCheckIn(params: {
  squadId: string;
  uid: string;
  displayName: string;
  text: string;
  durationMinutes: number;
}) {
  await fn.addSquadFeedNote(params.squadId, {
    id: `act-${Date.now()}`,
    uid: params.uid,
    displayName: params.displayName || "Student",
    type: "checkin",
    text: `${sanitizeTextInput(params.text, 380)} (${params.durationMinutes}m)`,
    createdAt: new Date().toISOString(),
  });
}

export const sendCloudFriendRequest = fn.sendFriendRequest;
export const acceptCloudFriendRequest = fn.acceptFriendRequest;
export const removeCloudFriendship = fn.declineOrRemoveFriendship;

export interface PrivateCalendarSecrets {
  moodleToken?: string;
  googleRefreshTokenEnc?: string;
}

export interface PrivateCalendarSecretsPatch {
  moodleToken?: string | null;
  googleRefreshTokenEnc?: string | null;
}

export async function readPrivateCalendarSecrets(
  uid: string
): Promise<PrivateCalendarSecrets> {
  if (!db || !uid) return {};
  try {
    const snap = await getDoc(doc(db, "users", uid, "private", "calendarSecrets"));
    if (!snap.exists()) return {};
    const data = snap.data() as Record<string, unknown>;
    return {
      ...(typeof data.moodleToken === "string" && data.moodleToken.trim()
        ? { moodleToken: data.moodleToken.trim() }
        : {}),
      ...(typeof data.googleRefreshTokenEnc === "string" &&
      data.googleRefreshTokenEnc.trim()
        ? { googleRefreshTokenEnc: data.googleRefreshTokenEnc.trim() }
        : {}),
    };
  } catch {
    return {};
  }
}

export async function writePrivateCalendarSecrets(
  uid: string,
  secrets: PrivateCalendarSecretsPatch
): Promise<void> {
  if (!db || !uid) return;
  const payload: Record<string, unknown> = {};
  let hasFieldMutation = false;

  if ("moodleToken" in secrets) {
    hasFieldMutation = true;
    const cleanToken =
      typeof secrets.moodleToken === "string" ? secrets.moodleToken.trim() : "";
    payload.moodleToken = cleanToken ? cleanToken.slice(0, 512) : deleteField();
  }

  if ("googleRefreshTokenEnc" in secrets) {
    hasFieldMutation = true;
    const cleanEnc =
      typeof secrets.googleRefreshTokenEnc === "string"
        ? secrets.googleRefreshTokenEnc.trim()
        : "";
    payload.googleRefreshTokenEnc = cleanEnc
      ? cleanEnc.slice(0, 2048)
      : deleteField();
  }

  if (!hasFieldMutation) return;
  payload.updatedAt = Date.now();
  await setDoc(doc(db, "users", uid, "private", "calendarSecrets"), payload, {
    merge: true,
  });
}

export async function deletePrivateCalendarSecrets(uid: string): Promise<void> {
  if (!db || !uid) return;
  await deleteDoc(doc(db, "users", uid, "private", "calendarSecrets")).catch(
    () => {}
  );
}

export interface SanitizedFeedEventRecord {
  uid: string;
  kind: "class" | "exam" | "session";
  title: string;
  date: string;
  startTime?: string;
  endTime?: string;
  byDay?: string;
  location?: string;
  untilDate?: string;
}

export async function publishCalendarFeedSnapshot(params: {
  ownerUid: string;
  token: string;
  timezone: string;
  events: SanitizedFeedEventRecord[];
}): Promise<void> {
  if (!db || !params.ownerUid || !/^[a-f0-9]{48,128}$/i.test(params.token)) {
    return;
  }
  const cleanEvents = params.events.slice(0, 500).map((ev) =>
    stripUndefinedDeep({
      uid: sanitizeTextInput(ev.uid, 120),
      kind: ev.kind,
      title: sanitizeTextInput(ev.title, 180),
      date: ev.date,
      ...(ev.startTime ? { startTime: ev.startTime } : {}),
      ...(ev.endTime ? { endTime: ev.endTime } : {}),
      ...(ev.byDay ? { byDay: ev.byDay } : {}),
      ...(ev.location ? { location: sanitizeTextInput(ev.location, 120) } : {}),
      ...(ev.untilDate ? { untilDate: ev.untilDate } : {}),
    })
  );
  await setDoc(doc(db, "calendarFeeds", params.token.toLowerCase()), {
    ownerUid: params.ownerUid,
    updatedAt: Date.now(),
    timezone: sanitizeTextInput(params.timezone || "UTC", 64) || "UTC",
    events: cleanEvents,
  });
}

export async function deleteCalendarFeedSnapshot(token: string): Promise<void> {
  if (!db || !/^[a-f0-9]{48,128}$/i.test(token)) return;
  await deleteDoc(doc(db, "calendarFeeds", token.toLowerCase())).catch(() => {});
}
