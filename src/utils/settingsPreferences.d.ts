export type SettingsSection =
  | "general"
  | "appearance"
  | "integrations"
  | "study"
  | "account"
  | "privacy";

export type ThemePreference = "system" | "light" | "dark" | "her";
export type EffectiveTheme = "light" | "dark" | "her";
export type ReducedMotionPreference = "system" | "on" | "off";
export type StartOfWeekPreference = "mon" | "sun";
export type StudyViewPreference = "day" | "week" | "month" | "year";

export interface UserPreferences {
  theme: ThemePreference;
  reducedMotion: ReducedMotionPreference;
  startOfWeek: StartOfWeekPreference;
  defaultStudyView: StudyViewPreference;
  examUrgentDays: number;
  examWarnDays: number;
  defaultSessionMinutes: number;
  hideLiveStatus: boolean;
  socialDiscoveryEnabled: boolean;
  calendarSyncClasses: boolean;
  calendarSyncExams: boolean;
  calendarSyncSessions: boolean;
}

export interface PreferenceStorageKeys {
  readonly theme: "unisphere_theme";
  readonly reducedMotion: "unisphere_reduced_motion";
}

export const SETTINGS_SECTIONS: readonly SettingsSection[];
export const DEFAULT_PREFERENCES: Readonly<UserPreferences>;
export const PREFERENCE_STORAGE_KEYS: PreferenceStorageKeys;

export function sanitizePreferences(raw: unknown): UserPreferences;
export function resolveEffectiveTheme(
  themePref: string,
  systemPrefersDark: boolean
): EffectiveTheme;
export function resolveReducedMotion(
  pref: string,
  systemPrefersReduced: boolean
): boolean;
export function resolveSettingsSection(search: string): SettingsSection;
