import { isSplitEsoneroExam } from "./examEsoneri.js";

const WEEKDAY_KEY_BY_UTCDAY = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function parseIsoUtc(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return null;
  }
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatIsoUtc(dt) {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addMinutesToHHMM(hhmm, minutes) {
  if (typeof hhmm !== "string" || !/^\d{2}:\d{2}$/.test(hhmm)) return undefined;
  const [hh, mm] = hhmm.split(":").map(Number);
  const total = (hh * 60 + mm + Math.max(1, Math.round(minutes || 0))) % (24 * 60);
  const nh = String(Math.floor(total / 60)).padStart(2, "0");
  const nm = String(total % 60).padStart(2, "0");
  return `${nh}:${nm}`;
}

function formatInstructorLabel(instructor) {
  if (typeof instructor !== "string") return undefined;
  const trimmed = instructor.trim();
  if (!trimmed) return undefined;
  return /^(?:prof\.?|dr\.?)\s/i.test(trimmed) ? trimmed : `Prof. ${trimmed}`;
}

/**
 * Expands active courses with weekly scheduleSlots (and syncToCalendar !== false)
 * into dated UnifiedCalendarEvent items within [rangeStartIso, rangeEndIso].
 */
export function expandCourseScheduleEvents(courses, rangeStartIso, rangeEndIso) {
  const startDt = parseIsoUtc(rangeStartIso);
  const endDt = parseIsoUtc(rangeEndIso);
  if (!startDt || !endDt || endDt < startDt || !Array.isArray(courses)) {
    return [];
  }

  const out = [];
  const activeWithSlots = courses.filter(
    (c) =>
      c &&
      c.status === "active" &&
      c.syncToCalendar !== false &&
      Array.isArray(c.scheduleSlots) &&
      c.scheduleSlots.length > 0
  );

  for (let cursor = new Date(startDt); cursor <= endDt; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const iso = formatIsoUtc(cursor);
    const weekday = WEEKDAY_KEY_BY_UTCDAY[cursor.getUTCDay()];

    for (const course of activeWithSlots) {
      if (course.termStartDate && iso < course.termStartDate) continue;
      if (course.termEndDate && iso > course.termEndDate) continue;

      for (const slot of course.scheduleSlots) {
        if (!slot || slot.day !== weekday) continue;
        out.push({
          id: `class-${course.id}-${iso}-${slot.startTime}`,
          source: "class",
          title: course.code ? `${course.code} · ${course.name}` : course.name,
          date: iso,
          startTime: slot.startTime,
          endTime: slot.endTime,
          courseId: course.id,
          courseCode: course.code,
          colorHue: course.colorHue ?? 258,
          location: formatInstructorLabel(course.instructor),
          url: course.url || undefined,
          providerLabel: "Class",
        });
      }
    }
  }

  return out;
}

/**
 * Maps exams (including split esonero parts) where syncToCalendar !== false.
 */
export function buildExamCalendarEvents(exams, courses, rangeStartIso, rangeEndIso) {
  if (!Array.isArray(exams)) return [];
  const courseById = new Map(
    (Array.isArray(courses) ? courses : []).map((c) => [c.id, c])
  );
  const out = [];

  for (const exam of exams) {
    if (!exam || exam.syncToCalendar === false) continue;
    const course = courseById.get(exam.courseId);
    const prefix = course?.code ? `${course.code} · ` : "";

    if (isSplitEsoneroExam(exam) && Array.isArray(exam.examParts)) {
      exam.examParts.forEach((part, idx) => {
        if (!part || !parseIsoUtc(part.date)) return;
        if (rangeStartIso && part.date < rangeStartIso) return;
        if (rangeEndIso && part.date > rangeEndIso) return;
        out.push({
          id: `exam-${exam.id}-part-${idx}`,
          source: "exam",
          title: `${prefix}${exam.title} (${part.label || `Part ${idx + 1}`})`,
          date: part.date,
          startTime: part.time || exam.time || "09:00",
          endTime: addMinutesToHHMM(part.time || exam.time || "09:00", 120),
          courseId: exam.courseId,
          courseCode: course?.code,
          colorHue: course?.colorHue ?? 25,
          location: part.room || exam.room || undefined,
          providerLabel: part.completed ? "Exam (Done)" : "Exam",
        });
      });
      continue;
    }

    if (!parseIsoUtc(exam.date)) continue;
    if (rangeStartIso && exam.date < rangeStartIso) continue;
    if (rangeEndIso && exam.date > rangeEndIso) continue;
    out.push({
      id: `exam-${exam.id}`,
      source: "exam",
      title: `${prefix}${exam.title}`,
      date: exam.date,
      startTime: exam.time || "09:00",
      endTime: addMinutesToHHMM(exam.time || "09:00", 120),
      courseId: exam.courseId,
      courseCode: course?.code,
      colorHue: course?.colorHue ?? 25,
      location: exam.room || undefined,
      providerLabel: exam.completed ? "Exam (Done)" : "Exam",
    });
  }

  return out;
}

/**
 * Maps study sessions into calendar events. By default skips syncToCalendar === false
 * (for external calendar exports); pass includeAllSessions: true for dashboard visibility.
 */
export function buildSessionCalendarEvents(
  sessions,
  courses,
  rangeStartIso,
  rangeEndIso,
  options = {}
) {
  if (!Array.isArray(sessions)) return [];
  const includeAllSessions = Boolean(options?.includeAllSessions);
  const courseById = new Map(
    (Array.isArray(courses) ? courses : []).map((c) => [c.id, c])
  );
  const out = [];

  for (const session of sessions) {
    if (!session) continue;
    if (!includeAllSessions && session.syncToCalendar === false) continue;
    if (!parseIsoUtc(session.date)) continue;
    if (rangeStartIso && session.date < rangeStartIso) continue;
    if (rangeEndIso && session.date > rangeEndIso) continue;

    const course = courseById.get(session.courseId);
    const startTime = session.startTime || "14:00";
    out.push({
      id: `session-${session.id}`,
      sessionId: session.id,
      source: "session",
      title: course?.code
        ? `${course.code}: ${session.topic}`
        : session.topic || "Study session",
      date: session.date,
      startTime,
      endTime: addMinutesToHHMM(startTime, session.durationMinutes || 45),
      durationMinutes: session.durationMinutes,
      description: session.notes || undefined,
      courseId: session.courseId,
      courseCode: course?.code,
      colorHue: course?.colorHue ?? 153,
      providerLabel: "Study",
    });
  }

  return out;
}

const SOURCE_PRIORITY = {
  exam: 60,
  class: 50,
  session: 45,
  moodle: 30,
  google: 20,
  apple: 10,
};

function normalizeEventTitle(title) {
  return String(title || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[·–—\-:/|_,.()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCoreEventTitle(title, courseCode) {
  let s = String(title || "").trim();
  s = s.replace(/^\s*(?:\[[^\]]{1,32}\]\s*)+/, "");
  if (typeof courseCode === "string" && courseCode.trim()) {
    const esc = courseCode.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(`^${esc}\\s*[·:\\-–—]+\\s*`, "i"), "");
  }
  s = s.replace(
    /^[A-Za-z]{2,8}(?:[-/\s]?\d{1,4}(?:\/[A-Za-z0-9]{1,4})?)?\s*[·:\-–—]\s*/,
    ""
  );
  return normalizeEventTitle(s);
}

function isNativeDistinctPair(a, b) {
  if (a.source === "session" && b.source === "session") {
    return (a.sessionId || a.id) !== (b.sessionId || b.id);
  }
  if ((a.source === "class" || a.source === "exam") && a.source === b.source) {
    return a.id !== b.id;
  }
  return false;
}

function matchesMoodleIdVsIcalUid(moodleEv, otherEv) {
  if (moodleEv?.source !== "moodle") return false;
  const extId = String(moodleEv.externalId || "").trim();
  if (!/^\d+$/.test(extId)) return false;
  const uid = typeof otherEv?.iCalUid === "string" ? otherEv.iCalUid.trim() : "";
  if (!uid) return false;
  const atIdx = uid.indexOf("@");
  const localPart = atIdx > 0 ? uid.slice(0, atIdx).trim() : uid;
  return localPart === extId;
}

function areEventsDuplicate(a, b) {
  if (!a || !b || !a.date || a.date !== b.date) return false;
  if (a.id && b.id && a.id === b.id) return true;
  if (isNativeDistinctPair(a, b)) return false;

  const uidA = typeof a.iCalUid === "string" ? a.iCalUid.trim().toLowerCase() : "";
  const uidB = typeof b.iCalUid === "string" ? b.iCalUid.trim().toLowerCase() : "";
  if (uidA && uidB && uidA === uidB) return true;

  const sameSlot =
    Boolean(a.allDay) === Boolean(b.allDay) &&
    (Boolean(a.allDay) || (a.startTime || "") === (b.startTime || ""));
  if (!sameSlot) return false;

  if (matchesMoodleIdVsIcalUid(a, b) || matchesMoodleIdVsIcalUid(b, a)) {
    return true;
  }

  const normA = normalizeEventTitle(a.title);
  const normB = normalizeEventTitle(b.title);
  if (normA && normA === normB) return true;

  const coreA = normalizeCoreEventTitle(a.title, a.courseCode);
  const coreB = normalizeCoreEventTitle(b.title, b.courseCode);
  return coreA.length >= 3 && coreA === coreB;
}

function metadataCompletenessScore(ev) {
  let score = 0;
  if (ev.endTime) score += 1;
  if (ev.location) score += 1;
  if (ev.url) score += 1;
  if (ev.description) score += 1;
  return score;
}

function mergeDuplicatePair(existingWinner, candidate) {
  const existingPrio = SOURCE_PRIORITY[existingWinner.source] ?? 0;
  const candPrio = SOURCE_PRIORITY[candidate.source] ?? 0;
  const candidateWins =
    candPrio > existingPrio ||
    (candPrio === existingPrio &&
      metadataCompletenessScore(candidate) > metadataCompletenessScore(existingWinner));

  const primary = candidateWins ? candidate : existingWinner;
  const secondary = candidateWins ? existingWinner : candidate;

  return {
    ...primary,
    ...(!primary.endTime && secondary.endTime ? { endTime: secondary.endTime } : {}),
    ...(!primary.location && secondary.location ? { location: secondary.location } : {}),
    ...(!primary.url && secondary.url ? { url: secondary.url } : {}),
    ...(!primary.description && secondary.description
      ? { description: secondary.description }
      : {}),
    ...(!primary.iCalUid && secondary.iCalUid ? { iCalUid: secondary.iCalUid } : {}),
  };
}

/**
 * Deduplicates matching events across sources (e.g. Moodle + Google Calendar + UniSphere),
 * keeping the highest-priority event and enriching any missing optional metadata.
 */
export function deduplicateCalendarEvents(events) {
  if (!Array.isArray(events) || events.length === 0) return [];
  const bucketsByDate = new Map();
  const out = [];

  for (const ev of events) {
    if (!ev || !ev.date) continue;
    let bucket = bucketsByDate.get(ev.date);
    if (!bucket) {
      bucket = [];
      bucketsByDate.set(ev.date, bucket);
    }

    const matchIdx = bucket.findIndex((existing) => areEventsDuplicate(existing, ev));
    if (matchIdx === -1) {
      const copy = { ...ev };
      bucket.push(copy);
      out.push(copy);
    } else {
      const merged = mergeDuplicatePair(bucket[matchIdx], ev);
      const outIdx = out.indexOf(bucket[matchIdx]);
      bucket[matchIdx] = merged;
      if (outIdx !== -1) {
        out[outIdx] = merged;
      }
    }
  }

  return out;
}

export function sortCalendarEvents(events) {
  return [...events].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    if (Boolean(a.allDay) !== Boolean(b.allDay)) {
      return a.allDay ? -1 : 1;
    }
    const timeCmp = (a.startTime || "99:99").localeCompare(b.startTime || "99:99");
    if (timeCmp !== 0) return timeCmp;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Builds unified, filtered, chronologically sorted events and groups them by YYYY-MM-DD.
 */
export function buildUnifiedCalendarEvents({
  courses = [],
  exams = [],
  sessions = [],
  externalEvents = [],
  rangeStartIso,
  rangeEndIso,
  enabledSources,
  includeAllSessions = false,
}) {
  const allow = (src) => !enabledSources || enabledSources.has(src);
  const merged = [];

  if (allow("class")) {
    merged.push(...expandCourseScheduleEvents(courses, rangeStartIso, rangeEndIso));
  }
  if (allow("exam")) {
    merged.push(...buildExamCalendarEvents(exams, courses, rangeStartIso, rangeEndIso));
  }
  if (allow("session")) {
    merged.push(
      ...buildSessionCalendarEvents(sessions, courses, rangeStartIso, rangeEndIso, {
        includeAllSessions,
      })
    );
  }

  for (const ext of Array.isArray(externalEvents) ? externalEvents : []) {
    if (!ext || !parseIsoUtc(ext.date)) continue;
    if (rangeStartIso && ext.date < rangeStartIso) continue;
    if (rangeEndIso && ext.date > rangeEndIso) continue;
    if (!allow(ext.source)) continue;
    merged.push(ext);
  }

  const deduped = deduplicateCalendarEvents(merged);
  const sorted = sortCalendarEvents(deduped);
  const byDate = new Map();
  for (const ev of sorted) {
    const list = byDate.get(ev.date) || [];
    list.push(ev);
    byDate.set(ev.date, list);
  }

  return { events: sorted, byDate };
}
