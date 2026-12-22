import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@heroui/react";
import { PageHeader } from "@/components/21st/page-header";
import { SegmentedTabs } from "@/components/ui/WorkspaceControls";
import {
  differenceInCalendarDays,
  endOfMonth,
  endOfYear,
  format,
  isSameDay,
  parseISO,
  startOfMonth,
  startOfYear,
  subDays,
} from "date-fns";
import type { Course, StudySession, StudyViewMode } from "@/types/academic";
import { resolveAccentColorByHue } from "@/lib/cardPalette";
import {
  formatDuration,
  formatFullDate,
  getDayTotalMinutes,
  getIntensityLevel,
  getTopCourse,
  getWeekBounds,
  shiftPeriod,
  toISODate,
} from "@/lib/dateUtils";
import { computeDailyTimelineLayout } from "@/lib/timelineLayout";
import {
  ContributionGraph,
  ContributionGraphCalendar,
  ContributionGraphFooter,
  ContributionGraphLegend,
  ContributionGraphTotalCount,
  type ActivityDay,
} from "@/components/kibo-ui/contribution-graph";
import {
  Calendar,
  CalendarBody,
  CalendarHeader,
  type CalendarDayMeta,
} from "@/components/kibo-ui/calendar";
import { IndexTrayFigure } from "@/components/hairline/IndexTrayFigure";

interface StudyLogPageProps {
  courses: Course[];
  sessions: StudySession[];
  view: StudyViewMode;
  onChangeView: (view: StudyViewMode) => void;
  selectedDate: Date;
  onChangeSelectedDate: (date: Date) => void;
  weekStartsOn?: 0 | 1;
  onOpenLogSession: (courseId?: string, dateIso?: string) => void;
  onOpenEditSession: (session: StudySession) => void;
  onDeleteSession: (session: StudySession) => void;
}

