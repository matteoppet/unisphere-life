import { escapeIcsText, foldIcsLine } from "./dataExport.js";
import { isSplitEsoneroExam } from "./examEsoneri.js";
import { sanitizeResourceUrl } from "./sanitize.js";

const ICS_BYDAY_BY_KEY = {
  mon: "MO",
  tue: "TU",
  wed: "WE",
  thu: "TH",
  fri: "FR",
  sat: "SA",
  sun: "SU",
};

const JS_WEEKDAY_FROM_ICS = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

const JS_WEEKDAY_FROM_KEY = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function unfoldIcsLines(icsText) {
  return String(icsText || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

function unescapeIcsText(value) {
  return String(value || "")
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseIcsDateValue(rawValue) {
  const clean = String(rawValue || "").trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(clean);
  if (dateOnly) {
    return {
      isoDate: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`,
      time: undefined,
      allDay: true,
    };
  }
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(clean);
  if (!dateTime) return null;

  const y = Number(dateTime[1]);
  const m = Number(dateTime[2]);
  const d = Number(dateTime[3]);
  const hh = Number(dateTime[4]);
  const mm = Number(dateTime[5]);
  const ss = Number(dateTime[6]);
  const isUtc = Boolean(dateTime[7]);

  if (isUtc) {
    const localDt = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
    const isoDate = `${localDt.getFullYear()}-${String(localDt.getMonth() + 1).padStart(2, "0")}-${String(localDt.getDate()).padStart(2, "0")}`;
    const time = `${String(localDt.getHours()).padStart(2, "0")}:${String(localDt.getMinutes()).padStart(2, "0")}`;
    return { isoDate, time, allDay: false };
  }

  return {
    isoDate: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    time: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
    allDay: false,
  };
}

function parseIsoUtcDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ""))) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcIso(dt) {
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function parseWeeklyRrule(rruleStr) {
  if (!rruleStr) return null;
  const parts = String(rruleStr).split(";");
  const map = {};
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq > 0) {
      map[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).toUpperCase();
    }
  }
  if (map.FREQ !== "WEEKLY") return null;
  const byDays = map.BYDAY
    ? map.BYDAY.split(",")
        .map((code) => JS_WEEKDAY_FROM_ICS[code.slice(-2)])
        .filter((n) => typeof n === "number")
    : [];
  const interval = Math.max(1, Number(map.INTERVAL) || 1);
  let untilIso = null;
  if (map.UNTIL) {
    const parsedUntil = parseIcsDateValue(map.UNTIL);
    if (parsedUntil) untilIso = parsedUntil.isoDate;
  }
  return { byDays, interval, untilIso };
}

/**
 * Parses RFC 5545 .ics text into UnifiedCalendarEvent objects within [rangeStartIso, rangeEndIso].
 */
export function parseIcsText(
  icsText,
  {
    rangeStartIso = "2000-01-01",
    rangeEndIso = "2099-12-31",
    provider = "apple",
    colorHue = 205,
    providerLabel = "Calendar",
  } = {}
) {
  const lines = unfoldIcsLines(icsText);
  const rawEvents = [];
  let current = null;
  let inAlarm = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === "BEGIN:VALARM") {
      inAlarm = true;
      continue;
    }
    if (line === "END:VALARM") {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;

    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current && current.dtstart) {
        rawEvents.push(current);
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const left = line.slice(0, colonIdx);
    const val = line.slice(colonIdx + 1);
    const propName = left.split(";")[0].toUpperCase();

    if (propName === "UID") current.uid = val.trim();
    else if (propName === "SUMMARY") current.summary = unescapeIcsText(val);
    else if (propName === "DTSTART") current.dtstart = parseIcsDateValue(val);
    else if (propName === "DTEND") current.dtend = parseIcsDateValue(val);
    else if (propName === "LOCATION") current.location = unescapeIcsText(val);
    else if (propName === "DESCRIPTION") current.description = unescapeIcsText(val);
    else if (propName === "CATEGORIES") current.categories = unescapeIcsText(val);
    else if (propName === "URL") current.url = sanitizeResourceUrl(val.trim()) || undefined;
    else if (propName === "RRULE") current.rrule = val.trim();
  }

  const startBound = parseIsoUtcDate(rangeStartIso);
  const endBound = parseIsoUtcDate(rangeEndIso);
  const events = [];

  rawEvents.forEach((ev, idx) => {
    const baseId = ev.uid || `ics-${idx}`;
    const summary = ev.summary || "Calendar event";
    const start = ev.dtstart;
    if (!start) return;

    const weekly = parseWeeklyRrule(ev.rrule);
    if (weekly && startBound && endBound) {
      const evStartDt = parseIsoUtcDate(start.isoDate);
      if (!evStartDt) return;
      const targetDays =
        weekly.byDays.length > 0 ? weekly.byDays : [evStartDt.getUTCDay()];
      const effectiveStart = evStartDt > startBound ? evStartDt : startBound;
      const untilDt = weekly.untilIso ? parseIsoUtcDate(weekly.untilIso) : null;
      const effectiveEnd =
        untilDt && untilDt < endBound ? untilDt : endBound;

      for (
        let cur = new Date(effectiveStart);
        cur <= effectiveEnd;
        cur.setUTCDate(cur.getUTCDate() + 1)
      ) {
        if (!targetDays.includes(cur.getUTCDay())) continue;
        const weeksDiff = Math.floor(
          (cur.getTime() - evStartDt.getTime()) / (7 * 86400000)
        );
        if (weeksDiff < 0 || weeksDiff % weekly.interval !== 0) continue;
        const iso = formatUtcIso(cur);
        events.push({
          id: `${provider}-${baseId}-${iso}`,
          externalId: baseId,
          ...(ev.uid ? { iCalUid: ev.uid } : {}),
          source: provider,
          title: summary,
          date: iso,
          startTime: start.time,
          endTime: ev.dtend?.time,
          allDay: start.allDay,
          colorHue,
          location: ev.location || undefined,
          description: ev.description || undefined,
          url: ev.url || undefined,
          providerLabel,
        });
      }
      return;
    }

    if (start.isoDate < rangeStartIso || start.isoDate > rangeEndIso) {
      return;
    }
    events.push({
      id: `${provider}-${baseId}`,
      externalId: baseId,
      ...(ev.uid ? { iCalUid: ev.uid } : {}),
      source: provider,
      title: summary,
      date: start.isoDate,
      startTime: start.time,
      endTime: ev.dtend?.time,
      allDay: start.allDay,
      colorHue,
      location: ev.location || undefined,
      description: ev.description || undefined,
      url: ev.url || undefined,
      providerLabel,
    });
  });

  return events;
}

function formatIcsLocalDateTime(isoDate, hhmm) {
  const [y, m, d] = isoDate.split("-");
  const [hh, mm] = (hhmm || "09:00").split(":");
  return `${y}${m}${d}T${hh.padStart(2, "0")}${mm.padStart(2, "0")}00`;
}

function nextIsoForWeekday(startIso, weekdayKey) {
  const dt = parseIsoUtcDate(startIso) || new Date();
  const targetDay = JS_WEEKDAY_FROM_KEY[weekdayKey] ?? 1;
  const diff = (targetDay - dt.getUTCDay() + 7) % 7;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return formatUtcIso(dt);
}

/**
 * Generates an RFC 5545 VCALENDAR feed from UniSphere courses, exams, and sessions
 * (or sanitized calendarFeeds event records).
 */
export function generateIcsFeed({
  courses = [],
  exams = [],
  sessions = [],
  includeClasses = true,
  includeExams = true,
  includeSessions = false,
  calendarName = "UniSphere",
  nowDate = new Date(),
} = {}) {
  const pad = (n) => String(n).padStart(2, "0");
  const dtstamp =
    `${nowDate.getUTCFullYear()}${pad(nowDate.getUTCMonth() + 1)}${pad(nowDate.getUTCDate())}T` +
    `${pad(nowDate.getUTCHours())}${pad(nowDate.getUTCMinutes())}${pad(nowDate.getUTCSeconds())}Z`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UniSphere//Academic Workspace//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  const todayIso = formatUtcIso(
    new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()))
  );
  const courseById = new Map((courses || []).map((c) => [c.id, c]));

  if (includeClasses) {
    for (const course of courses || []) {
      if (!course || course.status !== "active" || course.syncToCalendar === false) continue;
      for (const slot of course.scheduleSlots || []) {
        const byDay = ICS_BYDAY_BY_KEY[slot.day];
        if (!byDay) continue;
        const anchorDate = nextIsoForWeekday(course.termStartDate || todayIso, slot.day);
        if (course.termEndDate && anchorDate > course.termEndDate) continue;
        const uid = `unisphere-class-${course.id}-${slot.day}@unispherelife.me`;
        const summary = course.code ? `${course.code} · ${course.name}` : course.name;
        const eventLines = [
          "BEGIN:VEVENT",
          `UID:${uid}`,
          `DTSTAMP:${dtstamp}`,
          `DTSTART:${formatIcsLocalDateTime(anchorDate, slot.startTime)}`,
          `DTEND:${formatIcsLocalDateTime(anchorDate, slot.endTime)}`,
          course.termEndDate
            ? `RRULE:FREQ=WEEKLY;BYDAY=${byDay};UNTIL=${course.termEndDate.replace(/-/g, "")}T235959`
            : `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
          `SUMMARY:${escapeIcsText(summary)}`,
          ...(course.instructor ? [`LOCATION:${escapeIcsText(`Prof. ${course.instructor}`)}`] : []),
          ...(course.url ? [`URL:${course.url}`] : []),
          "END:VEVENT",
        ];
        lines.push(...eventLines.map(foldIcsLine));
      }
    }
  }

  if (includeExams) {
    for (const exam of exams || []) {
      if (!exam || exam.syncToCalendar === false) continue;
      const course = courseById.get(exam.courseId);
      const prefix = course?.code ? `${course.code}: ` : "";

      if (isSplitEsoneroExam(exam) && Array.isArray(exam.examParts)) {
        exam.examParts.forEach((part, idx) => {
          if (!part || !parseIsoUtcDate(part.date)) return;
          const startTime = part.time || exam.time || "09:00";
          const [hh, mm] = startTime.split(":").map(Number);
          const endTime = `${pad((hh + 2) % 24)}:${pad(mm)}`;
          const eventLines = [
            "BEGIN:VEVENT",
            `UID:unisphere-exam-${exam.id}-p${idx}@unispherelife.me`,
            `DTSTAMP:${dtstamp}`,
            `DTSTART:${formatIcsLocalDateTime(part.date, startTime)}`,
            `DTEND:${formatIcsLocalDateTime(part.date, endTime)}`,
            `SUMMARY:${escapeIcsText(`${prefix}${exam.title} (${part.label || `Part ${idx + 1}`})`)}`,
            ...(part.room || exam.room
              ? [`LOCATION:${escapeIcsText(part.room || exam.room)}`]
              : []),
            "END:VEVENT",
          ];
          lines.push(...eventLines.map(foldIcsLine));
        });
        continue;
      }

      if (!parseIsoUtcDate(exam.date)) continue;
      const startTime = exam.time || "09:00";
      const [hh, mm] = startTime.split(":").map(Number);
      const endTime = `${pad((hh + 2) % 24)}:${pad(mm)}`;
      const eventLines = [
        "BEGIN:VEVENT",
        `UID:unisphere-exam-${exam.id}@unispherelife.me`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${formatIcsLocalDateTime(exam.date, startTime)}`,
        `DTEND:${formatIcsLocalDateTime(exam.date, endTime)}`,
        `SUMMARY:${escapeIcsText(`${prefix}${exam.title}`)}`,
        ...(exam.room ? [`LOCATION:${escapeIcsText(exam.room)}`] : []),
        "END:VEVENT",
      ];
      lines.push(...eventLines.map(foldIcsLine));
    }
  }

  if (includeSessions) {
    for (const s of sessions || []) {
      if (!s || s.syncToCalendar === false || !parseIsoUtcDate(s.date)) continue;
      const course = courseById.get(s.courseId);
      const startTime = s.startTime || "14:00";
      const [hh, mm] = startTime.split(":").map(Number);
      const totalEnd = (hh * 60 + mm + Math.max(1, s.durationMinutes || 45)) % (24 * 60);
      const endTime = `${pad(Math.floor(totalEnd / 60))}:${pad(totalEnd % 60)}`;
      const summary = course?.code ? `${course.code}: ${s.topic}` : s.topic || "Study session";
      const eventLines = [
        "BEGIN:VEVENT",
        `UID:unisphere-session-${s.id}@unispherelife.me`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${formatIcsLocalDateTime(s.date, startTime)}`,
        `DTEND:${formatIcsLocalDateTime(s.date, endTime)}`,
        `SUMMARY:${escapeIcsText(summary)}`,
        "END:VEVENT",
      ];
      lines.push(...eventLines.map(foldIcsLine));
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/**
 * Generates RFC 5545 .ics directly from a sanitized calendarFeeds/{token} Firestore snapshot.
 */
export function generateIcsFromSanitizedFeedEvents(events = [], nowDate = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const dtstamp =
    `${nowDate.getUTCFullYear()}${pad(nowDate.getUTCMonth() + 1)}${pad(nowDate.getUTCDate())}T` +
    `${pad(nowDate.getUTCHours())}${pad(nowDate.getUTCMinutes())}${pad(nowDate.getUTCSeconds())}Z`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UniSphere//Academic Workspace//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:UniSphere",
  ];

  for (const ev of events || []) {
    if (!ev || !parseIsoUtcDate(ev.date)) continue;
    if (ev.byDay && ev.untilDate && ev.date > ev.untilDate) continue;
    const startTime = ev.startTime || "09:00";
    const endTime = ev.endTime || "10:00";
    const eventLines = [
      "BEGIN:VEVENT",
      `UID:${String(ev.uid || `unisphere-${ev.date}`).replace(/\s+/g, "-")}@unispherelife.me`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${formatIcsLocalDateTime(ev.date, startTime)}`,
      `DTEND:${formatIcsLocalDateTime(ev.date, endTime)}`,
      ...(ev.byDay
        ? [
            ev.untilDate
              ? `RRULE:FREQ=WEEKLY;BYDAY=${ev.byDay};UNTIL=${String(ev.untilDate).replace(/-/g, "")}T235959`
              : `RRULE:FREQ=WEEKLY;BYDAY=${ev.byDay}`,
          ]
        : []),
      `SUMMARY:${escapeIcsText(ev.title || "UniSphere Event")}`,
      ...(ev.location ? [`LOCATION:${escapeIcsText(ev.location)}`] : []),
      "END:VEVENT",
    ];
    lines.push(...eventLines.map(foldIcsLine));
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/**
 * Derives deduplicated Moodle course candidates (with NO weekly schedule) from a Moodle calendar .ics feed.
 */
export function extractCoursesFromMoodleIcs(
  icsText,
  { defaultCredits = 6, existingCourses = [], baseSiteUrl = "" } = {}
) {
  const lines = unfoldIcsLines(icsText);
  const existingNames = new Set(
    (existingCourses || []).map((c) => String(c.name || "").trim().toLowerCase())
  );
  const existingCodes = new Set(
    (existingCourses || []).map((c) => String(c.code || "").trim().toLowerCase())
  );

  const byKey = new Map();
  let current = null;
  let inAlarm = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === "BEGIN:VALARM") {
      inAlarm = true;
      continue;
    }
    if (line === "END:VALARM") {
      inAlarm = false;
      continue;
    }
    if (inAlarm) continue;
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) {
        const rawCat = String(current.categories || "").split(",")[0].trim();
        const name = rawCat || String(current.summary || "").trim();
        if (name && !/^(site|user)$/i.test(name)) {
          const key = name.toLowerCase();
          if (!byKey.has(key)) {
            const codeMatch = /^([A-Z]{2,6}\s*-?\s*\d{2,4})/.exec(name);
            const code = codeMatch
              ? codeMatch[1].replace(/\s+/g, " ").trim().slice(0, 20)
              : name
                  .replace(/[^a-zA-Z0-9 ]/g, " ")
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w.slice(0, 4).toUpperCase())
                  .join(" ")
                  .slice(0, 12) || "MOODLE";
            byKey.set(key, {
              moodleCourseId: null,
              code,
              name: name.slice(0, 120),
              instructor: "Staff",
              year: 1,
              semester: 1,
              credits: defaultCredits,
              url: current.url || baseSiteUrl || "",
              alreadyImported:
                existingNames.has(name.toLowerCase()) ||
                existingCodes.has(code.toLowerCase()),
            });
          }
        }
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const propName = line.slice(0, colonIdx).split(";")[0].toUpperCase();
    const val = line.slice(colonIdx + 1);
    if (propName === "CATEGORIES") current.categories = unescapeIcsText(val);
    else if (propName === "SUMMARY") current.summary = unescapeIcsText(val);
    else if (propName === "URL") current.url = sanitizeResourceUrl(val.trim()) || undefined;
  }

  return Array.from(byKey.values());
}
