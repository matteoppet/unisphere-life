import type {
  CalendarEventSource,
  Course,
  Exam,
  MoodleCourseCandidate,
  StudySession,
  UnifiedCalendarEvent,
} from "@/types/academic";

export interface SanitizedFeedEventLike {
  uid: string;
  kind?: "class" | "exam" | "session";
  title: string;
  date: string;
  startTime?: string;
  endTime?: string;
  byDay?: string;
  location?: string;
  untilDate?: string;
}

export function unfoldIcsLines(icsText: string): string[];

export function parseIcsText(
  icsText: string,
  options?: {
    rangeStartIso?: string;
    rangeEndIso?: string;
    provider?: CalendarEventSource;
    colorHue?: number;
    providerLabel?: string;
  }
): UnifiedCalendarEvent[];

export function generateIcsFeed(options?: {
  courses?: readonly Course[];
  exams?: readonly Exam[];
  sessions?: readonly StudySession[];
  includeClasses?: boolean;
  includeExams?: boolean;
  includeSessions?: boolean;
  calendarName?: string;
  nowDate?: Date;
}): string;

export function generateIcsFromSanitizedFeedEvents(
  events: readonly SanitizedFeedEventLike[],
  nowDate?: Date
): string;

export function extractCoursesFromMoodleIcs(
  icsText: string,
  options?: {
    defaultCredits?: number;
    existingCourses?: readonly Course[];
    baseSiteUrl?: string;
  }
): MoodleCourseCandidate[];
