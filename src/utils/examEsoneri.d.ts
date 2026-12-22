import type { Course, Exam, ExamPart, ResolvedGradingSystem } from "@/types/academic";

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
  gradingSystem?: ResolvedGradingSystem | unknown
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
