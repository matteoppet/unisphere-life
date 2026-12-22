export const MIN_PROGRAM_YEARS = 1;
export const MAX_PROGRAM_YEARS = 6;

export const DEFAULT_PROGRAM_YEARS_BY_COUNTRY = Object.freeze({
  IT: 3,
  US: 4,
  CA: 4,
  ES: 4,
  GB: 3,
  DE: 3,
  FR: 3,
  NL: 3,
  CH: 3,
  AU: 3,
  CUSTOM: 3,
});

export const WEEKDAYS = Object.freeze([
  { key: 'mon', short: 'Mon', label: 'Monday' },
  { key: 'tue', short: 'Tue', label: 'Tuesday' },
  { key: 'wed', short: 'Wed', label: 'Wednesday' },
  { key: 'thu', short: 'Thu', label: 'Thursday' },
  { key: 'fri', short: 'Fri', label: 'Friday' },
  { key: 'sat', short: 'Sat', label: 'Saturday' },
  { key: 'sun', short: 'Sun', label: 'Sunday' },
]);

export const DEFAULT_SLOT_START = '09:00';
export const DEFAULT_SLOT_END = '11:00';

const WEEKDAY_MAP = new Map(WEEKDAYS.map((d) => [d.key, d]));
const WEEKDAY_ORDER = new Map(WEEKDAYS.map((d, idx) => [d.key, idx]));

const DAY_ALIASES = new Map([
  ['mon', 'mon'],
  ['monday', 'mon'],
  ['tue', 'tue'],
  ['tues', 'tue'],
  ['tuesday', 'tue'],
  ['wed', 'wed'],
  ['wednesday', 'wed'],
  ['thu', 'thu'],
  ['thur', 'thu'],
  ['thurs', 'thu'],
  ['thursday', 'thu'],
  ['fri', 'fri'],
  ['friday', 'fri'],
  ['sat', 'sat'],
  ['saturday', 'sat'],
  ['sun', 'sun'],
  ['sunday', 'sun'],
]);

export function getDefaultProgramYears(countryCode) {
  const upper = String(countryCode || '').trim().toUpperCase();
  return DEFAULT_PROGRAM_YEARS_BY_COUNTRY[upper] ?? 3;
}

export function clampProgramYears(value, fallback = 3) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(MAX_PROGRAM_YEARS, Math.max(MIN_PROGRAM_YEARS, Math.round(num)));
}

export function formatProgramLength(years) {
  const n = clampProgramYears(years, 3);
  return n === 1 ? '1 year' : `${n} years`;
}

export function parseProgramLengthYears(userMetaOrValue) {
  let raw = userMetaOrValue;
  if (userMetaOrValue && typeof userMetaOrValue === 'object') {
    raw =
      userMetaOrValue.degreeLevel !== undefined && userMetaOrValue.degreeLevel !== null && String(userMetaOrValue.degreeLevel).trim() !== ''
        ? userMetaOrValue.degreeLevel
        : userMetaOrValue.programYears;
  }

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const rounded = Math.round(raw);
    return rounded >= MIN_PROGRAM_YEARS && rounded <= MAX_PROGRAM_YEARS ? rounded : null;
  }

  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = /\b([1-9]\d*)\b/.exec(trimmed);
  if (!match) return null;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed)) return null;
  return parsed >= MIN_PROGRAM_YEARS && parsed <= MAX_PROGRAM_YEARS ? parsed : null;
}

export function resolveAvailableCourseYears(programLengthYears, currentCourseYear = 1) {
  const parsedCourseYear = Number(currentCourseYear);
  const clampedCourseYear = Number.isFinite(parsedCourseYear)
    ? Math.min(MAX_PROGRAM_YEARS, Math.max(MIN_PROGRAM_YEARS, Math.round(parsedCourseYear)))
    : MIN_PROGRAM_YEARS;

  const parsedLength =
    typeof programLengthYears === 'number' && Number.isFinite(programLengthYears)
      ? Math.round(programLengthYears)
      : null;

  const maxYear =
    parsedLength !== null && parsedLength >= MIN_PROGRAM_YEARS && parsedLength <= MAX_PROGRAM_YEARS
      ? Math.max(parsedLength, clampedCourseYear)
      : MAX_PROGRAM_YEARS;

  return Array.from({ length: maxYear }, (_, idx) => idx + 1);
}

export function formatCourseTerm(year, semester) {
  const numYear = Number(year);
  const y = Number.isFinite(numYear)
    ? Math.min(MAX_PROGRAM_YEARS, Math.max(MIN_PROGRAM_YEARS, Math.round(numYear)))
    : 1;
  const s = Number(semester) === 2 ? 2 : 1;
  return `Year ${y} · Sem ${s}`;
}

