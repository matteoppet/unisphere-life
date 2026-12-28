import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
} from "date-fns";
import type { Course, StudySession } from "@/types/academic";

export function isValidISODateString(value: string): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  return isValid(parseISO(value));
}

export function safeParseISODate(
  isoDate: string,
  fallback: Date = new Date()
): Date {
  if (typeof isoDate !== "string" || !isoDate.trim()) {
    return fallback;
  }
  const parsed = parseISO(isoDate.trim());
  return isValid(parsed) ? parsed : fallback;
}

export function toISODate(date: Date): string {
  return format(isValid(date) ? date : new Date(), "yyyy-MM-dd");
}

export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes)) return "0h";
  const safe = Math.max(0, Math.round(minutes));
  if (safe === 0) return "0h";
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatHoursMinutes(minutes: number): string {
  if (!Number.isFinite(minutes)) return "0h 0m";
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hrs}h ${mins}m`;
}

export function getDayTotalMinutes(
  sessions: StudySession[],
  isoDate: string
): number {
  let total = 0;
  for (const s of sessions) {
    if (s.date === isoDate) total += s.durationMinutes;
  }
  return total;
}

export function getIntensityLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0;
  if (minutes < 45) return 1;
  if (minutes < 105) return 2;
  if (minutes < 180) return 3;
  return 4;
}

export function getWeekBounds(
  anchor: Date,
  weekStartsOn: 0 | 1 = 1
): { start: Date; end: Date; days: Date[] } {
  const start = startOfWeek(anchor, { weekStartsOn });
  const end = endOfWeek(anchor, { weekStartsOn });
  return {
    start,
    end,
    days: eachDayOfInterval({ start, end }),
  };
}

export function getMonthGridDays(
  anchor: Date,
  weekStartsOn: 0 | 1 = 1
): Date[] {
  const monthStart = startOfMonth(anchor);
  const monthEnd = endOfMonth(anchor);
  const gridStart = startOfWeek(monthStart, { weekStartsOn });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });
  while (days.length < 42) {
    days.push(addDays(days[days.length - 1], 1));
  }
  return days;
}

export function shiftPeriod(
  anchor: Date,
  view: "day" | "week" | "month" | "year",
  delta: number
): Date {
  if (view === "day") return addDays(anchor, delta);
  if (view === "week") return addWeeks(anchor, delta);
  if (view === "month") return addMonths(anchor, delta);
  return new Date(anchor.getFullYear() + delta, anchor.getMonth(), anchor.getDate());
}

export function getCurrentAndLongestStreak(
  sessions: StudySession[],
  referenceDate: Date = new Date()
): { current: number; longest: number } {
  const activeDates = new Set(
    sessions
      .filter((s) => s.durationMinutes > 0 && isValidISODateString(s.date))
      .map((s) => s.date)
  );
  if (activeDates.size === 0) return { current: 0, longest: 0 };

  let current = 0;
  const todayIso = toISODate(referenceDate);
  let cursor = activeDates.has(todayIso)
    ? referenceDate
    : subDays(referenceDate, 1);

  while (activeDates.has(toISODate(cursor))) {
    current += 1;
    cursor = subDays(cursor, 1);
  }

  const sorted = Array.from(activeDates).sort();
  let longest = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const iso of sorted) {
    const parsed = safeParseISODate(iso);
    if (prev && differenceInCalendarDays(parsed, prev) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = parsed;
  }

  return { current, longest };
}

export function getCourseWeeklyMinutes(
  sessions: StudySession[],
  courseId: string,
  referenceDate: Date = new Date(),
  weekStartsOn: 0 | 1 = 1
): number {
  const { start, end } = getWeekBounds(referenceDate, weekStartsOn);
  const startIso = toISODate(start);
  const endIso = toISODate(end);
  return sessions
    .filter(
      (s) => s.courseId === courseId && s.date >= startIso && s.date <= endIso
    )
    .reduce((acc, s) => acc + s.durationMinutes, 0);
}

export function getExamCountdown(
  examDateIso: string,
  completed: boolean,
  referenceDate: Date = new Date(),
  thresholds?: { urgentDays?: number; warnDays?: number }
): { label: string; daysLeft: number; tone: "urgent" | "soon" | "normal" | "done" } {
  if (completed) {
    return { label: "Completed", daysLeft: 0, tone: "done" };
  }
  const rawUrgent = thresholds?.urgentDays;
  const urgentDays =
    typeof rawUrgent === "number" && Number.isFinite(rawUrgent)
      ? Math.min(30, Math.max(1, Math.round(rawUrgent)))
      : 6;
  const rawWarn = thresholds?.warnDays;
  const parsedWarn =
    typeof rawWarn === "number" && Number.isFinite(rawWarn)
      ? Math.min(90, Math.max(2, Math.round(rawWarn)))
      : 14;
  const warnDays = Math.max(urgentDays + 1, parsedWarn);

  const daysLeft = differenceInCalendarDays(
    safeParseISODate(examDateIso, referenceDate),
    referenceDate
  );
  if (daysLeft < 0) {
    return { label: `${Math.abs(daysLeft)}d overdue`, daysLeft, tone: "urgent" };
  }
  if (daysLeft === 0) {
    return { label: "Today", daysLeft: 0, tone: "urgent" };
  }
  if (daysLeft === 1) {
    return { label: "Tomorrow", daysLeft: 1, tone: "urgent" };
  }
  if (daysLeft <= urgentDays) {
    return { label: `${daysLeft} days`, daysLeft, tone: "urgent" };
  }
  if (daysLeft <= warnDays) {
    return { label: `${daysLeft} days`, daysLeft, tone: "soon" };
  }
  return { label: `${daysLeft} days`, daysLeft, tone: "normal" };
}

export function getTopCourse(
  sessions: StudySession[],
  courses: Course[]
): { course: Course | undefined; minutes: number } {
  const totals = new Map<string, number>();
  for (const s of sessions) {
    totals.set(s.courseId, (totals.get(s.courseId) ?? 0) + s.durationMinutes);
  }
  let topId = "";
  let topMinutes = 0;
  for (const [id, mins] of totals.entries()) {
    if (mins > topMinutes) {
      topId = id;
      topMinutes = mins;
    }
  }
  return {
    course: courses.find((c) => c.id === topId),
    minutes: topMinutes,
  };
}

export function isSameISODate(a: string, b: Date): boolean {
  if (!isValidISODateString(a)) return false;
  return isSameDay(parseISO(a), b);
}

export function formatShortDate(isoDate: string): string {
  return format(safeParseISODate(isoDate), "MMM d");
}

export function formatMediumDate(isoDate: string): string {
  return format(safeParseISODate(isoDate), "MMM d, yyyy");
}

export function formatFullDate(isoDate: string): string {
  return format(safeParseISODate(isoDate), "EEE, MMM d, yyyy");
}
