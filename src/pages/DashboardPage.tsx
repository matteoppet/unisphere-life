import { useMemo, useState } from "react";
import {
  ExternalLink,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import { Button, ProgressBar } from "@heroui/react";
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
  UserProfileMeta,
} from "@/types/academic";
import { DashboardCalendarPanel } from "@/components/calendar/DashboardCalendarPanel";
import { resolveAccentColorByHue } from "@/lib/cardPalette";
import {
  formatDuration,
  formatHoursMinutes,
  formatShortDate,
  getCourseWeeklyMinutes,
  getCurrentAndLongestStreak,
  getExamCountdown,
  getIntensityLevel,
  getWeekBounds,
  safeParseISODate,
  toISODate,
} from "@/lib/dateUtils";
import {
  isSplitEsoneroExam,
  resolveNextExamSchedule,
  computeWorkspaceMediaSummary,
} from "../utils/examEsoneri.js";
import { resolveGradingSystem } from "../utils/gradingSystems.js";
import { resolveDashboardExamsUrgency } from "../utils/dashboardUrgency.js";

interface DashboardPageProps {
  data: AcademicData;
  profileMeta?: UserProfileMeta;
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
  profileMeta,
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

  const {
    weeklyMinutes,
    weeklySessionsCount,
    weekDayEntries,
    maxDayMinutes,
    recentWeekSessions,
  } = useMemo(() => {
    const { days } = getWeekBounds(new Date(), resolvedWeekStartsOn);
    const weekIsoSet = new Set(days.map((d) => toISODate(d)));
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

    const total = entries.reduce((sum, e) => sum + e.minutes, 0);
    const maxMins = Math.max(60, ...entries.map((e) => e.minutes));
    const weekSessions = data.sessions.filter((s) => weekIsoSet.has(s.date));
    const sortedPool = (weekSessions.length > 0 ? weekSessions : data.sessions)
      .slice()
      .sort((a, b) => {
        const cmpDate = b.date.localeCompare(a.date);
        if (cmpDate !== 0) return cmpDate;
        return (b.startTime || "").localeCompare(a.startTime || "");
      })
      .slice(0, 3);

    return {
      weeklyMinutes: total,
      weeklySessionsCount: weekSessions.length,
      weekDayEntries: entries,
      maxDayMinutes: maxMins,
      recentWeekSessions: sortedPool,
    };
  }, [data.sessions, resolvedWeekStartsOn]);

  const streak = useMemo(
    () => getCurrentAndLongestStreak(data.sessions),
    [data.sessions]
  );

