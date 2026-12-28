import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signOut,
  updatePassword,
  updateProfile,
} from "firebase/auth";
import type { Auth, User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { auth as rawAuth, db as rawDb } from "../lib/firebase.js";
import { runOneTimeLegacyMigration } from "../lib/migrationService.js";
import { deleteCurrentUserAccount as deleteUserAccountService } from "../lib/accountDeletionService.js";
import {
  getOAuthProviderKey,
  hasPasswordAuthProvider,
  isAcademicProfileComplete,
  isOAuthProviderUser,
  isUserAuthVerified,
  sanitizeTextInput,
} from "../lib/authService.js";
import {
  DEFAULT_CALENDAR_INTEGRATIONS,
  acceptCloudFriendRequest,
  computeWeeklyMinutes,
  createCloudStudyGroup,
  disableSocialDiscoveryInCloud,
  enableSocialDiscoveryInCloud,
  fromFirestoreAssignments,
  fromFirestoreCourses,
  fromFirestoreResourceLinks,
  fromFirestoreStudyLogs,
  joinCloudStudyGroupByCode,
  leaveCloudStudyGroup,
  loadSquadsAndFriends,
  postCloudGroupCheckIn,
  pushUserWorkspaceToCloud,
  readPrivateCalendarSecrets,
  removeCloudFriendship,
  sanitizeCalendarIntegrations,
  sendCloudFriendRequest,
  syncLivePresenceToCloud,
  writePrivateCalendarSecrets,
} from "../lib/firestoreAdapter";
import { getFirebaseAuthHeaders } from "../lib/firebaseAuthHeader";
import {
  fetchInboundExternalIcsFeed,
  syncAppleFeedSnapshot,
} from "../lib/appleCalendarService";
import {
  clearCachedGoogleCalendarToken,
  connectGoogleCalendarPopup,
  consumePendingGoogleOAuthRedirectResult,
  ensureUniSphereGoogleCalendar,
  fetchGoogleInboundEvents,
  getCachedGoogleCalendarToken,
  refreshGoogleCalendarAccessToken,
  resolveKnownGoogleCalendarId,
  syncUniSphereToGoogleCalendar,
} from "../lib/googleCalendarService";
import {
  buildCoursesFromMoodleCandidates,
  fetchMoodlePreview,
} from "../lib/moodleService";
import { buildLocalDevSeedData } from "../lib/localDevSeed";
import { getCurrentAndLongestStreak, toISODate } from "@/lib/dateUtils";
import {
  clampProgramYears,
  formatProgramLength,
  formatScheduleSlots,
  parseProgramLengthYears,
  parseScheduleStringToSlots,
  sanitizeScheduleSlots,
} from "../utils/courseMetadata.js";
import {
  COUNTRY_PRESET_MAP,
  DEFAULT_COUNTRY_CODE,
  resolveGradingSystem,
  sanitizeCustomGrading,
} from "../utils/gradingSystems.js";
import { isItalianGradingSystem, toggleSplitExamCompletion, toggleSplitExamPartCompletion } from "../utils/examEsoneri.js";
import { sanitizeCourseNotesMarkdown } from "../utils/courseMarkdown.js";
import {
  DEFAULT_PREFERENCES,
  PREFERENCE_STORAGE_KEYS,
  resolveEffectiveTheme,
  resolveReducedMotion,
  resolveSettingsSection,
  sanitizePreferences,
} from "../utils/settingsPreferences.js";
import { mergeWorkspaceBackup, type ValidatedBackup } from "../utils/dataExport.js";
import type {
  AcademicData,
  CalendarIntegrationsConfig,
  Course,
  CourseStatus,
  EffectiveTheme,
  Exam,
  ExamPrepStatus,
  MoodleCourseCandidate,
  NavTab,
  SchoolLink,
  SettingsSection,
  StudySession,
  StudyViewMode,
  SyncStatus,
  ThemePreference,
  UnifiedCalendarEvent,
  UserPreferences,
  UserProfileMeta,
} from "@/types/academic";

const auth = rawAuth as Auth | null;
const db = rawDb as Firestore | null;
const runLegacyMigration = runOneTimeLegacyMigration as (
  p: Record<string, unknown>
) => Promise<unknown>;

type DeleteAccountServiceFn = (params: {
  authUser: User | null;
  password: string;
  cleanupActiveListeners?: () => void;
  clearBrowserStorage?: () => void;
}) => Promise<{
  ok: boolean;
  error?: string;
  transferredSquads?: number;
  deletedSquads?: number;
}>;
const runAccountDeletion =
  deleteUserAccountService as unknown as DeleteAccountServiceFn;

const SESSION_EMAIL_KEY = "unisphere_workspace_session_email";
const LOCAL_CACHE_PREFIX = "unisphere_react_workspace_v1_";
const EXTERNAL_EVENTS_CACHE_PREFIX = "unisphere_ext_cal_events_v1_";
const PENDING_SYNC_PREFIX = "unisphere_react_pending_v1_";
const MIGRATED_SESSION_PREFIX = "unisphere_migrated_";
const LEFT_SQUADS_STORAGE_KEY = "unisphere_workspace_left_squad_ids";
const FRIENDSHIPS_STORAGE_KEY = "unisphere_workspace_friendships_v1";
const CLOUD_WRITE_TIMEOUT_MS = 8000;
const AUTO_RESUME_SYNC_MIN_INTERVAL_MS = 120_000;

interface WorkspaceSlice {
  courses: Course[];
  sessions: StudySession[];
  exams: Exam[];
  schoolLinks: SchoolLink[];
  programLengthYears?: number | null;
  country?: string;
  customGrading?: Record<string, unknown> | null;
  totalTargetCFU?: number;
  preferences?: UserPreferences;
  calendarIntegrations?: CalendarIntegrationsConfig;
  name?: string;
  institution?: string;
  degreeName?: string;
  degreeType?: string;
  degreeLevel?: string;
  thesisPointsExpected?: number | null;
  studentId?: string;
  weeklyGoalHours?: number;
  pendingPrefs?: boolean;
}

const EMPTY_DATA: AcademicData = {
  courses: [],
  sessions: [],
  exams: [],
  schoolLinks: [],
  friends: [],
  friendRequests: [],
  studyGroups: [],
};

const VALID_TABS: NavTab[] = [
  "dashboard",
  "courses",
  "study",
  "exams",
  "squad",
  "settings",
];
const VALID_STUDY_VIEWS: StudyViewMode[] = ["day", "week", "month", "year"];

function readInitialPreferencesFromStorage(): UserPreferences {
  let theme: UserPreferences["theme"] = DEFAULT_PREFERENCES.theme;
  let reducedMotion: UserPreferences["reducedMotion"] =
    DEFAULT_PREFERENCES.reducedMotion;
  try {
    const storedTheme = window.localStorage.getItem(
      PREFERENCE_STORAGE_KEYS.theme
    );
    if (
      storedTheme === "light" ||
      storedTheme === "dark" ||
      storedTheme === "her" ||
      storedTheme === "system"
    ) {
      theme = storedTheme;
    }
    const storedMotion = window.localStorage.getItem(
      PREFERENCE_STORAGE_KEYS.reducedMotion
    );
    if (storedMotion === "1" || storedMotion === "on") {
      reducedMotion = "on";
    } else if (storedMotion === "0" || storedMotion === "off") {
      reducedMotion = "off";
    }
  } catch {
    // Ignore storage restriction
  }
  return sanitizePreferences({
    ...DEFAULT_PREFERENCES,
    theme,
    reducedMotion,
  });
}

function readInitialStudyView(): StudyViewMode {
  const params = new URLSearchParams(window.location.search);
  const v = params.get("view") as StudyViewMode | null;
  return v && VALID_STUDY_VIEWS.includes(v) ? v : "week";
}

function hasExplicitStudyViewInSearch(): boolean {
  const params = new URLSearchParams(window.location.search);
  const v = params.get("view") as StudyViewMode | null;
  return Boolean(v && VALID_STUDY_VIEWS.includes(v));
}

function readInitialCourseId(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("course")?.trim() || null;
}

function resolveRouteUrl(
  tab: NavTab,
  studyView: StudyViewMode,
  settingsSection: SettingsSection,
  activeCourseId?: string | null
): string {
  if (tab === "courses") {
    return activeCourseId
      ? `/pages/courses.html?course=${encodeURIComponent(activeCourseId)}`
      : "/pages/courses.html";
  }
  if (tab === "study") return `/pages/logs.html?view=${studyView}`;
  if (tab === "exams") return "/pages/assignments.html";
  if (tab === "squad") return "/pages/squads.html";
  if (tab === "settings") return `/pages/settings.html?section=${settingsSection}`;
  return "/pages/dashboard.html";
}

function tabFromPathname(): NavTab | null {
  const p = window.location.pathname.toLowerCase();
  if (p.includes("courses")) return "courses";
  if (p.includes("logs")) return "study";
  if (p.includes("assignments")) return "exams";
  if (p.includes("squads")) return "squad";
  if (p.includes("settings")) return "settings";
  if (p.includes("dashboard")) return "dashboard";
  return null;
}

function normalizeCachedCourse(raw: unknown): Course | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const name = String(item.name || "").trim();
  if (!name) return null;
  const yearNum = Number(item.year);
  const year = Number.isFinite(yearNum)
    ? Math.min(6, Math.max(1, Math.round(yearNum)))
    : 1;
  const semester: 1 | 2 = Number(item.semester) === 2 ? 2 : 1;
  const rawSchedule = String(item.schedule || "").trim();
  const scheduleSlots = Array.isArray(item.scheduleSlots)
    ? sanitizeScheduleSlots(item.scheduleSlots)
    : parseScheduleStringToSlots(rawSchedule);
  const schedule =
    scheduleSlots.length > 0
      ? formatScheduleSlots(scheduleSlots)
      : rawSchedule || "Schedule TBA";
  const status: CourseStatus =
    item.status === "completed" || item.status === "archived"
      ? item.status
      : "active";

  return {
    id: String(item.id || ""),
    code: String(item.code || ""),
    name,
    instructor: String(item.instructor || "Staff"),
    credits: Number(item.credits) || 6,
    year,
    semester,
    status,
    weeklyTargetHours: Number(item.weeklyTargetHours) || 6,
    url: String(item.url || ""),
    colorHue: Number(item.colorHue) || 258,
    schedule,
    scheduleSlots,
    ...(typeof item.syncToCalendar === "boolean"
      ? { syncToCalendar: item.syncToCalendar }
      : {}),
    ...(typeof item.moodleCourseId === "number" && Number.isFinite(item.moodleCourseId)
      ? { moodleCourseId: Math.round(item.moodleCourseId) }
      : {}),
    ...(typeof item.termStartDate === "string" && item.termStartDate
      ? { termStartDate: item.termStartDate }
      : {}),
    ...(typeof item.termEndDate === "string" && item.termEndDate
      ? { termEndDate: item.termEndDate }
      : {}),
    ...(() => {
      const cleanNotes = sanitizeCourseNotesMarkdown(item.notesMarkdown);
      return cleanNotes ? { notesMarkdown: cleanNotes } : {};
    })(),
  };
}

function isLocalhostOrigin(): boolean {
  if (!import.meta.env?.DEV || typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function readCachedWorkspace(uid: string): WorkspaceSlice | null {
  if (!uid) return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceSlice>;
    const parsedCourses = Array.isArray(parsed.courses)
      ? parsed.courses
          .map((c) => normalizeCachedCourse(c))
          .filter((c): c is Course => c !== null)
      : [];
    const programLengthYears = parseProgramLengthYears(parsed.programLengthYears);
    const rawCountry =
      typeof parsed.country === "string"
        ? parsed.country.trim().toUpperCase()
        : "";
    const country =
      rawCountry && rawCountry in COUNTRY_PRESET_MAP
        ? rawCountry
        : undefined;
    const customGrading =
      country === "CUSTOM" && parsed.customGrading
        ? sanitizeCustomGrading(parsed.customGrading)
        : null;
    const rawTarget = Number(parsed.totalTargetCFU);
    const totalTargetCFU =
      Number.isFinite(rawTarget) && rawTarget >= 30 && rawTarget <= 1000
        ? Math.round(rawTarget)
        : undefined;
    const preferences =
      parsed.preferences && typeof parsed.preferences === "object"
        ? sanitizePreferences(parsed.preferences)
        : undefined;
    const rawThesis = parsed.thesisPointsExpected;
    const thesisPointsExpected =
      rawThesis === null
        ? null
        : typeof rawThesis === "number" && Number.isFinite(rawThesis)
          ? Math.min(100, Math.max(0, Math.round(rawThesis * 100) / 100))
          : undefined;
    const rawWeeklyGoal = Number(parsed.weeklyGoalHours);
    const weeklyGoalHours =
      Number.isFinite(rawWeeklyGoal) && rawWeeklyGoal >= 1 && rawWeeklyGoal <= 168
        ? Math.round(rawWeeklyGoal)
        : undefined;

    return {
      courses: parsedCourses,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      exams: Array.isArray(parsed.exams) ? parsed.exams : [],
      schoolLinks: Array.isArray(parsed.schoolLinks) ? parsed.schoolLinks : [],
      programLengthYears,
      country,
      customGrading,
      totalTargetCFU,
      preferences,
      ...(parsed.calendarIntegrations !== undefined
        ? {
            calendarIntegrations: sanitizeCalendarIntegrations(
              parsed.calendarIntegrations
            ),
          }
        : {}),
      name: typeof parsed.name === "string" ? parsed.name : undefined,
      institution:
        typeof parsed.institution === "string" ? parsed.institution : undefined,
      degreeName:
        typeof parsed.degreeName === "string" ? parsed.degreeName : undefined,
      degreeType:
        typeof parsed.degreeType === "string" ? parsed.degreeType : undefined,
      degreeLevel:
        typeof parsed.degreeLevel === "string" ? parsed.degreeLevel : undefined,
      thesisPointsExpected,
      studentId:
        typeof parsed.studentId === "string" ? parsed.studentId : undefined,
      weeklyGoalHours,
      pendingPrefs: Boolean(parsed.pendingPrefs),
    };
  } catch {
    return null;
  }
}

function saveCachedWorkspace(uid: string, slice: WorkspaceSlice): void {
  if (!uid) return;
  try {
    const redactedIntegrations = slice.calendarIntegrations
      ? {
          ...slice.calendarIntegrations,
          appleFeedToken: undefined,
          externalFeeds: [],
          moodle: {
            ...slice.calendarIntegrations.moodle,
            calendarIcsUrl: undefined,
          },
        }
      : undefined;
    const safeSlice: WorkspaceSlice = {
      ...slice,
      ...(redactedIntegrations !== undefined
        ? { calendarIntegrations: redactedIntegrations }
        : {}),
    };
    window.localStorage.setItem(
      `${LOCAL_CACHE_PREFIX}${uid}`,
      JSON.stringify(safeSlice)
    );
  } catch {
    // Ignore quota or storage restriction
  }
}

function clearCachedExternalEvents(uid?: string): void {
  try {
    if (uid) {
      window.localStorage.removeItem(`${EXTERNAL_EVENTS_CACHE_PREFIX}${uid}`);
    }
  } catch {
    // Ignore storage restriction
  }
}

function computeConnectedIntegrationsSignature(
  cfg: CalendarIntegrationsConfig
): string {
  const enabledFeeds = (cfg.externalFeeds || [])
    .filter((f) => f.enabled)
    .map((f) => `${f.id}|${f.url}`)
    .sort();
  return JSON.stringify({
    g: cfg.googleConnected,
    gid: cfg.googleCalendarId || "",
    gin: cfg.googleIncludeInbound,
    af: cfg.appleFeedEnabled,
    aft: Boolean(cfg.appleFeedToken),
    ef: enabledFeeds,
    mc: cfg.moodle.connected,
    mm: cfg.moodle.mode,
    ms: cfg.moodle.siteUrl,
    mi: Boolean(cfg.moodle.calendarIcsUrl),
  });
}

function clearAllUserBrowserStorage(uid?: string): void {
  try {
    window.localStorage.removeItem(SESSION_EMAIL_KEY);
    if (uid) {
      window.localStorage.removeItem(`${LOCAL_CACHE_PREFIX}${uid}`);
      window.localStorage.removeItem(`${PENDING_SYNC_PREFIX}${uid}`);
      clearCachedExternalEvents(uid);
      window.sessionStorage.removeItem(`${MIGRATED_SESSION_PREFIX}${uid}`);
    } else {
      for (const key of Object.keys(window.localStorage)) {
        if (
          key.startsWith(LOCAL_CACHE_PREFIX) ||
          key.startsWith(PENDING_SYNC_PREFIX) ||
          key.startsWith(EXTERNAL_EVENTS_CACHE_PREFIX)
        ) {
          window.localStorage.removeItem(key);
        }
      }
    }
    window.localStorage.removeItem(LEFT_SQUADS_STORAGE_KEY);
    window.localStorage.removeItem(FRIENDSHIPS_STORAGE_KEY);
    clearCachedGoogleCalendarToken();
  } catch {
    // Ignore storage restriction
  }
}

function computeOutboundCalendarFingerprint(
  courses: readonly Course[],
  exams: readonly Exam[],
  sessions: readonly StudySession[],
  preferences: Pick<
    UserPreferences,
    "calendarSyncClasses" | "calendarSyncExams" | "calendarSyncSessions"
  >
): string {
  const courseSig = preferences.calendarSyncClasses
    ? courses
        .filter((c) => c.status === "active" && c.syncToCalendar !== false)
        .map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          instructor: c.instructor,
          url: c.url,
          termStartDate: c.termStartDate,
          termEndDate: c.termEndDate,
          slots: c.scheduleSlots,
        }))
    : [];
  const examSig = preferences.calendarSyncExams
    ? exams
        .filter((ex) => ex.syncToCalendar !== false)
        .map((ex) => ({
          id: ex.id,
          courseId: ex.courseId,
          title: ex.title,
          date: ex.date,
          time: ex.time,
          room: ex.room,
          parts: ex.examParts,
        }))
    : [];
  const sessionSig = preferences.calendarSyncSessions
    ? sessions
        .slice(-60)
        .filter((s) => s.syncToCalendar !== false && Boolean(s.date))
        .map((s) => ({
          id: s.id,
          courseId: s.courseId,
          date: s.date,
          startTime: s.startTime,
          durationMinutes: s.durationMinutes,
          topic: s.topic,
        }))
    : [];
  return JSON.stringify({
    p: [
      preferences.calendarSyncClasses,
      preferences.calendarSyncExams,
      preferences.calendarSyncSessions,
    ],
    c: courseSig,
    e: examSig,
    s: sessionSig,
  });
}

