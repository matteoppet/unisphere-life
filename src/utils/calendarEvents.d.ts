import type {
  CalendarEventSource,
  Course,
  Exam,
  StudySession,
  UnifiedCalendarEvent,
} from "@/types/academic";

export function expandCourseScheduleEvents(
  courses: readonly Course[],
  rangeStartIso: string,
  rangeEndIso: string
): UnifiedCalendarEvent[];

export function buildExamCalendarEvents(
  exams: readonly Exam[],
  courses: readonly Course[],
  rangeStartIso?: string,
  rangeEndIso?: string
): UnifiedCalendarEvent[];

export function buildSessionCalendarEvents(
  sessions: readonly StudySession[],
  courses: readonly Course[],
  rangeStartIso?: string,
  rangeEndIso?: string,
  options?: { includeAllSessions?: boolean }
): UnifiedCalendarEvent[];

export function deduplicateCalendarEvents(
  events: readonly UnifiedCalendarEvent[]
): UnifiedCalendarEvent[];

export function sortCalendarEvents(
  events: readonly UnifiedCalendarEvent[]
): UnifiedCalendarEvent[];

export function buildUnifiedCalendarEvents(params: {
  courses?: readonly Course[];
  exams?: readonly Exam[];
  sessions?: readonly StudySession[];
  externalEvents?: readonly UnifiedCalendarEvent[];
  rangeStartIso: string;
  rangeEndIso: string;
  enabledSources?: ReadonlySet<CalendarEventSource>;
  includeAllSessions?: boolean;
}): {
  events: UnifiedCalendarEvent[];
  byDate: Map<string, UnifiedCalendarEvent[]>;
};
