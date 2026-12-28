import { useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  ExternalLink,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { Button, ProgressBar } from "@heroui/react";
import { SegmentedTabs } from "@/components/ui/WorkspaceControls";
import { format, isToday } from "date-fns";
import type {
  AcademicData,
  CalendarIntegrationsConfig,
  Course,
  NavTab,
  ResolvedGradingSystem,
  StudyViewMode,
  UnifiedCalendarEvent,
  UserPreferences,
} from "@/types/academic";
import { DashboardCalendarPanel } from "@/components/calendar/DashboardCalendarPanel";
import { resolveAccentColorByHue } from "@/lib/cardPalette";
import {
  formatDuration,
  formatShortDate,
  getCourseWeeklyMinutes,
  getCurrentAndLongestStreak,
  getExamCountdown,
  getIntensityLevel,
  getWeekBounds,
  toISODate,
} from "@/lib/dateUtils";
import { IndexTrayFigure } from "@/components/hairline/IndexTrayFigure";
import {
  computeWorkspaceMediaSummary,
  isSplitEsoneroExam,
  resolveNextExamSchedule,
} from "../utils/examEsoneri.js";
import {
  formatAveragePrimary,
  resolveGradingSystem,
} from "../utils/gradingSystems.js";
import { resolveDashboardExamsUrgency } from "../utils/dashboardUrgency.js";

interface DashboardPageProps {
  data: AcademicData;
  preferences?: UserPreferences;
  gradingSystem?: ResolvedGradingSystem;
  totalTargetCFU?: number;
  weeklyGoalHours?: number;
  weekStartsOn?: 0 | 1;
  examUrgentDays?: number;
  examWarnDays?: number;
  onNavigate: (tab: NavTab, studyView?: StudyViewMode, date?: Date) => void;
  onOpenLogSession: (courseId?: string, dateIso?: string) => void;
  onOpenAddLink: () => void;
  onDeleteSchoolLink: (id: string) => void;
  calendarIntegrations?: CalendarIntegrationsConfig;
  externalCalendarEvents?: readonly UnifiedCalendarEvent[];
  syncingCalendars?: boolean;
  googleNeedsReconnect?: boolean;
  onSyncExternalCalendars?: () => Promise<unknown>;
  onReconnectGoogle?: () => Promise<{ ok: boolean; error?: string }>;
  onOpenCalendarConnect?: () => void;
  onOpenSettingsIntegrations?: () => void;
  onOpenEditCourse?: (course: Course) => void;
  onOpenCourseWorkspace?: (courseId: string) => void;
}

const HEAT_LEVEL_VARS = [
  "var(--color-heat-0)",
  "var(--color-heat-1)",
  "var(--color-heat-2)",
  "var(--color-heat-3)",
  "var(--color-heat-4)",
];

export function DashboardPage({
  data,
  preferences,
  gradingSystem,
  totalTargetCFU,
  weeklyGoalHours,
  weekStartsOn,
  examUrgentDays,
  examWarnDays,
  onNavigate,
  onOpenLogSession,
  onOpenAddLink,
  onDeleteSchoolLink,
  calendarIntegrations,
  externalCalendarEvents = [],
  syncingCalendars = false,
  googleNeedsReconnect = false,
  onSyncExternalCalendars,
  onReconnectGoogle,
  onOpenCalendarConnect,
  onOpenSettingsIntegrations,
  onOpenEditCourse,
  onOpenCourseWorkspace,
}: DashboardPageProps) {
  const [manageLinks, setManageLinks] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<"calendar" | "activity">("calendar");

  const resolvedWeekStartsOn: 0 | 1 =
    weekStartsOn ?? (preferences?.startOfWeek === "sun" ? 0 : 1);
  const resolvedUrgentDays =
    examUrgentDays ?? preferences?.examUrgentDays ?? 6;
  const resolvedWarnDays =
    examWarnDays ?? preferences?.examWarnDays ?? 14;

  const activeCourses = useMemo(
    () => data.courses.filter((c) => c.status === "active"),
    [data.courses]
  );

  const { weekDays, weekHoursArray, weeklyMinutes, weekDayEntries, maxDayMinutes } =
    useMemo(() => {
      const { days } = getWeekBounds(new Date(), resolvedWeekStartsOn);
      const entries = days.map((date) => {
        const iso = toISODate(date);
        const daySessions = data.sessions
          .filter((s) => s.date === iso)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));
        const minutes = daySessions.reduce(
          (sum, s) => sum + s.durationMinutes,
          0
        );
        return {
          date,
          iso,
          dayShort: format(date, "EEE"),
          dayFull: format(date, "EEEE"),
          dayNum: format(date, "d"),
          isToday: isToday(date),
          minutes,
          level: getIntensityLevel(minutes),
          sessions: daySessions,
        };
      });

      const hrs = entries.map((e) => e.minutes / 60);
      const total = entries.reduce((sum, e) => sum + e.minutes, 0);
      const maxMins = Math.max(60, ...entries.map((e) => e.minutes));

      return {
        weekDays: days,
        weekHoursArray: hrs,
        weeklyMinutes: total,
        weekDayEntries: entries,
        maxDayMinutes: maxMins,
      };
    }, [data.sessions, resolvedWeekStartsOn]);

  const streak = useMemo(
    () => getCurrentAndLongestStreak(data.sessions),
    [data.sessions]
  );

  const totalUpcomingExamsCount = useMemo(
    () => data.exams.filter((e) => !e.completed).length,
    [data.exams]
  );

  const upcomingExamItems = useMemo(() => {
    return data.exams
      .filter((e) => !e.completed)
      .map((exam) => {
        const next = resolveNextExamSchedule(exam);
        const isSplit = isSplitEsoneroExam(exam);
        const displayDate = isSplit ? next.date : exam.date;
        const countdown = displayDate
          ? getExamCountdown(displayDate, exam.completed, undefined, {
              urgentDays: resolvedUrgentDays,
              warnDays: resolvedWarnDays,
            })
          : null;
        return {
          exam,
          next,
          isSplit,
          displayDate,
          countdown,
        };
      })
      .sort((a, b) => {
        const aDate = a.displayDate || "9999-12-31";
        const bDate = b.displayDate || "9999-12-31";
        return aDate.localeCompare(bDate);
      })
      .slice(0, 4);
  }, [data.exams, resolvedUrgentDays, resolvedWarnDays]);

  const examsUrgency = useMemo(
    () =>
      resolveDashboardExamsUrgency(
        upcomingExamItems.map((item) => item.countdown?.tone)
      ),
    [upcomingExamItems]
  );

  const examsUrgencyBorderClass =
    examsUrgency.accentTone === "urgent"
      ? "border-l-[3px] border-l-[var(--color-danger)]"
      : examsUrgency.accentTone === "soon"
        ? "border-l-[3px] border-l-[var(--color-warning)]"
        : examsUrgency.accentTone === "normal"
          ? "border-l-[3px] border-l-[var(--color-rule-strong)]"
          : "";

  const courseById = useMemo(() => {
    const map = new Map(data.courses.map((c) => [c.id, c]));
    return map;
  }, [data.courses]);

  const activeGradingSystem = useMemo(
    () => gradingSystem ?? resolveGradingSystem("IT"),
    [gradingSystem]
  );

  const mediaSummary = useMemo(
    () =>
      computeWorkspaceMediaSummary(
        data.exams,
        data.courses,
        activeGradingSystem
      ),
    [data.exams, data.courses, activeGradingSystem]
  );

  const safeTargetCredits = Math.max(
    1,
    totalTargetCFU ?? activeGradingSystem.defaultTargetCredits ?? 180
  );
  const creditProgressPct = Math.min(
    100,
    Math.round((mediaSummary.totalGradedCFU / safeTargetCredits) * 100)
  );

  const workspaceTabSwitcher = (
    <SegmentedTabs
      aria-label="Dashboard schedule and activity"
      value={workspaceTab}
      onValueChange={setWorkspaceTab}
      options={[
        {
          value: "calendar",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Calendar</span>
            </span>
          ),
        },
        {
          value: "activity",
          label: (
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Study activity</span>
            </span>
          ),
        },
      ]}
    />
  );

  const nextExamItem = upcomingExamItems[0] ?? null;
  const weeklyGoalPct =
    typeof weeklyGoalHours === "number" && weeklyGoalHours > 0
      ? Math.min(100, Math.round((weeklyMinutes / (weeklyGoalHours * 60)) * 100))
      : null;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="sr-only">Dashboard</h1>

      {/* Dusk Ruled Tally Strip (single containment, vertical hairlines) */}
      <section
        aria-label="Academic telemetry overview"
        className="dusk-tally grid grid-cols-2 divide-y divide-[var(--color-rule)] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
            <span>Weekly focus</span>
            {weeklyGoalPct !== null && (
              <span className="font-mono-tabular font-medium text-[var(--color-link)]">
                {weeklyGoalPct}%
              </span>
            )}
          </div>
          <div className="font-mono-tabular mt-1.5 text-xl font-medium tracking-tight text-[var(--color-ink)] sm:text-2xl">
            {formatDuration(weeklyMinutes)}
          </div>
          <div className="mt-1 text-xs text-[var(--color-muted)]">
            {typeof weeklyGoalHours === "number" && weeklyGoalHours > 0
              ? `Goal: ${weeklyGoalHours}h this week`
              : "Set a goal in Settings"}
          </div>
          {weeklyGoalPct !== null && (
            <div className="mt-2.5 h-1.5 w-full overflow-hidden bg-[var(--color-paper-3)]">
              <div
                className="h-full w-full origin-left bg-[var(--color-accent)] transition-transform duration-300"
                style={{ transform: `scaleX(${weeklyGoalPct / 100})` }}
              />
            </div>
          )}
        </div>

        <div className="border-l border-[var(--color-rule)] p-4 lg:border-l-0">
          <div className="text-xs text-[var(--color-muted)]">Study streak</div>
          <div className="font-mono-tabular mt-1.5 text-xl font-medium tracking-tight text-[var(--color-success)] sm:text-2xl">
            {streak.current}d
          </div>
          <div className="mt-1 text-xs text-[var(--color-muted)]">
            Best streak:{" "}
            <span className="font-mono-tabular font-medium text-[var(--color-ink-2)]">
              {streak.longest}d
            </span>
          </div>
        </div>

        <div className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
            <span>Credits &amp; avg</span>
            <span className="font-mono-tabular font-medium text-[var(--color-ink-2)]">
              {creditProgressPct}%
            </span>
          </div>
          <div className="font-mono-tabular mt-1.5 text-xl font-medium tracking-tight text-[var(--color-ink)] sm:text-2xl">
            {mediaSummary.totalGradedCFU}
            <span className="text-sm font-normal text-[var(--color-muted)]">
              {" "}/ {safeTargetCredits}
            </span>
          </div>
          <div className="mt-1 truncate text-xs text-[var(--color-muted)]">
            {mediaSummary.gradedExamsCount > 0
              ? `${activeGradingSystem.primaryAverageLabel}: ${mediaSummary.primaryAverageText}`
              : "No graded exams yet"}
          </div>
        </div>

        <div className="border-l border-[var(--color-rule)] p-4 lg:border-l-0">
          <div className="text-xs text-[var(--color-muted)]">Next exam</div>
          <div
            className={`font-mono-tabular mt-1.5 text-xl font-medium tracking-tight sm:text-2xl ${
              nextExamItem?.countdown?.tone === "urgent"
                ? "text-[var(--color-danger)]"
                : nextExamItem?.countdown?.tone === "soon"
                  ? "text-[var(--color-warning)]"
                  : "text-[var(--color-ink)]"
            }`}
          >
            {nextExamItem?.countdown
              ? nextExamItem.countdown.label
              : totalUpcomingExamsCount > 0
                ? "TBA"
                : "All clear"}
          </div>
          <div className="mt-1 truncate text-xs text-[var(--color-muted)]">
            {nextExamItem
              ? `${courseById.get(nextExamItem.exam.courseId)?.code ?? "Exam"} ${nextExamItem.exam.title}`
              : "No upcoming exams"}
          </div>
        </div>
      </section>

      {/* Top quick-launch utility bar (mobile + desktop, scrolls naturally) */}
      <section
        aria-label="Quick school links"
        className="obsidian-glass rounded-[var(--radius-lg)] px-3.5 py-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="shrink-0 text-xs font-semibold text-[var(--color-muted)] sm:order-1">
            School access
          </h2>

          <div className="flex shrink-0 items-center gap-1 sm:order-3">
            <button
              type="button"
              onClick={() => setManageLinks((v) => !v)}
              aria-label={manageLinks ? "Done managing links" : "Manage links"}
              title={manageLinks ? "Done" : "Manage links"}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] transition-colors ${
                manageLinks
                  ? "bg-[var(--color-accent-soft)] text-[var(--color-link)]"
                  : "text-[var(--color-muted)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)]"
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenAddLink}
              aria-label="Add school link"
              title="Add school link"
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:order-2 sm:w-auto sm:flex-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {data.schoolLinks.length === 0 ? (
              <span className="text-xs text-[var(--color-muted)]">
                No links saved.
              </span>
            ) : (
              data.schoolLinks.map((link) => (
                <span key={link.id} className="inline-flex shrink-0 items-center gap-1">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 text-xs font-medium text-[var(--color-ink)] no-underline transition-colors hover:border-[var(--color-rule-strong)] hover:bg-[var(--color-paper-3)]"
                  >
                    <span>{link.label}</span>
                    <ExternalLink
                      className="h-3 w-3 text-[var(--color-muted)]"
                      aria-hidden="true"
                    />
                  </a>
                  {manageLinks && (
                    <button
                      type="button"
                      onClick={() => onDeleteSchoolLink(link.id)}
                      aria-label={`Remove ${link.label}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </span>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Main 2-column desktop workspace / Option A vertical ordering on mobile (< lg) */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-stretch lg:gap-3.5">
        {/* Left column (unwrapped on < lg via contents for mobile priority ordering) */}
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3.5">
          {/* Single Tabbed Widget: Calendar & Study Activity */}
          <div className="order-1 flex min-w-0 flex-col lg:order-none lg:flex-1">
            {calendarIntegrations && workspaceTab === "calendar" ? (
              <DashboardCalendarPanel
                courses={data.courses}
                exams={data.exams}
                sessions={data.sessions}
                externalEvents={externalCalendarEvents}
                integrations={calendarIntegrations}
                weekStartsOn={resolvedWeekStartsOn}
                syncingCalendars={syncingCalendars}
                googleNeedsReconnect={googleNeedsReconnect}
                onSyncNow={onSyncExternalCalendars ?? (() => Promise.resolve())}
                onReconnectGoogle={onReconnectGoogle}
                onOpenConnectModal={onOpenCalendarConnect ?? (() => {})}
                onOpenSettingsIntegrations={
                  onOpenSettingsIntegrations ?? (() => onNavigate("settings"))
                }
                onOpenLogSession={onOpenLogSession}
                onEditCourse={onOpenEditCourse}
                onOpenStudyDay={(date) => onNavigate("study", "day", date)}
                primaryTabSwitcher={workspaceTabSwitcher}
              />
            ) : (
            <section className="gh-panel flex flex-1 flex-col overflow-hidden">
              <div className="gh-panel-header flex flex-wrap items-center justify-between gap-2">
                {calendarIntegrations ? (
                  workspaceTabSwitcher
                ) : (
                  <div className="flex items-center gap-2">
                    <Clock
                      className="h-4 w-4 text-[var(--color-muted)]"
                      aria-hidden="true"
                    />
                    <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                      Study activity
                    </h2>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate("study", "week")}
                  className="text-xs font-medium text-[var(--color-link)] hover:underline"
                >
                  Full log
                </button>
              </div>

            <div className="grid grid-cols-3 divide-x divide-[var(--color-rule)] border-b border-[var(--color-rule)]">
              <div className="px-3 py-2">
                <div className="text-xs text-[var(--color-muted)]">
                  This week
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
                  {formatDuration(weeklyMinutes)}
                  {typeof weeklyGoalHours === "number" && weeklyGoalHours > 0 && (
                    <span className="text-xs font-normal text-[var(--color-muted)]">
                      {" "}
                      / {weeklyGoalHours}h
                    </span>
                  )}
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-xs text-[var(--color-muted)]">
                  Current streak
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
                  {streak.current}d
                </div>
              </div>
              <div className="px-3 py-2">
                <div className="text-xs text-[var(--color-muted)]">
                  Sessions logged
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
                  {data.sessions.length}
                </div>
              </div>
            </div>

            {/* Horizontal 7-day week columns with compact session logs inside each day */}
            <div className="flex-1 overflow-x-auto">
              <div
                role="group"
                aria-label="Current 7-day study hours and sessions"
                className="grid h-full min-w-[580px] grid-cols-7 divide-x divide-[var(--color-rule)]"
              >
                {weekDayEntries.map((entry) => {
                  const barPct =
                    entry.minutes > 0
                      ? Math.max(
                          12,
                          Math.round((entry.minutes / maxDayMinutes) * 100)
                        )
                      : 0;
                  return (
                    <div key={entry.iso} className="@container flex min-w-0 flex-col">
                      <button
                        type="button"
                        onClick={() => onNavigate("study", "day", entry.date)}
                        className="flex flex-col items-start gap-1.5 whitespace-nowrap px-2 py-2 text-left transition-colors duration-[var(--dur-micro)] hover:bg-[var(--color-paper-2)]"
                      >
                        <div className="flex w-full items-baseline justify-between gap-1 text-xs">
                          <span
                            className={`truncate ${
                              entry.isToday
                                ? "font-semibold text-[var(--color-link)]"
                                : "font-medium text-[var(--color-ink-2)]"
                            }`}
                          >
                            <span className="hidden @[124px]:inline">{entry.dayFull}</span>
                            <span className="@[124px]:hidden">{entry.dayShort}</span>
                          </span>
                          <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                            {entry.dayNum}
                          </span>
                        </div>

                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-heat-0)]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: HEAT_LEVEL_VARS[entry.level],
                            }}
                          />
                        </div>

                        <span
                          className={`font-mono-tabular text-xs font-semibold ${
                            entry.minutes > 0
                              ? "text-[var(--color-ink)]"
                              : "text-[var(--color-muted)]"
                          }`}
                        >
                          {formatDuration(entry.minutes)}
                        </span>
                      </button>

                      <div className="flex flex-1 flex-col gap-1 border-t border-[var(--color-rule)] bg-[var(--color-surface)] p-1">
                        {entry.sessions.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => onOpenLogSession(undefined, entry.iso)}
                            aria-label={`Log study session on ${entry.dayFull} ${entry.dayNum}`}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-left text-[11px] whitespace-nowrap text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-link)]"
                          >
                            <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Log</span>
                          </button>
                        ) : (
                          entry.sessions.map((session) => {
                            const course = courseById.get(session.courseId);
                            const accentColor = resolveAccentColorByHue(course?.colorHue);
                            return (
                              <button
                                key={session.id}
                                type="button"
                                onClick={() =>
                                  onNavigate("study", "day", entry.date)
                                }
                                title={`${session.startTime} ${
                                  course?.code ?? ""
                                } ${session.topic} (${formatDuration(
                                  session.durationMinutes
                                )})`}
                                style={{ borderLeft: `3px solid ${accentColor}` }}
                                className="flex w-full min-w-0 flex-col gap-0.5 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-1.5 py-1 text-left transition-colors duration-[var(--dur-micro)] hover:bg-[var(--color-paper-2)]"
                              >
                                <div className="flex w-full items-center justify-between gap-1">
                                  <span className="font-mono-tabular truncate text-[11px] font-medium text-[var(--color-ink-2)]">
                                    {course?.code ?? "Course"}
                                  </span>
                                  <span className="font-mono-tabular shrink-0 text-[11px] text-[var(--color-muted)]">
                                    {formatDuration(session.durationMinutes)}
                                  </span>
                                </div>
                                <span className="w-full truncate text-[11px] text-[var(--color-ink)]">
                                  {session.topic}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
          )}
          </div>

          {/* Active Courses (Pinned Repo Grid) */}
          <section className="order-3 flex flex-col gap-2 lg:order-none">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Active courses
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("courses")}
                className="text-xs font-medium text-[var(--color-link)] hover:underline"
              >
                {activeCourses.length > 4
                  ? `All courses (${activeCourses.length})`
                  : "All courses"}
              </button>
            </div>

            {activeCourses.length === 0 ? (
              <div className="gh-panel flex items-center justify-between gap-4 p-3.5">
                <div className="text-sm text-[var(--color-muted)]">
                  No active courses this term.
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() => onNavigate("courses")}
                >
                  Open courses
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {activeCourses.slice(0, 4).map((course) => {
                  const weeklyMins = getCourseWeeklyMinutes(
                    data.sessions,
                    course.id,
                    undefined,
                    resolvedWeekStartsOn
                  );
                  const weeklyHrs = weeklyMins / 60;
                  const safeTarget = Math.max(1, course.weeklyTargetHours || 1);
                  const pct = Math.min(
                    100,
                    Math.round((weeklyHrs / safeTarget) * 100)
                  );
                  const accentColor = resolveAccentColorByHue(course.colorHue);
                  return (
                    <article
                      key={course.id}
                      style={{ borderLeft: `3px solid ${accentColor}` }}
                      onClick={(e) => {
                        if (!onOpenCourseWorkspace) return;
                        if (
                          (e.target as HTMLElement).closest(
                            "button, a, select, input"
                          )
                        ) {
                          return;
                        }
                        onOpenCourseWorkspace(course.id);
                      }}
                      className={`gh-panel flex flex-col justify-between gap-2.5 p-3${
                        onOpenCourseWorkspace
                          ? " cursor-pointer transition-colors hover:border-[var(--color-rule-strong)] hover:bg-[var(--color-paper-2)]/50"
                          : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono-tabular text-xs font-medium text-[var(--color-ink-2)]">
                            {course.code}
                          </span>
                          <h3 className="mt-0.5 truncate text-sm font-semibold text-[var(--color-ink)]">
                            <a
                              href={`/pages/courses.html?course=${encodeURIComponent(course.id)}`}
                              onClick={(e) => {
                                if (
                                  !onOpenCourseWorkspace ||
                                  e.metaKey ||
                                  e.ctrlKey ||
                                  e.shiftKey ||
                                  e.altKey ||
                                  e.button !== 0
                                ) {
                                  return;
                                }
                                e.preventDefault();
                                onOpenCourseWorkspace(course.id);
                              }}
                              className="no-underline underline-offset-2 hover:text-[var(--color-link)] hover:underline"
                            >
                              {course.name}
                            </a>
                          </h3>
                        </div>

                        <div
                          className="shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            onPress={() => onOpenLogSession(course.id)}
                            className="h-[26px] shrink-0 px-2 text-xs"
                          >
                            Log
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-[var(--color-muted)]">
                            {course.schedule}
                          </span>
                          <span className="font-mono-tabular shrink-0 text-[var(--color-ink-2)]">
                            {formatDuration(weeklyMins)} / {formatDuration(Math.round(safeTarget * 60))}
                          </span>
                        </div>
                        <ProgressBar
                          aria-label={`${course.code} weekly pace`}
                          value={pct}
                          size="sm"
                        >
                          <ProgressBar.Track className="h-1.5 rounded-full bg-[var(--color-paper-3)]">
                            <ProgressBar.Fill className="rounded-full bg-[var(--color-accent)]" />
                          </ProgressBar.Track>
                        </ProgressBar>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Academic Progress & Grade Strip (recessed ledger contrast) */}
          <section
            aria-label={`${activeGradingSystem.creditLabel} and grade overview`}
            className="order-4 flex flex-col gap-2 lg:order-none"
          >
            <div className="flex items-center justify-between gap-3 lg:hidden">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Academic progress
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("exams")}
                className="text-xs font-medium text-[var(--color-link)] hover:underline"
              >
                Exams
              </button>
            </div>

            <div className="grid grid-cols-1 divide-y divide-[var(--color-rule)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="px-3 py-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--color-muted)]">
                    Total {activeGradingSystem.creditLabel}
                  </span>
                  <span className="font-mono-tabular font-medium text-[var(--color-ink-2)]">
                    {creditProgressPct}%
                  </span>
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
                  {mediaSummary.totalGradedCFU}{" "}
                  <span className="text-xs font-normal text-[var(--color-muted)]">
                    / {safeTargetCredits} {activeGradingSystem.creditLabel}
                  </span>
                </div>
                <ProgressBar
                  aria-label={`Total ${activeGradingSystem.creditLabel} progress`}
                  value={creditProgressPct}
                  size="sm"
                  className="mt-1.5"
                >
                  <ProgressBar.Track className="h-1.5 rounded-full bg-[var(--color-paper-3)]">
                    <ProgressBar.Fill className="rounded-full bg-[var(--color-accent)]" />
                  </ProgressBar.Track>
                </ProgressBar>
                <div className="mt-1 text-[11px] text-[var(--color-muted)]">
                  {mediaSummary.gradedExamsCount} passed
                </div>
              </div>

              <div className="px-3 py-2">
                <div className="text-xs text-[var(--color-muted)]">
                  {activeGradingSystem.primaryAverageLabel}
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
                  {mediaSummary.primaryAverageText}
                </div>
                {mediaSummary.arithmeticAverage !== null &&
                  mediaSummary.gradedExamsCount > 1 &&
                  mediaSummary.weightedAverage !== null &&
                  Math.abs(
                    mediaSummary.weightedAverage - mediaSummary.arithmeticAverage
                  ) >= 0.005 && (
                    <div className="font-mono-tabular mt-1 text-[11px] text-[var(--color-muted)]">
                      Arithmetic:{" "}
                      {formatAveragePrimary(
                        mediaSummary.arithmeticAverage,
                        activeGradingSystem
                      )}
                    </div>
                  )}
              </div>

              <div className="px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[var(--color-muted)]">
                    {activeGradingSystem.secondarySummaryLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate("exams")}
                    className="hidden text-xs font-medium text-[var(--color-link)] hover:underline lg:inline"
                  >
                    Exams
                  </button>
                </div>
                <div className="font-mono-tabular mt-0.5 text-base font-semibold text-[var(--color-ink)]">
                  {mediaSummary.secondarySummaryText}
                </div>
              </div>
            </div>
          </section>

        </div>

        {/* Right rail (unwrapped on < lg via contents) */}
        <aside className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3.5">
          {/* Upcoming Exams (auto-collapses to compact bar on mobile when empty) */}
          {examsUrgency.collapsed ? (
            <section aria-label="Exams coming soon" className="order-2 lg:order-none">
              <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--color-rule-strong)] px-3 py-2 text-xs text-[var(--color-muted)] lg:hidden">
                <span>No upcoming exams</span>
                <button
                  type="button"
                  onClick={() => onNavigate("exams")}
                  className="font-medium text-[var(--color-link)] hover:underline"
                >
                  Schedule exam
                </button>
              </div>
              <div className="gh-panel hidden overflow-hidden lg:block">
                <div className="gh-panel-header flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                    Exams coming soon
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate("exams")}
                    className="text-xs font-medium text-[var(--color-link)] hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="p-3.5 text-xs text-[var(--color-muted)]">
                  No upcoming exams scheduled.
                </div>
              </div>
            </section>
          ) : (
            <section className="order-2 flex flex-col gap-2 lg:order-none">
              <div className="flex items-center justify-between gap-3 lg:hidden">
                <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                  Exams coming soon
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate("exams")}
                  className="text-xs font-medium text-[var(--color-link)] hover:underline"
                >
                  {totalUpcomingExamsCount > 4
                    ? `View all (${totalUpcomingExamsCount})`
                    : "View all"}
                </button>
              </div>

              <div className={`gh-panel overflow-hidden ${examsUrgencyBorderClass}`}>
                <div className="gh-panel-header hidden items-center justify-between gap-2 lg:flex">
                  <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                    Exams coming soon
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate("exams")}
                    className="text-xs font-medium text-[var(--color-link)] hover:underline"
                  >
                    {totalUpcomingExamsCount > 4
                      ? `View all (${totalUpcomingExamsCount})`
                      : "View all"}
                  </button>
                </div>

                <div className="divide-y divide-[var(--color-rule)]">
                  {upcomingExamItems.map(({ exam, next, displayDate, countdown }) => {
                    const course = courseById.get(exam.courseId);
                    const rowBgClass = !countdown
                      ? "bg-[var(--color-surface)]"
                      : countdown.tone === "urgent"
                        ? "bg-[var(--color-danger-soft)]"
                        : countdown.tone === "soon"
                          ? "bg-[var(--color-warning-soft)]"
                          : "bg-[var(--color-surface)]";
                    const badgeTextClass = !countdown
                      ? "text-[var(--color-muted)]"
                      : countdown.tone === "urgent"
                        ? "text-[var(--color-danger)]"
                        : countdown.tone === "soon"
                          ? "text-[var(--color-warning)]"
                          : "text-[var(--color-ink-2)]";

                    const activePartSegments = next.activePartLabel
                      ? next.activePartLabel.split(" — ")
                      : [];
                    const activePartShort = activePartSegments[0] || "";
                    const activePartTopic =
                      activePartSegments.length > 1
                        ? activePartSegments.slice(1).join(" — ")
                        : "";

                    return (
                      <div
                        key={exam.id}
                        className={`flex flex-col gap-1.5 px-3.5 py-2.5 ${rowBgClass}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular min-w-0 truncate text-xs font-medium text-[var(--color-ink-2)]">
                            {course?.code ?? "Exam"}
                            {activePartShort ? ` · ${activePartShort}` : ""}
                          </span>
                          <span
                            className={`font-mono-tabular shrink-0 whitespace-nowrap rounded-full border border-[var(--color-rule)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-medium ${badgeTextClass}`}
                          >
                            {countdown ? countdown.label : "Date TBA"}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-[var(--color-ink)]">
                          {exam.title}
                          {activePartTopic ? ` — ${activePartTopic}` : ""}
                        </div>
                        <div className="flex items-center justify-between text-xs text-[var(--color-ink-2)]">
                          <span className="font-mono-tabular">
                            {displayDate
                              ? `${formatShortDate(displayDate)} ${next.time || exam.time}`
                              : "Date TBA"}
                          </span>
                          <span className="truncate">{next.room || exam.room}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Hairline Weekly Study Deck */}
          <section className="gh-panel order-5 flex flex-1 flex-col overflow-hidden lg:order-none">
            <div className="gh-panel-header flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Weekly study deck
              </h2>
            </div>
            <div className="flex flex-1 items-end">
              <IndexTrayFigure
                dayHours={weekHoursArray}
                weekStartsOn={resolvedWeekStartsOn}
                className="w-full"
                onSelectDayIndex={(idx) =>
                  onNavigate("study", "day", weekDays[idx])
                }
              />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
