export type SyncStatus = "syncing" | "synced" | "error" | "local";

export type NavTab =
  | "dashboard"
  | "courses"
  | "study"
  | "exams"
  | "squad"
  | "settings";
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

export type StudyViewMode = "day" | "week" | "month" | "year";

export interface UserPreferences {
  theme: ThemePreference;
  reducedMotion: ReducedMotionPreference;
  startOfWeek: StartOfWeekPreference;
  defaultStudyView: StudyViewMode;
  examUrgentDays: number;
  examWarnDays: number;
  defaultSessionMinutes: number;
  hideLiveStatus: boolean;
  socialDiscoveryEnabled: boolean;
  calendarSyncClasses: boolean;
  calendarSyncExams: boolean;
  calendarSyncSessions: boolean;
}

export interface UserProfileMeta {
  name: string;
  email: string;
  institution: string;
  degreeName: string;
  degreeType: string;
  degreeLevel: string;
  programLengthYears: number | null;
  totalTargetCFU: number;
  thesisPointsExpected: number | null;
  studentId: string;
  country: string;
  customGrading: Record<string, unknown> | null;
  weeklyGoalHours: number;
}
export type CourseStatus = "active" | "completed" | "archived";
export type ExamPrepStatus = "not_started" | "reviewing" | "ready";
export type SchoolLinkCategory =
  | "Portal"
  | "Courses"
  | "Mail"
  | "Library"
  | "Schedule";

export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface CourseScheduleSlot {
  day: WeekdayKey;
  startTime: string;
  endTime: string;
}

export type CalendarViewMode = "week" | "month" | "year";
export type CalendarEventSource =
  | "class"
  | "exam"
  | "session"
  | "google"
  | "apple"
  | "moodle";

export interface UnifiedCalendarEvent {
  id: string;
  source: CalendarEventSource;
  title: string;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  allDay?: boolean;
  courseId?: string;
  courseCode?: string;
  sessionId?: string;
  durationMinutes?: number;
  colorHue?: number;
  location?: string;
  url?: string;
  description?: string;
  externalId?: string;
  iCalUid?: string;
  providerLabel?: string;
}

export interface ExternalCalendarFeed {
  id: string;
  provider: "apple" | "google" | "moodle" | "ics";
  name: string;
  url: string;
  colorHue: number;
  enabled: boolean;
  lastSyncedAt?: string;
}

export interface MoodleIntegrationConfig {
  connected: boolean;
  mode: "api" | "ics";
  siteUrl: string;
  siteName?: string;
  calendarIcsUrl?: string;
  lastSyncAt?: string;
  autoImportCourses: boolean;
}

export interface CalendarIntegrationsConfig {
  googleConnected: boolean;
  googleEmail?: string;
  googleCalendarId?: string;
  googleIncludeInbound: boolean;
  appleFeedEnabled: boolean;
  appleFeedToken?: string;
  appleFeedUpdatedAt?: string;
  externalFeeds: ExternalCalendarFeed[];
  moodle: MoodleIntegrationConfig;
}

export interface MoodleCourseCandidate {
  moodleCourseId: number | null;
  code: string;
  name: string;
  instructor: string;
  year: number;
  semester: 1 | 2;
  credits: number;
  url: string;
  termStartDate?: string;
  termEndDate?: string;
  alreadyImported: boolean;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  instructor: string;
  credits: number;
  year: number;
  semester: 1 | 2;
  status: CourseStatus;
  weeklyTargetHours: number;
  url: string;
  colorHue: number;
  schedule: string;
  scheduleSlots: CourseScheduleSlot[];
  syncToCalendar?: boolean;
  moodleCourseId?: number | null;
  termStartDate?: string;
  termEndDate?: string;
  notesMarkdown?: string;
}

export interface StudySession {
  id: string;
  courseId: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMinutes: number;
  topic: string;
  notes: string;
  syncToCalendar?: boolean;
}

export interface ResolvedGradingSystem {
  code: string;
  name: string;
  archetype: string;
  direction: "asc" | "desc";
  min: number;
  max: number;
  passing: number;
  isPercentage: boolean;
  includeFailingInAverage: boolean;
  requirePassingParts: boolean;
  ungradedText: string;
  creditLabel: string;
  defaultTargetCredits: number;
  defaultCourseCredits: number;
  midtermLabel: string;
  midtermPartLabels: [string, string];
  midtermPartShortPrefixes: [string, string];
  primaryAverageLabel: string;
  secondarySummaryLabel: string;
  emptyAverageText: string;
  placeholders: {
    studentName: string;
    studentId: string;
    institution: string;
    degreeName: string;
    courseTitle: string;
    gradeSingle: string;
    gradePart: string;
  };
  degreeTypes: { value: string; label: string; credits?: number }[];
}

export interface ExamPart {
  label: string;
  date: string; // YYYY-MM-DD or "" if TBA
  time: string; // HH:mm
  room: string;
  grade: number | null;
  completed: boolean;
}

export interface Exam {
  id: string;
  courseId: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  room: string;
  weightPercent: number;
  prepStatus: ExamPrepStatus;
  completed: boolean;
  grade?: number | null;
  examParts?: [ExamPart, ExamPart];
  syncToCalendar?: boolean;
}

export interface SchoolLink {
  id: string;
  label: string;
  url: string;
  category: SchoolLinkCategory;
}

export interface Friend {
  id: string;
  friendshipId?: string;
  name: string;
  handle: string;
  major: string;
  status: "studying" | "online" | "offline";
  currentActivity?: string;
  weeklyHours: number;
  weeklyMinutes?: number;
  mutualCourses: string[];
}

export interface FriendRequestItem {
  friendshipId: string;
  requesterUid: string;
  requesterName: string;
  recipientUid: string;
  recipientName: string;
  direction: "incoming" | "outgoing";
}

export interface GroupActivityItem {
  id: string;
  memberName: string;
  text: string;
  durationMinutes: number;
  when: string;
}

export interface GroupMemberSummary {
  uid: string;
  name: string;
  status: "studying" | "online" | "offline";
  weeklyHours: number;
  weeklyMinutes?: number;
  currentActivity?: string;
}

export interface StudyGroup {
  id: string;
  code?: string;
  name: string;
  description: string;
  courseCode: string;
  weeklyGoalHours: number;
  loggedHoursThisWeek: number;
  loggedMinutesThisWeek?: number;
  joined: boolean;
  memberIds: string[];
  members?: GroupMemberSummary[];
  recentActivity: GroupActivityItem[];
}

export interface AcademicData {
  courses: Course[];
  sessions: StudySession[];
  exams: Exam[];
  schoolLinks: SchoolLink[];
  friends: Friend[];
  friendRequests?: FriendRequestItem[];
  studyGroups: StudyGroup[];
}
