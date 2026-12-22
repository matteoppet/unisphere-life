/**
 * Computes a truthful sync status message, visual tone, and retry visibility
 * from authentication, network, and Firestore sync state.
 */
export function formatSyncStatus({
  isAuthenticated = false,
  email = '',
  syncState = 'synced',
  isOnline = true,
  hasPendingLocalSync = false,
  hasDb = true,
  actionMessage = '',
} = {}) {
  const cleanEmail = String(email || '').trim();
  const cleanAction = String(actionMessage || '').trim();

  if (!isAuthenticated || !cleanEmail) {
    const text =
      cleanAction && cleanAction !== 'Ready'
        ? `${cleanAction} — Not Signed In`
        : 'Not Signed In';
    return { text, tone: 'neutral', showRetry: false };
  }

  let baseStatus = `Synced (${cleanEmail})`;
  let tone = 'ok';
  let showRetry = false;

  if (!hasDb) {
    baseStatus = `Local only (${cleanEmail})`;
    tone = 'warn';
    showRetry = false;
  } else if (isOnline === false) {
    baseStatus = hasPendingLocalSync
      ? `Offline — changes saved locally (${cleanEmail})`
      : `Offline (${cleanEmail})`;
    tone = 'warn';
    showRetry = false;
  } else if (syncState === 'error') {
    baseStatus = `Sync failed — saved locally (${cleanEmail})`;
    tone = 'error';
    showRetry = true;
  } else if (syncState === 'syncing') {
    baseStatus = `Syncing… (${cleanEmail})`;
    tone = 'neutral';
    showRetry = false;
  } else if (hasPendingLocalSync || syncState === 'pending') {
    baseStatus = `Pending sync (${cleanEmail})`;
    tone = 'warn';
    showRetry = true;
  }

  const text =
    cleanAction && cleanAction !== 'Ready' ? `${cleanAction} — ${baseStatus}` : baseStatus;

  return { text, tone, showRetry };
}

/**
 * Returns the newest `limit` study logs for the Dashboard widget along with total and hidden counts.
 */
export function sliceRecentLogsForDashboard(studyLogs = [], limit = 15) {
  if (!Array.isArray(studyLogs) || studyLogs.length === 0) {
    return { logs: [], totalCount: 0, hiddenCount: 0 };
  }
  const safeLimit = Math.max(1, Number(limit) || 15);
  const sorted = [...studyLogs].sort((a, b) => {
    const aDate = /^\d{4}-\d{2}-\d{2}$/.test(String(a?.date || '').trim())
      ? String(a.date).trim()
      : '';
    const bDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b?.date || '').trim())
      ? String(b.date).trim()
      : '';
    if (aDate !== bDate) {
      if (!aDate) return 1;
      if (!bDate) return -1;
      return bDate.localeCompare(aDate);
    }
    return (Number(b?.timestamp) || 0) - (Number(a?.timestamp) || 0);
  });
  const logs = sorted.slice(0, safeLimit);
  return {
    logs,
    totalCount: sorted.length,
    hiddenCount: Math.max(0, sorted.length - logs.length),
  };
}

const VALID_DASH_COURSE_STATUSES = ['active', 'completed', 'planned', 'all'];
const VALID_DASH_PANELS = ['resources', 'notes'];

/**
 * Parses Dashboard filter & tab query parameters (?status=...&panel=...) with safe defaults.
 */
export function parseDashboardQueryParams(search = '') {
  const params = new URLSearchParams(typeof search === 'string' ? search : '');
  const rawStatus = params.get('status') || '';
  const rawPanel = params.get('panel') || '';
  return {
    courseStatus: VALID_DASH_COURSE_STATUSES.includes(rawStatus) ? rawStatus : 'active',
    panel: VALID_DASH_PANELS.includes(rawPanel) ? rawPanel : 'resources',
  };
}

/**
 * Builds a clean Dashboard URL preserving unrelated query params while omitting default values.
 */
export function buildDashboardUrl(pathname = '/', search = '', { courseStatus, panel } = {}) {
  const params = new URLSearchParams(typeof search === 'string' ? search : '');
  if (VALID_DASH_COURSE_STATUSES.includes(courseStatus) && courseStatus !== 'active') {
    params.set('status', courseStatus);
  } else {
    params.delete('status');
  }
  if (VALID_DASH_PANELS.includes(panel) && panel !== 'resources') {
    params.set('panel', panel);
  } else {
    params.delete('panel');
  }
  const qs = params.toString();
  return `${pathname || '/'}${qs ? `?${qs}` : ''}`;
}