function getPendingSyncFlag(uid: string): boolean {
  if (!uid) return false;
  try {
    return window.localStorage.getItem(`${PENDING_SYNC_PREFIX}${uid}`) === "1";
  } catch {
    return false;
  }
}

function setPendingSyncFlag(uid: string, pending: boolean): void {
  if (!uid) return;
  try {
    if (pending) {
      window.localStorage.setItem(`${PENDING_SYNC_PREFIX}${uid}`, "1");
    } else {
      window.localStorage.removeItem(`${PENDING_SYNC_PREFIX}${uid}`);
    }
  } catch {
    // Ignore storage restriction
  }
}

function mergeById<T extends { id: string }>(
  localItems: T[],
  remoteItems: T[],
  deletedIds: Set<string>
): T[] {
  const filteredRemote = remoteItems.filter((item) => !deletedIds.has(item.id));
  const remoteIds = new Set(filteredRemote.map((item) => item.id));
  const localOnly = localItems.filter((item) => !remoteIds.has(item.id));
  return [...localOnly, ...filteredRemote];
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string
): Promise<T> {
  let timer: number | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = window.setTimeout(() => reject(new Error(message)), ms);
    promise
      .then((val) => {
        if (timer !== undefined) window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        if (timer !== undefined) window.clearTimeout(timer);
        reject(err);
      });
  });
}

function buildProfileMeta(params: {
  rawData: Record<string, unknown>;
  userInfo: { uid: string; email: string; displayName: string } | null;
  country: string;
  customGrading: Record<string, unknown> | null;
  totalTargetCFU: number;
  programLengthYears: number | null;
}): UserProfileMeta {
  const {
    rawData,
    userInfo,
    country,
    customGrading,
    totalTargetCFU,
    programLengthYears,
  } = params;
  const rawThesis = rawData.thesisPointsExpected;
  const parsedThesis =
    rawThesis !== null &&
    rawThesis !== undefined &&
    String(rawThesis).trim() !== "" &&
    Number.isFinite(Number(rawThesis))
      ? Math.min(100, Math.max(0, Math.round(Number(rawThesis) * 100) / 100))
      : null;
  const rawGoal = Number(rawData.weeklyGoalHours);
  const weeklyGoalHours =
    Number.isFinite(rawGoal) && rawGoal >= 1 && rawGoal <= 168
      ? Math.round(rawGoal)
      : 20;
  const degreeLevel =
    typeof rawData.degreeLevel === "string" && rawData.degreeLevel.trim()
      ? rawData.degreeLevel.trim()
      : programLengthYears !== null
        ? formatProgramLength(programLengthYears)
        : "";

  return {
    name:
      typeof rawData.name === "string" && rawData.name.trim()
        ? rawData.name.trim()
        : userInfo?.displayName ?? "",
    email:
      userInfo?.email ||
      (typeof rawData.email === "string"
        ? rawData.email.toLowerCase().trim()
        : ""),
    institution:
      typeof rawData.institution === "string" ? rawData.institution : "",
    degreeName:
      typeof rawData.degreeName === "string" ? rawData.degreeName : "",
    degreeType:
      typeof rawData.degreeType === "string" ? rawData.degreeType : "",
    degreeLevel,
    programLengthYears,
    totalTargetCFU,
    thesisPointsExpected: parsedThesis,
    studentId: typeof rawData.studentId === "string" ? rawData.studentId : "",
    country,
    customGrading,
    weeklyGoalHours,
  };
}

function createEmptyProfileMeta(defaultTargetCfu: number): UserProfileMeta {
  return {
    name: "",
    email: "",
    institution: "",
    degreeName: "",
    degreeType: "",
    degreeLevel: "",
    programLengthYears: null,
    totalTargetCFU: defaultTargetCfu,
    thesisPointsExpected: null,
    studentId: "",
    country: DEFAULT_COUNTRY_CODE,
    customGrading: null,
    weeklyGoalHours: 20,
  };
}

