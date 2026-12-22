import {
  sanitizeCsvCell,
  sanitizeResourceUrl,
  sanitizeTextInput,
} from "./sanitize.js";
import {
  COUNTRY_PRESET_MAP,
  DEFAULT_COUNTRY_CODE,
  sanitizeCustomGrading,
} from "./gradingSystems.js";
import { sanitizePreferences } from "./settingsPreferences.js";
import { isSplitEsoneroExam } from "./examEsoneri.js";
import {
  formatScheduleSlots,
  sanitizeScheduleSlots,
} from "./courseMetadata.js";

export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const COURSE_HUES = [258, 155, 45, 205, 30, 330];
const VALID_COURSE_STATUSES = new Set(["active", "completed", "archived"]);
const VALID_EXAM_PREP_STATUSES = new Set(["not_started", "reviewing", "ready"]);
const VALID_SCHOOL_LINK_CATEGORIES = new Set([
  "Portal",
  "Courses",
  "Mail",
  "Library",
  "Schedule",
]);
const SENSITIVE_PROFILE_KEYS = new Set([
  "passwordHash",
  "authUid",
  "uid",
  "calendarIntegrations",
  "moodleToken",
  "appleFeedToken",
  "__proto__",
  "constructor",
  "prototype",
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidIsoDate(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function isValidTimeHHMM(value) {
  return (
    typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim())
  );
}

function clampInt(value, min, max, fallback) {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || value.trim() === "")
  ) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function clampFloat(value, min, max, fallback) {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || value.trim() === "")
  ) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(max, Math.max(min, num)) * 100) / 100;
}

function parseFiniteGradeUnclamped(rawVal) {
  if (rawVal === undefined || rawVal === null || typeof rawVal === "boolean") {
    return null;
  }
  if (typeof rawVal === "number") {
    return Number.isFinite(rawVal) ? Math.round(rawVal * 100) / 100 : null;
  }
  if (typeof rawVal !== "string") {
    return null;
  }
  const trimmed = rawVal.trim().replace(",", ".");
  if (!trimmed || !/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

function sanitizeBackupProfileForExport(profile) {
  if (!isPlainObject(profile)) return {};
  const out = {};
  for (const [key, val] of Object.entries(profile)) {
    if (SENSITIVE_PROFILE_KEYS.has(key) || val === undefined) continue;
    out[key] = val;
  }
  return out;
}

/**
 * Builds a versioned JSON backup payload for the user's academic workspace.
 */
export function buildJsonBackupPayload({
  profile,
  preferences,
  courses,
  sessions,
  exams,
  schoolLinks,
  exportedAt,
} = {}) {
  const safeExportedAt =
    typeof exportedAt === "string" && exportedAt.trim()
      ? exportedAt.trim()
      : new Date().toISOString();

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: safeExportedAt,
    profile: sanitizeBackupProfileForExport(profile),
    preferences: sanitizePreferences(preferences),
    courses: Array.isArray(courses) ? courses.map((c) => ({ ...c })) : [],
    sessions: Array.isArray(sessions) ? sessions.map((s) => ({ ...s })) : [],
    exams: Array.isArray(exams) ? exams.map((e) => ({ ...e })) : [],
    schoolLinks: Array.isArray(schoolLinks)
      ? schoolLinks.map((l) => ({ ...l }))
      : [],
  };
}

/**
 * Exports study sessions as RFC 4180 CSV with formula-injection neutralization.
 */
export function buildStudyLogsCsv(sessions, courses) {
  const header =
    "Date,Start Time,Duration (min),Course Code,Course Name,Topic,Notes";
  const courseList = Array.isArray(courses) ? courses : [];
  const courseById = new Map(courseList.map((c) => [c?.id, c]));
  const sessionList = Array.isArray(sessions) ? sessions : [];

  const rows = sessionList.map((session) => {
    const course = courseById.get(session?.courseId);
    const cells = [
      session?.date ?? "",
      session?.startTime ?? "",
      Number.isFinite(Number(session?.durationMinutes))
        ? String(Math.round(Number(session.durationMinutes)))
        : "0",
      course?.code ?? "",
      course?.name ?? "",
      session?.topic ?? "",
      session?.notes ?? "",
    ];
    return cells.map((cell) => sanitizeCsvCell(cell)).join(",");
  });

  return [header, ...rows].join("\r\n") + "\r\n";
}

export function escapeIcsText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function foldIcsLine(line) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).byteLength <= 75) {
    return line;
  }
  const segments = [];
  let current = "";
  let currentBytes = 0;
  let maxBytes = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).byteLength;
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      segments.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      maxBytes = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    segments.push(current);
  }
  return segments.join("\r\n");
}