export function isValidTimeHHMM(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function timeToMinutes(hhmm) {
  if (!isValidTimeHHMM(hhmm)) return -1;
  const [hStr, mStr] = hhmm.split(':');
  return Number(hStr) * 60 + Number(mStr);
}

function normalizeDayKey(rawDay) {
  if (typeof rawDay !== 'string') return null;
  const key = rawDay.trim().toLowerCase();
  return DAY_ALIASES.get(key) ?? null;
}

export function sanitizeScheduleSlots(rawSlots) {
  if (!Array.isArray(rawSlots)) return [];
  const byDay = new Map();

  for (const raw of rawSlots) {
    if (!raw || typeof raw !== 'object') continue;
    const day = normalizeDayKey(raw.day);
    if (!day) continue;
    const startTime = isValidTimeHHMM(raw.startTime) ? raw.startTime : DEFAULT_SLOT_START;
    const endTime = isValidTimeHHMM(raw.endTime) ? raw.endTime : DEFAULT_SLOT_END;
    byDay.set(day, { day, startTime, endTime });
  }

  return Array.from(byDay.values()).sort(
    (a, b) => (WEEKDAY_ORDER.get(a.day) ?? 99) - (WEEKDAY_ORDER.get(b.day) ?? 99)
  );
}

export function validateScheduleSlots(slots) {
  if (!Array.isArray(slots) || slots.length === 0) {
    return { valid: true, error: '' };
  }

  for (const slot of slots) {
    if (!slot || typeof slot !== 'object') {
      return { valid: false, error: 'Invalid schedule slot.' };
    }
    const dayKey = normalizeDayKey(slot.day);
    const dayLabel = (dayKey && WEEKDAY_MAP.get(dayKey)?.label) || 'selected day';

    if (!isValidTimeHHMM(slot.startTime) || !isValidTimeHHMM(slot.endTime)) {
      return { valid: false, error: `Enter valid start and end times for ${dayLabel}.` };
    }

    if (timeToMinutes(slot.endTime) <= timeToMinutes(slot.startTime)) {
      return { valid: false, error: `End time for ${dayLabel} must be after start time.` };
    }
  }

  return { valid: true, error: '' };
}

export function formatScheduleSlots(slots, fallback = 'Schedule TBA') {
  const clean = sanitizeScheduleSlots(slots);
  if (clean.length === 0) return fallback;
  return clean
    .map((slot) => {
      const short = WEEKDAY_MAP.get(slot.day)?.short ?? slot.day;
      return `${short} ${slot.startTime}–${slot.endTime}`;
    })
    .join(', ');
}

function padHHMM(totalMins) {
  const clamped = Math.min(23 * 60 + 59, Math.max(0, totalMins));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function normalizeTimeToken(rawTime) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(rawTime || '').trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function computeDefaultEndTime(startTime) {
  const startMins = timeToMinutes(startTime);
  if (startMins < 0) return DEFAULT_SLOT_END;
  const delta = startMins >= 22 * 60 ? 60 : 120;
  return padHHMM(startMins + delta);
}

export function parseScheduleStringToSlots(scheduleStr) {
  if (typeof scheduleStr !== 'string') return [];
  const trimmed = scheduleStr.trim();
  if (!trimmed || /^schedule\s+tba$/i.test(trimmed)) return [];

  const tokenRegex =
    /\b(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)\b|(\d{1,2}:\d{2})(?:\s*[–—-]\s*(\d{1,2}:\d{2}))?/gi;

  const collected = [];
  let pendingDays = [];

  let match;
  while ((match = tokenRegex.exec(trimmed)) !== null) {
    if (match[1]) {
      const dayKey = DAY_ALIASES.get(match[1].toLowerCase());
      if (dayKey) {
        pendingDays.push(dayKey);
      }
      continue;
    }

    if (match[2] && pendingDays.length > 0) {
      const start = normalizeTimeToken(match[2]);
      if (!start) {
        pendingDays = [];
        continue;
      }
      const explicitEnd = match[3] ? normalizeTimeToken(match[3]) : null;
      const end =
        explicitEnd && timeToMinutes(explicitEnd) > timeToMinutes(start)
          ? explicitEnd
          : computeDefaultEndTime(start);

      for (const day of pendingDays) {
        collected.push({ day, startTime: start, endTime: end });
      }
      pendingDays = [];
    }
  }

  return sanitizeScheduleSlots(collected);
}