export const THEME_STORAGE_KEY = 'unisphere_theme';

/**
 * Normalizes a persisted theme value ('light' | 'dark'), returning null when unset/invalid.
 */
export function normalizeThemePreference(value) {
  if (value === 'light' || value === 'dark') return value;
  return null;
}

/**
 * Resolves the active theme ('light' | 'dark') from an optional stored override and system preference.
 */
export function resolveEffectiveTheme(storedPreference, systemPrefersDark = false) {
  return normalizeThemePreference(storedPreference) || (systemPrefersDark ? 'dark' : 'light');
}

/**
 * Returns the opposite theme for an explicit toggle click.
 */
export function getNextTheme(currentTheme) {
  return currentTheme === 'dark' ? 'light' : 'dark';
}

/**
 * Returns the label and accessible description for the header theme toggle button.
 */
export function getThemeToggleDisplay(effectiveTheme) {
  if (effectiveTheme === 'dark') {
    return {
      label: 'Light Theme',
      ariaLabel: 'Switch to light theme',
    };
  }
  return {
    label: 'Dark Theme',
    ariaLabel: 'Switch to dark theme',
  };
}

export const AVAILABLE_THEMES = [
  { id: 'light', label: 'Light', description: 'Clean bright workspace' },
  { id: 'dark', label: 'Dark', description: 'Low-glare dark workspace' },
];

export const SPACING_STORAGE_KEY = 'unisphere_spacing';
export const AVAILABLE_SPACINGS = ['compact', 'default', 'large'];

/**
 * Normalizes a persisted spacing preference ('compact' | 'default' | 'large'), defaulting to 'default'.
 */
export function normalizeSpacingPreference(value) {
  return AVAILABLE_SPACINGS.includes(value) ? value : 'default';
}

export const FONT_FAMILY_STORAGE_KEY = 'unisphere_font_family';
export const AVAILABLE_FONT_FAMILIES = ['serif', 'sans', 'mono'];

/**
 * Normalizes a persisted font family preference ('serif' | 'sans' | 'mono'), defaulting to 'serif'.
 */
export function normalizeFontFamilyPreference(value) {
  return AVAILABLE_FONT_FAMILIES.includes(value) ? value : 'serif';
}

export const FONT_SIZE_STORAGE_KEY = 'unisphere_font_size';
export const AVAILABLE_FONT_SIZES = ['small', 'default', 'large'];

/**
 * Normalizes a persisted font size preference ('small' | 'default' | 'large'), defaulting to 'default'.
 */
export function normalizeFontSizePreference(value) {
  return AVAILABLE_FONT_SIZES.includes(value) ? value : 'default';
}

export const PERSONALIZATION_STORAGE_KEYS = [
  THEME_STORAGE_KEY,
  SPACING_STORAGE_KEY,
  FONT_FAMILY_STORAGE_KEY,
  FONT_SIZE_STORAGE_KEY,
];

export const SETTINGS_ROUTES = [
  'settings',
  'settings-personalization',
  'settings-general',
];

/**
 * Returns true if the given route belongs to any Settings sub-page.
 */
export function isSettingsRoute(route) {
  return SETTINGS_ROUTES.includes(route);
}

/**
 * Resolves a Settings route from a location pathname and hash, or returns null if not a Settings route.
 */
export function resolveSettingsRouteFromPath(pathname = '', hash = '') {
  const cleanPath = String(pathname || '').toLowerCase();
  const cleanHash = String(hash || '').replace(/^#/, '').trim().toLowerCase();

  if (cleanPath.endsWith('/settings-personalization.html') || cleanHash === 'settings-personalization') {
    return 'settings-personalization';
  }
  if (cleanPath.endsWith('/settings-general.html') || cleanHash === 'settings-general') {
    return 'settings-general';
  }
  if (
    cleanPath.endsWith('/settings.html') ||
    cleanPath.endsWith('/settings-account.html') ||
    cleanHash === 'settings' ||
    cleanHash === 'settings-account'
  ) {
    return 'settings';
  }
  return null;
}
