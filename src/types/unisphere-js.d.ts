declare module "../lib/firebase.js" {
  import type { Auth } from "firebase/auth";
  import type { Firestore } from "firebase/firestore";
  export const auth: Auth | null;
  export const db: Firestore | null;
  export const isFirebaseConfigured: boolean;
  export const firebaseConfig: Record<string, string>;
}

declare module "@/lib/firebase.js" {
  export * from "../lib/firebase.js";
}

declare module "../lib/authService.js" {
  export function getEmailDocId(email: string): string;
  export function hashEmailForLookup(email: string): Promise<string>;
  export function sanitizeTextInput(value: unknown, maxLength?: number, allowMultiline?: boolean): string;
  export function sanitizeEmailInput(value: unknown): string;
  export function sanitizeCourseItem(raw: unknown): Record<string, unknown> | null;
  export function sanitizeStudyLogItem(raw: unknown): Record<string, unknown> | null;
  export function sanitizeAssignmentItem(raw: unknown, options?: unknown): Record<string, unknown> | null;
  export function sanitizeResourceUrl(rawUrl: unknown): string | null;
  export function sanitizeUserProfile(rawProfile: unknown, fallbackProfile?: Record<string, unknown>, lockedEmail?: string | null): Record<string, unknown>;
  export function stripUndefinedDeep<T>(value: T): T;
  export function getOAuthProviderKey(user: unknown): "google" | "github" | null;
  export function isOAuthProviderUser(user: unknown): boolean;
  export function hasPasswordAuthProvider(user: unknown): boolean;
  export function isUserAuthVerified(user: unknown): boolean;
  export function isAcademicProfileComplete(userDoc: unknown): boolean;
  export function sanitizeExistingUserDocForRules(existingDoc: unknown): Record<string, unknown>;
  export function writeOnboardingUserDoc(params: {
    newRecord: Record<string, unknown>;
    existingDoc?: Record<string, unknown> | null;
    setUserDoc: (data: Record<string, unknown>, options?: { merge: boolean }) => Promise<void>;
  }): Promise<{ tier: 1 | 2 | 3 }>;
  export const loginRateLimiter: {
    check: (key: string) => { allowed: boolean; remaining: number; retryAfterSeconds: number };
    consume: (key: string) => { allowed: boolean; remaining: number; retryAfterSeconds: number };
    reset: (key: string) => void;
  };
}

declare module "@/lib/authService.js" {
  export * from "../lib/authService.js";
}