  const allUpcomingExams = useMemo(() => {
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
      });
  }, [data.exams, resolvedUrgentDays, resolvedWarnDays]);

  const totalUpcomingExamsCount = allUpcomingExams.length;
  const urgentExamsCount = useMemo(
    () => allUpcomingExams.filter((item) => item.countdown?.tone === "urgent").length,
    [allUpcomingExams]
  );
  const upcomingExamItems = allUpcomingExams.slice(0, 4);

  const examsUrgency = useMemo(
    () =>
      resolveDashboardExamsUrgency(
        upcomingExamItems.map((item) => item.countdown?.tone)
      ),
    [upcomingExamItems]
  );

  const courseById = useMemo(
    () => new Map(data.courses.map((c) => [c.id, c])),
    [data.courses]
  );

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
  const remainingCredits = Math.max(
    0,
    safeTargetCredits - mediaSummary.totalGradedCFU
  );
  const creditProgressPct = Math.min(
    100,
    Math.round((mediaSummary.totalGradedCFU / safeTargetCredits) * 100)
  );

  const resolvedWeeklyGoal =
    typeof weeklyGoalHours === "number" && weeklyGoalHours > 0
      ? weeklyGoalHours
      : typeof profileMeta?.weeklyGoalHours === "number" &&
          profileMeta.weeklyGoalHours > 0
        ? profileMeta.weeklyGoalHours
        : null;

  const weeklyGoalPct =
    resolvedWeeklyGoal !== null
      ? Math.min(
          100,
          Math.round((weeklyMinutes / (resolvedWeeklyGoal * 60)) * 100)
        )
      : null;

  const studentId = profileMeta?.studentId?.trim() ?? "";
  const matricolaSubtext =
    [profileMeta?.degreeName?.trim(), profileMeta?.institution?.trim()]
      .filter(Boolean)
      .join(" · ") || "Add student ID in Settings";

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Dashboard</h1>

      {/* Must-Have 1: 4-Column Ruled Academic Telemetry Strip */}
      <section
        aria-label="Academic telemetry overview"
        className="dusk-tally grid grid-cols-2 divide-y divide-[var(--color-rule)] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        {/* Matricola */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
            <span>Matricola</span>
            {studentId ? (
              <span className="font-mono-tabular rounded-full bg-[var(--color-success-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-success)]">
                Active
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="font-mono-tabular rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-link)] transition-colors hover:bg-[var(--color-paper-3)]"
              >
                Set ID
              </button>
            )}
          </div>
          <div className="font-mono-tabular mt-1.5 truncate text-xl font-medium tracking-tight text-[var(--color-ink)] sm:text-2xl">
            {studentId || "Not set"}
          </div>
          <div className="mt-1 truncate text-xs text-[var(--color-muted)]">
            {matricolaSubtext}
          </div>
        </div>

        {/* CFU Gained */}
        <div className="border-l border-[var(--color-rule)] p-4 lg:border-l-0">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
            <span className="truncate">
              {activeGradingSystem.creditLabel} gained
            </span>
            <span className="font-mono-tabular shrink-0 rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-ink-2)]">
              {creditProgressPct}%
            </span>
          </div>
          <div className="font-mono-tabular mt-1.5 text-xl font-medium tracking-tight text-[var(--color-ink)] sm:text-2xl">
            {mediaSummary.totalGradedCFU}
            <span className="text-sm font-normal text-[var(--color-muted)]">
              {" "}
              / {safeTargetCredits}
            </span>
          </div>
          <div className="mt-1 truncate text-xs text-[var(--color-muted)]">
            {mediaSummary.gradedExamsCount} passed · {remainingCredits}{" "}
            {activeGradingSystem.creditLabel} left
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden bg-[var(--color-paper-3)]">
            <div
              className="h-full w-full origin-left bg-[var(--color-accent)] transition-transform duration-300"
              style={{ transform: `scaleX(${creditProgressPct / 100})` }}
            />
          </div>
        </div>

        {/* Weekly Study Hours */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
            <span>Weekly study</span>
            {weeklyGoalPct !== null && (
              <span className="font-mono-tabular shrink-0 rounded-full bg-[var(--color-success-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-link)]">
                {weeklyGoalPct}%
              </span>
            )}
          </div>
          <div className="font-mono-tabular mt-1.5 text-xl font-medium tracking-tight text-[var(--color-link)] sm:text-2xl">
            {formatDuration(weeklyMinutes)}
          </div>
          <div className="mt-1 truncate text-xs text-[var(--color-muted)]">
            {resolvedWeeklyGoal !== null
              ? `Goal: ${resolvedWeeklyGoal}h · Streak ${streak.current}d (Best ${streak.longest}d)`
              : `Streak ${streak.current}d (Best ${streak.longest}d)`}
          </div>
          {weeklyGoalPct !== null && (
            <div className="mt-2.5 h-1.5 w-full overflow-hidden bg-[var(--color-paper-3)]">
              <div
                className="h-full w-full origin-left bg-[var(--color-heat-3)] transition-transform duration-300"
                style={{ transform: `scaleX(${weeklyGoalPct / 100})` }}
              />
            </div>
          )}
        </div>

        {/* Media (Grade Average) */}
        <div className="border-l border-[var(--color-rule)] p-4 lg:border-l-0">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
            <span className="truncate">
              {activeGradingSystem.primaryAverageLabel}
            </span>
            <span className="font-mono-tabular shrink-0 rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-ink-2)]">
              {activeGradingSystem.max}-pt
            </span>
          </div>
          <div className="font-mono-tabular mt-1.5 text-xl font-medium tracking-tight text-[var(--color-ink)] sm:text-2xl">
            {mediaSummary.gradedExamsCount > 0
              ? mediaSummary.primaryAverageText
              : activeGradingSystem.emptyAverageText}
          </div>
          <div className="mt-1 truncate text-xs text-[var(--color-muted)]">
            {mediaSummary.gradedExamsCount > 0
              ? `${activeGradingSystem.secondarySummaryLabel}: ${mediaSummary.secondarySummaryText}`
              : "No graded exams yet"}
          </div>
        </div>
      </section>

      {/* Must-Have 6: Quick Links Utility Bar */}
      <section
        aria-label="Quick school links"
        className="obsidian-glass px-4 py-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="font-mono-tabular shrink-0 text-[11px] font-normal uppercase tracking-wider text-[var(--color-muted)] sm:order-1">
            Quick links
          </h2>

          <div className="flex shrink-0 items-center gap-1.5 sm:order-3">
            <button
              type="button"
              onClick={() => setManageLinks((v) => !v)}
              aria-label={manageLinks ? "Done managing links" : "Manage links"}
              title={manageLinks ? "Done" : "Manage links"}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border transition-colors ${
                manageLinks
                  ? "border-[var(--color-rule-strong)] bg-[var(--color-accent-soft)] text-[var(--color-link)]"
                  : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenAddLink}
              aria-label="Add school link"
              title="Add school link"
              className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-2.5 text-xs font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-2)]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>

          <div className="flex w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:order-2 sm:w-auto sm:flex-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {data.schoolLinks.length === 0 ? (
              <span className="text-xs text-[var(--color-muted)]">
                No quick links saved yet.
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

      {/* Main 2-Column SaaS Workspace Grid */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_356px] lg:items-start lg:gap-4">
        {/* Left Column */}
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          {/* Must-Have 4: Responsive Multi-Day Calendar (5 days Desktop, 2/3 days Mobile) */}
          {calendarIntegrations && (
            <div className="order-1 flex min-w-0 flex-col lg:order-none">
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
              />
            </div>
          )}

          {/* Must-Have 2: Active Courses (2x2 Desktop Grid / Stacked Mobile) */}
          <section className="order-4 flex flex-col gap-2.5 lg:order-none">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Active courses
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("courses")}
                className="text-xs font-medium text-[var(--color-link)] hover:underline"
              >
                {activeCourses.length > 0
                  ? `All courses (${activeCourses.length}) →`
                  : "All courses →"}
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                      className={`gh-panel flex flex-col justify-between gap-3 p-3.5${
                        onOpenCourseWorkspace
                          ? " cursor-pointer transition-colors hover:border-[var(--color-rule-strong)] hover:bg-[var(--color-paper-2)]/50"
                          : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular text-xs font-medium text-[var(--color-ink-2)]">
                              {course.code}
                            </span>
                            {course.credits > 0 && (
                              <span className="font-mono-tabular inline-flex items-center rounded-full bg-[var(--color-paper-2)] px-1.5 py-0.5 text-[10px] font-medium leading-none text-[var(--color-ink-2)]">
                                {course.credits} {activeGradingSystem.creditLabel}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1 truncate text-sm font-semibold text-[var(--color-ink)]">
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
                            className="h-[28px] shrink-0 px-2.5 text-xs"
                          >
                            Log
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-[var(--color-muted)]">
                            {course.schedule}
                          </span>
                          <span className="font-mono-tabular shrink-0 text-[var(--color-ink-2)]">
                            {formatDuration(weeklyMins)} /{" "}
                            {formatDuration(Math.round(safeTarget * 60))}
                          </span>
                        </div>
                        <ProgressBar
                          aria-label={`${course.code} weekly pace`}
                          value={pct}
                          size="sm"
                        >
                          <ProgressBar.Track className="h-[5px] rounded-full bg-[var(--color-paper-3)]">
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
        </div>

        {/* Right Rail */}
        <aside className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          {/* Must-Have 3: Incoming Exams Alert Panel (Red / Yellow) */}
          {examsUrgency.collapsed ? (
            <section aria-label="Incoming exams" className="order-2 lg:order-none">
              <div className="flex items-center justify-between gap-2 border border-dashed border-[var(--color-rule-strong)] px-3.5 py-2.5 text-xs text-[var(--color-muted)] lg:hidden">
                <span>No incoming exams</span>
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
                    Incoming exams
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
            <section
              aria-label="Incoming exams"
              className="order-2 flex flex-col gap-2 lg:order-none"
            >
              <div className="gh-panel overflow-hidden">
                <div className="gh-panel-header flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                      Incoming exams
                    </h2>
                    {urgentExamsCount > 0 && (
                      <span className="font-mono-tabular inline-flex items-center rounded-full border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-2 py-0.5 text-[10px] font-medium leading-none text-[var(--color-danger)]">
                        {urgentExamsCount} urgent
                      </span>
                    )}
                  </div>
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
                  {upcomingExamItems.map(
                    ({ exam, next, displayDate, countdown }) => {
                      const course = courseById.get(exam.courseId);
                      const isUrgent = countdown?.tone === "urgent";
                      const isSoon = countdown?.tone === "soon";
                      const rowClass = isUrgent
                        ? "border-l-[3px] border-l-[var(--color-danger)] bg-[var(--color-danger-soft)]"
                        : isSoon
                          ? "border-l-[3px] border-l-[var(--color-warning)] bg-[var(--color-warning-soft)]"
                          : "border-l-[3px] border-l-[var(--color-rule-strong)] bg-[var(--color-surface)]";
                      const pillClass = isUrgent
                        ? "border-[var(--color-danger)] bg-[var(--color-surface)] text-[var(--color-danger)]"
                        : isSoon
                          ? "border-[var(--color-warning)] bg-[var(--color-surface)] text-[var(--color-warning)]"
                          : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]";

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
                          className={`flex flex-col gap-1.5 px-3.5 py-2.5 ${rowClass}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular min-w-0 truncate text-xs font-medium text-[var(--color-ink-2)]">
                              {course?.code ?? "Exam"}
                              {activePartShort ? ` · ${activePartShort}` : ""}
                            </span>
                            <span
                              className={`font-mono-tabular shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium leading-tight ${pillClass}`}
                            >
                              {countdown ? countdown.label : "Date TBA"}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-[var(--color-ink)]">
                            {exam.title}
                            {activePartTopic ? ` — ${activePartTopic}` : ""}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-ink-2)]">
                            <span className="font-mono-tabular">
                              {displayDate
                                ? `${formatShortDate(displayDate)} ${next.time || exam.time}`
                                : "Date TBA"}
                            </span>
                            <span className="truncate">
                              {next.room || exam.room}
                            </span>
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Must-Have 5: Study Week Overview with "0h 0m" Daily Labels */}
          <section
            aria-label="Study week overview"
            className="gh-panel order-3 flex flex-col overflow-hidden lg:order-none"
          >
            <div className="gh-panel-header flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                Study week overview
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("study", "week")}
                className="text-xs font-medium text-[var(--color-link)] hover:underline"
              >
                Full log
              </button>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[var(--color-rule)] border-b border-[var(--color-rule)]">
              <div className="px-3 py-2.5">
                <div className="text-[11px] text-[var(--color-muted)]">
                  This week
                </div>
                <div className="font-mono-tabular mt-0.5 text-[15px] font-medium text-[var(--color-ink)]">
                  {formatDuration(weeklyMinutes)}
                </div>
              </div>
              <div className="px-3 py-2.5">
                <div className="text-[11px] text-[var(--color-muted)]">
                  Streak
                </div>
                <div className="font-mono-tabular mt-0.5 text-[15px] font-medium text-[var(--color-link)]">
                  {streak.current}d
                </div>
              </div>
              <div className="px-3 py-2.5">
                <div className="text-[11px] text-[var(--color-muted)]">
                  Sessions
                </div>
                <div className="font-mono-tabular mt-0.5 text-[15px] font-medium text-[var(--color-ink)]">
                  {weeklySessionsCount}
                </div>
              </div>
            </div>

            <div className="px-3 py-3.5">
              <div
                role="group"
                aria-label="Daily study time for the current week"
                className="grid grid-cols-7 items-end gap-1"
              >
                {weekDayEntries.map((entry) => {
                  const barHeightPx =
                    entry.minutes > 0
                      ? Math.max(
                          10,
                          Math.round((entry.minutes / maxDayMinutes) * 88)
                        )
                      : 4;
                  const formattedDayTime = formatHoursMinutes(entry.minutes);
                  return (
                    <button
                      key={entry.iso}
                      type="button"
                      onClick={() => onNavigate("study", "day", entry.date)}
                      title={`${entry.dayFull} ${entry.dayNum}: ${formattedDayTime}`}
                      className="group flex min-w-0 flex-col items-center gap-1.5 rounded-[var(--radius-sm)] py-0.5 transition-colors hover:bg-[var(--color-paper-2)]"
                    >
                      <span
                        className={`font-mono-tabular whitespace-nowrap text-[9.5px] leading-tight tracking-tighter ${
                          entry.isToday
                            ? "font-semibold text-[var(--color-link)]"
                            : "font-medium text-[var(--color-muted)] group-hover:text-[var(--color-ink-2)]"
                        }`}
                      >
                        {formattedDayTime}
                      </span>
                      <div className="flex h-[88px] w-full items-end px-0.5">
                        <div
                          className="w-full rounded-t-[2px] transition-all duration-200"
                          style={{
                            height: `${barHeightPx}px`,
                            backgroundColor: HEAT_LEVEL_VARS[entry.level],
                          }}
                        />
                      </div>
                      <span
                        className={`text-[10px] leading-none ${
                          entry.isToday
                            ? "font-semibold text-[var(--color-link)]"
                            : "font-medium text-[var(--color-muted)]"
                        }`}
                      >
                        {entry.dayShort}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="font-mono-tabular truncate text-[10px] text-[var(--color-muted)]">
                  {weeklyGoalPct !== null && resolvedWeeklyGoal !== null
                    ? `Goal ${resolvedWeeklyGoal}h · ${weeklyGoalPct}% complete`
                    : `${formatDuration(weeklyMinutes)} logged this week`}
                </span>
                <div
                  aria-hidden="true"
                  className="flex shrink-0 items-center gap-1 text-[10px] text-[var(--color-muted)]"
                >
                  <span>Less</span>
                  {HEAT_LEVEL_VARS.map((bg, idx) => (
                    <span
                      key={idx}
                      className="h-2.5 w-2.5 rounded-[1px]"
                      style={{ backgroundColor: bg }}
                    />
                  ))}
                  <span>More</span>
                </div>
              </div>
            </div>

            <div className="divide-y divide-[var(--color-rule)] border-t border-[var(--color-rule)]">
              {recentWeekSessions.length === 0 ? (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--color-muted)]">
                  <span>No sessions logged yet.</span>
                  <button
                    type="button"
                    onClick={() => onOpenLogSession()}
                    className="inline-flex items-center gap-1 font-medium text-[var(--color-link)] hover:underline"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Log session</span>
                  </button>
                </div>
              ) : (
                recentWeekSessions.map((session) => {
                  const course = courseById.get(session.courseId);
                  const dotColor = resolveAccentColorByHue(course?.colorHue);
                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() =>
                        onNavigate("study", "day", safeParseISODate(session.date))
                      }
                      className="flex w-full min-w-0 items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-[var(--color-paper-2)]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                          aria-hidden="true"
                        />
                        <span className="font-mono-tabular shrink-0 text-[10px] font-medium text-[var(--color-ink-2)]">
                          {course?.code ?? "Study"}
                        </span>
                        <span className="truncate text-[11px] text-[var(--color-ink)]">
                          {session.topic}
                        </span>
                      </span>
                      <span className="font-mono-tabular shrink-0 text-[10px] font-medium text-[var(--color-muted)]">
                        {formatDuration(session.durationMinutes)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