function mapFirebaseAuthError(err: unknown, fallback: string): string {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  if (
    code === "auth/wrong-password" ||
    code === "auth/invalid-credential" ||
    code === "auth/invalid-login-credentials"
  ) {
    return "Current password is incorrect.";
  }
  if (code === "auth/weak-password") {
    return "New password is too weak. Use at least 6 characters.";
  }
  if (code === "auth/requires-recent-login") {
    return "Please sign in again before changing your password.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Please wait a moment and try again.";
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";
export type { SyncStatus };

export function useAcademicStore(initialTab?: NavTab) {
  const [data, setData] = useState<AcademicData>(EMPTY_DATA);
  const [activeTab, setActiveTabState] = useState<NavTab>(() => {
    if (initialTab && VALID_TABS.includes(initialTab)) return initialTab;
    return tabFromPathname() ?? "dashboard";
  });
  const [activeCourseId, setActiveCourseIdState] = useState<string | null>(() => {
    const resolvedTab =
      initialTab && VALID_TABS.includes(initialTab)
        ? initialTab
        : (tabFromPathname() ?? "dashboard");
    return resolvedTab === "courses" ? readInitialCourseId() : null;
  });
  const [settingsSection, setSettingsSectionState] = useState<SettingsSection>(() =>
    resolveSettingsSection(window.location.search)
  );
  const pendingHistoryPushRef = useRef(false);
  const [studyView, setStudyViewState] = useState<StudyViewMode>(
    readInitialStudyView
  );
  const hasExplicitStudyViewRef = useRef<boolean>(
    hasExplicitStudyViewInSearch()
  );
  const [selectedStudyDate, setSelectedStudyDate] = useState<Date>(
    () => new Date()
  );

  const [preferences, setPreferences] = useState<UserPreferences>(
    readInitialPreferencesFromStorage
  );
  const preferencesRef = useRef<UserPreferences>(preferences);
  preferencesRef.current = preferences;

  const [calendarIntegrations, setCalendarIntegrations] =
    useState<CalendarIntegrationsConfig>(() => ({
      ...DEFAULT_CALENDAR_INTEGRATIONS,
      externalFeeds: [],
      moodle: { ...DEFAULT_CALENDAR_INTEGRATIONS.moodle },
    }));
  const calendarIntegrationsRef = useRef<CalendarIntegrationsConfig>(
    calendarIntegrations
  );
  calendarIntegrationsRef.current = calendarIntegrations;

  const [externalCalendarEvents, setExternalCalendarEvents] = useState<
    UnifiedCalendarEvent[]
  >([]);
  const externalCalendarEventsRef = useRef<UnifiedCalendarEvent[]>([]);
  externalCalendarEventsRef.current = externalCalendarEvents;
  const [syncingCalendars, setSyncingCalendars] = useState(false);
  const [calendarSyncNotice, setCalendarSyncNotice] = useState<string | null>(
    null
  );
  const [googleNeedsReconnect, setGoogleNeedsReconnect] = useState(false);
  const [calendarHydratedTick, setCalendarHydratedTick] = useState(0);
  const lastAutoSyncedSignatureRef = useRef("");
  const calendarSyncInFlightRef = useRef<Promise<{
    ok: boolean;
    error?: string;
    googleNeedsReconnect?: boolean;
  }> | null>(null);
  const pendingCalendarSyncRef = useRef<{
    silent?: boolean;
    overrideIntegrations?: CalendarIntegrationsConfig;
  } | null>(null);
  const lastCalendarSyncAtRef = useRef(0);
  const lastOutboundFingerprintRef = useRef("");

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    try {
      return Boolean(
        window.matchMedia?.("(prefers-color-scheme: dark)").matches
      );
    } catch {
      return false;
    }
  });
  const [systemPrefersReducedMotion, setSystemPrefersReducedMotion] =
    useState<boolean>(() => {
      try {
        return Boolean(
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        );
      } catch {
        return false;
      }
    });

  const resolvedTheme: EffectiveTheme = useMemo(
    () => resolveEffectiveTheme(preferences.theme, systemPrefersDark),
    [preferences.theme, systemPrefersDark]
  );
  const resolvedThemeRef = useRef<EffectiveTheme>(resolvedTheme);
  resolvedThemeRef.current = resolvedTheme;

  const resolvedReducedMotion = useMemo(
    () =>
      resolveReducedMotion(
        preferences.reducedMotion,
        systemPrefersReducedMotion
      ),
    [preferences.reducedMotion, systemPrefersReducedMotion]
  );

  const theme: "light" | "dark" =
    resolvedTheme === "dark" ? "dark" : "light";

  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    db ? "syncing" : "local"
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [userInfo, setUserInfo] = useState<{
    uid: string;
    email: string;
    displayName: string;
  } | null>(null);
  const [authProviderInfo, setAuthProviderInfo] = useState<{
    hasPasswordProvider: boolean;
    oauthProvider: "google" | "github" | null;
  }>({ hasPasswordProvider: true, oauthProvider: null });

  const [programLengthYears, setProgramLengthYears] = useState<number | null>(
    null
  );
  const programLengthYearsRef = useRef<number | null>(null);
  programLengthYearsRef.current = programLengthYears;

  const [country, setCountry] = useState<string>(DEFAULT_COUNTRY_CODE);
  const countryRef = useRef<string>(DEFAULT_COUNTRY_CODE);
  countryRef.current = country;

  const [customGrading, setCustomGrading] = useState<Record<
    string,
    unknown
  > | null>(null);
  const customGradingRef = useRef<Record<string, unknown> | null>(null);
  customGradingRef.current = customGrading;

  const defaultTargetCfu =
    COUNTRY_PRESET_MAP[DEFAULT_COUNTRY_CODE]?.defaultTargetCredits ?? 180;
  const [totalTargetCFU, setTotalTargetCFU] =
    useState<number>(defaultTargetCfu);
  const totalTargetCFURef = useRef<number>(defaultTargetCfu);
  totalTargetCFURef.current = totalTargetCFU;

  const [profileMeta, setProfileMeta] = useState<UserProfileMeta>(() =>
    createEmptyProfileMeta(defaultTargetCfu)
  );
  const profileMetaRef = useRef<UserProfileMeta>(profileMeta);
  profileMetaRef.current = profileMeta;

  // Refs for safe Firestore merges, hydration tracking, and serialized writes
  const rawCoursesMapRef = useRef<Map<string, Record<string, unknown>>>(
    new Map()
  );
  const rawAssignmentsMapRef = useRef<Map<string, Record<string, unknown>>>(
    new Map()
  );
  const userMetaRef = useRef<Record<string, unknown>>({});
  const dataRef = useRef<AcademicData>(EMPTY_DATA);
  dataRef.current = data;

  const userInfoRef = useRef(userInfo);
  userInfoRef.current = userInfo;

  const snapshotUnsubRef = useRef<(() => void) | null>(null);
  const authUnsubRef = useRef<(() => void) | null>(null);
  const hasInitialServerSnapshotRef = useRef(false);
  const isPushInFlightRef = useRef(false);
  const hasQueuedPushRef = useRef(false);
  const activePushPromiseRef = useRef<Promise<{
    ok: boolean;
    error?: string;
  }> | null>(null);
  const pendingLocalMutationsRef = useRef(false);
  const pendingPreferencesMutationRef = useRef(false);
  const lastLocalWriteAtRef = useRef(0);
  const [presenceHydratedTick, setPresenceHydratedTick] = useState(0);
  const deletedBeforeHydrationRef = useRef<{
    courses: Set<string>;
    sessions: Set<string>;
    exams: Set<string>;
    schoolLinks: Set<string>;
  }>({
    courses: new Set(),
    sessions: new Set(),
    exams: new Set(),
    schoolLinks: new Set(),
  });

  // Listen to OS color-scheme & reduced-motion changes live
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const onDarkChange = (e: MediaQueryListEvent) =>
      setSystemPrefersDark(e.matches);
    const onMotionChange = (e: MediaQueryListEvent) =>
      setSystemPrefersReducedMotion(e.matches);

    setSystemPrefersDark(darkQuery.matches);
    setSystemPrefersReducedMotion(motionQuery.matches);

    if (typeof darkQuery.addEventListener === "function") {
      darkQuery.addEventListener("change", onDarkChange);
      motionQuery.addEventListener("change", onMotionChange);
      return () => {
        darkQuery.removeEventListener("change", onDarkChange);
        motionQuery.removeEventListener("change", onMotionChange);
      };
    }

    darkQuery.addListener(onDarkChange);
    motionQuery.addListener(onMotionChange);
    return () => {
      darkQuery.removeListener(onDarkChange);
      motionQuery.removeListener(onMotionChange);
    };
  }, []);

  // Apply theme and reduced-motion attributes to <html> and mirror localStorage
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", resolvedTheme);
    if (resolvedTheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    root.removeAttribute("data-density");
    root.setAttribute(
      "data-reduce-motion",
      resolvedReducedMotion ? "true" : "false"
    );

    try {
      if (preferences.theme === "system") {
        window.localStorage.removeItem(PREFERENCE_STORAGE_KEYS.theme);
      } else {
        window.localStorage.setItem(
          PREFERENCE_STORAGE_KEYS.theme,
          preferences.theme
        );
      }
      window.localStorage.removeItem("unisphere_spacing");
      if (preferences.reducedMotion === "on") {
        window.localStorage.setItem(
          PREFERENCE_STORAGE_KEYS.reducedMotion,
          "1"
        );
      } else if (preferences.reducedMotion === "off") {
        window.localStorage.setItem(
          PREFERENCE_STORAGE_KEYS.reducedMotion,
          "0"
        );
      } else {
        window.localStorage.removeItem(PREFERENCE_STORAGE_KEYS.reducedMotion);
      }
    } catch {
      // Ignore storage restriction
    }
  }, [
    preferences.theme,
    preferences.reducedMotion,
    resolvedTheme,
    resolvedReducedMotion,
  ]);

  // Keep URL synchronized with active tab, active course, study view, and settings section
  useEffect(() => {
    const nextUrl = resolveRouteUrl(
      activeTab,
      studyView,
      settingsSection,
      activeCourseId
    );
    if (window.location.pathname + window.location.search !== nextUrl) {
      if (pendingHistoryPushRef.current) {
        pendingHistoryPushRef.current = false;
        window.history.pushState(null, "", nextUrl);
      } else {
        window.history.replaceState(null, "", nextUrl);
      }
    } else {
      pendingHistoryPushRef.current = false;
    }
  }, [activeTab, activeCourseId, studyView, settingsSection]);

  useEffect(() => {
    const onPopState = () => {
      pendingHistoryPushRef.current = false;
      const nextTab = tabFromPathname();
      if (nextTab) setActiveTabState(nextTab);
      setActiveCourseIdState(
        nextTab === "courses" ? readInitialCourseId() : null
      );
      setStudyViewState(readInitialStudyView());
      setSettingsSectionState(resolveSettingsSection(window.location.search));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const persistLocalCache = useCallback(
    (sliceOverride?: Partial<WorkspaceSlice>) => {
      const uid = userInfoRef.current?.uid;
      if (!uid) return;
      const cur = dataRef.current;
      const meta = profileMetaRef.current;
      saveCachedWorkspace(uid, {
        courses: sliceOverride?.courses ?? cur.courses,
        sessions: sliceOverride?.sessions ?? cur.sessions,
        exams: sliceOverride?.exams ?? cur.exams,
        schoolLinks: sliceOverride?.schoolLinks ?? cur.schoolLinks,
        programLengthYears:
          sliceOverride?.programLengthYears !== undefined
            ? sliceOverride.programLengthYears
            : programLengthYearsRef.current,
        country: sliceOverride?.country ?? countryRef.current,
        customGrading:
          sliceOverride?.customGrading !== undefined
            ? sliceOverride.customGrading
            : customGradingRef.current,
        totalTargetCFU:
          sliceOverride?.totalTargetCFU ?? totalTargetCFURef.current,
        preferences: sliceOverride?.preferences ?? preferencesRef.current,
        calendarIntegrations:
          sliceOverride?.calendarIntegrations ?? calendarIntegrationsRef.current,
        name: sliceOverride?.name ?? meta.name,
        institution: sliceOverride?.institution ?? meta.institution,
        degreeName: sliceOverride?.degreeName ?? meta.degreeName,
        degreeType: sliceOverride?.degreeType ?? meta.degreeType,
        degreeLevel: sliceOverride?.degreeLevel ?? meta.degreeLevel,
        thesisPointsExpected:
          sliceOverride?.thesisPointsExpected !== undefined
            ? sliceOverride.thesisPointsExpected
            : meta.thesisPointsExpected,
        studentId: sliceOverride?.studentId ?? meta.studentId,
        weeklyGoalHours:
          sliceOverride?.weeklyGoalHours ?? meta.weeklyGoalHours,
        pendingPrefs:
          sliceOverride?.pendingPrefs !== undefined
            ? sliceOverride.pendingPrefs
            : pendingPreferencesMutationRef.current,
      });
    },
    []
  );

  const flushCloudSync = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const u = userInfoRef.current;
    if (!u || !db || u.uid === "local-dev-user") return { ok: true };
    if (!hasInitialServerSnapshotRef.current) {
      pendingLocalMutationsRef.current = true;
      return { ok: true };
    }

    if (isPushInFlightRef.current && activePushPromiseRef.current) {
      hasQueuedPushRef.current = true;
      return activePushPromiseRef.current;
    }

    isPushInFlightRef.current = true;
    setSyncStatus("syncing");
    setSyncError(null);

    const runPushLoop = async (): Promise<{ ok: boolean; error?: string }> => {
      try {
        do {
          hasQueuedPushRef.current = false;
          const current = dataRef.current;
          const streak = getCurrentAndLongestStreak(current.sessions);
          const writtenAt = await withTimeout(
            pushUserWorkspaceToCloud({
              uid: u.uid,
              email: u.email,
              displayName: u.displayName,
              userMeta: userMetaRef.current,
              courses: current.courses,
              sessions: current.sessions,
              exams: current.exams,
              schoolLinks: current.schoolLinks,
              rawCoursesMap: rawCoursesMapRef.current,
              rawAssignmentsMap: rawAssignmentsMapRef.current,
              streakDays: streak.current,
              isStudying: false,
            }),
            CLOUD_WRITE_TIMEOUT_MS,
            "Cloud sync timed out. Your changes are kept locally and you can retry."
          );
          lastLocalWriteAtRef.current = Math.max(
            lastLocalWriteAtRef.current,
            writtenAt
          );
        } while (hasQueuedPushRef.current);

        setPendingSyncFlag(u.uid, false);
        pendingLocalMutationsRef.current = false;
        pendingPreferencesMutationRef.current = false;
        persistLocalCache({ pendingPrefs: false });
        setSyncError(null);
        setSyncStatus("synced");
        return { ok: true };
      } catch (err: unknown) {
        console.warn("Failed to sync workspace to Firestore:", err);
        const rawMsg =
          err instanceof Error && err.message ? err.message : String(err || "");
        const errCode =
          err && typeof err === "object" && "code" in err
            ? String((err as { code?: unknown }).code || "")
            : "";
        const msg =
          errCode === "permission-denied"
            ? `Cloud write denied on users/${u.uid} (${rawMsg}). Publish firestore.rules to Firebase Console.`
            : rawMsg ||
              "Could not save changes to the cloud. Changes are saved locally.";
        setSyncError(msg);
        setSyncStatus("error");
        return { ok: false, error: msg };
      } finally {
        isPushInFlightRef.current = false;
        activePushPromiseRef.current = null;
        if (hasQueuedPushRef.current) {
          hasQueuedPushRef.current = false;
          void flushCloudSync();
        }
      }
    };

    const promise = runPushLoop();
    activePushPromiseRef.current = promise;
    return promise;
  }, [persistLocalCache]);

  const retrySync = useCallback(() => {
    void flushCloudSync();
  }, [flushCloudSync]);

  const refreshSquadsAndFriends = useCallback(
    async (uid: string, email: string, displayName: string) => {
      try {
        const res = await loadSquadsAndFriends(uid, email, displayName);
        const next = {
          ...dataRef.current,
          studyGroups: res.studyGroups,
          friends: res.friends,
          friendRequests: res.friendRequests,
        };
        dataRef.current = next;
        setData(next);
        setPresenceHydratedTick((t) => t + 1);
      } catch {
        // Ignore transient squad fetch errors
      }
    },
    []
  );

  // Firebase Auth + Firestore onSnapshot subscription (with automatic localhost bypass for local dev)
  useEffect(() => {
    const activateLocalDevSession = () => {
      const uid = "local-dev-user";
      const email = "dev@localhost";
      const displayName = "Local Dev";
      activeUid = uid;
      hasInitialServerSnapshotRef.current = true;

      try {
        window.localStorage.setItem(SESSION_EMAIL_KEY, email);
      } catch {
        // Ignore
      }

      const nextUserInfo = { uid, email, displayName };
      userInfoRef.current = nextUserInfo;
      setUserInfo(nextUserInfo);
      setAuthProviderInfo({ hasPasswordProvider: false, oauthProvider: null });

      const cached = readCachedWorkspace(uid);
      const shouldSeed =
        !cached ||
        (cached.courses.length === 0 &&
          cached.sessions.length === 0 &&
          cached.exams.length === 0);

      if (cached?.preferences) {
        preferencesRef.current = cached.preferences;
        setPreferences(cached.preferences);
      }
      if (cached?.calendarIntegrations) {
        calendarIntegrationsRef.current = cached.calendarIntegrations;
        setCalendarIntegrations(cached.calendarIntegrations);
      }

      const resolvedCountry = cached?.country ?? countryRef.current;
      const resolvedCustomGrading =
        cached?.customGrading !== undefined
          ? cached.customGrading
          : customGradingRef.current;
      const resolvedTotalTargetCFU =
        cached?.totalTargetCFU ?? totalTargetCFURef.current;
      const resolvedProgramLengthYears =
        cached?.programLengthYears !== undefined
          ? cached.programLengthYears
          : programLengthYearsRef.current;

      const resolvedMeta = buildProfileMeta({
        rawData: {
          name: cached?.name ?? displayName,
          email,
          institution: cached?.institution ?? "Localhost University",
          degreeName: cached?.degreeName ?? "Computer Science",
          degreeType: cached?.degreeType ?? "Bachelor",
          degreeLevel: cached?.degreeLevel ?? "3 years",
          weeklyGoalHours: cached?.weeklyGoalHours ?? 20,
        },
        userInfo: nextUserInfo,
        country: resolvedCountry,
        customGrading: resolvedCustomGrading,
        totalTargetCFU: resolvedTotalTargetCFU,
        programLengthYears: resolvedProgramLengthYears,
      });
      profileMetaRef.current = resolvedMeta;
      setProfileMeta(resolvedMeta);

      if (shouldSeed) {
        const seed = buildLocalDevSeedData();
        const seededData: AcademicData = {
          ...EMPTY_DATA,
          courses: seed.courses,
          sessions: seed.sessions,
          exams: seed.exams,
          schoolLinks:
            cached && cached.schoolLinks.length > 0
              ? cached.schoolLinks
              : seed.schoolLinks,
        };
        dataRef.current = seededData;
        setData(seededData);
        setExternalCalendarEvents(seed.externalCalendarEvents);

        saveCachedWorkspace(uid, {
          ...seededData,
          name: resolvedMeta.name,
          institution: resolvedMeta.institution,
          degreeName: resolvedMeta.degreeName,
          degreeType: resolvedMeta.degreeType,
          degreeLevel: resolvedMeta.degreeLevel,
          weeklyGoalHours: resolvedMeta.weeklyGoalHours,
          country: resolvedCountry,
          customGrading: resolvedCustomGrading,
          totalTargetCFU: resolvedTotalTargetCFU,
          programLengthYears: resolvedProgramLengthYears,
          preferences: preferencesRef.current,
          calendarIntegrations: calendarIntegrationsRef.current,
        });
      } else {
        const cachedData: AcademicData = {
          ...EMPTY_DATA,
          courses: cached.courses,
          sessions: cached.sessions,
          exams: cached.exams,
          schoolLinks: cached.schoolLinks,
        };
        dataRef.current = cachedData;
        setData(cachedData);

        const integrations = calendarIntegrationsRef.current;
        const hasExternalFeed =
          Boolean(integrations.googleConnected) ||
          integrations.externalFeeds.length > 0 ||
          Boolean(integrations.moodle?.connected);
        if (!hasExternalFeed) {
          setExternalCalendarEvents(buildLocalDevSeedData().externalCalendarEvents);
        }
        clearCachedExternalEvents(uid);
      }

      setAuthStatus("authenticated");
      setSyncStatus("local");
      setCalendarHydratedTick((t) => t + 1);
    };

    let activeUid = "";
    let offlineFallbackTimer: number | null = null;

    if (!auth) {
      if (isLocalhostOrigin()) {
        activateLocalDevSession();
        return;
      }
      setAuthStatus("unauthenticated");
      window.location.replace("/pages/login.html#login");
      return;
    }

    const applySnapshotData = (
      uid: string,
      exists: boolean,
      rawData: Record<string, unknown> | null,
      isInitial: boolean
    ) => {
      const hadPending =
        pendingLocalMutationsRef.current || getPendingSyncFlag(uid);

      if (!exists || !rawData) {
        if (isInitial && isOAuthProviderUser(auth?.currentUser)) {
          window.location.replace("/pages/login.html#setup");
          return;
        }
        if (isInitial && hadPending) {
          void flushCloudSync();
        }
        setSyncStatus("synced");
        if (isInitial) {
          setPresenceHydratedTick((t) => t + 1);
          setCalendarHydratedTick((t) => t + 1);
        }
        return;
      }

      const remoteUpdatedAt = Number(rawData.updatedAt) || 0;
      if (
        !isInitial &&
        (isPushInFlightRef.current ||
          hasQueuedPushRef.current ||
          pendingLocalMutationsRef.current) &&
        remoteUpdatedAt > 0 &&
        remoteUpdatedAt < lastLocalWriteAtRef.current
      ) {
        return;
      }

      const nextUserMeta: Record<string, unknown> = { ...rawData };

      const rawCourses = Array.isArray(rawData.courses)
        ? (rawData.courses as Record<string, unknown>[])
        : [];
      rawCoursesMapRef.current = new Map(
        rawCourses.filter((c) => c && c.id).map((c) => [String(c.id), c])
      );

      const rawAssignments = Array.isArray(rawData.assignments)
        ? (rawData.assignments as Record<string, unknown>[])
        : [];
      rawAssignmentsMapRef.current = new Map(
        rawAssignments.filter((a) => a && a.id).map((a) => [String(a.id), a])
      );

      const parsedCourses = fromFirestoreCourses(rawData.courses);
      const parsedSessions = fromFirestoreStudyLogs(
        rawData.studyLogs,
        parsedCourses
      );
      const parsedExams = fromFirestoreAssignments(
        rawData.assignments,
        parsedCourses
      );
      const parsedLinks = fromFirestoreResourceLinks(rawData.resourceLinks);

      if (
        isInitial &&
        isOAuthProviderUser(auth?.currentUser) &&
        !isAcademicProfileComplete(rawData) &&
        parsedCourses.length === 0 &&
        parsedSessions.length === 0 &&
        parsedExams.length === 0
      ) {
        window.location.replace("/pages/login.html#setup");
        return;
      }

      let finalCourses = parsedCourses;
      let finalSessions = parsedSessions;
      let finalExams = parsedExams;
      let finalLinks = parsedLinks;
      let needsFlush = false;

      if (isInitial && hadPending) {
        const cur = dataRef.current;
        const del = deletedBeforeHydrationRef.current;
        finalCourses = mergeById(cur.courses, parsedCourses, del.courses);
        finalSessions = mergeById(cur.sessions, parsedSessions, del.sessions);
        finalExams = mergeById(cur.exams, parsedExams, del.exams);
        finalLinks = mergeById(cur.schoolLinks, parsedLinks, del.schoolLinks);
        needsFlush = true;
      }

      const parsedProgramLength = parseProgramLengthYears(rawData);
      programLengthYearsRef.current = parsedProgramLength;
      setProgramLengthYears(parsedProgramLength);

      const rawCountryStr =
        typeof rawData.country === "string"
          ? rawData.country.trim().toUpperCase()
          : "";
      const resolvedCountry =
        rawCountryStr && rawCountryStr in COUNTRY_PRESET_MAP
          ? rawCountryStr
          : DEFAULT_COUNTRY_CODE;
      const resolvedCustomGrading =
        resolvedCountry === "CUSTOM" && rawData.customGrading
          ? sanitizeCustomGrading(rawData.customGrading)
          : null;
      const rawTargetCfu = Number(rawData.totalTargetCFU);
      const resolvedTargetCfu =
        Number.isFinite(rawTargetCfu) &&
        rawTargetCfu >= 30 &&
        rawTargetCfu <= 1000
          ? Math.round(rawTargetCfu)
          : resolveGradingSystem({
              country: resolvedCountry,
              customGrading: resolvedCustomGrading,
            }).defaultTargetCredits;
      countryRef.current = resolvedCountry;
      setCountry(resolvedCountry);
      customGradingRef.current = resolvedCustomGrading;
      setCustomGrading(resolvedCustomGrading);
      totalTargetCFURef.current = resolvedTargetCfu;
      setTotalTargetCFU(resolvedTargetCfu);

      const hasRemotePrefs =
        Boolean(rawData.preferences) &&
        typeof rawData.preferences === "object" &&
        !Array.isArray(rawData.preferences);
      let resolvedPrefs = preferencesRef.current;
      if (isInitial && pendingPreferencesMutationRef.current) {
        nextUserMeta.preferences = preferencesRef.current;
        needsFlush = true;
      } else if (hasRemotePrefs) {
        resolvedPrefs = sanitizePreferences(rawData.preferences);
        preferencesRef.current = resolvedPrefs;
        setPreferences(resolvedPrefs);
        nextUserMeta.preferences = resolvedPrefs;
      }

      if (
        isInitial &&
        tabFromPathname() === "study" &&
        !hasExplicitStudyViewRef.current
      ) {
        setStudyViewState(resolvedPrefs.defaultStudyView);
      }

      const nextCalIntegrations = sanitizeCalendarIntegrations(
        rawData.calendarIntegrations
      );
      calendarIntegrationsRef.current = nextCalIntegrations;
      setCalendarIntegrations(nextCalIntegrations);
      nextUserMeta.calendarIntegrations = nextCalIntegrations;

      userMetaRef.current = nextUserMeta;

      const resolvedName =
        typeof rawData.name === "string" && rawData.name.trim()
          ? String(rawData.name).trim()
          : userInfoRef.current?.displayName ?? "";

      const nextUserInfo = userInfoRef.current
        ? userInfoRef.current.displayName !== resolvedName && resolvedName
          ? { ...userInfoRef.current, displayName: resolvedName }
          : userInfoRef.current
        : null;
      if (nextUserInfo && nextUserInfo !== userInfoRef.current) {
        userInfoRef.current = nextUserInfo;
        setUserInfo(nextUserInfo);
      }

      const nextProfileMeta = buildProfileMeta({
        rawData: nextUserMeta,
        userInfo: nextUserInfo,
        country: resolvedCountry,
        customGrading: resolvedCustomGrading,
        totalTargetCFU: resolvedTargetCfu,
        programLengthYears: parsedProgramLength,
      });
      profileMetaRef.current = nextProfileMeta;
      setProfileMeta(nextProfileMeta);

      const nextSlice: WorkspaceSlice = {
        courses: finalCourses,
        sessions: finalSessions,
        exams: finalExams,
        schoolLinks: finalLinks,
        programLengthYears: parsedProgramLength,
        country: resolvedCountry,
        customGrading: resolvedCustomGrading,
        totalTargetCFU: resolvedTargetCfu,
        preferences: resolvedPrefs,
        calendarIntegrations: nextCalIntegrations,
        name: nextProfileMeta.name,
        institution: nextProfileMeta.institution,
        degreeName: nextProfileMeta.degreeName,
        degreeType: nextProfileMeta.degreeType,
        degreeLevel: nextProfileMeta.degreeLevel,
        thesisPointsExpected: nextProfileMeta.thesisPointsExpected,
        studentId: nextProfileMeta.studentId,
        weeklyGoalHours: nextProfileMeta.weeklyGoalHours,
      };
      const nextData: AcademicData = {
        ...dataRef.current,
        courses: finalCourses,
        sessions: finalSessions,
        exams: finalExams,
        schoolLinks: finalLinks,
      };
      dataRef.current = nextData;
      setData(nextData);
      saveCachedWorkspace(uid, nextSlice);

      deletedBeforeHydrationRef.current = {
        courses: new Set(),
        sessions: new Set(),
        exams: new Set(),
        schoolLinks: new Set(),
      };

      if (needsFlush) {
        void flushCloudSync();
      } else {
        setSyncError(null);
        setSyncStatus("synced");
      }

      if (isInitial) {
        clearCachedExternalEvents(uid);
        setPresenceHydratedTick((t) => t + 1);
        setCalendarHydratedTick((t) => t + 1);
      }
    };

    const authUnsub = onAuthStateChanged(auth, (fbUser) => {
      if (snapshotUnsubRef.current) {
        snapshotUnsubRef.current();
        snapshotUnsubRef.current = null;
      }
      if (offlineFallbackTimer !== null) {
        window.clearTimeout(offlineFallbackTimer);
        offlineFallbackTimer = null;
      }

      if (!fbUser || !isUserAuthVerified(fbUser)) {
        if (isLocalhostOrigin()) {
          activateLocalDevSession();
          return;
        }
        const prevUid = activeUid || undefined;
        activeUid = "";
        hasInitialServerSnapshotRef.current = false;
        userInfoRef.current = null;
        programLengthYearsRef.current = null;
        countryRef.current = DEFAULT_COUNTRY_CODE;
        customGradingRef.current = null;
        totalTargetCFURef.current = defaultTargetCfu;
        const resetMeta = createEmptyProfileMeta(defaultTargetCfu);
        profileMetaRef.current = resetMeta;
        setUserInfo(null);
        setAuthProviderInfo({ hasPasswordProvider: true, oauthProvider: null });
        setProgramLengthYears(null);
        setCountry(DEFAULT_COUNTRY_CODE);
        setCustomGrading(null);
        setTotalTargetCFU(defaultTargetCfu);
        setProfileMeta(resetMeta);
        setAuthStatus("unauthenticated");
        clearAllUserBrowserStorage(prevUid);
        window.location.replace("/pages/login.html#login");
        return;
      }

      const uid = fbUser.uid;
      const email = (fbUser.email || "").toLowerCase().trim();
      const displayName = fbUser.displayName || email.split("@")[0] || "Student";
      activeUid = uid;
      hasInitialServerSnapshotRef.current = false;
      pendingLocalMutationsRef.current = false;

      try {
        window.localStorage.setItem(SESSION_EMAIL_KEY, email);
      } catch {
        // Ignore
      }

      const nextUserInfo = { uid, email, displayName };
      userInfoRef.current = nextUserInfo;
      setUserInfo(nextUserInfo);
      setAuthProviderInfo({
        hasPasswordProvider: hasPasswordAuthProvider(fbUser),
        oauthProvider: getOAuthProviderKey(fbUser),
      });

      // Hydrate immediately from local cache so reloads never flash blank data
      const cached = readCachedWorkspace(uid);
      if (cached) {
        const cachedData: AcademicData = {
          ...EMPTY_DATA,
          courses: cached.courses,
          sessions: cached.sessions,
          exams: cached.exams,
          schoolLinks: cached.schoolLinks,
        };
        dataRef.current = cachedData;
        setData(cachedData);
        if (cached.programLengthYears !== undefined) {
          programLengthYearsRef.current = cached.programLengthYears;
          setProgramLengthYears(cached.programLengthYears);
        }
        if (cached.country) {
          countryRef.current = cached.country;
          setCountry(cached.country);
        }
        if (cached.customGrading !== undefined) {
          customGradingRef.current = cached.customGrading;
          setCustomGrading(cached.customGrading);
        }
        if (cached.totalTargetCFU !== undefined) {
          totalTargetCFURef.current = cached.totalTargetCFU;
          setTotalTargetCFU(cached.totalTargetCFU);
        }
        if (cached.preferences) {
          preferencesRef.current = cached.preferences;
          setPreferences(cached.preferences);
          if (cached.pendingPrefs) {
            pendingPreferencesMutationRef.current = true;
          }
          if (
            tabFromPathname() === "study" &&
            !hasExplicitStudyViewRef.current
          ) {
            setStudyViewState(cached.preferences.defaultStudyView);
          }
        }
        if (cached.calendarIntegrations) {
          calendarIntegrationsRef.current = cached.calendarIntegrations;
          setCalendarIntegrations(cached.calendarIntegrations);
        }
        clearCachedExternalEvents(uid);
        const cachedMeta = buildProfileMeta({
          rawData: {
            name: cached.name ?? displayName,
            email,
            institution: cached.institution ?? "",
            degreeName: cached.degreeName ?? "",
            degreeType: cached.degreeType ?? "",
            degreeLevel: cached.degreeLevel ?? "",
            thesisPointsExpected: cached.thesisPointsExpected ?? null,
            studentId: cached.studentId ?? "",
            weeklyGoalHours: cached.weeklyGoalHours ?? 20,
          },
          userInfo: nextUserInfo,
          country: cached.country ?? countryRef.current,
          customGrading:
            cached.customGrading !== undefined
              ? cached.customGrading
              : customGradingRef.current,
          totalTargetCFU: cached.totalTargetCFU ?? totalTargetCFURef.current,
          programLengthYears:
            cached.programLengthYears !== undefined
              ? cached.programLengthYears
              : programLengthYearsRef.current,
        });
        profileMetaRef.current = cachedMeta;
        setProfileMeta(cachedMeta);
      } else {
        const initialMeta = buildProfileMeta({
          rawData: { name: displayName, email },
          userInfo: nextUserInfo,
          country: countryRef.current,
          customGrading: customGradingRef.current,
          totalTargetCFU: totalTargetCFURef.current,
          programLengthYears: programLengthYearsRef.current,
        });
        profileMetaRef.current = initialMeta;
        setProfileMeta(initialMeta);
      }

      setAuthStatus("authenticated");

      if (!db) {
        setSyncStatus("local");
        setCalendarHydratedTick((t) => t + 1);
        return;
      }

      setSyncStatus("syncing");
      setSyncError(null);

      // Run legacy migration asynchronously in background (at most once per session per UID)
      let alreadyMigrated = false;
      try {
        alreadyMigrated =
          window.sessionStorage.getItem(`${MIGRATED_SESSION_PREFIX}${uid}`) ===
          "1";
      } catch {
        // Ignore storage errors
      }
      if (!alreadyMigrated) {
        void runLegacyMigration({ authUser: fbUser, dbInstance: db })
          .then(() => {
            try {
              window.sessionStorage.setItem(
                `${MIGRATED_SESSION_PREFIX}${uid}`,
                "1"
              );
            } catch {
              // Ignore
            }
          })
          .catch(() => {});
      }

      const userRef = doc(db, "users", uid);
      let cachedSnap: {
        exists: boolean;
        data: Record<string, unknown> | null;
      } | null = null;

      offlineFallbackTimer = window.setTimeout(() => {
        if (activeUid !== uid || hasInitialServerSnapshotRef.current) return;
        hasInitialServerSnapshotRef.current = true;
        if (cachedSnap) {
          applySnapshotData(uid, cachedSnap.exists, cachedSnap.data, true);
        } else {
          if (pendingLocalMutationsRef.current || getPendingSyncFlag(uid)) {
            void flushCloudSync();
          }
          setPresenceHydratedTick((t) => t + 1);
          setCalendarHydratedTick((t) => t + 1);
        }
      }, 2500);

      snapshotUnsubRef.current = onSnapshot(
        userRef,
        { includeMetadataChanges: true },
        (snap) => {
          if (activeUid !== uid) return;
          if (snap.metadata.hasPendingWrites) return;

          const snapData = snap.exists()
            ? (snap.data() as Record<string, unknown>)
            : null;

          if (snap.metadata.fromCache && !hasInitialServerSnapshotRef.current) {
            cachedSnap = { exists: snap.exists(), data: snapData };
            return;
          }

          if (offlineFallbackTimer !== null) {
            window.clearTimeout(offlineFallbackTimer);
            offlineFallbackTimer = null;
          }

          const isInitial = !hasInitialServerSnapshotRef.current;
          hasInitialServerSnapshotRef.current = true;
          applySnapshotData(uid, snap.exists(), snapData, isInitial);
        },
        (err: unknown) => {
          console.warn("Firestore listener error:", err);
          if (offlineFallbackTimer !== null) {
            window.clearTimeout(offlineFallbackTimer);
            offlineFallbackTimer = null;
          }
          hasInitialServerSnapshotRef.current = true;
          const rawMsg =
            err instanceof Error && err.message
              ? err.message
              : String(err || "");
          const errCode =
            err && typeof err === "object" && "code" in err
              ? String((err as { code?: unknown }).code || "")
              : "";
          setSyncError(
            errCode === "permission-denied"
              ? `Cloud write/read denied on users/${uid} (${rawMsg}). Publish firestore.rules to Firebase Console.`
              : rawMsg || "Could not sync with Firestore."
          );
          setSyncStatus("error");
          setCalendarHydratedTick((t) => t + 1);
        }
      );

      // Squads & Friends are strictly opt-in via preferences.socialDiscoveryEnabled
      if (preferencesRef.current.socialDiscoveryEnabled) {
        void refreshSquadsAndFriends(uid, email, displayName);
      }
    });
    authUnsubRef.current = authUnsub;

    return () => {
      activeUid = "";
      authUnsub();
      authUnsubRef.current = null;
      if (snapshotUnsubRef.current) {
        snapshotUnsubRef.current();
        snapshotUnsubRef.current = null;
      }
      if (offlineFallbackTimer !== null) {
        window.clearTimeout(offlineFallbackTimer);
      }
    };
  }, [defaultTargetCfu, flushCloudSync, refreshSquadsAndFriends]);

  const updateWorkspace = useCallback(
    (
      updater: (prev: AcademicData) => WorkspaceSlice
    ): Promise<{ ok: boolean; error?: string }> => {
      const prev = dataRef.current;
      const nextSlice = updater(prev);
      const nextData: AcademicData = {
        ...prev,
        ...nextSlice,
      };
      dataRef.current = nextData;
      pendingLocalMutationsRef.current = true;
      lastLocalWriteAtRef.current = Date.now();

      const uid = userInfoRef.current?.uid;
      if (uid) {
        persistLocalCache(nextSlice);
        setPendingSyncFlag(uid, true);
      }

      setData(nextData);
      return flushCloudSync();
    },
    [flushCloudSync, persistLocalCache]
  );

  const setSettingsSection = useCallback((section: SettingsSection) => {
    pendingHistoryPushRef.current = true;
    setSettingsSectionState(section);
  }, []);

  const setStudyView = useCallback((nextView: StudyViewMode) => {
    pendingHistoryPushRef.current = true;
    hasExplicitStudyViewRef.current = true;
    setStudyViewState(nextView);
  }, []);

  const navigate = useCallback(
    (tab: NavTab, nextStudyView?: StudyViewMode, nextDate?: Date) => {
      pendingHistoryPushRef.current = true;
      setActiveTabState(tab);
      setActiveCourseIdState(null);
      if (tab === "study") {
        if (nextStudyView) {
          hasExplicitStudyViewRef.current = true;
          setStudyViewState(nextStudyView);
        } else {
          hasExplicitStudyViewRef.current = false;
          setStudyViewState(preferencesRef.current.defaultStudyView);
        }
      } else if (nextStudyView) {
        hasExplicitStudyViewRef.current = true;
        setStudyViewState(nextStudyView);
      }
      if (nextDate) setSelectedStudyDate(nextDate);
    },
    []
  );

  const navigateToCourse = useCallback((courseId: string) => {
    const cleanId = String(courseId || "").trim();
    if (!cleanId) return;
    pendingHistoryPushRef.current = true;
    setActiveTabState("courses");
    setActiveCourseIdState(cleanId);
  }, []);

  const navigateToSettings = useCallback((section?: SettingsSection) => {
    pendingHistoryPushRef.current = true;
    setActiveTabState("settings");
    setActiveCourseIdState(null);
    setSettingsSectionState(section ?? "general");
  }, []);

  const updatePreferences = useCallback(
    async (
      patch: Partial<UserPreferences>
    ): Promise<{ ok: boolean; error?: string }> => {
      const nextPrefs = sanitizePreferences({
        ...preferencesRef.current,
        ...patch,
      });
      preferencesRef.current = nextPrefs;
      setPreferences(nextPrefs);
      userMetaRef.current = {
        ...userMetaRef.current,
        preferences: nextPrefs,
      };
      pendingLocalMutationsRef.current = true;
      pendingPreferencesMutationRef.current = true;
      lastLocalWriteAtRef.current = Date.now();

      const uid = userInfoRef.current?.uid;
      if (uid) {
        persistLocalCache({ preferences: nextPrefs });
        setPendingSyncFlag(uid, true);
      }

      if (!db) {
        return { ok: true };
      }

      return await flushCloudSync();
    },
    [flushCloudSync, persistLocalCache]
  );

  const resolveGoogleAccessToken = useCallback(
    async (
      uid: string | undefined,
      email?: string,
      forceRefresh = false
    ): Promise<{
      ok: boolean;
      accessToken?: string;
      needsReconnect?: boolean;
      error?: string;
    }> => {
      if (!forceRefresh) {
        const cached = getCachedGoogleCalendarToken(uid);
        if (cached) {
          return { ok: true, accessToken: cached.accessToken };
        }
      } else {
        clearCachedGoogleCalendarToken();
      }

      if (!uid || uid === "local-dev-user") {
        return { ok: false, needsReconnect: true };
      }

      const secrets = await readPrivateCalendarSecrets(uid);
      if (!secrets.googleRefreshTokenEnc) {
        return { ok: false, needsReconnect: true };
      }

      const authHeaders = await getFirebaseAuthHeaders();
      const refreshRes = await refreshGoogleCalendarAccessToken({
        uid,
        encryptedRefreshToken: secrets.googleRefreshTokenEnc,
        authHeaders,
        email,
      });

      if (refreshRes.ok && refreshRes.accessToken) {
        if (refreshRes.encryptedRefreshToken) {
          void writePrivateCalendarSecrets(uid, {
            googleRefreshTokenEnc: refreshRes.encryptedRefreshToken,
          }).catch(() => {});
        }
        return { ok: true, accessToken: refreshRes.accessToken };
      }

      if (refreshRes.revoked) {
        void writePrivateCalendarSecrets(uid, {
          googleRefreshTokenEnc: null,
        }).catch(() => {});
        return {
          ok: false,
          needsReconnect: true,
          error: refreshRes.error,
        };
      }

      return {
        ok: false,
        needsReconnect: false,
        error: refreshRes.error,
      };
    },
    []
  );

  const runExternalCalendarSyncOnce = useCallback(
    async (options?: {
      silent?: boolean;
      overrideIntegrations?: CalendarIntegrationsConfig;
    }): Promise<{ ok: boolean; error?: string; googleNeedsReconnect?: boolean }> => {
      const cfg = options?.overrideIntegrations ?? calendarIntegrationsRef.current;
      const uid = userInfoRef.current?.uid;
      const now = new Date();
      const rangeStart = new Date(now.getFullYear(), now.getMonth() - 2, 1)
        .toISOString()
        .slice(0, 10);
      const rangeEnd = new Date(now.getFullYear(), now.getMonth() + 6, 28)
        .toISOString()
        .slice(0, 10);

      setSyncingCalendars(true);
      if (!options?.silent) setCalendarSyncNotice(null);

      const prevEvents = externalCalendarEventsRef.current;
      const enabledFeeds = (cfg.externalFeeds || []).filter((f) => f.enabled);
      const enabledFeedLabels = new Set(enabledFeeds.map((f) => f.name));

      try {
        // 1. Enabled inbound .ics feeds (Apple iCloud, Google iCal, etc.)
        const feedsTask = (async (): Promise<{
          events: UnifiedCalendarEvent[];
          error?: string;
        }> => {
          const results = await Promise.all(
            enabledFeeds.map(async (feed) => {
              const res = await fetchInboundExternalIcsFeed(
                feed,
                rangeStart,
                rangeEnd
              );
              if (res.ok) {
                return { events: res.events };
              }
              const feedSource =
                feed.provider === "google"
                  ? "google"
                  : feed.provider === "moodle"
                    ? "moodle"
                    : "apple";
              return {
                events: prevEvents.filter(
                  (e) =>
                    e.source === feedSource && e.providerLabel === feed.name
                ),
                error: res.error,
              };
            })
          );
          return {
            events: results.flatMap((r) => r.events),
            error: results.find((r) => r.error)?.error,
          };
        })();

        // 2. Google Calendar 2-way sync (with silent refresh-token renewal)
        const googleTask = (async (): Promise<{
          events: UnifiedCalendarEvent[];
          needsReconnect: boolean;
          error?: string;
        }> => {
          if (!cfg.googleConnected) {
            return { events: [], needsReconnect: false };
          }

          let googleInboundFetched = false;
          let needsReconnect = false;
          let googleError: string | undefined;
          const googleEvents: UnifiedCalendarEvent[] = [];

          const attemptWithToken = async (
            accessToken: string
          ): Promise<{
            tokenExpired?: boolean;
            error?: string;
          }> => {
            const calRes = await ensureUniSphereGoogleCalendar(
              accessToken,
              cfg.googleCalendarId
            );
            if (calRes.tokenExpired) {
              return { tokenExpired: true };
            }
            if (!calRes.ok || !calRes.calendarId) {
              return { error: calRes.error };
            }

            const pushRes = await syncUniSphereToGoogleCalendar({
              accessToken,
              calendarId: calRes.calendarId,
              courses: dataRef.current.courses,
              exams: dataRef.current.exams,
              sessions: dataRef.current.sessions,
              preferences: preferencesRef.current,
            });
            if (pushRes.tokenExpired) {
              return { tokenExpired: true };
            }
            if (pushRes.ok) {
              lastOutboundFingerprintRef.current =
                computeOutboundCalendarFingerprint(
                  dataRef.current.courses,
                  dataRef.current.exams,
                  dataRef.current.sessions,
                  preferencesRef.current
                );
            }

            if (cfg.googleIncludeInbound) {
              const inRes = await fetchGoogleInboundEvents({
                accessToken,
                excludeCalendarId: calRes.calendarId,
                timeMinIso: rangeStart,
                timeMaxIso: rangeEnd,
              });
              if (inRes.tokenExpired) {
                return { tokenExpired: true };
              }
              if (inRes.ok) {
                googleEvents.push(...inRes.events);
                googleInboundFetched = true;
              } else if (inRes.error) {
                return { error: inRes.error };
              }
            }
            return {};
          };

          const firstTok = await resolveGoogleAccessToken(
            uid,
            cfg.googleEmail,
            false
          );
          if (!firstTok.ok || !firstTok.accessToken) {
            needsReconnect = Boolean(firstTok.needsReconnect);
            googleError = firstTok.error;
          } else {
            const firstAttempt = await attemptWithToken(firstTok.accessToken);
            if (firstAttempt.tokenExpired) {
              const retryTok = await resolveGoogleAccessToken(
                uid,
                cfg.googleEmail,
                true
              );
              if (!retryTok.ok || !retryTok.accessToken) {
                needsReconnect = Boolean(retryTok.needsReconnect);
                googleError = retryTok.error;
              } else {
                const secondAttempt = await attemptWithToken(
                  retryTok.accessToken
                );
                if (secondAttempt.tokenExpired) {
                  needsReconnect = true;
                  googleError = "Google Calendar session expired.";
                } else if (secondAttempt.error) {
                  googleError = secondAttempt.error;
                }
              }
            } else if (firstAttempt.error) {
              googleError = firstAttempt.error;
            }
          }

          if (cfg.googleIncludeInbound && !googleInboundFetched) {
            googleEvents.push(
              ...prevEvents.filter(
                (e) =>
                  e.source === "google" &&
                  e.id.startsWith("google-") &&
                  !enabledFeedLabels.has(e.providerLabel || "")
              )
            );
          }

          return {
            events: googleEvents,
            needsReconnect,
            error: googleError,
          };
        })();

        // 3. Moodle calendar events (API token or ICS URL)
        const moodleTask = (async (): Promise<{
          events: UnifiedCalendarEvent[];
          error?: string;
        }> => {
          if (!cfg.moodle.connected) {
            return { events: [] };
          }
          const resolvedDefaultCredits =
            resolveGradingSystem({
              country: countryRef.current,
              customGrading: customGradingRef.current,
            }).defaultCourseCredits || 6;

          let moodleFetched = false;
          let moodleError: string | undefined;
          const moodleEvents: UnifiedCalendarEvent[] = [];

          if (cfg.moodle.mode === "api" && uid && cfg.moodle.siteUrl) {
            const secrets = await readPrivateCalendarSecrets(uid);
            if (secrets.moodleToken) {
              const mRes = await fetchMoodlePreview({
                mode: "api",
                siteUrl: cfg.moodle.siteUrl,
                token: secrets.moodleToken,
                defaultCredits: resolvedDefaultCredits,
                existingCourses: dataRef.current.courses,
                rangeStartIso: rangeStart,
                rangeEndIso: rangeEnd,
              });
              if (mRes.ok) {
                moodleEvents.push(...mRes.events);
                moodleFetched = true;
              } else {
                moodleError = mRes.error;
              }
            }
          } else if (cfg.moodle.mode === "ics" && cfg.moodle.calendarIcsUrl) {
            const mRes = await fetchMoodlePreview({
              mode: "ics",
              siteUrl: cfg.moodle.siteUrl,
              calendarIcsUrl: cfg.moodle.calendarIcsUrl,
              defaultCredits: resolvedDefaultCredits,
              existingCourses: dataRef.current.courses,
              rangeStartIso: rangeStart,
              rangeEndIso: rangeEnd,
            });
            if (mRes.ok) {
              moodleEvents.push(...mRes.events);
              moodleFetched = true;
            } else {
              moodleError = mRes.error;
            }
          }

          if (!moodleFetched) {
            moodleEvents.push(
              ...prevEvents.filter(
                (e) =>
                  e.source === "moodle" &&
                  !enabledFeedLabels.has(e.providerLabel || "")
              )
            );
          }

          return { events: moodleEvents, error: moodleError };
        })();

        // 4. Refresh Apple webcal:// Firestore snapshot
        const appleSnapshotTask =
          uid && cfg.appleFeedEnabled && cfg.appleFeedToken
            ? syncAppleFeedSnapshot({
                uid,
                token: cfg.appleFeedToken,
                courses: dataRef.current.courses,
                exams: dataRef.current.exams,
                sessions: dataRef.current.sessions,
                preferences: preferencesRef.current,
              }).catch(() => {})
            : Promise.resolve();

        const [feedsRes, googleRes, moodleRes] = await Promise.all([
          feedsTask,
          googleTask,
          moodleTask,
          appleSnapshotTask,
        ]);

        const collected: UnifiedCalendarEvent[] = [
          ...feedsRes.events,
          ...googleRes.events,
          ...moodleRes.events,
        ];
        const firstError = feedsRes.error || googleRes.error || moodleRes.error;
        const needsReconnect = googleRes.needsReconnect;

        setGoogleNeedsReconnect(Boolean(cfg.googleConnected && needsReconnect));
        setExternalCalendarEvents(collected);
        clearCachedExternalEvents(uid);
        lastCalendarSyncAtRef.current = Date.now();
        if (firstError && !options?.silent) {
          setCalendarSyncNotice(firstError);
        }
        return {
          ok: !firstError,
          error: firstError,
          googleNeedsReconnect: Boolean(cfg.googleConnected && needsReconnect),
        };
      } finally {
        setSyncingCalendars(false);
      }
    },
    [resolveGoogleAccessToken]
  );

  const syncExternalCalendars = useCallback(
    async (options?: {
      silent?: boolean;
      overrideIntegrations?: CalendarIntegrationsConfig;
    }): Promise<{ ok: boolean; error?: string; googleNeedsReconnect?: boolean }> => {
      if (calendarSyncInFlightRef.current) {
        const existing = pendingCalendarSyncRef.current;
        pendingCalendarSyncRef.current = {
          silent:
            existing !== null
              ? Boolean(existing.silent && options?.silent)
              : options?.silent,
          overrideIntegrations:
            options?.overrideIntegrations ?? existing?.overrideIntegrations,
        };
        return calendarSyncInFlightRef.current;
      }

      const run = (async () => {
        let latest = await runExternalCalendarSyncOnce(options);
        while (pendingCalendarSyncRef.current) {
          const nextOpts = pendingCalendarSyncRef.current;
          pendingCalendarSyncRef.current = null;
          latest = await runExternalCalendarSyncOnce(nextOpts);
        }
        return latest;
      })().finally(() => {
        if (calendarSyncInFlightRef.current === run) {
          calendarSyncInFlightRef.current = null;
        }
      });

      calendarSyncInFlightRef.current = run;
      return run;
    },
    [runExternalCalendarSyncOnce]
  );

  const updateCalendarIntegrations = useCallback(
    async (
      patchOrUpdater:
        | Partial<CalendarIntegrationsConfig>
        | ((prev: CalendarIntegrationsConfig) => CalendarIntegrationsConfig)
    ): Promise<{ ok: boolean; error?: string }> => {
      const prev = calendarIntegrationsRef.current;
      const rawNext =
        typeof patchOrUpdater === "function"
          ? patchOrUpdater(prev)
          : { ...prev, ...patchOrUpdater };
      const next = sanitizeCalendarIntegrations(rawNext);
      calendarIntegrationsRef.current = next;
      setCalendarIntegrations(next);
      if (!next.googleConnected) {
        setGoogleNeedsReconnect(false);
      }
      userMetaRef.current = {
        ...userMetaRef.current,
        calendarIntegrations: next,
      };
      pendingLocalMutationsRef.current = true;
      lastLocalWriteAtRef.current = Date.now();

      const uid = userInfoRef.current?.uid;
      if (uid) {
        persistLocalCache({ calendarIntegrations: next });
      }
      if (uid && next.appleFeedEnabled && next.appleFeedToken) {
        await syncAppleFeedSnapshot({
          uid,
          token: next.appleFeedToken,
          courses: dataRef.current.courses,
          exams: dataRef.current.exams,
          sessions: dataRef.current.sessions,
          preferences: preferencesRef.current,
        }).catch(() => {});
      }

      if (!db || uid === "local-dev-user") {
        return { ok: true };
      }
      return await flushCloudSync();
    },
    [flushCloudSync, persistLocalCache]
  );

  const reconnectGoogleCalendar = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const uid = userInfoRef.current?.uid;
    const authRes = await connectGoogleCalendarPopup(uid, {
      getAuthHeaders: getFirebaseAuthHeaders,
    });
    if (!authRes.ok || !authRes.accessToken) {
      return {
        ok: false,
        error: authRes.error || "Google Calendar authorization failed.",
      };
    }

    if (uid && authRes.encryptedRefreshToken) {
      await writePrivateCalendarSecrets(uid, {
        googleRefreshTokenEnc: authRes.encryptedRefreshToken,
      }).catch(() => {});
    }

    const prev = calendarIntegrationsRef.current;
    const knownCalendarId = resolveKnownGoogleCalendarId(
      prev.googleEmail,
      authRes.email,
      prev.googleCalendarId
    );
    const calRes = await ensureUniSphereGoogleCalendar(
      authRes.accessToken,
      knownCalendarId
    );
    if (!calRes.ok || !calRes.calendarId) {
      return {
        ok: false,
        error: calRes.error || "Could not access UniSphere Google Calendar.",
      };
    }

    const nextEmail =
      authRes.email || (knownCalendarId ? prev.googleEmail : undefined);
    const nextIntegrations: CalendarIntegrationsConfig = {
      ...prev,
      googleConnected: true,
      googleEmail: nextEmail,
      googleCalendarId: calRes.calendarId,
    };

    if (
      prev.googleConnected !== nextIntegrations.googleConnected ||
      prev.googleEmail !== nextIntegrations.googleEmail ||
      prev.googleCalendarId !== nextIntegrations.googleCalendarId
    ) {
      await updateCalendarIntegrations(nextIntegrations);
    }

    setGoogleNeedsReconnect(false);
    const syncRes = await syncExternalCalendars({
      silent: false,
      overrideIntegrations: nextIntegrations,
    });
    return { ok: syncRes.ok, error: syncRes.error };
  }, [syncExternalCalendars, updateCalendarIntegrations]);

  const importMoodleCourses = useCallback(
    (candidates: readonly MoodleCourseCandidate[]): number => {
      const existing = dataRef.current.courses;
      const existingMoodleIds = new Set(
        existing
          .map((c) => c.moodleCourseId)
          .filter((id): id is number => typeof id === "number")
      );
      const existingNames = new Set(
        existing.map((c) => c.name.trim().toLowerCase())
      );
      const fresh = candidates.filter((cand) => {
        if (cand.moodleCourseId !== null && existingMoodleIds.has(cand.moodleCourseId)) {
          return false;
        }
        return !existingNames.has(cand.name.trim().toLowerCase());
      });
      if (fresh.length === 0) return 0;

      const created = buildCoursesFromMoodleCandidates(fresh, existing.length).map(
        (course, idx) => ({
          id: `course-moodle-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          ...course,
        })
      );

      void updateWorkspace((prev) => ({
        courses: [...created, ...prev.courses],
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
      return created.length;
    },
    [updateWorkspace]
  );

  const updateProfileMeta = useCallback(
    async (
      patch: Partial<UserProfileMeta>
    ): Promise<{ ok: boolean; error?: string }> => {
      const prevMeta = profileMetaRef.current;

      let nextName = prevMeta.name;
      if (patch.name !== undefined) {
        const cleanName = sanitizeTextInput(patch.name, 120);
        if (!cleanName) {
          return { ok: false, error: "Display name cannot be empty." };
        }
        nextName = cleanName;
      }

      const nextCountry =
        patch.country !== undefined
          ? (() => {
              const upper = String(patch.country).trim().toUpperCase();
              return upper in COUNTRY_PRESET_MAP
                ? upper
                : DEFAULT_COUNTRY_CODE;
            })()
          : prevMeta.country;

      let nextCustomGrading = prevMeta.customGrading;
      if (nextCountry !== "CUSTOM") {
        nextCustomGrading = null;
      } else if (patch.customGrading !== undefined) {
        nextCustomGrading = patch.customGrading
          ? sanitizeCustomGrading(patch.customGrading)
          : null;
      }

      let nextProgramLength = prevMeta.programLengthYears;
      let nextDegreeLevel = prevMeta.degreeLevel;
      if (patch.programLengthYears !== undefined) {
        if (patch.programLengthYears === null) {
          nextProgramLength = null;
          nextDegreeLevel = "";
        } else {
          const clamped = clampProgramYears(patch.programLengthYears, 3);
          nextProgramLength = clamped;
          nextDegreeLevel = formatProgramLength(clamped);
        }
      } else if (patch.degreeLevel !== undefined) {
        nextDegreeLevel = sanitizeTextInput(patch.degreeLevel, 64);
        nextProgramLength = parseProgramLengthYears(nextDegreeLevel);
      }

      const nextTargetCfu =
        patch.totalTargetCFU !== undefined &&
        Number.isFinite(Number(patch.totalTargetCFU))
          ? Math.min(600, Math.max(30, Math.round(Number(patch.totalTargetCFU))))
          : prevMeta.totalTargetCFU;

      const nextThesisPoints =
        patch.thesisPointsExpected !== undefined
          ? patch.thesisPointsExpected === null
            ? null
            : Number.isFinite(Number(patch.thesisPointsExpected))
              ? Math.min(
                  100,
                  Math.max(
                    0,
                    Math.round(Number(patch.thesisPointsExpected) * 100) / 100
                  )
                )
              : prevMeta.thesisPointsExpected
          : prevMeta.thesisPointsExpected;

      const nextWeeklyGoalHours =
        patch.weeklyGoalHours !== undefined &&
        Number.isFinite(Number(patch.weeklyGoalHours))
          ? Math.min(
              168,
              Math.max(1, Math.round(Number(patch.weeklyGoalHours)))
            )
          : prevMeta.weeklyGoalHours;

      const nextMeta: UserProfileMeta = {
        name: nextName,
        email: prevMeta.email,
        institution:
          patch.institution !== undefined
            ? sanitizeTextInput(patch.institution, 160)
            : prevMeta.institution,
        degreeName:
          patch.degreeName !== undefined
            ? sanitizeTextInput(patch.degreeName, 160)
            : prevMeta.degreeName,
        degreeType:
          patch.degreeType !== undefined
            ? sanitizeTextInput(patch.degreeType, 64)
            : prevMeta.degreeType,
        degreeLevel: nextDegreeLevel,
        programLengthYears: nextProgramLength,
        totalTargetCFU: nextTargetCfu,
        thesisPointsExpected: nextThesisPoints,
        studentId:
          patch.studentId !== undefined
            ? sanitizeTextInput(patch.studentId, 64)
            : prevMeta.studentId,
        country: nextCountry,
        customGrading: nextCustomGrading,
        weeklyGoalHours: nextWeeklyGoalHours,
      };

      profileMetaRef.current = nextMeta;
      setProfileMeta(nextMeta);

      programLengthYearsRef.current = nextProgramLength;
      setProgramLengthYears(nextProgramLength);
      countryRef.current = nextCountry;
      setCountry(nextCountry);
      customGradingRef.current = nextCustomGrading;
      setCustomGrading(nextCustomGrading);
      totalTargetCFURef.current = nextTargetCfu;
      setTotalTargetCFU(nextTargetCfu);

      if (patch.name !== undefined && userInfoRef.current) {
        const updatedInfo = {
          ...userInfoRef.current,
          displayName: nextName,
        };
        userInfoRef.current = updatedInfo;
        setUserInfo(updatedInfo);
        if (auth?.currentUser) {
          await updateProfile(auth.currentUser, {
            displayName: nextName,
          }).catch(() => {});
        }
      }

      userMetaRef.current = {
        ...userMetaRef.current,
        name: nextMeta.name,
        institution: nextMeta.institution,
        degreeName: nextMeta.degreeName,
        degreeType: nextMeta.degreeType,
        degreeLevel: nextMeta.degreeLevel,
        totalTargetCFU: nextMeta.totalTargetCFU,
        thesisPointsExpected: nextMeta.thesisPointsExpected,
        studentId: nextMeta.studentId,
        country: nextMeta.country,
        customGrading: nextMeta.customGrading,
        weeklyGoalHours: nextMeta.weeklyGoalHours,
      };

      pendingLocalMutationsRef.current = true;
      lastLocalWriteAtRef.current = Date.now();

      const uid = userInfoRef.current?.uid;
      if (uid) {
        persistLocalCache({
          programLengthYears: nextMeta.programLengthYears,
          country: nextMeta.country,
          customGrading: nextMeta.customGrading,
          totalTargetCFU: nextMeta.totalTargetCFU,
          name: nextMeta.name,
          institution: nextMeta.institution,
          degreeName: nextMeta.degreeName,
          degreeType: nextMeta.degreeType,
          degreeLevel: nextMeta.degreeLevel,
          thesisPointsExpected: nextMeta.thesisPointsExpected,
          studentId: nextMeta.studentId,
          weeklyGoalHours: nextMeta.weeklyGoalHours,
        });
        setPendingSyncFlag(uid, true);
      }

      const syncRes = await flushCloudSync();
      return syncRes.ok
        ? { ok: true }
        : { ok: false, error: syncRes.error || "Could not save profile." };
    },
    [flushCloudSync, persistLocalCache]
  );

  const importWorkspaceBackup = useCallback(
    async (
      backup: ValidatedBackup,
      mode: "merge" | "replace"
    ): Promise<{ ok: boolean; error?: string }> => {
      if (mode === "merge") {
        const merged = mergeWorkspaceBackup(dataRef.current, backup);
        return await updateWorkspace(() => merged);
      }

      // Replace mode: overwrite all 4 workspace slices and restore profile & preferences if present
      rawCoursesMapRef.current = new Map();
      rawAssignmentsMapRef.current = new Map();

      const nextCourses = Array.isArray(backup.courses) ? backup.courses : [];
      const nextSessions = Array.isArray(backup.sessions)
        ? backup.sessions
        : [];
      const nextExams = Array.isArray(backup.exams) ? backup.exams : [];
      const nextLinks = Array.isArray(backup.schoolLinks)
        ? backup.schoolLinks
        : [];

      const bp = backup.profile;
      const prevMeta = profileMetaRef.current;

      const resolvedCountry =
        bp?.country && String(bp.country).toUpperCase() in COUNTRY_PRESET_MAP
          ? String(bp.country).toUpperCase()
          : prevMeta.country;
      const resolvedCustomGrading =
        resolvedCountry === "CUSTOM"
          ? bp?.customGrading
            ? sanitizeCustomGrading(bp.customGrading)
            : prevMeta.customGrading
          : null;
      const resolvedDegreeLevel =
        typeof bp?.degreeLevel === "string"
          ? sanitizeTextInput(bp.degreeLevel, 64)
          : prevMeta.degreeLevel;
      const resolvedProgramYears = parseProgramLengthYears(resolvedDegreeLevel);
      const resolvedTargetCfu =
        typeof bp?.totalTargetCFU === "number" &&
        Number.isFinite(bp.totalTargetCFU)
          ? Math.min(600, Math.max(30, Math.round(bp.totalTargetCFU)))
          : prevMeta.totalTargetCFU;
      const resolvedThesis =
        bp?.thesisPointsExpected === null
          ? null
          : typeof bp?.thesisPointsExpected === "number" &&
              Number.isFinite(bp.thesisPointsExpected)
            ? Math.min(
                100,
                Math.max(0, Math.round(bp.thesisPointsExpected * 100) / 100)
              )
            : prevMeta.thesisPointsExpected;
      const resolvedWeeklyGoal =
        typeof bp?.weeklyGoalHours === "number" &&
        Number.isFinite(bp.weeklyGoalHours)
          ? Math.min(168, Math.max(1, Math.round(bp.weeklyGoalHours)))
          : prevMeta.weeklyGoalHours;
      const resolvedName =
        typeof bp?.name === "string" && bp.name.trim()
          ? sanitizeTextInput(bp.name, 120)
          : prevMeta.name;

      const nextMeta: UserProfileMeta = {
        name: resolvedName,
        email: prevMeta.email,
        institution:
          typeof bp?.institution === "string"
            ? sanitizeTextInput(bp.institution, 160)
            : prevMeta.institution,
        degreeName:
          typeof bp?.degreeName === "string"
            ? sanitizeTextInput(bp.degreeName, 160)
            : prevMeta.degreeName,
        degreeType:
          typeof bp?.degreeType === "string"
            ? sanitizeTextInput(bp.degreeType, 64)
            : prevMeta.degreeType,
        degreeLevel: resolvedDegreeLevel,
        programLengthYears: resolvedProgramYears,
        totalTargetCFU: resolvedTargetCfu,
        thesisPointsExpected: resolvedThesis,
        studentId:
          typeof bp?.studentId === "string"
            ? sanitizeTextInput(bp.studentId, 64)
            : prevMeta.studentId,
        country: resolvedCountry,
        customGrading: resolvedCustomGrading,
        weeklyGoalHours: resolvedWeeklyGoal,
      };

      const nextPrefs = backup.preferences
        ? sanitizePreferences(backup.preferences)
        : preferencesRef.current;

      profileMetaRef.current = nextMeta;
      setProfileMeta(nextMeta);
      programLengthYearsRef.current = resolvedProgramYears;
      setProgramLengthYears(resolvedProgramYears);
      countryRef.current = resolvedCountry;
      setCountry(resolvedCountry);
      customGradingRef.current = resolvedCustomGrading;
      setCustomGrading(resolvedCustomGrading);
      totalTargetCFURef.current = resolvedTargetCfu;
      setTotalTargetCFU(resolvedTargetCfu);

      preferencesRef.current = nextPrefs;
      setPreferences(nextPrefs);

      if (
        typeof bp?.name === "string" &&
        bp.name.trim() &&
        userInfoRef.current
      ) {
        const updatedInfo = {
          ...userInfoRef.current,
          displayName: resolvedName,
        };
        userInfoRef.current = updatedInfo;
        setUserInfo(updatedInfo);
        if (auth?.currentUser) {
          await updateProfile(auth.currentUser, {
            displayName: resolvedName,
          }).catch(() => {});
        }
      }

      userMetaRef.current = {
        ...userMetaRef.current,
        name: nextMeta.name,
        institution: nextMeta.institution,
        degreeName: nextMeta.degreeName,
        degreeType: nextMeta.degreeType,
        degreeLevel: nextMeta.degreeLevel,
        totalTargetCFU: nextMeta.totalTargetCFU,
        thesisPointsExpected: nextMeta.thesisPointsExpected,
        studentId: nextMeta.studentId,
        country: nextMeta.country,
        customGrading: nextMeta.customGrading,
        weeklyGoalHours: nextMeta.weeklyGoalHours,
        preferences: nextPrefs,
      };

      const nextData: AcademicData = {
        ...dataRef.current,
        courses: nextCourses,
        sessions: nextSessions,
        exams: nextExams,
        schoolLinks: nextLinks,
      };
      dataRef.current = nextData;
      setData(nextData);

      pendingLocalMutationsRef.current = true;
      pendingPreferencesMutationRef.current = true;
      lastLocalWriteAtRef.current = Date.now();

      const uid = userInfoRef.current?.uid;
      if (uid) {
        persistLocalCache({
          courses: nextCourses,
          sessions: nextSessions,
          exams: nextExams,
          schoolLinks: nextLinks,
          programLengthYears: nextMeta.programLengthYears,
          country: nextMeta.country,
          customGrading: nextMeta.customGrading,
          totalTargetCFU: nextMeta.totalTargetCFU,
          preferences: nextPrefs,
          name: nextMeta.name,
          institution: nextMeta.institution,
          degreeName: nextMeta.degreeName,
          degreeType: nextMeta.degreeType,
          degreeLevel: nextMeta.degreeLevel,
          thesisPointsExpected: nextMeta.thesisPointsExpected,
          studentId: nextMeta.studentId,
          weeklyGoalHours: nextMeta.weeklyGoalHours,
        });
        setPendingSyncFlag(uid, true);
      }

      if (!db) {
        return { ok: true };
      }

      return await flushCloudSync();
    },
    [flushCloudSync, persistLocalCache, updateWorkspace]
  );

  const toggleTheme = useCallback(() => {
    const nextTheme: ThemePreference =
      resolvedThemeRef.current === "dark" ? "light" : "dark";
    void updatePreferences({ theme: nextTheme });
  }, [updatePreferences]);

  const signOutUser = useCallback(async () => {
    const u = userInfoRef.current;
    if (
      u &&
      db &&
      hasInitialServerSnapshotRef.current &&
      preferencesRef.current.socialDiscoveryEnabled
    ) {
      const squadIdsFromMeta = Array.isArray(userMetaRef.current.squadIds)
        ? (userMetaRef.current.squadIds as unknown[])
            .map(String)
            .filter(Boolean)
        : [];
      const squadIdsFromGroups = dataRef.current.studyGroups
        .map((g) => g.id)
        .filter(Boolean);
      const allSquadIds = Array.from(
        new Set([...squadIdsFromMeta, ...squadIdsFromGroups])
      );
      await withTimeout(
        syncLivePresenceToCloud({
          uid: u.uid,
          displayName: profileMetaRef.current.name || u.displayName,
          squadIds: allSquadIds,
          hideLiveStatus: true,
          isStudying: false,
        }),
        1200,
        "Presence sign-out timeout"
      ).catch(() => {});
    }

    const uid = u?.uid;
    clearAllUserBrowserStorage(uid);
    if (auth) {
      await signOut(auth).catch(() => {});
    }
    window.location.replace(
      isLocalhostOrigin()
        ? "/pages/login.html?stay=1#login"
        : "/pages/login.html#login"
    );
  }, []);

  const changeUserPassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const user = auth?.currentUser ?? null;
      const email = (user?.email || userInfoRef.current?.email || "").trim();
      if (!user || !email) {
        return {
          ok: false,
          error:
            "You must be signed in with an email account to change your password.",
        };
      }
      if (!currentPassword) {
        return { ok: false, error: "Enter your current password." };
      }
      if (!newPassword || newPassword.length < 6) {
        return {
          ok: false,
          error: "New password must be at least 6 characters.",
        };
      }

      try {
        const credential = EmailAuthProvider.credential(email, currentPassword);
        await withTimeout(
          reauthenticateWithCredential(user, credential),
          12000,
          "Password verification timed out. Please try again."
        );
        await withTimeout(
          updatePassword(user, newPassword),
          12000,
          "Password update timed out. Please try again."
        );
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: mapFirebaseAuthError(err, "Could not update password."),
        };
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const email = (
      auth?.currentUser?.email ||
      userInfoRef.current?.email ||
      ""
    ).trim();
    if (!auth || !email) {
      return {
        ok: false,
        error: "No email address is associated with your account.",
      };
    }
    try {
      await withTimeout(
        sendPasswordResetEmail(auth, email),
        12000,
        "Password reset request timed out. Please try again."
      );
      return { ok: true };
    } catch (err: unknown) {
      return {
        ok: false,
        error: mapFirebaseAuthError(
          err,
          "Could not send password reset email."
        ),
      };
    }
  }, []);

  const deleteCurrentUserAccount = useCallback(
    async (
      currentPassword: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const currentUser = auth?.currentUser ?? null;
      if (!currentUser) {
        return {
          ok: false,
          error: "You must be signed in to permanently delete your account.",
        };
      }
      const uid = currentUser.uid;
      const res = await runAccountDeletion({
        authUser: currentUser,
        password: currentPassword,
        cleanupActiveListeners: () => {
          snapshotUnsubRef.current?.();
          snapshotUnsubRef.current = null;
          authUnsubRef.current?.();
          authUnsubRef.current = null;
        },
        clearBrowserStorage: () => {
          clearAllUserBrowserStorage(uid);
          try {
            window.localStorage.removeItem(PREFERENCE_STORAGE_KEYS.theme);
            window.localStorage.removeItem("unisphere_spacing");
            window.localStorage.removeItem(
              PREFERENCE_STORAGE_KEYS.reducedMotion
            );
          } catch {
            // Ignore storage restriction
          }
        },
      });

      if (res.ok) {
        window.location.replace("/pages/login.html#login");
        return { ok: true };
      }

      return {
        ok: false,
        error: res.error || "Could not delete your account. Please try again.",
      };
    },
    []
  );

  const addSession = useCallback(
    (input: Omit<StudySession, "id">) => {
      const id = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: [{ id, ...input }, ...prev.sessions],
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const updateSession = useCallback(
    (sessionId: string, patch: Partial<Omit<StudySession, "id">>) => {
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions.map((s) =>
          s.id === sessionId ? { ...s, ...patch } : s
        ),
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const deleteSession = useCallback(
    (sessionId: string) => {
      if (!hasInitialServerSnapshotRef.current) {
        deletedBeforeHydrationRef.current.sessions.add(sessionId);
      }
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions.filter((s) => s.id !== sessionId),
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const restoreSession = useCallback(
    (session: StudySession) => {
      deletedBeforeHydrationRef.current.sessions.delete(session.id);
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions.some((s) => s.id === session.id)
          ? prev.sessions
          : [session, ...prev.sessions],
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const addCourse = useCallback(
    (input: Omit<Course, "id">) => {
      const id = `course-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const cleanCourse: Course = { id, ...input };
      if (!cleanCourse.termStartDate) delete cleanCourse.termStartDate;
      if (!cleanCourse.termEndDate) delete cleanCourse.termEndDate;
      updateWorkspace((prev) => ({
        courses: [cleanCourse, ...prev.courses],
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const updateCourse = useCallback(
    (id: string, patch: Partial<Course>) => {
      updateWorkspace((prev) => ({
        courses: prev.courses.map((c) => {
          if (c.id !== id) return c;
          const next: Course = { ...c, ...patch };
          if ("termStartDate" in patch && !patch.termStartDate) {
            delete next.termStartDate;
          }
          if ("termEndDate" in patch && !patch.termEndDate) {
            delete next.termEndDate;
          }
          if ("notesMarkdown" in patch) {
            const cleanNotes = sanitizeCourseNotesMarkdown(patch.notesMarkdown);
            if (cleanNotes) {
              next.notesMarkdown = cleanNotes;
            } else {
              delete next.notesMarkdown;
            }
          }
          return next;
        }),
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const updateCourseNotes = useCallback(
    (id: string, notesMarkdown: string) => {
      updateCourse(id, { notesMarkdown });
    },
    [updateCourse]
  );

  const setCourseStatus = useCallback(
    (id: string, status: CourseStatus) => {
      updateWorkspace((prev) => ({
        courses: prev.courses.map((c) => (c.id === id ? { ...c, status } : c)),
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const completeCourseAndRemoveLectures = useCallback(
    async (
      courseId: string
    ): Promise<{ ok: boolean; googleNeedsReconnect?: boolean; error?: string }> => {
      const cur = dataRef.current;
      const nextCourses = cur.courses.map((c) =>
        c.id === courseId
          ? { ...c, status: "completed" as CourseStatus, syncToCalendar: false }
          : c
      );

      updateWorkspace((prev) => ({
        courses: prev.courses.map((c) =>
          c.id === courseId
            ? { ...c, status: "completed" as CourseStatus, syncToCalendar: false }
            : c
        ),
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));

      const uid = userInfoRef.current?.uid;
      const cfg = calendarIntegrationsRef.current;
      const prefs = preferencesRef.current;
      const fingerprint = computeOutboundCalendarFingerprint(
        nextCourses,
        cur.exams,
        cur.sessions,
        prefs
      );

      if (uid && cfg.appleFeedEnabled && cfg.appleFeedToken) {
        await syncAppleFeedSnapshot({
          uid,
          token: cfg.appleFeedToken,
          courses: nextCourses,
          exams: cur.exams,
          sessions: cur.sessions,
          preferences: prefs,
        }).catch(() => {});
      }

      if (cfg.googleConnected && cfg.googleCalendarId) {
        let tokRes = await resolveGoogleAccessToken(uid, cfg.googleEmail, false);
        if (tokRes.ok && tokRes.accessToken) {
          let pushRes = await syncUniSphereToGoogleCalendar({
            accessToken: tokRes.accessToken,
            calendarId: cfg.googleCalendarId,
            courses: nextCourses,
            exams: cur.exams,
            sessions: cur.sessions,
            preferences: prefs,
          }).catch(() => ({
            ok: false,
            upserted: 0,
            deleted: 0,
            tokenExpired: false,
          }));

          if (pushRes.tokenExpired) {
            tokRes = await resolveGoogleAccessToken(uid, cfg.googleEmail, true);
            if (tokRes.ok && tokRes.accessToken) {
              pushRes = await syncUniSphereToGoogleCalendar({
                accessToken: tokRes.accessToken,
                calendarId: cfg.googleCalendarId,
                courses: nextCourses,
                exams: cur.exams,
                sessions: cur.sessions,
                preferences: prefs,
              }).catch(() => ({
                ok: false,
                upserted: 0,
                deleted: 0,
                tokenExpired: false,
              }));
            }
          }

          if (pushRes.tokenExpired || tokRes.needsReconnect) {
            setGoogleNeedsReconnect(true);
            return { ok: true, googleNeedsReconnect: true };
          }
          if (pushRes.ok) {
            lastOutboundFingerprintRef.current = fingerprint;
            setGoogleNeedsReconnect(false);
          }
        } else if (tokRes.needsReconnect) {
          setGoogleNeedsReconnect(true);
          return { ok: true, googleNeedsReconnect: true };
        }
      } else {
        lastOutboundFingerprintRef.current = fingerprint;
      }

      return { ok: true };
    },
    [resolveGoogleAccessToken, updateWorkspace]
  );

  const deleteCourse = useCallback(
    (id: string) => {
      if (!hasInitialServerSnapshotRef.current) {
        deletedBeforeHydrationRef.current.courses.add(id);
      }
      setActiveCourseIdState((prev) => (prev === id ? null : prev));
      updateWorkspace((prev) => ({
        courses: prev.courses.filter((c) => c.id !== id),
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const addExam = useCallback(
    (input: Omit<Exam, "id">) => {
      const id = `exam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: [{ id, ...input }, ...prev.exams],
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const updateExam = useCallback(
    (id: string, patch: Partial<Exam>) => {
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const updateExamPrepStatus = useCallback(
    (id: string, prepStatus: ExamPrepStatus) => {
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams.map((e) =>
          e.id === id ? { ...e, prepStatus } : e
        ),
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const toggleExamComplete = useCallback(
    (id: string) => {
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams.map((e) =>
          e.id === id ? toggleSplitExamCompletion(e) : e
        ),
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const toggleExamPartComplete = useCallback(
    (id: string, partIndex: 0 | 1) => {
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams.map((e) =>
          e.id === id ? toggleSplitExamPartCompletion(e, partIndex) : e
        ),
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const deleteExam = useCallback(
    (id: string) => {
      if (!hasInitialServerSnapshotRef.current) {
        deletedBeforeHydrationRef.current.exams.add(id);
      }
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams.filter((e) => e.id !== id),
        schoolLinks: prev.schoolLinks,
      }));
    },
    [updateWorkspace]
  );

  const addSchoolLink = useCallback(
    (input: Omit<SchoolLink, "id">) => {
      const id = `link-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: [...prev.schoolLinks, { id, ...input }],
      }));
    },
    [updateWorkspace]
  );

  const deleteSchoolLink = useCallback(
    (id: string) => {
      if (!hasInitialServerSnapshotRef.current) {
        deletedBeforeHydrationRef.current.schoolLinks.add(id);
      }
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks.filter((l) => l.id !== id),
      }));
    },
    [updateWorkspace]
  );

  const restoreSchoolLink = useCallback(
    (link: SchoolLink) => {
      deletedBeforeHydrationRef.current.schoolLinks.delete(link.id);
      updateWorkspace((prev) => ({
        courses: prev.courses,
        sessions: prev.sessions,
        exams: prev.exams,
        schoolLinks: prev.schoolLinks.some((l) => l.id === link.id)
          ? prev.schoolLinks
          : [link, ...prev.schoolLinks],
      }));
    },
    [updateWorkspace]
  );

  const createStudyGroup = useCallback(
    async (input: {
      name: string;
      courseCode: string;
      description: string;
      weeklyGoalHours: number;
    }): Promise<{ ok: boolean; id?: string; error?: string }> => {
      const u = userInfoRef.current;
      if (!u) return { ok: false, error: "You must be signed in." };
      try {
        const id = await createCloudStudyGroup({
          uid: u.uid,
          email: u.email,
          displayName: profileMetaRef.current.name || u.displayName,
          ...input,
          hideLiveStatus: preferencesRef.current.hideLiveStatus,
        });
        if (!id) {
          return { ok: false, error: "Could not create study group." };
        }
        await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
        return { ok: true, id };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not create study group.",
        };
      }
    },
    [refreshSquadsAndFriends]
  );

  const joinStudyGroupByCode = useCallback(
    async (code: string) => {
      const u = userInfoRef.current;
      if (!u) return { ok: false, error: "Not signed in." };
      try {
        const weeklyMinutes = computeWeeklyMinutes(dataRef.current.sessions);
        const streak = getCurrentAndLongestStreak(
          dataRef.current.sessions
        ).current;
        const res = await joinCloudStudyGroupByCode({
          uid: u.uid,
          email: u.email,
          displayName: profileMetaRef.current.name || u.displayName,
          code,
          weeklyMinutes,
          streak,
          hideLiveStatus: preferencesRef.current.hideLiveStatus,
        });
        if (res.ok) {
          await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
        }
        return res;
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Could not join study group.",
        };
      }
    },
    [refreshSquadsAndFriends]
  );

  const toggleJoinGroup = useCallback(
    async (groupId: string) => {
      const u = userInfoRef.current;
      if (!u) return;
      const remaining = dataRef.current.studyGroups
        .filter((g) => g.id !== groupId)
        .map((g) => g.id);
      await leaveCloudStudyGroup({
        uid: u.uid,
        email: u.email,
        squadId: groupId,
        nextActiveSquadId: remaining[0] ?? null,
      });
      await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
    },
    [refreshSquadsAndFriends]
  );

  const postGroupCheckIn = useCallback(
    async (groupId: string, text: string, durationMinutes: number) => {
      const u = userInfoRef.current;
      if (!u) return;
      await postCloudGroupCheckIn({
        squadId: groupId,
        uid: u.uid,
        displayName: profileMetaRef.current.name || u.displayName,
        text,
        durationMinutes,
      });
      await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
    },
    [refreshSquadsAndFriends]
  );

  const sendFriendRequestByEmail = useCallback(
    async (targetEmail: string) => {
      const u = userInfoRef.current;
      if (!u) return { ok: false, error: "Not signed in." };
      try {
        const res = await sendCloudFriendRequest({
          fromUid: u.uid,
          fromEmail: u.email,
          fromName: profileMetaRef.current.name || u.displayName,
          toEmailOrUid: targetEmail,
        });
        if (res.ok) {
          await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
        }
        return res;
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not send friend request.",
        };
      }
    },
    [refreshSquadsAndFriends]
  );

  const acceptFriend = useCallback(
    async (friendshipId: string) => {
      const u = userInfoRef.current;
      if (!u) return;
      await acceptCloudFriendRequest(
        friendshipId,
        u.uid,
        profileMetaRef.current.name || u.displayName
      );
      await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
    },
    [refreshSquadsAndFriends]
  );

  const removeOrDeclineFriend = useCallback(
    async (friendshipId: string) => {
      const u = userInfoRef.current;
      if (!u) return;
      await removeCloudFriendship(friendshipId, u.uid);
      await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
    },
    [refreshSquadsAndFriends]
  );

  const setSocialDiscoveryEnabled = useCallback(
    async (enabled: boolean): Promise<{ ok: boolean; error?: string }> => {
      const res = await updatePreferences({ socialDiscoveryEnabled: enabled });
      const u = userInfoRef.current;
      if (!u || !db || u.uid === "local-dev-user") {
        if (!enabled) {
          setData((prev) => {
            const next = {
              ...prev,
              friends: [],
              friendRequests: [],
              studyGroups: [],
            };
            dataRef.current = next;
            return next;
          });
        }
        return res;
      }

      if (enabled) {
        try {
          await enableSocialDiscoveryInCloud({
            uid: u.uid,
            email: u.email,
            displayName: profileMetaRef.current.name || u.displayName,
            userMeta: userMetaRef.current,
            courses: dataRef.current.courses,
            sessions: dataRef.current.sessions,
            exams: dataRef.current.exams,
            streakDays: getCurrentAndLongestStreak(dataRef.current.sessions)
              .current,
            hideLiveStatus: preferencesRef.current.hideLiveStatus,
          });
          await refreshSquadsAndFriends(u.uid, u.email, u.displayName);
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error
                ? err.message
                : "Could not enable Squads & Friends discovery.",
          };
        }
      } else {
        await disableSocialDiscoveryInCloud(u.uid, u.email).catch(() => {});
        setData((prev) => {
          const next = {
            ...prev,
            friends: [],
            friendRequests: [],
            studyGroups: [],
          };
          dataRef.current = next;
          return next;
        });
      }
      return res;
    },
    [refreshSquadsAndFriends, updatePreferences]
  );

  const joinedSquadIdsKey = useMemo(
    () =>
      data.studyGroups
        .map((g) => g.id)
        .filter(Boolean)
        .join(","),
    [data.studyGroups]
  );

  useEffect(() => {
    const u = userInfoRef.current;
    if (
      !u ||
      authStatus !== "authenticated" ||
      !hasInitialServerSnapshotRef.current ||
      !preferences.socialDiscoveryEnabled
    ) {
      return;
    }
    void refreshSquadsAndFriends(u.uid, u.email, u.displayName);
  }, [
    authStatus,
    presenceHydratedTick,
    preferences.socialDiscoveryEnabled,
    refreshSquadsAndFriends,
  ]);

  useEffect(() => {
    const u = userInfoRef.current;
    if (
      !u ||
      authStatus !== "authenticated" ||
      !hasInitialServerSnapshotRef.current ||
      !preferences.socialDiscoveryEnabled
    ) {
      return;
    }
    const squadIdsFromMeta = Array.isArray(userMetaRef.current.squadIds)
      ? (userMetaRef.current.squadIds as unknown[]).map(String).filter(Boolean)
      : [];
    const squadIdsFromGroups = joinedSquadIdsKey
      ? joinedSquadIdsKey.split(",").filter(Boolean)
      : [];
    const allSquadIds = Array.from(
      new Set([...squadIdsFromMeta, ...squadIdsFromGroups])
    );

    void syncLivePresenceToCloud({
      uid: u.uid,
      displayName: profileMeta.name || u.displayName,
      squadIds: allSquadIds,
      hideLiveStatus: preferences.hideLiveStatus,
      isStudying: false,
    }).catch(() => {});
  }, [
    authStatus,
    presenceHydratedTick,
    preferences.socialDiscoveryEnabled,
    preferences.hideLiveStatus,
    profileMeta.name,
    joinedSquadIdsKey,
  ]);

  const gradingSystem = useMemo(
    () => resolveGradingSystem({ country, customGrading }),
    [country, customGrading]
  );
  const isItalianSystem = isItalianGradingSystem(gradingSystem);

  // Initial & updated external calendar fetch once authenticated snapshot arrives
  useEffect(() => {
    if (authStatus !== "authenticated" || calendarHydratedTick === 0) {
      return;
    }

    const uid = userInfoRef.current?.uid;
    const pendingOAuth = consumePendingGoogleOAuthRedirectResult(uid);
    if (pendingOAuth?.ok && pendingOAuth.accessToken) {
      void (async () => {
        if (uid && pendingOAuth.encryptedRefreshToken) {
          await writePrivateCalendarSecrets(uid, {
            googleRefreshTokenEnc: pendingOAuth.encryptedRefreshToken,
          }).catch(() => {});
        }
        const prev = calendarIntegrationsRef.current;
        const knownCalendarId = resolveKnownGoogleCalendarId(
          prev.googleEmail,
          pendingOAuth.email,
          prev.googleCalendarId
        );
        const calRes = await ensureUniSphereGoogleCalendar(
          pendingOAuth.accessToken!,
          knownCalendarId
        );
        if (calRes.ok && calRes.calendarId) {
          const nextIntegrations: CalendarIntegrationsConfig = {
            ...prev,
            googleConnected: true,
            googleEmail:
              pendingOAuth.email ||
              (knownCalendarId ? prev.googleEmail : undefined),
            googleCalendarId: calRes.calendarId,
          };
          await updateCalendarIntegrations(nextIntegrations);
          setGoogleNeedsReconnect(false);
          lastAutoSyncedSignatureRef.current =
            computeConnectedIntegrationsSignature(nextIntegrations);
          void syncExternalCalendars({
            silent: true,
            overrideIntegrations: nextIntegrations,
          });
        }
      })();
      return;
    }

    const cfg = calendarIntegrationsRef.current;
    const hasConnected =
      cfg.googleConnected ||
      cfg.moodle.connected ||
      cfg.appleFeedEnabled ||
      cfg.externalFeeds.some((f) => f.enabled);
    if (!hasConnected) {
      lastAutoSyncedSignatureRef.current = "";
      return;
    }

    const sig = computeConnectedIntegrationsSignature(cfg);
    if (sig === lastAutoSyncedSignatureRef.current) {
      return;
    }
    lastAutoSyncedSignatureRef.current = sig;
    void syncExternalCalendars({ silent: true, overrideIntegrations: cfg });
  }, [
    authStatus,
    calendarHydratedTick,
    calendarIntegrations,
    syncExternalCalendars,
    updateCalendarIntegrations,
  ]);

  // Auto-sync external calendars when browser/tab is reopened, restored, or reconnects
  useEffect(() => {
    if (authStatus !== "authenticated" || calendarHydratedTick === 0) {
      return;
    }

    const triggerResumeSync = (minIntervalMs: number) => {
      const cfg = calendarIntegrationsRef.current;
      const hasConnected =
        cfg.googleConnected ||
        cfg.moodle.connected ||
        cfg.appleFeedEnabled ||
        cfg.externalFeeds.some((f) => f.enabled);
      if (!hasConnected) return;
      if (Date.now() - lastCalendarSyncAtRef.current < minIntervalMs) return;
      void syncExternalCalendars({ silent: true, overrideIntegrations: cfg });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerResumeSync(AUTO_RESUME_SYNC_MIN_INTERVAL_MS);
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        triggerResumeSync(30_000);
      }
    };
    const onOnline = () => {
      triggerResumeSync(30_000);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
    };
  }, [authStatus, calendarHydratedTick, syncExternalCalendars]);

  // Debounced outbound calendar snapshot sync when courses, exams, sessions, or sync prefs change
  useEffect(() => {
    if (authStatus !== "authenticated" || calendarHydratedTick === 0) return;
    const uid = userInfoRef.current?.uid;
    const cfg = calendarIntegrationsRef.current;
    const hasApple = Boolean(uid && cfg.appleFeedEnabled && cfg.appleFeedToken);
    const hasGoogle = Boolean(
      cfg.googleConnected && cfg.googleCalendarId && !googleNeedsReconnect
    );
    if (!hasApple && !hasGoogle) return;

    const fingerprint = computeOutboundCalendarFingerprint(
      data.courses,
      data.exams,
      data.sessions,
      preferences
    );
    if (fingerprint === lastOutboundFingerprintRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      void (async () => {
        if (uid && cfg.appleFeedEnabled && cfg.appleFeedToken) {
          await syncAppleFeedSnapshot({
            uid,
            token: cfg.appleFeedToken,
            courses: data.courses,
            exams: data.exams,
            sessions: data.sessions,
            preferences,
          }).catch(() => {});
        }
        if (cfg.googleConnected && cfg.googleCalendarId && !googleNeedsReconnect) {
          let tokRes = await resolveGoogleAccessToken(uid, cfg.googleEmail, false);
          if (tokRes.ok && tokRes.accessToken) {
            let pushRes = await syncUniSphereToGoogleCalendar({
              accessToken: tokRes.accessToken,
              calendarId: cfg.googleCalendarId,
              courses: data.courses,
              exams: data.exams,
              sessions: data.sessions,
              preferences,
            }).catch(() => ({ ok: false, upserted: 0, deleted: 0, tokenExpired: false }));
            if (pushRes.tokenExpired) {
              tokRes = await resolveGoogleAccessToken(uid, cfg.googleEmail, true);
              if (tokRes.ok && tokRes.accessToken) {
                pushRes = await syncUniSphereToGoogleCalendar({
                  accessToken: tokRes.accessToken,
                  calendarId: cfg.googleCalendarId,
                  courses: data.courses,
                  exams: data.exams,
                  sessions: data.sessions,
                  preferences,
                }).catch(() => ({ ok: false, upserted: 0, deleted: 0, tokenExpired: false }));
              }
            }
            if (pushRes.tokenExpired || tokRes.needsReconnect) {
              setGoogleNeedsReconnect(true);
            } else if (pushRes.ok) {
              lastOutboundFingerprintRef.current = fingerprint;
              setGoogleNeedsReconnect(false);
            }
          } else if (tokRes.needsReconnect) {
            setGoogleNeedsReconnect(true);
          }
        } else {
          lastOutboundFingerprintRef.current = fingerprint;
        }
      })();
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    authStatus,
    calendarHydratedTick,
    data.courses,
    data.exams,
    data.sessions,
    preferences,
    preferences.calendarSyncClasses,
    preferences.calendarSyncExams,
    preferences.calendarSyncSessions,
    calendarIntegrations.appleFeedEnabled,
    calendarIntegrations.appleFeedToken,
    calendarIntegrations.googleConnected,
    calendarIntegrations.googleEmail,
    calendarIntegrations.googleCalendarId,
    googleNeedsReconnect,
    resolveGoogleAccessToken,
  ]);

  return {
    data,
    authStatus,
    syncStatus,
    syncError,
    retrySync,
    userInfo,
    hasPasswordProvider: authProviderInfo.hasPasswordProvider,
    oauthProvider: authProviderInfo.oauthProvider,
    profileMeta,
    preferences,
    resolvedTheme,
    resolvedReducedMotion,
    programLengthYears,
    country,
    customGrading,
    totalTargetCFU,
    gradingSystem,
    isItalianSystem,
    activeTab,
    activeCourseId,
    settingsSection,
    studyView,
    selectedStudyDate,
    theme,
    navigate,
    navigateToCourse,
    navigateToSettings,
    setSettingsSection,
    setStudyView,
    setSelectedStudyDate,
    toggleTheme,
    calendarIntegrations,
    externalCalendarEvents,
    syncingCalendars,
    calendarSyncNotice,
    googleNeedsReconnect,
    updateCalendarIntegrations,
    syncExternalCalendars,
    reconnectGoogleCalendar,
    importMoodleCourses,
    updateProfileMeta,
    updatePreferences,
    setSocialDiscoveryEnabled,
    importWorkspaceBackup,
    changeUserPassword,
    sendPasswordReset,
    deleteCurrentUserAccount,
    signOutUser,
    addSession,
    updateSession,
    deleteSession,
    restoreSession,
    addCourse,
    updateCourse,
    updateCourseNotes,
    setCourseStatus,
    completeCourseAndRemoveLectures,
    deleteCourse,
    addExam,
    updateExam,
    updateExamPrepStatus,
    toggleExamComplete,
    toggleExamPartComplete,
    deleteExam,
    addSchoolLink,
    deleteSchoolLink,
    restoreSchoolLink,
    toggleJoinGroup,
    createStudyGroup,
    joinStudyGroupByCode,
    postGroupCheckIn,
    sendFriendRequestByEmail,
    acceptFriend,
    removeOrDeclineFriend,
  };
}