declare module "../lib/squadService.js" {
  export function getUserDocId(email: string, uid?: string): string;
  export function fetchUserSquads(currentUid: string, email: string): Promise<{ squads: Record<string, unknown>[]; activeSquadId: string | null }>;
  export function syncSquadToUserDoc(email: string, currentUid: string, squadId: string, makeActive?: boolean): Promise<void>;
  export function leaveSquadCleanly(email: string, currentUid: string, squadId: string, nextActiveSquadId?: string | null): Promise<void>;
  export function createSquadInvite(params: { code: string; squadId: string; createdBy: string }): Promise<Record<string, unknown> | null>;
  export function resolveSquadByInviteCode(code: string): Promise<Record<string, unknown> | null>;
  export function joinSquadInCloud(params: { squadId: string; uid: string; member: Record<string, unknown> }): Promise<void>;
  export function saveSquadMemberToCloud(squadId: string, member: Record<string, unknown>): Promise<void>;
  export function addSquadFeedNote(squadId: string, note: Record<string, unknown>): Promise<unknown>;
  export function syncFriendProfileAndLookup(params: { uid: string; email: string; friendProfile: Record<string, unknown> }): Promise<void>;
  export function sendFriendRequest(params: { fromUid: string; fromEmail: string; fromName: string; toEmailOrUid: string; toName?: string }): Promise<{ ok: boolean; status?: string; error?: string; friendship?: Record<string, unknown> }>;
  export function acceptFriendRequest(friendshipId: string, currentUid?: string, currentDisplayName?: string): Promise<Record<string, unknown> | null>;
  export function declineOrRemoveFriendship(friendshipId: string, currentUid?: string): Promise<boolean>;
  export function fetchUserFriendships(currentUid: string, currentDisplayName?: string): Promise<Record<string, unknown>[]>;
  export function fetchFriendProfileTelemetry(friendUid: string, fallbackFriend?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

declare module "@/lib/squadService.js" {
  export * from "../lib/squadService.js";
}

declare module "../lib/migrationService.js" {
  export function migrateLegacyAccountToUid(params: Record<string, unknown>): Promise<Record<string, unknown>>;
}

declare module "@/lib/migrationService.js" {
  export * from "../lib/migrationService.js";
}

declare module "../utils/gradingSystems.js" {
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
  export const DEFAULT_COUNTRY_CODE: string;
  export const COUNTRY_PRESET_MAP: Record<string, {
    code: string;
    name: string;
    creditLabel: string;
    defaultTargetCredits: number;
    degreeTypes: { value: string; label: string }[];
  }>;
  export function resolveGradingSystem(codeOrCustom: unknown, customGrading?: unknown): ResolvedGradingSystem;
  export function sanitizeCustomGrading(raw: unknown): Record<string, unknown> | null;
  export function parseGradeInput(rawVal: unknown, gradingSystem?: unknown): {
    valid: boolean;
    isEmpty: boolean;
    value: number | null;
    outOfRange: boolean;
  };
  export function isGradeInRange(value: number, gradingSystem?: unknown): boolean;
  export function isGradePassing(value: number, gradingSystem?: unknown): boolean;
  export function formatGradeValue(value: number | null | undefined, gradingSystem?: unknown, options?: { forInput?: boolean }): string;
  export function formatAveragePrimary(avg: number | null | undefined, gradingSystem?: unknown): string;
  export function computeSecondarySummary(gradedExams?: unknown[], weightedAverage?: number | null, gradingSystem?: unknown): {
    value: number | null;
    text: string;
    shortText: string;
  };
  export function getGradeValidationError(gradingSystem?: unknown): string;
}

declare module "@/utils/gradingSystems.js" {
  export * from "../utils/gradingSystems.js";
}

declare module "../utils/examEsoneri.js" {
  import type { Course, Exam, ExamPart } from "@/types/academic";
  import type { ResolvedGradingSystem } from "../utils/gradingSystems.js";

  export interface EsoneroMediaResult {
    part1Grade: number | null;
    part2Grade: number | null;
    part1Status: "pass" | "fail" | "ungraded";
    part2Status: "pass" | "fail" | "ungraded";
    rawAverage: number | null;
    finalGrade: number | null;
    status: "pass" | "fail" | "pending";
    failReason: string | null;
    mediaText: string;
  }

  export interface NextExamSchedule {
    date: string;
    time: string;
    room: string;
    activePartLabel: string | null;
  }

  export interface WorkspaceMediaSummary {
    weightedAverage: number | null;
    arithmeticAverage: number | null;
    laureaBase: number | null;
    secondarySummary: { value: number | null; text: string; shortText: string };
    primaryAverageText: string;
    secondarySummaryText: string;
    gradedExamsCount: number;
    totalGradedCFU: number;
  }

  export interface ItalianExamCfuImpact {
    cfu: number;
    targetCfu: number;
    degreeWeightPercent: number;
    maxLaureaPoints: number;
    pointsPerGradeOn110: number;
    currentMediaSharePercent: number | null;
    earnedLaureaPoints: number | null;
    lostFrom30On110: number | null;
    mediaDelta: number | null;
    laureaDelta: number | null;
    projectedWeightedAverage: number | null;
    projectedLaureaBase: number | null;
  }

  export function isItalianGradingSystem(gradingSystemOrProfile?: unknown): boolean;
  export function isSplitEsoneroExam(exam?: Partial<Exam> | null): boolean;
  export function computeEsoneroMedia(
    parts?: readonly Partial<ExamPart>[] | null,
    gradingSystem?: unknown
  ): EsoneroMediaResult;
  export function resolveNextExamSchedule(exam?: Partial<Exam> | null): NextExamSchedule;
  export function toggleSplitExamCompletion(exam: Exam): Exam;
  export function toggleSplitExamPartCompletion(exam: Exam, partIndex: 0 | 1): Exam;
  export function computeWorkspaceMediaSummary(
    exams: readonly Exam[],
    courses: readonly Course[],
    gradingSystem?: ResolvedGradingSystem | unknown
  ): WorkspaceMediaSummary;
  export function computeItalianExamCfuImpact(params: {
    cfu?: number;
    grade?: number | null;
    examId?: string | null;
    otherExams?: readonly Exam[];
    courses?: readonly Course[];
    totalTargetCFU?: number;
  }): ItalianExamCfuImpact;

  export interface PassedExamCoursePrompt {
    course: Course;
    examTitle: string;
    hasSyncedLectures: boolean;
  }

  export function isExamPassed(
    exam?: Partial<Exam> | null,
    gradingSystem?: ResolvedGradingSystem | unknown
  ): boolean;

  export function resolvePassedExamCoursePrompt(params: {
    prevExam?: Partial<Exam> | null;
    nextExam?: Partial<Exam> | null;
    courses?: readonly Course[];
    gradingSystem?: ResolvedGradingSystem | unknown;
  }): PassedExamCoursePrompt | null;
}

declare module "@/utils/examEsoneri.js" {
  export * from "../utils/examEsoneri.js";
}

declare module "../utils/telemetry.js" {
  export function normalizeUserId(raw: unknown): string;
  export function buildFriendProfilePayload(params: Record<string, unknown>): Record<string, unknown>;
}

declare module "@/utils/telemetry.js" {
  export * from "../utils/telemetry.js";
}

declare module "../utils/courseMetadata.js" {
  import type { CourseScheduleSlot, WeekdayKey } from "@/types/academic";
  export const MIN_PROGRAM_YEARS: number;
  export const MAX_PROGRAM_YEARS: number;
  export const DEFAULT_PROGRAM_YEARS_BY_COUNTRY: Record<string, number>;
  export const WEEKDAYS: readonly { key: WeekdayKey; short: string; label: string }[];
  export const DEFAULT_SLOT_START: string;
  export const DEFAULT_SLOT_END: string;
  export function getDefaultProgramYears(countryCode: string): number;
  export function clampProgramYears(value: unknown, fallback?: number): number;
  export function formatProgramLength(years: unknown): string;
  export function parseProgramLengthYears(userMetaOrValue: unknown): number | null;
  export function resolveAvailableCourseYears(programLengthYears?: number | null, currentCourseYear?: number): number[];
  export function formatCourseTerm(year: unknown, semester: unknown): string;
  export function isValidTimeHHMM(value: unknown): boolean;
  export function timeToMinutes(hhmm: unknown): number;
  export function sanitizeScheduleSlots(rawSlots: unknown): CourseScheduleSlot[];
  export function validateScheduleSlots(slots: unknown): { valid: boolean; error: string };
  export function formatScheduleSlots(slots: unknown, fallback?: string): string;
  export function parseScheduleStringToSlots(scheduleStr: unknown): CourseScheduleSlot[];
}

declare module "@/utils/courseMetadata.js" {
  export * from "../utils/courseMetadata.js";
}
