import type { Course, Exam, SchoolLink, StudySession } from "@/types/academic";
import type { UserPreferences } from "./settingsPreferences";

export const BACKUP_SCHEMA_VERSION: 1;
export const MAX_IMPORT_BYTES: number;

export interface BackupProfile {
  country?: string;
  customGrading?: Record<string, unknown> | null;
  institution?: string;
  degreeName?: string;
  degreeType?: string;
  degreeLevel?: string;
  totalTargetCFU?: number;
  thesisPointsExpected?: number | null;
  studentId?: string;
  weeklyGoalHours?: number;
  name?: string;
  [key: string]: unknown;
}

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  profile: BackupProfile;
  preferences: UserPreferences;
  courses: Course[];
  sessions: StudySession[];
  exams: Exam[];
  schoolLinks: SchoolLink[];
}

export interface ValidatedBackup {
  schemaVersion: 1;
  exportedAt?: string;
  profile?: BackupProfile;
  preferences?: UserPreferences;
  courses: Course[];
  sessions: StudySession[];
  exams: Exam[];
  schoolLinks: SchoolLink[];
}

export type ParseBackupResult =
  | { ok: true; data: ValidatedBackup }
  | { ok: false; error: string };

export interface WorkspaceCollections {
  courses: Course[];
  sessions: StudySession[];
  exams: Exam[];
  schoolLinks: SchoolLink[];
}

export function buildJsonBackupPayload(input: {
  profile?: BackupProfile;
  preferences?: Partial<UserPreferences>;
  courses?: readonly Course[];
  sessions?: readonly StudySession[];
  exams?: readonly Exam[];
  schoolLinks?: readonly SchoolLink[];
  exportedAt?: string;
}): BackupPayload;

export function buildStudyLogsCsv(
  sessions: readonly StudySession[],
  courses: readonly Course[]
): string;

export function escapeIcsText(value: unknown): string;

export function foldIcsLine(line: string): string;

export function buildExamsIcs(
  exams: readonly Exam[],
  courses: readonly Course[],
  nowDate?: Date
): string;

export function parseAndValidateBackupJson(
  rawText: string,
  byteLength?: number
): ParseBackupResult;

export function mergeWorkspaceBackup(
  current: Partial<WorkspaceCollections>,
  imported: Partial<WorkspaceCollections>
): WorkspaceCollections;
