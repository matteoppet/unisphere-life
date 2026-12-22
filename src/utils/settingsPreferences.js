export const SETTINGS_SECTIONS = Object.freeze([
  "general",
  "appearance",
  "integrations",
  "study",
  "account",
  "privacy",
]);

export const PREFERENCE_STORAGE_KEYS = Object.freeze({
  theme: "unisphere_theme",
  reducedMotion: "unisphere_reduced_motion",
});

export const DEFAULT_PREFERENCES = Object.freeze({
  theme: "system",
  reducedMotion: "system",
  startOfWeek: "mon",
  defaultStudyView: "week",
  examUrgentDays: 6,
  examWarnDays: 14,
  defaultSessionMinutes: 60,
  hideLiveStatus: false,
  socialDiscoveryEnabled: false,
  calendarSyncClasses: true,
  calendarSyncExams: true,
  calendarSyncSessions: false,
});

const THEME_VALUES = new Set(["system", "light", "dark", "her"]);
const REDUCED_MOTION_VALUES = new Set(["system", "on", "off"]);
const START_OF_WEEK_VALUES = new Set(["mon", "sun"]);
const STUDY_VIEW_VALUES = new Set(["day", "week", "month", "year"]);

function sanitizeEnum(value, allowed, fallback) {
  return typeof value === "string" && allowed.has(value) ? value : fallback;
}

function sanitizeInt(value, min, max, fallback) {
  if (typeof value !== "number" && (typeof value !== "string" || value.trim() === "")) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(num)));
}

function sanitizeBoolean(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

/**
 * Sanitizes raw user preference payloads into a complete, strictly bounded
 * UserPreferences object, stripping unknown keys and enforcing examWarnDays > examUrgentDays.
 */
export function sanitizePreferences(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_PREFERENCES };
  }

  const examUrgentDays = sanitizeInt(
    raw.examUrgentDays,
    1,
    30,
    DEFAULT_PREFERENCES.examUrgentDays
  );
  const rawExamWarnDays = sanitizeInt(
    raw.examWarnDays,
    2,
    90,
    DEFAULT_PREFERENCES.examWarnDays
  );
  const examWarnDays =
    rawExamWarnDays <= examUrgentDays
      ? Math.min(90, examUrgentDays + 1)
      : rawExamWarnDays;

  return {
    theme: sanitizeEnum(raw.theme, THEME_VALUES, DEFAULT_PREFERENCES.theme),
    reducedMotion: sanitizeEnum(
      raw.reducedMotion,
      REDUCED_MOTION_VALUES,
      DEFAULT_PREFERENCES.reducedMotion
    ),
    startOfWeek: sanitizeEnum(
      raw.startOfWeek,
      START_OF_WEEK_VALUES,
      DEFAULT_PREFERENCES.startOfWeek
    ),
    defaultStudyView: sanitizeEnum(
      raw.defaultStudyView,
      STUDY_VIEW_VALUES,
      DEFAULT_PREFERENCES.defaultStudyView
    ),
    examUrgentDays,
    examWarnDays,
    defaultSessionMinutes: sanitizeInt(
      raw.defaultSessionMinutes,
      15,
      240,
      DEFAULT_PREFERENCES.defaultSessionMinutes
    ),
    hideLiveStatus: sanitizeBoolean(
      raw.hideLiveStatus,
      DEFAULT_PREFERENCES.hideLiveStatus
    ),
    socialDiscoveryEnabled: sanitizeBoolean(
      raw.socialDiscoveryEnabled,
      DEFAULT_PREFERENCES.socialDiscoveryEnabled
    ),
    calendarSyncClasses: sanitizeBoolean(
      raw.calendarSyncClasses,
      DEFAULT_PREFERENCES.calendarSyncClasses
    ),
    calendarSyncExams: sanitizeBoolean(
      raw.calendarSyncExams,
      DEFAULT_PREFERENCES.calendarSyncExams
    ),
    calendarSyncSessions: sanitizeBoolean(
      raw.calendarSyncSessions,
      DEFAULT_PREFERENCES.calendarSyncSessions
    ),
  };
}

/**
 * Resolves a stored theme preference against the OS dark-mode media query.
 */
export function resolveEffectiveTheme(themePref, systemPrefersDark) {
  if (themePref === "her" || themePref === "dark" || themePref === "light") {
    return themePref;
  }
  return systemPrefersDark ? "dark" : "light";
}

/**
 * Resolves the reduced-motion preference against the OS reduced-motion setting.
 */
export function resolveReducedMotion(pref, systemPrefersReduced) {
  if (pref === "on") return true;
  if (pref === "off") return false;
  return Boolean(systemPrefersReduced);
}

/**
 * Parses a URL search string for `?section=` and falls back to `"general"`.
 */
export function resolveSettingsSection(search) {
  const params = new URLSearchParams(typeof search === "string" ? search : "");
  const section = params.get("section");
  return SETTINGS_SECTIONS.includes(section) ? section : "general";
}