export function StudyLogPage({
  courses,
  sessions,
  view,
  onChangeView,
  selectedDate,
  onChangeSelectedDate,
  weekStartsOn = 1,
  onOpenLogSession,
  onOpenEditSession,
  onDeleteSession,
}: StudyLogPageProps) {
  const [courseFilter, setCourseFilter] = useState<string>("all");

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const filteredSessions = useMemo(() => {
    if (courseFilter === "all") return sessions;
    return sessions.filter((s) => s.courseId === courseFilter);
  }, [sessions, courseFilter]);

  const selectedIso = toISODate(selectedDate);
  const weekBounds = useMemo(
    () => getWeekBounds(selectedDate, weekStartsOn),
    [selectedDate, weekStartsOn]
  );

  // Sessions scoped to current period for summary strip
  const periodSessions = useMemo(() => {
    if (view === "day") {
      return filteredSessions.filter((s) => s.date === selectedIso);
    }
    if (view === "week") {
      const startIso = toISODate(weekBounds.start);
      const endIso = toISODate(weekBounds.end);
      return filteredSessions.filter(
        (s) => s.date >= startIso && s.date <= endIso
      );
    }
    if (view === "month") {
      const startIso = toISODate(startOfMonth(selectedDate));
      const endIso = toISODate(endOfMonth(selectedDate));
      return filteredSessions.filter(
        (s) => s.date >= startIso && s.date <= endIso
      );
    }
    const startIso = toISODate(startOfYear(selectedDate));
    const endIso = toISODate(endOfYear(selectedDate));
    return filteredSessions.filter(
      (s) => s.date >= startIso && s.date <= endIso
    );
  }, [filteredSessions, view, selectedIso, weekBounds, selectedDate]);

  const periodStats = useMemo(() => {
    const totalMins = periodSessions.reduce(
      (sum, s) => sum + s.durationMinutes,
      0
    );
    const today = new Date();
    const yearStart = startOfYear(selectedDate);
    const yearEnd = endOfYear(selectedDate);
    const yearDays =
      selectedDate.getFullYear() === today.getFullYear()
        ? Math.max(1, differenceInCalendarDays(today, yearStart) + 1)
        : Math.max(1, differenceInCalendarDays(yearEnd, yearStart) + 1);
    const daySpan =
      view === "day"
        ? 1
        : view === "week"
          ? 7
          : view === "month"
            ? endOfMonth(selectedDate).getDate()
            : yearDays;
    const avgPerDay = totalMins / daySpan;
    const top = getTopCourse(periodSessions, courses);
    return {
      totalMins,
      count: periodSessions.length,
      avgPerDay,
      topCourseLabel: top.course ? top.course.code : "None",
    };
  }, [periodSessions, view, selectedDate, courses]);

  const periodTitle = useMemo(() => {
    if (view === "day") return format(selectedDate, "EEE, MMM d, yyyy");
    if (view === "week") {
      return `${format(weekBounds.start, "MMM d")} to ${format(
        weekBounds.end,
        "MMM d, yyyy"
      )}`;
    }
    if (view === "month") return format(selectedDate, "MMMM yyyy");
    return format(selectedDate, "yyyy");
  }, [view, selectedDate, weekBounds]);

  // Day view sessions sorted chronologically
  const daySessions = useMemo(() => {
    return filteredSessions
      .filter((s) => s.date === selectedIso)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [filteredSessions, selectedIso]);

  const dailyTimeline = useMemo(
    () => computeDailyTimelineLayout(daySessions),
    [daySessions]
  );

  // Week view bars & day breakdown
  const weekDaysData = useMemo(() => {
    const items = weekBounds.days.map((d) => {
      const iso = toISODate(d);
      const list = filteredSessions.filter((s) => s.date === iso);
      const mins = list.reduce((acc, s) => acc + s.durationMinutes, 0);
      return {
        date: d,
        iso,
        label: format(d, "EEE"),
        dayNum: format(d, "d"),
        minutes: mins,
        sessions: list,
      };
    });
    const maxMins = Math.max(240, ...items.map((x) => x.minutes));
    return { items, maxMins };
  }, [weekBounds, filteredSessions]);

  // Month calendar day map
  const calendarDayMap = useMemo(() => {
    const map = new Map<string, CalendarDayMeta>();
    for (const s of filteredSessions) {
      const prev = map.get(s.date) ?? { minutes: 0, sessions: 0, level: 0 };
      const minutes = prev.minutes + s.durationMinutes;
      map.set(s.date, {
        minutes,
        sessions: prev.sessions + 1,
        level: getIntensityLevel(minutes),
      });
    }
    return map;
  }, [filteredSessions]);

  // Year contribution graph & 12-month table
  const yearActivityDays = useMemo<ActivityDay[]>(() => {
    const map = new Map<string, { count: number; sessions: number }>();
    for (const s of filteredSessions) {
      const prev = map.get(s.date) ?? { count: 0, sessions: 0 };
      map.set(s.date, {
        count: prev.count + s.durationMinutes,
        sessions: prev.sessions + 1,
      });
    }
    return Array.from(map.entries()).map(([date, val]) => ({
      date,
      count: val.count,
      sessions: val.sessions,
      level: getIntensityLevel(val.count),
    }));
  }, [filteredSessions]);

  const monthlySummary = useMemo(() => {
    const year = selectedDate.getFullYear();
    const rows = Array.from({ length: 12 }, (_, m) => {
      const monthDate = new Date(year, m, 1);
      const prefix = format(monthDate, "yyyy-MM");
      const list = filteredSessions.filter((s) => s.date.startsWith(prefix));
      const mins = list.reduce((acc, s) => acc + s.durationMinutes, 0);
      const top = getTopCourse(list, courses);
      return {
        monthIndex: m,
        label: format(monthDate, "MMMM"),
        sessions: list.length,
        minutes: mins,
        topCourse: top.course?.code ?? "None",
      };
    });
    const maxMonthMins = Math.max(60, ...rows.map((r) => r.minutes));
    return { rows, maxMonthMins };
  }, [selectedDate, filteredSessions, courses]);

  const weekHoursForTray = useMemo(() => {
    const { days } = getWeekBounds(selectedDate, weekStartsOn);
    return days.map(
      (d) => getDayTotalMinutes(filteredSessions, toISODate(d)) / 60
    );
  }, [selectedDate, filteredSessions, weekStartsOn]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Study log"
        description="Log focused sessions and explore your daily, weekly, monthly, and 52-week rhythm."
        actions={
          <Button
            type="button"
            variant="primary"
            size="sm"
            onPress={() => onOpenLogSession(undefined, selectedIso)}
            className="gap-1.5 rounded-[var(--radius-md)] text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Log session</span>
          </Button>
        }
      />

      {/* Dusk Ruled Study Tally Strip */}
      <div className="dusk-tally grid grid-cols-1 divide-y divide-[var(--color-rule)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <div className="text-xs text-[var(--color-muted)]">
            Selected week focus
          </div>
          <div className="font-mono-tabular mt-1 text-xl font-medium text-[var(--color-ink)]">
            {formatDuration(
              weekBounds.days.reduce(
                (acc, d) => acc + getDayTotalMinutes(filteredSessions, toISODate(d)),
                0
              )
            )}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--color-muted)]">
            Logged sessions
          </div>
          <div className="font-mono-tabular mt-1 text-xl font-medium text-[var(--color-ink)]">
            {filteredSessions.length}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[var(--color-muted)]">
            Active filter
          </div>
          <div className="mt-1 truncate text-base font-medium text-[var(--color-ink)]">
            {courseFilter === "all"
              ? "All courses"
              : (courseById.get(courseFilter)?.code ?? "Course")}
          </div>
        </div>
      </div>

      {/* Shared View + Period + Course Toolbar */}
      <div className="gh-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedTabs
            aria-label="Study time scale"
            value={view}
            onValueChange={onChangeView}
            options={(["day", "week", "month", "year"] as StudyViewMode[]).map(
              (mode) => ({
                value: mode,
                label: <span className="capitalize">{mode}</span>,
              })
            )}
          />

          <select
            aria-label="Filter study sessions by course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="gh-select h-[32px] text-xs"
          >
            <option value="all">All courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            isIconOnly
            onPress={() =>
              onChangeSelectedDate(shiftPeriod(selectedDate, view, -1))
            }
            aria-label="Previous period"
            className="h-[32px] w-[32px]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => onChangeSelectedDate(new Date())}
            className="h-[32px] px-2.5 text-xs"
          >
            Today
          </Button>
          <span className="font-mono-tabular min-w-[140px] text-center text-xs font-medium text-[var(--color-ink)]">
            {periodTitle}
          </span>
          <Button
            variant="outline"
            size="sm"
            isIconOnly
            onPress={() =>
              onChangeSelectedDate(shiftPeriod(selectedDate, view, 1))
            }
            aria-label="Next period"
            className="h-[32px] w-[32px]"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Period Summary Strip */}
      <section className="gh-panel grid grid-cols-2 divide-y divide-[var(--color-rule)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-3 py-2">
          <div className="text-xs text-[var(--color-muted)]">Total logged</div>
          <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
            {formatDuration(periodStats.totalMins)}
          </div>
        </div>
        <div className="px-3 py-2">
          <div className="text-xs text-[var(--color-muted)]">Sessions</div>
          <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
            {periodStats.count}
          </div>
        </div>
        <div className="px-3 py-2">
          <div className="text-xs text-[var(--color-muted)]">Daily average</div>
          <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
            {formatDuration(periodStats.avgPerDay)}
          </div>
        </div>
        <div className="px-3 py-2">
          <div className="text-xs text-[var(--color-muted)]">Top course</div>
          <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
            {periodStats.topCourseLabel}
          </div>
        </div>
      </section>

      {/* DAY VIEW */}
      {view === "day" && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="gh-panel overflow-hidden">
            <div className="gh-panel-header flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--color-ink)]">
                Daily timeline
              </span>
              <span className="font-mono-tabular hidden text-xs text-[var(--color-muted)] sm:inline">
                {formatFullDate(selectedIso)}
              </span>
            </div>

            {daySessions.length === 0 ? (
              <div className="flex flex-col items-start gap-4 p-6">
                <div className="w-full max-w-[320px]">
                  <IndexTrayFigure
                    dayHours={weekHoursForTray}
                    weekStartsOn={weekStartsOn}
                    framed
                  />
                </div>
                <div>
                  <p className="text-sm font-medium text-[var(--color-ink)]">
                    No study blocks logged for {format(selectedDate, "MMM d")}.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onPress={() => onOpenLogSession(undefined, selectedIso)}
                  >
                    Log for this day
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() =>
                      onChangeSelectedDate(subDays(selectedDate, 1))
                    }
                  >
                    Previous day
                  </Button>
                </div>
              </div>
            ) : (
              <div className="relative flex px-4 py-3">
                {/* Left time gutter */}
                <div
                  className="relative w-12 shrink-0 select-none"
                  style={{ height: `${dailyTimeline.totalHeightPx}px` }}
                >
                  {dailyTimeline.hours.map((hour, idx) => (
                    <div
                      key={hour}
                      className="font-mono-tabular absolute left-0 right-0 pt-1 text-xs leading-none text-[var(--color-muted)]"
                      style={{
                        top: `${idx * dailyTimeline.hourHeightPx}px`,
                        height: `${dailyTimeline.hourHeightPx}px`,
                      }}
                    >
                      {`${String(hour).padStart(2, "0")}:00`}
                    </div>
                  ))}
                </div>

                {/* Right timeline track */}
                <div
                  className="relative ml-3 flex-1"
                  style={{ height: `${dailyTimeline.totalHeightPx}px` }}
                >
                  {dailyTimeline.hours.map((hour, idx) => (
                    <div
                      key={hour}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 right-0 border-t border-[var(--color-rule)]"
                      style={{
                        top: `${idx * dailyTimeline.hourHeightPx}px`,
                        height: `${dailyTimeline.hourHeightPx}px`,
                      }}
                    />
                  ))}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 right-0 border-t border-[var(--color-rule)]"
                  />

                  {dailyTimeline.blocks.map((block) => {
                    const sess = block.session;
                    const course = courseById.get(sess.courseId);
                    const accentColor = resolveAccentColorByHue(course?.colorHue);
                    const isCompact = block.heightPx < 54;
                    const timeRangeLabel = `${block.startLabel}–${block.endLabel} (${formatDuration(sess.durationMinutes)})`;
                    const fullTitle = `${block.startLabel}–${block.endLabel} · ${course?.code ?? "Course"} ${sess.topic} (${formatDuration(sess.durationMinutes)})`;

                    return (
                      <div
                        key={sess.id}
                        title={fullTitle}
                        className="absolute z-[1] overflow-hidden rounded-[var(--radius-md)]"
                        style={{
                          top: `${block.topPx + 1}px`,
                          height: `${Math.max(26, block.heightPx - 2)}px`,
                          left:
                            block.totalColumns === 1
                              ? "0px"
                              : `calc(${(block.column / block.totalColumns) * 100}% + ${block.column > 0 ? 3 : 0}px)`,
                          width:
                            block.totalColumns === 1
                              ? "100%"
                              : `calc(${100 / block.totalColumns}% - ${block.column > 0 ? 3 : 2}px)`,
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-rule)",
                          borderLeft: `3px solid ${accentColor}`,
                        }}
                      >
                        {isCompact ? (
                          <div className="flex h-full items-center justify-between gap-2 px-2.5">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="font-mono-tabular shrink-0 text-xs font-medium text-[var(--color-ink-2)]">
                                {course?.code ?? "Course"}
                              </span>
                              <span className="truncate text-xs font-medium text-[var(--color-ink)]">
                                {sess.topic}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="font-mono-tabular text-xs text-[var(--color-ink-2)]">
                                {timeRangeLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => onOpenEditSession(sess)}
                                aria-label={`Edit ${sess.topic}`}
                                className="shrink-0 rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSession(sess)}
                                aria-label={`Delete ${sess.topic}`}
                                className="shrink-0 rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex h-full flex-col gap-1 px-3 py-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="font-mono-tabular shrink-0 text-xs font-medium text-[var(--color-ink-2)]">
                                  {course?.code ?? "Course"}
                                </span>
                                <span className="truncate text-sm font-medium text-[var(--color-ink)]">
                                  {sess.topic}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <span className="font-mono-tabular text-xs text-[var(--color-ink-2)]">
                                  {timeRangeLabel}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onOpenEditSession(sess)}
                                  aria-label={`Edit ${sess.topic}`}
                                  className="shrink-0 rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteSession(sess)}
                                  aria-label={`Delete ${sess.topic}`}
                                  className="shrink-0 rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                            {sess.notes && (
                              <p className="line-clamp-2 text-xs text-[var(--color-muted)]">
                                {sess.notes}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Right Day Detail */}
          <aside className="gh-panel overflow-hidden">
            <div className="gh-panel-header flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Session notes
              </h2>
              <span className="font-mono-tabular text-xs text-[var(--color-muted)]">
                {daySessions.length} blocks
              </span>
            </div>
            {daySessions.length === 0 ? (
              <div className="p-5 text-xs text-[var(--color-muted)]">
                Select another date or log a study block to inspect session notes.
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-rule)]">
                {daySessions.map((sess) => {
                  const course = courseById.get(sess.courseId);
                  return (
                    <div key={sess.id} className="flex flex-col gap-1 px-4 py-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono-tabular font-medium text-[var(--color-ink-2)]">
                          {course?.code ?? "Course"}
                        </span>
                        <span className="font-mono-tabular text-[var(--color-muted)]">
                          {formatDuration(sess.durationMinutes)}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-[var(--color-ink)]">
                        {sess.topic}
                      </div>
                      {sess.notes && (
                        <p className="text-xs text-[var(--color-muted)]">
                          {sess.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* WEEK VIEW */}
      {view === "week" && (
        <div className="flex flex-col gap-6">
          <section className="gh-panel overflow-hidden">
            <div className="gh-panel-header flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Weekly distribution ({weekStartsOn === 0 ? "Sun to Sat" : "Mon to Sun"})
              </h2>
              <span className="text-xs text-[var(--color-muted)]">
                Click a day bar to inspect sessions
              </span>
            </div>
            <div className="overflow-x-auto">
              <div className="grid min-w-[440px] grid-cols-7 gap-3 p-5">
              {weekDaysData.items.map((day) => {
                const heightPct = Math.round(
                  (day.minutes / weekDaysData.maxMins) * 100
                );
                const isSelected = isSameDay(day.date, selectedDate);
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => onChangeSelectedDate(day.date)}
                    className={`flex flex-col items-center gap-2 rounded-[var(--radius-md)] p-2 text-center transition-colors duration-[var(--dur-micro)] ${
                      isSelected
                        ? "bg-[var(--color-accent-soft)]"
                        : "hover:bg-[var(--color-paper-2)]"
                    }`}
                  >
                    <span className="font-mono-tabular whitespace-nowrap text-xs font-medium text-[var(--color-ink-2)]">
                      {formatDuration(day.minutes)}
                    </span>
                    <div className="flex h-36 w-full max-w-[44px] items-end rounded-[var(--radius-sm)] bg-[var(--color-paper-2)] p-1">
                      <div
                        className="w-full rounded-[2px]"
                        style={{
                          height: `${Math.max(day.minutes > 0 ? 6 : 0, heightPct)}%`,
                          backgroundColor: isSelected
                            ? "var(--color-accent)"
                            : "var(--color-heat-3)",
                        }}
                      />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-xs font-medium text-[var(--color-ink)]">
                        {day.label}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                        {day.dayNum}
                      </span>
                    </div>
                  </button>
                );
              })}
              </div>
            </div>
          </section>

          <section className="gh-panel overflow-hidden">
            <div className="gh-panel-header flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Sessions on {format(selectedDate, "EEEE, MMM d")}
              </h2>
              <Button
                variant="outline"
                size="sm"
                onPress={() => onOpenLogSession(undefined, selectedIso)}
                className="h-[28px] px-2.5 text-xs"
              >
                Add for {format(selectedDate, "EEE")}
              </Button>
            </div>
            {daySessions.length === 0 ? (
              <div className="p-6 text-sm text-[var(--color-muted)]">
                No sessions logged on {format(selectedDate, "EEEE, MMM d")}.
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-rule)]">
                {daySessions.map((sess) => {
                  const course = courseById.get(sess.courseId);
                  return (
                    <div
                      key={sess.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="font-mono-tabular w-12 shrink-0 text-xs text-[var(--color-muted)]">
                          {sess.startTime}
                        </span>
                        <span className="font-mono-tabular shrink-0 rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
                          {course?.code ?? "Course"}
                        </span>
                        <span className="truncate font-medium text-[var(--color-ink)]">
                          {sess.topic}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono-tabular text-xs font-medium text-[var(--color-ink-2)]">
                          {formatDuration(sess.durationMinutes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenEditSession(sess)}
                          aria-label={`Edit ${sess.topic}`}
                          className="rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(sess)}
                          aria-label={`Delete ${sess.topic}`}
                          className="rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* MONTH VIEW */}
      {view === "month" && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="gh-panel overflow-hidden">
            <Calendar
              monthAnchor={selectedDate}
              selectedDateIso={selectedIso}
              onSelectDate={(iso) => onChangeSelectedDate(parseISO(iso))}
              dayMap={calendarDayMap}
              weekStartsOn={weekStartsOn}
            >
              <CalendarHeader />
              <CalendarBody />
            </Calendar>
          </section>

          <aside className="gh-panel overflow-hidden">
            <div className="gh-panel-header flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                  {format(selectedDate, "EEE, MMM d")}
                </h2>
              </div>
              <Button
                variant="outline"
                size="sm"
                onPress={() => onOpenLogSession(undefined, selectedIso)}
                className="h-[28px] px-2.5 text-xs"
              >
                Log day
              </Button>
            </div>
            {daySessions.length === 0 ? (
              <div className="p-5 text-sm text-[var(--color-muted)]">
                No study blocks logged on this day.
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-rule)]">
                {daySessions.map((sess) => {
                  const course = courseById.get(sess.courseId);
                  return (
                    <div
                      key={sess.id}
                      className="flex items-start justify-between gap-2 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono-tabular font-medium text-[var(--color-ink-2)]">
                            {course?.code ?? "Course"}
                          </span>
                          <span className="font-mono-tabular text-[var(--color-muted)]">
                            {sess.startTime}
                          </span>
                        </div>
                        <div className="mt-0.5 text-sm font-medium text-[var(--color-ink)]">
                          {sess.topic}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono-tabular text-xs font-medium text-[var(--color-ink-2)]">
                          {formatDuration(sess.durationMinutes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenEditSession(sess)}
                          aria-label={`Edit ${sess.topic}`}
                          className="rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(sess)}
                          aria-label={`Delete ${sess.topic}`}
                          className="rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* YEAR VIEW */}
      {view === "year" && (
        <div className="flex flex-col gap-6">
          <section className="gh-panel overflow-hidden">
            <div className="gh-panel-header flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                52-week study graph
              </h2>
              <span className="text-xs text-[var(--color-muted)]">
                Click any square to open that day
              </span>
            </div>
            <div className="p-4">
              <ContributionGraph
                data={yearActivityDays}
                calendarYear={selectedDate.getFullYear()}
                weekStartsOn={weekStartsOn}
                onSelectDate={(iso) => {
                  onChangeSelectedDate(parseISO(iso));
                  onChangeView("day");
                }}
              >
                <ContributionGraphCalendar blockSize={12} blockMargin={3} />
                <ContributionGraphFooter>
                  <ContributionGraphTotalCount />
                  <ContributionGraphLegend />
                </ContributionGraphFooter>
              </ContributionGraph>
            </div>
          </section>

          <section className="gh-panel overflow-hidden">
            <div className="gh-panel-header">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Monthly breakdown ({selectedDate.getFullYear()})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] text-xs font-medium text-[var(--color-ink-2)]">
                    <th className="px-4 py-2.5">Month</th>
                    <th className="px-4 py-2.5">Sessions</th>
                    <th className="px-4 py-2.5">Total hours</th>
                    <th className="px-4 py-2.5">Top course</th>
                    <th className="px-4 py-2.5">Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-rule)]">
                  {monthlySummary.rows.map((row) => {
                    const widthPct = Math.round(
                      (row.minutes / monthlySummary.maxMonthMins) * 100
                    );
                    return (
                      <tr
                        key={row.monthIndex}
                        className="hover:bg-[var(--color-paper-2)]"
                      >
                        <td className="px-4 py-2.5 font-medium text-[var(--color-ink)]">
                          <button
                            type="button"
                            onClick={() => {
                              onChangeSelectedDate(
                                new Date(
                                  selectedDate.getFullYear(),
                                  row.monthIndex,
                                  1
                                )
                              );
                              onChangeView("month");
                            }}
                            className="hover:text-[var(--color-link)] hover:underline"
                          >
                            {row.label}
                          </button>
                        </td>
                        <td className="font-mono-tabular px-4 py-2.5 text-[var(--color-ink-2)]">
                          {row.sessions}
                        </td>
                        <td className="font-mono-tabular px-4 py-2.5 text-[var(--color-ink)]">
                          {formatDuration(row.minutes)}
                        </td>
                        <td className="font-mono-tabular px-4 py-2.5 text-xs text-[var(--color-muted)]">
                          {row.topCourse}
                        </td>
                        <td className="w-48 px-4 py-2.5">
                          <div className="h-2 w-full rounded-full bg-[var(--color-paper-2)]">
                            <div
                              className="h-2 rounded-full bg-[var(--color-heat-3)]"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