function formatUtcTimestamp(date) {
  const d =
    date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}` +
    `${pad(d.getUTCMonth() + 1)}` +
    `${pad(d.getUTCDate())}T` +
    `${pad(d.getUTCHours())}` +
    `${pad(d.getUTCMinutes())}` +
    `${pad(d.getUTCSeconds())}Z`
  );
}

function formatIcsDateAndTimeLines(isoDate, rawTime) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const pad = (n) => String(n).padStart(2, "0");

  if (isValidTimeHHMM(rawTime)) {
    const [hh, mm] = rawTime.trim().split(":").map(Number);
    const startStr = `${y}${pad(m)}${pad(d)}T${pad(hh)}${pad(mm)}00`;
    const endUtc = new Date(Date.UTC(y, m - 1, d, hh + 2, mm, 0));
    const endStr =
      `${endUtc.getUTCFullYear()}${pad(endUtc.getUTCMonth() + 1)}${pad(endUtc.getUTCDate())}` +
      `T${pad(endUtc.getUTCHours())}${pad(endUtc.getUTCMinutes())}00`;
    return [`DTSTART:${startStr}`, `DTEND:${endStr}`];
  }

  const startDateStr = `${y}${pad(m)}${pad(d)}`;
  const nextUtc = new Date(Date.UTC(y, m - 1, d + 1));
  const endDateStr = `${nextUtc.getUTCFullYear()}${pad(nextUtc.getUTCMonth() + 1)}${pad(nextUtc.getUTCDate())}`;
  return [
    `DTSTART;VALUE=DATE:${startDateStr}`,
    `DTEND;VALUE=DATE:${endDateStr}`,
  ];
}

function buildIcsEventLines({
  uid,
  dtstamp,
  date,
  time,
  summary,
  room,
  description,
}) {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtstamp}`,
    ...formatIcsDateAndTimeLines(date, time),
    `SUMMARY:${escapeIcsText(summary)}`,
  ];
  const cleanRoom = String(room ?? "").trim();
  if (cleanRoom) {
    lines.push(`LOCATION:${escapeIcsText(cleanRoom)}`);
  }
  if (description) {
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  }
  lines.push("END:VEVENT");
  return lines.map(foldIcsLine);
}

/**
 * Exports upcoming incomplete exams (including dated split-exam parts) as RFC 5545 .ics.
 */
export function buildExamsIcs(exams, courses, nowDate) {
  const courseList = Array.isArray(courses) ? courses : [];
  const courseById = new Map(courseList.map((c) => [c?.id, c]));
  const examList = Array.isArray(exams) ? exams : [];
  const dtstamp = formatUtcTimestamp(nowDate);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UniSphere//Academic Workspace//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];

  for (let i = 0; i < examList.length; i++) {
    const exam = examList[i];
    if (!exam || exam.completed) continue;

    const course = courseById.get(exam.courseId);
    const coursePrefix = course?.code
      ? `${course.code}: `
      : course?.name
        ? `${course.name}: `
        : "";
    const courseLabel = course
      ? course.code
        ? `${course.code} — ${course.name || course.code}`
        : course.name || "General"
      : "General";
    const prepLabel = String(exam.prepStatus || "not_started").replace(/_/g, " ");
    const safeExamId =
      String(exam.id || `exam-${i}`).replace(/[^a-zA-Z0-9._-]/g, "-") ||
      `exam-${i}`;
    const baseTitle = String(exam.title || "Exam").trim() || "Exam";

    if (isSplitEsoneroExam(exam)) {
      const parts = exam.examParts;
      for (let pIdx = 0; pIdx < parts.length; pIdx++) {
        const part = parts[pIdx];
        if (!part || part.completed || !isValidIsoDate(part.date)) continue;
        const partLabel =
          String(part.label || `Part ${pIdx + 1}`).trim() || `Part ${pIdx + 1}`;
        const summary = `${coursePrefix}${baseTitle} (${partLabel})`;
        const description = `Course: ${courseLabel}\nPart: ${partLabel}\nPrep Status: ${prepLabel}`;
        lines.push(
          ...buildIcsEventLines({
            uid: `${safeExamId}-part-${pIdx}@unispherelife.me`,
            dtstamp,
            date: part.date.trim(),
            time: part.time || exam.time || "",
            summary,
            room: part.room || exam.room || "",
            description,
          })
        );
      }
      continue;
    }

    if (!isValidIsoDate(exam.date)) continue;
    const summary = `${coursePrefix}${baseTitle}`;
    const description = `Course: ${courseLabel}\nPrep Status: ${prepLabel}`;
    lines.push(
      ...buildIcsEventLines({
        uid: `${safeExamId}@unispherelife.me`,
        dtstamp,
        date: exam.date.trim(),
        time: exam.time || "",
        summary,
        room: exam.room || "",
        description,
      })
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

function sanitizeImportedCourse(raw, idx) {
  if (!isPlainObject(raw)) return null;
  const name = sanitizeTextInput(raw.name ?? raw.title, 120);
  if (!name) return null;

  const id = sanitizeTextInput(raw.id, 80) || `imported-course-${idx}`;
  const code =
    sanitizeTextInput(raw.code, 20) || name.slice(0, 6).toUpperCase();
  const instructor = sanitizeTextInput(raw.instructor ?? raw.email ?? "", 120);
  const credits = clampInt(raw.credits ?? raw.cfu, 1, 60, 6);
  const year = clampInt(raw.year, 1, 6, 1);
  const semester = Number(raw.semester) === 2 ? 2 : 1;
  const rawStatus =
    raw.status === "planned" ? "archived" : String(raw.status || "active");
  const status = VALID_COURSE_STATUSES.has(rawStatus) ? rawStatus : "active";
  const weeklyTargetHours = clampInt(raw.weeklyTargetHours, 1, 40, 6);
  const url = raw.url ? sanitizeResourceUrl(raw.url) || "" : "";
  const colorHue = clampInt(
    raw.colorHue,
    0,
    360,
    COURSE_HUES[idx % COURSE_HUES.length]
  );
  const scheduleSlots = sanitizeScheduleSlots(raw.scheduleSlots);
  const schedule =
    scheduleSlots.length > 0
      ? formatScheduleSlots(scheduleSlots)
      : sanitizeTextInput(raw.schedule ?? "", 200);

  return {
    id,
    code,
    name,
    instructor,
    credits,
    year,
    semester,
    status,
    weeklyTargetHours,
    url,
    colorHue,
    schedule,
    scheduleSlots,
    ...(typeof raw.syncToCalendar === "boolean"
      ? { syncToCalendar: raw.syncToCalendar }
      : {}),
    ...(isValidIsoDate(raw.termStartDate)
      ? { termStartDate: String(raw.termStartDate).trim() }
      : {}),
    ...(isValidIsoDate(raw.termEndDate)
      ? { termEndDate: String(raw.termEndDate).trim() }
      : {}),
  };
}

function sanitizeImportedSession(raw, idx) {
  if (!isPlainObject(raw)) return null;
  const id = sanitizeTextInput(raw.id, 80) || `imported-session-${idx}`;
  const courseId = sanitizeTextInput(raw.courseId, 80) || "general";
  const date = isValidIsoDate(raw.date)
    ? raw.date.trim()
    : new Date().toISOString().slice(0, 10);
  const startTime = isValidTimeHHMM(raw.startTime)
    ? raw.startTime.trim()
    : "14:00";
  const durationMinutes = clampInt(raw.durationMinutes, 1, 1440, 45);
  const topic = sanitizeTextInput(raw.topic ?? "", 160);
  const notes = sanitizeTextInput(raw.notes ?? "", 1000, true);

  return {
    id,
    courseId,
    date,
    startTime,
    durationMinutes,
    topic,
    notes,
  };
}

function sanitizeImportedExamPart(rawPart, idx) {
  const src = isPlainObject(rawPart) ? rawPart : {};
  const label = sanitizeTextInput(src.label, 40) || `Part ${idx + 1}`;
  const date = isValidIsoDate(src.date) ? src.date.trim() : "";
  const time = isValidTimeHHMM(src.time) ? src.time.trim() : "";
  const room = sanitizeTextInput(src.room ?? "", 80);
  const grade = parseFiniteGradeUnclamped(src.grade);
  const completed = Boolean(src.completed);

  return {
    label,
    date,
    time,
    room,
    grade,
    completed,
  };
}

function sanitizeImportedExam(raw, idx) {
  if (!isPlainObject(raw)) return null;
  const title = sanitizeTextInput(raw.title, 150);
  if (!title) return null;

  const id = sanitizeTextInput(raw.id, 80) || `imported-exam-${idx}`;
  const courseId = sanitizeTextInput(raw.courseId, 80) || "general";
  const date = isValidIsoDate(raw.date ?? raw.dueDate)
    ? String(raw.date ?? raw.dueDate).trim()
    : "";
  const time = isValidTimeHHMM(raw.time) ? raw.time.trim() : "";
  const room = sanitizeTextInput(raw.room ?? "", 80);
  const weightPercent = clampInt(raw.weightPercent, 0, 100, 100);
  const completed = Boolean(raw.completed);
  const rawPrep = String(raw.prepStatus || "");
  const prepStatus = VALID_EXAM_PREP_STATUSES.has(rawPrep)
    ? rawPrep
    : completed
      ? "ready"
      : "not_started";

  const out = {
    id,
    courseId,
    title,
    date,
    time,
    room,
    weightPercent,
    prepStatus,
    completed,
  };

  const grade = parseFiniteGradeUnclamped(raw.grade);
  if (grade !== null || raw.grade === null) {
    out.grade = grade;
  }

  if (Array.isArray(raw.examParts) && raw.examParts.length === 2) {
    out.examParts = [
      sanitizeImportedExamPart(raw.examParts[0], 0),
      sanitizeImportedExamPart(raw.examParts[1], 1),
    ];
  }

  return out;
}

function sanitizeImportedSchoolLink(raw, idx) {
  if (!isPlainObject(raw)) return null;
  const safeUrl = sanitizeResourceUrl(raw.url);
  if (!safeUrl) return null;

  const id = sanitizeTextInput(raw.id, 80) || `imported-link-${idx}`;
  const label = sanitizeTextInput(raw.label ?? raw.title, 120) || "Resource";
  const rawCategory = String(raw.category || "Portal");
  const category = VALID_SCHOOL_LINK_CATEGORIES.has(rawCategory)
    ? rawCategory
    : "Portal";

  return {
    id,
    label,
    url: safeUrl,
    category,
  };
}

function sanitizeImportedProfile(rawProfile) {
  if (!isPlainObject(rawProfile)) return undefined;
  const out = {};

  if (Object.prototype.hasOwnProperty.call(rawProfile, "country")) {
    const upper = String(rawProfile.country ?? "")
      .trim()
      .toUpperCase();
    out.country =
      upper in COUNTRY_PRESET_MAP ? upper : DEFAULT_COUNTRY_CODE;
  }

  if (Object.prototype.hasOwnProperty.call(rawProfile, "customGrading")) {
    if (out.country === "CUSTOM" || (!out.country && rawProfile.customGrading)) {
      out.customGrading = sanitizeCustomGrading(rawProfile.customGrading);
    } else {
      out.customGrading = null;
    }
  } else if (out.country && out.country !== "CUSTOM") {
    out.customGrading = null;
  }

  const stringSpecs = [
    ["institution", 160],
    ["degreeName", 160],
    ["degreeType", 64],
    ["degreeLevel", 64],
    ["studentId", 64],
    ["name", 120],
  ];
  for (const [key, maxLen] of stringSpecs) {
    if (
      Object.prototype.hasOwnProperty.call(rawProfile, key) &&
      typeof rawProfile[key] === "string"
    ) {
      out[key] = sanitizeTextInput(rawProfile[key], maxLen);
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(rawProfile, "totalTargetCFU") &&
    rawProfile.totalTargetCFU !== undefined &&
    rawProfile.totalTargetCFU !== null
  ) {
    const parsed = clampInt(rawProfile.totalTargetCFU, 1, 1000, -1);
    if (parsed !== -1) out.totalTargetCFU = parsed;
  }

  if (
    Object.prototype.hasOwnProperty.call(rawProfile, "thesisPointsExpected") &&
    rawProfile.thesisPointsExpected !== undefined
  ) {
    if (rawProfile.thesisPointsExpected === null) {
      out.thesisPointsExpected = null;
    } else {
      const parsed = clampFloat(rawProfile.thesisPointsExpected, 0, 100, -1);
      if (parsed !== -1) out.thesisPointsExpected = parsed;
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(rawProfile, "weeklyGoalHours") &&
    rawProfile.weeklyGoalHours !== undefined &&
    rawProfile.weeklyGoalHours !== null
  ) {
    const parsed = clampInt(rawProfile.weeklyGoalHours, 1, 168, -1);
    if (parsed !== -1) out.weeklyGoalHours = parsed;
  }

  return out;
}

/**
 * Parses and validates a JSON workspace backup string, enforcing size limits,
 * schema version checks, URL/text sanitization, and unclamped legacy grades.
 */
export function parseAndValidateBackupJson(rawText, byteLength) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { ok: false, error: "Backup file is empty." };
  }

  const effectiveBytes =
    typeof byteLength === "number" && Number.isFinite(byteLength)
      ? byteLength
      : new TextEncoder().encode(rawText).byteLength;
  if (effectiveBytes > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: "Backup file exceeds the maximum allowed size of 5 MB.",
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: "Backup file does not contain valid JSON." };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: "Backup payload must be a JSON object." };
  }

  if (
    Object.prototype.hasOwnProperty.call(parsed, "schemaVersion") &&
    parsed.schemaVersion !== undefined &&
    parsed.schemaVersion !== BACKUP_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: `Unsupported backup schema version (${String(parsed.schemaVersion)}).`,
    };
  }

  const courses = Array.isArray(parsed.courses)
    ? parsed.courses.map((item, idx) => sanitizeImportedCourse(item, idx)).filter(Boolean)
    : [];
  const sessions = Array.isArray(parsed.sessions)
    ? parsed.sessions.map((item, idx) => sanitizeImportedSession(item, idx)).filter(Boolean)
    : [];
  const exams = Array.isArray(parsed.exams)
    ? parsed.exams.map((item, idx) => sanitizeImportedExam(item, idx)).filter(Boolean)
    : [];
  const schoolLinks = Array.isArray(parsed.schoolLinks)
    ? parsed.schoolLinks
        .map((item, idx) => sanitizeImportedSchoolLink(item, idx))
        .filter(Boolean)
    : [];

  const data = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    ...(typeof parsed.exportedAt === "string" && parsed.exportedAt.trim()
      ? { exportedAt: sanitizeTextInput(parsed.exportedAt, 64) }
      : {}),
    courses,
    sessions,
    exams,
    schoolLinks,
  };

  const profile = sanitizeImportedProfile(parsed.profile);
  if (profile !== undefined) {
    data.profile = profile;
  }

  if (isPlainObject(parsed.preferences)) {
    data.preferences = sanitizePreferences(parsed.preferences);
  }

  return { ok: true, data };
}

function mergeCollectionById(currentItems, importedItems) {
  const existing = Array.isArray(currentItems) ? currentItems : [];
  const incoming = Array.isArray(importedItems) ? importedItems : [];
  const seen = new Set();
  const out = [];

  for (const item of existing) {
    if (!item || typeof item !== "object") continue;
    const id = item.id ? String(item.id) : "";
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    out.push(item);
  }

  for (const item of incoming) {
    if (!item || typeof item !== "object") continue;
    const id = item.id ? String(item.id) : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }

  return out;
}

/**
 * Merges imported workspace collections into current state by item ID,
 * preserving existing entries and ignoring profile/preferences.
 */
export function mergeWorkspaceBackup(current, imported) {
  return {
    courses: mergeCollectionById(current?.courses, imported?.courses),
    sessions: mergeCollectionById(current?.sessions, imported?.sessions),
    exams: mergeCollectionById(current?.exams, imported?.exams),
    schoolLinks: mergeCollectionById(current?.schoolLinks, imported?.schoolLinks),
  };
}
