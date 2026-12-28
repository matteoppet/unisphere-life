import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Calendar as CalendarIcon,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import {
  addDays,
  addMonths,
  addYears,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from "date-fns";
import { Button } from "@heroui/react";
import { SegmentedTabs } from "@/components/ui/WorkspaceControls";
import { BrandColoredText } from "@/components/ui/BrandColoredText";
import {
  resolveAccentColorByHue,
  resolveCalendarEventAccent,
  resolveCalendarSourceAccent,
} from "@/lib/cardPalette";
import { formatDuration, getMonthGridDays, toISODate } from "@/lib/dateUtils";
import { buildUnifiedCalendarEvents } from "../../utils/calendarEvents.js";
import { sanitizeResourceUrl } from "../../utils/sanitize.js";
import type {
  CalendarEventSource,
  CalendarIntegrationsConfig,
  CalendarViewMode,
  Course,
  Exam,
  StudySession,
  UnifiedCalendarEvent,
} from "@/types/academic";

interface DashboardCalendarPanelProps {
  courses: readonly Course[];
  exams: readonly Exam[];
  sessions: readonly StudySession[];
  externalEvents: readonly UnifiedCalendarEvent[];
  integrations: CalendarIntegrationsConfig;
  weekStartsOn: 0 | 1;
  syncingCalendars: boolean;
  googleNeedsReconnect?: boolean;
  onSyncNow: () => Promise<unknown>;
  onReconnectGoogle?: () => Promise<{ ok: boolean; error?: string }>;
  onOpenConnectModal: () => void;
  onOpenSettingsIntegrations?: () => void;
  onOpenLogSession: (courseId?: string, dateIso?: string) => void;
  onEditCourse?: (course: Course) => void;
  onOpenStudyDay?: (date: Date) => void;
  primaryTabSwitcher?: React.ReactNode;
}

const SOURCE_CHIPS: readonly { id: CalendarEventSource; label: string }[] = [
  { id: "class", label: "Lectures" },
  { id: "exam", label: "Exams" },
  { id: "session", label: "Study sessions" },
  { id: "google", label: "Google" },
  { id: "apple", label: "Apple" },
  { id: "moodle", label: "Moodle" },
];

interface EventTypeBadgeMeta {
  shortLabel: string;
  fullLabel: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  badgeClass: string;
  iconClass: string;
}

function getEventTypeBadge(ev: UnifiedCalendarEvent): EventTypeBadgeMeta {
  if (ev.source === "class") {
    return {
      shortLabel: "Lecture",
      fullLabel: "Lecture",
      Icon: BookOpen,
      badgeClass:
        "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
      iconClass: "text-[var(--color-muted)]",
    };
  }
  if (ev.source === "session") {
    return {
      shortLabel: "Study",
      fullLabel: "Study",
      Icon: Clock,
      badgeClass:
        "border-[var(--color-rule-strong)] bg-[var(--color-surface)] text-[var(--color-success)]",
      iconClass: "text-[var(--color-success)]",
    };
  }
  if (ev.source === "exam") {
    return {
      shortLabel: "Exam",
      fullLabel: "Exam",
      Icon: CalendarClock,
      badgeClass:
        "border-[var(--color-danger)]/45 bg-[var(--color-surface)] text-[var(--color-danger)]",
      iconClass: "text-[var(--color-danger)]",
    };
  }
  if (ev.source === "google") {
    return {
      shortLabel: "Google",
      fullLabel: "Google Calendar",
      Icon: CalendarIcon,
      badgeClass:
        "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
      iconClass: "text-[var(--color-accent)]",
    };
  }
  if (ev.source === "apple") {
    return {
      shortLabel: "Apple",
      fullLabel: "Apple Calendar",
      Icon: CalendarIcon,
      badgeClass:
        "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
      iconClass: "text-[var(--brand-apple-text)]",
    };
  }
  if (ev.source === "moodle") {
    return {
      shortLabel: "Moodle",
      fullLabel: "Moodle",
      Icon: CalendarIcon,
      badgeClass:
        "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
      iconClass: "text-[var(--brand-moodle-orange)]",
    };
  }
  return {
    shortLabel: "Event",
    fullLabel: "Calendar event",
    Icon: CalendarIcon,
    badgeClass:
      "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-muted)]",
    iconClass: "text-[var(--color-muted)]",
  };
}

function readVisibleDayCount(): 2 | 3 | 5 {
  if (typeof window === "undefined") return 5;
  const w = window.innerWidth;
  if (w >= 768) return 5;
  if (w >= 540) return 3;
  return 2;
}

function useVisibleDayCount(): 2 | 3 | 5 {
  const [count, setCount] = useState<2 | 3 | 5>(readVisibleDayCount);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mqMd = window.matchMedia("(min-width: 768px)");
    const mqWideMobile = window.matchMedia("(min-width: 540px)");
    const update = () => {
      setCount(mqMd.matches ? 5 : mqWideMobile.matches ? 3 : 2);
    };
    update();
    mqMd.addEventListener("change", update);
    mqWideMobile.addEventListener("change", update);
    return () => {
      mqMd.removeEventListener("change", update);
      mqWideMobile.removeEventListener("change", update);
    };
  }, []);

  return count;
}

export function DashboardCalendarPanel({
  courses,
  exams,
  sessions,
  externalEvents,
  integrations,
  weekStartsOn,
  syncingCalendars,
  googleNeedsReconnect = false,
  onSyncNow,
  onReconnectGoogle,
  onOpenConnectModal,
  onOpenLogSession,
  onEditCourse,
  onOpenStudyDay,
  primaryTabSwitcher,
}: DashboardCalendarPanelProps) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>("week");
  const responsiveDayCount = useVisibleDayCount();
  const [mobileDays, setMobileDays] = useState<2 | 3 | null>(null);
  const isDesktopViewport = responsiveDayCount === 5;
  const visibleDayCount: 2 | 3 | 5 = isDesktopViewport
    ? 5
    : (mobileDays ?? responsiveDayCount);
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [enabledSources, setEnabledSources] = useState<Set<CalendarEventSource>>(
    () => new Set(["class", "exam", "session", "google", "apple", "moodle"])
  );
  const [selectedEvent, setSelectedEvent] = useState<UnifiedCalendarEvent | null>(null);
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  const [reconnectingGoogle, setReconnectingGoogle] = useState(false);

  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, { sessions: StudySession[]; totalMinutes: number }>();
    for (const s of sessions) {
      if (!s || !s.date) continue;
      const entry = map.get(s.date) ?? { sessions: [], totalMinutes: 0 };
      entry.sessions.push(s);
      entry.totalMinutes += s.durationMinutes || 0;
      map.set(s.date, entry);
    }
    for (const entry of map.values()) {
      entry.sessions.sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));
    }
    return map;
  }, [sessions]);

  const hasAnyIntegration =
    integrations.googleConnected ||
    integrations.appleFeedEnabled ||
    integrations.moodle.connected ||
    integrations.externalFeeds.length > 0;

  const { rangeStartIso, rangeEndIso, periodLabel } = useMemo(() => {
    if (viewMode === "week") {
      const start = new Date(
        anchorDate.getFullYear(),
        anchorDate.getMonth(),
        anchorDate.getDate()
      );
      const end = addDays(start, visibleDayCount - 1);
      const sameYear = start.getFullYear() === end.getFullYear();
      const sameMonth = sameYear && start.getMonth() === end.getMonth();
      const rangeText = sameMonth
        ? `${format(start, "MMM d")}–${format(end, "d")}`
        : sameYear
          ? `${format(start, "MMM d")} – ${format(end, "MMM d")}`
          : `${format(start, "MMM d, yyyy")} – ${format(end, "MMM d, yyyy")}`;
      return {
        rangeStartIso: toISODate(start),
        rangeEndIso: toISODate(end),
        periodLabel: rangeText,
      };
    }
    if (viewMode === "month") {
      const mStart = startOfMonth(anchorDate);
      const mEnd = endOfMonth(anchorDate);
      const gridStart = startOfWeek(mStart, { weekStartsOn });
      const gridEnd = endOfWeek(mEnd, { weekStartsOn });
      return {
        rangeStartIso: toISODate(gridStart),
        rangeEndIso: toISODate(gridEnd),
        periodLabel: format(anchorDate, "MMMM yyyy"),
      };
    }
    const yStart = startOfYear(anchorDate);
    const yEnd = endOfYear(anchorDate);
    return {
      rangeStartIso: toISODate(yStart),
      rangeEndIso: toISODate(yEnd),
      periodLabel: format(anchorDate, "yyyy"),
    };
  }, [viewMode, anchorDate, weekStartsOn, visibleDayCount]);

  const { events, byDate } = useMemo(
    () =>
      buildUnifiedCalendarEvents({
        courses,
        exams,
        sessions,
        externalEvents,
        rangeStartIso,
        rangeEndIso,
        enabledSources,
        includeAllSessions: true,
      }),
    [courses, exams, sessions, externalEvents, rangeStartIso, rangeEndIso, enabledSources]
  );

  const weekDays = useMemo(() => {
    const start = new Date(
      anchorDate.getFullYear(),
      anchorDate.getMonth(),
      anchorDate.getDate()
    );
    return Array.from({ length: visibleDayCount }, (_, offset) => {
      const date = addDays(start, offset);
      const iso = toISODate(date);
      return {
        date,
        iso,
        dayShort: format(date, "EEE"),
        dayFull: format(date, "EEEE"),
        dayNum: format(date, "d"),
        isToday: isToday(date),
        events: byDate.get(iso) ?? [],
        study: sessionsByDate.get(iso) ?? { sessions: [], totalMinutes: 0 },
      };
    });
  }, [anchorDate, byDate, sessionsByDate, visibleDayCount]);

  const monthGridDays = useMemo(
    () => getMonthGridDays(anchorDate, weekStartsOn),
    [anchorDate, weekStartsOn]
  );

  const weekdayHeaders =
    weekStartsOn === 0
      ? [
          { short: "Sun", full: "Sunday" },
          { short: "Mon", full: "Monday" },
          { short: "Tue", full: "Tuesday" },
          { short: "Wed", full: "Wednesday" },
          { short: "Thu", full: "Thursday" },
          { short: "Fri", full: "Friday" },
          { short: "Sat", full: "Saturday" },
        ]
      : [
          { short: "Mon", full: "Monday" },
          { short: "Tue", full: "Tuesday" },
          { short: "Wed", full: "Wednesday" },
          { short: "Thu", full: "Thursday" },
          { short: "Fri", full: "Friday" },
          { short: "Sat", full: "Saturday" },
          { short: "Sun", full: "Sunday" },
        ];

  const shiftPeriod = (dir: -1 | 1) => {
    setAnchorDate((prev) =>
      viewMode === "week"
        ? addDays(prev, dir * visibleDayCount)
        : viewMode === "month"
          ? addMonths(prev, dir)
          : addYears(prev, dir)
    );
  };

  const toggleSource = (src: CalendarEventSource) => {
    setEnabledSources((prev) => {
      const next = new Set(prev);
      if (next.has(src)) {
        if (next.size > 1) next.delete(src);
      } else {
        next.add(src);
      }
      return next;
    });
  };

  const selectEvent = (ev: UnifiedCalendarEvent) => {
    setSelectedDayIso(null);
    setSelectedEvent(ev);
  };

  const toggleDayInspector = (iso: string) => {
    setSelectedEvent(null);
    setSelectedDayIso((prev) => (prev === iso ? null : iso));
  };

  const visibleChips = SOURCE_CHIPS.filter((chip) => {
    if (chip.id === "class" || chip.id === "exam" || chip.id === "session") return true;
    if (chip.id === "google") {
      return integrations.googleConnected || externalEvents.some((e) => e.source === "google");
    }
    if (chip.id === "apple") {
      return (
        integrations.externalFeeds.some((f) => f.provider === "apple" || f.provider === "ics") ||
        externalEvents.some((e) => e.source === "apple")
      );
    }
    if (chip.id === "moodle") {
      return integrations.moodle.connected || externalEvents.some((e) => e.source === "moodle");
    }
    return true;
  });

  const selectedDayStudy = selectedDayIso
    ? sessionsByDate.get(selectedDayIso) ?? { sessions: [], totalMinutes: 0 }
    : null;

  return (
    <section
      aria-label="Unified calendar"
      className="gh-panel flex flex-1 flex-col overflow-hidden"
    >
      {/* Header matching Study Activity + View Switcher + Integrations CTA */}
      <div className="gh-panel-header flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {primaryTabSwitcher ?? (
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">Calendar</h2>
            </div>
          )}

          <span className="font-mono-tabular text-xs text-[var(--color-muted)]">
            {periodLabel}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label="Previous period"
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(new Date())}
              className="h-7 rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-2.5 text-[11px] font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label="Next period"
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDesktopViewport ? (
            <SegmentedTabs
              aria-label="Calendar time scale"
              value={viewMode}
              onValueChange={setViewMode}
              options={[
                { value: "week", label: "5 days" },
                { value: "month", label: "Month" },
                { value: "year", label: "Year" },
              ]}
            />
          ) : (
            <SegmentedTabs<"2d" | "3d" | "month">
              aria-label="Calendar time scale"
              value={
                viewMode === "month"
                  ? "month"
                  : visibleDayCount === 3
                    ? "3d"
                    : "2d"
              }
              onValueChange={(next) => {
                if (next === "month") {
                  setViewMode("month");
                } else {
                  setMobileDays(next === "3d" ? 3 : 2);
                  setViewMode("week");
                }
              }}
              options={[
                { value: "2d", label: "2 days" },
                { value: "3d", label: "3 days" },
                { value: "month", label: "Month" },
              ]}
            />
          )}

          {hasAnyIntegration && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={syncingCalendars}
              onPress={() => void onSyncNow()}
              aria-label="Sync connected calendars"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingCalendars ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </Button>
          )}

          {integrations.googleConnected && googleNeedsReconnect && onReconnectGoogle && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              isDisabled={reconnectingGoogle}
              onPress={async () => {
                setReconnectingGoogle(true);
                try {
                  await onReconnectGoogle();
                } finally {
                  setReconnectingGoogle(false);
                }
              }}
              aria-label="Reconnect Google Calendar to refresh live sync"
              className="border-[var(--color-warning)]/60 text-[var(--color-warning)]"
            >
              <span>
                <BrandColoredText
                  text={reconnectingGoogle ? "Reconnecting…" : "Reconnect Google"}
                />
              </span>
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onPress={onOpenConnectModal}
            aria-label={hasAnyIntegration ? "Manage calendars" : "Connect calendars"}
          >
            <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">
              {hasAnyIntegration ? "Calendars" : "Connect"}
            </span>
          </Button>
        </div>
      </div>

      {/* Filter pills strip */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--color-rule)] bg-transparent px-3 py-1.5">
        {visibleChips.map((chip) => {
          const active = enabledSources.has(chip.id);
          const accent = resolveCalendarSourceAccent(chip.id);
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => toggleSource(chip.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? "border-[var(--color-rule-strong)] bg-[var(--color-paper-2)] text-[var(--color-ink)] hover:bg-[var(--color-paper-3)]"
                  : "border-transparent bg-transparent text-[var(--color-muted)] opacity-60 hover:opacity-90"
              }`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: accent }}
                aria-hidden="true"
              />
              <span>
                <BrandColoredText text={chip.label} />
              </span>
            </button>
          );
        })}
      </div>

      {/* HORIZONTAL MULTI-DAY VIEW (2 days < 540px, 3 days 540–767px, 5 days >= 768px) */}
      {viewMode === "week" && (
        <div className="flex-1">
          <div
            role="group"
            aria-label={`${visibleDayCount}-day calendar events`}
            className={`grid h-full divide-x divide-[var(--color-rule)] ${
              visibleDayCount === 5
                ? "grid-cols-5"
                : visibleDayCount === 3
                  ? "grid-cols-3"
                  : "grid-cols-2"
            }`}
          >
            {weekDays.map((day) => {
              const isDaySelected = selectedDayIso === day.iso;
              return (
                <div
                  key={day.iso}
                  className={`@container flex min-w-0 flex-col ${
                    day.isToday
                      ? "border-t-2 border-t-[var(--color-accent)] bg-[color-mix(in_oklch,var(--color-accent)_6%,var(--color-surface))]"
                      : "bg-[var(--color-surface)]"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-1 border-b border-[var(--color-rule)] px-2 py-1.5 text-xs ${
                      day.isToday
                        ? "bg-[var(--color-accent-soft)]"
                        : isDaySelected
                          ? "bg-[var(--color-paper-2)]"
                          : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleDayInspector(day.iso)}
                      aria-pressed={isDaySelected}
                      title={
                        day.study.totalMinutes > 0
                          ? `Inspect study sessions for ${day.iso} (${formatDuration(day.study.totalMinutes)} logged)`
                          : `Inspect study sessions for ${day.iso}`
                      }
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[var(--radius-sm)] px-1 py-0.5 text-left hover:bg-[var(--color-paper-2)]"
                    >
                      <span
                        className={`truncate ${
                          day.isToday
                            ? "font-semibold text-[var(--color-accent)]"
                            : "font-medium text-[var(--color-ink-2)]"
                        }`}
                      >
                        <span className="hidden @[220px]:inline">
                          {day.dayFull}
                        </span>
                        <span className="@[220px]:hidden">
                          {day.dayShort}
                        </span>
                      </span>
                      <span
                        className={`font-mono-tabular inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-[var(--radius-sm)] px-1 text-[11px] ${
                          day.isToday
                            ? "bg-[var(--color-accent)] font-medium text-[var(--color-accent-ink)]"
                            : "text-[var(--color-muted)]"
                        }`}
                      >
                        {day.dayNum}
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {day.study.totalMinutes > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleDayInspector(day.iso)}
                          title={`${day.study.sessions.length} study session${day.study.sessions.length === 1 ? "" : "s"} logged (${formatDuration(day.study.totalMinutes)})`}
                          className={`font-mono-tabular hidden @[148px]:inline-flex items-center rounded-[var(--radius-sm)] border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                            isDaySelected
                              ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                              : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
                          }`}
                        >
                          <span>{formatDuration(day.study.totalMinutes)}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenLogSession(undefined, day.iso)}
                        aria-label={`Log study session on ${day.iso}`}
                        title={`Log study session on ${day.iso}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-accent)]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div
                    className={`flex min-h-[72px] flex-1 flex-col gap-1 p-1.5 ${
                      day.isToday ? "bg-transparent" : "bg-[var(--color-surface)]"
                    }`}
                  >
                    {day.events.length === 0 ? (
                      <div aria-hidden="true" className="min-h-[60px] flex-1" />
                    ) : (
                      day.events.map((ev) => {
                        const accent = resolveCalendarEventAccent(ev);
                        const badge = getEventTypeBadge(ev);
                        const isExam = ev.source === "exam";
                        const isSession = ev.source === "session";
                        const hasExplicitTimeRange = Boolean(ev.startTime && ev.endTime);
                        const timeLabel = ev.allDay
                          ? "All day"
                          : ev.startTime
                            ? ev.endTime
                              ? `${ev.startTime}–${ev.endTime}`
                              : ev.startTime
                            : badge.shortLabel;
                        const durationLabel =
                          isSession && ev.durationMinutes && !hasExplicitTimeRange
                            ? formatDuration(ev.durationMinutes)
                            : null;

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => selectEvent(ev)}
                            title={`[${badge.fullLabel}] ${ev.startTime ? `${ev.startTime} ` : ""}${ev.title}${ev.durationMinutes ? ` · ${formatDuration(ev.durationMinutes)}` : ""}`}
                            style={{
                              borderLeft: isExam
                                ? "3px solid var(--color-danger)"
                                : `3px solid ${accent}`,
                            }}
                            className={`flex w-full min-w-0 flex-col gap-0.5 rounded-[var(--radius-md)] border px-1.5 py-1 text-left transition-colors ${
                              isExam
                                ? "border-[var(--color-danger)]/45 bg-[var(--color-danger-soft)] hover:brightness-105"
                                : isSession
                                  ? "border-dashed border-[var(--color-rule-strong)] bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)]"
                                  : "border-[var(--color-rule)] bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)]"
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="font-mono-tabular min-w-0 truncate text-[10px] font-medium tracking-tight text-[var(--color-ink-2)]">
                                <BrandColoredText text={timeLabel} />
                              </span>
                              <span
                                className={`inline-flex shrink-0 items-center rounded-full border px-1 py-[1px] text-[9px] font-medium leading-tight ${badge.badgeClass}`}
                              >
                                <span>
                                  <BrandColoredText text={badge.shortLabel} />
                                </span>
                              </span>
                            </div>
                            <span
                              className={`line-clamp-2 w-full break-words text-[11px] leading-snug text-[var(--color-ink)] ${
                                isExam ? "font-semibold" : "font-medium"
                              }`}
                            >
                              {ev.title}
                            </span>
                            {durationLabel ? (
                              <span className="font-mono-tabular w-full truncate text-[10px] text-[var(--color-muted)]">
                                {durationLabel}
                              </span>
                            ) : (
                              ev.location &&
                              ev.source !== "class" && (
                                <span
                                  className={`w-full truncate text-[10px] ${
                                    isExam
                                      ? "text-[var(--color-ink-2)]"
                                      : "text-[var(--color-muted)]"
                                  }`}
                                >
                                  {ev.location}
                                </span>
                              )
                            )}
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
      )}

      {/* MONTH VIEW (Expanded) */}
      {viewMode === "month" && (
        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid grid-cols-7 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]">
              {weekdayHeaders.map((wd) => (
                <div
                  key={wd.short}
                  className="@container px-2 py-1.5 text-xs font-medium text-[var(--color-ink-2)]"
                >
                  <span className="hidden @[92px]:inline">{wd.full}</span>
                  <span className="@[92px]:hidden">{wd.short}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthGridDays.map((dateObj, idx) => {
                const iso = toISODate(dateObj);
                const inMonth = isSameMonth(dateObj, anchorDate);
                const today = isToday(dateObj);
                const dayEvents = byDate.get(iso) ?? [];
                const dayStudy = sessionsByDate.get(iso);
                const isLastCol = (idx + 1) % 7 === 0;
                const isLastRow = idx >= monthGridDays.length - 7;
                const isDaySelected = selectedDayIso === iso;

                return (
                  <div
                    key={iso}
                    className={`@container flex min-h-[76px] flex-col gap-1 p-1 ${
                      !isLastCol ? "border-r border-[var(--color-rule)]" : ""
                    } ${!isLastRow ? "border-b border-[var(--color-rule)]" : ""} ${
                      today
                        ? "border-t-2 border-t-[var(--color-accent)] bg-[color-mix(in_oklch,var(--color-accent)_8%,var(--color-surface))]"
                        : isDaySelected
                          ? "bg-[var(--color-paper-2)]"
                          : inMonth
                            ? "bg-[var(--color-surface)]"
                            : "bg-[var(--color-paper)] opacity-55"
                    } ${isDaySelected ? "ring-1 ring-inset ring-[var(--color-accent)]/50" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-1 px-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAnchorDate(dateObj);
                          setViewMode("week");
                        }}
                        className={`font-mono-tabular inline-flex h-5 min-w-[20px] items-center justify-center rounded-[var(--radius-sm)] px-1 text-xs ${
                          today
                            ? "bg-[var(--color-accent)] font-semibold text-[var(--color-accent-ink)]"
                            : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]"
                        }`}
                      >
                        {format(dateObj, "d")}
                      </button>

                      <div className="flex items-center gap-1">
                        {dayStudy && dayStudy.totalMinutes > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleDayInspector(iso)}
                            title={`Inspect ${dayStudy.sessions.length} study session${dayStudy.sessions.length === 1 ? "" : "s"} (${formatDuration(dayStudy.totalMinutes)})`}
                            className={`font-mono-tabular hidden @[104px]:inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] border px-1 py-0.5 text-[10px] font-medium transition-colors ${
                              isDaySelected
                                ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                                : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
                            }`}
                          >
                            {formatDuration(dayStudy.totalMinutes)}
                          </button>
                        )}
                        {dayEvents.length > 0 && (
                          <span className="font-mono-tabular text-[10px] text-[var(--color-muted)]">
                            {dayEvents.length}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-0.5">
                      {dayEvents.slice(0, 3).map((ev) => {
                        const accent = resolveCalendarEventAccent(ev);
                        const badge = getEventTypeBadge(ev);
                        const isExam = ev.source === "exam";
                        const isSession = ev.source === "session";
                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => selectEvent(ev)}
                            title={`[${badge.fullLabel}] ${ev.startTime ? `${ev.startTime} ` : ""}${ev.title}`}
                            style={{
                              borderLeft: isExam
                                ? "3px solid var(--color-danger)"
                                : `3px solid ${accent}`,
                            }}
                            className={`flex w-full items-center truncate rounded-[var(--radius-sm)] border px-1.5 py-0.5 text-left text-[11px] text-[var(--color-ink)] transition-colors ${
                              isExam
                                ? "border-[var(--color-danger)]/45 bg-[var(--color-danger-soft)] font-medium hover:brightness-105"
                                : isSession
                                  ? "border-dashed border-[var(--color-rule-strong)] bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)]"
                                  : "border-[var(--color-rule)] bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)]"
                            }`}
                          >
                            <badge.Icon
                              className={`mr-1 h-2.5 w-2.5 shrink-0 ${badge.iconClass}`}
                              aria-hidden={true}
                            />
                            <span className="truncate">
                              {ev.startTime ? `${ev.startTime} ` : ""}
                              {ev.title}
                            </span>
                          </button>
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setAnchorDate(dateObj);
                            setViewMode("week");
                          }}
                          className="px-1.5 text-left text-[10px] font-medium text-[var(--color-accent)] hover:underline"
                        >
                          +{dayEvents.length - 3} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* YEAR VIEW (Expanded 12-month grid) */}
      {viewMode === "year" && (
        <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 12 }, (_, monthIdx) => {
            const mStart = new Date(anchorDate.getFullYear(), monthIdx, 1);
            const mDays = eachDayOfInterval({
              start: mStart,
              end: endOfMonth(mStart),
            });
            const leadOffset = (mStart.getDay() - weekStartsOn + 7) % 7;

            return (
              <div
                key={monthIdx}
                className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    setAnchorDate(mStart);
                    setViewMode("month");
                  }}
                  className="mb-2 flex w-full items-center justify-between text-left text-xs font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)]"
                >
                  <span>{format(mStart, "MMMM")}</span>
                  <span className="font-mono-tabular text-[10px] font-normal text-[var(--color-muted)]">
                    {
                      events.filter((e) =>
                        e.date.startsWith(format(mStart, "yyyy-MM"))
                      ).length
                    }
                  </span>
                </button>

                <div className="grid grid-cols-7 gap-0.5 text-center text-[10px]">
                  {Array.from({ length: leadOffset }).map((_, i) => (
                    <span key={`pad-${i}`} aria-hidden="true" />
                  ))}
                  {mDays.map((d) => {
                    const iso = toISODate(d);
                    const dayEvs = byDate.get(iso) ?? [];
                    const dayStudy = sessionsByDate.get(iso);
                    const hasExam = dayEvs.some((e) => e.source === "exam");
                    const hasAny = dayEvs.length > 0;
                    const hasStudy = Boolean(dayStudy && dayStudy.totalMinutes > 0);
                    const today = isToday(d);

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => {
                          setAnchorDate(d);
                          setViewMode("week");
                        }}
                        title={`${format(d, "MMM d")}: ${dayEvs.length} events${
                          dayStudy && dayStudy.totalMinutes > 0
                            ? ` · ${formatDuration(dayStudy.totalMinutes)} studied`
                            : ""
                        }`}
                        className={`font-mono-tabular flex h-5 items-center justify-center rounded-[var(--radius-sm)] transition-colors ${
                          today
                            ? "bg-[var(--color-accent)] font-semibold text-[var(--color-accent-ink)]"
                            : hasExam
                              ? "bg-[var(--color-danger-soft)] font-semibold text-[var(--color-danger)] hover:brightness-105"
                              : hasAny || hasStudy
                                ? "bg-[var(--color-paper-2)] font-medium text-[var(--color-ink)] hover:bg-[var(--color-paper-3)]"
                                : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)]"
                        }`}
                      >
                        {format(d, "d")}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Event Quick Inspector Bar */}
      {selectedEvent && (() => {
        const accent = resolveCalendarEventAccent(selectedEvent);
        const badge = getEventTypeBadge(selectedEvent);
        const isExam = selectedEvent.source === "exam";
        const safeEventUrl = selectedEvent.url
          ? sanitizeResourceUrl(selectedEvent.url)
          : null;
        return (
          <div
            style={{
              borderLeft: isExam
                ? "3px solid var(--color-danger)"
                : `3px solid ${accent}`,
            }}
            className={`flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-rule)] px-3 py-2 text-xs ${
              isExam
                ? "bg-[var(--color-danger-soft)]"
                : "bg-[var(--color-paper-2)]"
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate font-semibold text-[var(--color-ink)]">
                  {selectedEvent.title}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-[1px] text-[10px] font-medium leading-tight ${badge.badgeClass}`}
                >
                  <badge.Icon className="h-2.5 w-2.5 shrink-0" aria-hidden={true} />
                  <span>
                    <BrandColoredText text={badge.fullLabel} />
                  </span>
                </span>
              </div>
              <div className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                {selectedEvent.date}
                {selectedEvent.startTime
                  ? ` · ${selectedEvent.startTime}${
                      selectedEvent.endTime ? `–${selectedEvent.endTime}` : ""
                    }`
                  : " · All day"}
                {selectedEvent.source === "session" && selectedEvent.durationMinutes
                  ? ` · ${formatDuration(selectedEvent.durationMinutes)}`
                  : ""}
                {selectedEvent.location ? ` · ${selectedEvent.location}` : ""}
                {selectedEvent.providerLabel ? (
                  <>
                    {" · "}
                    <BrandColoredText text={selectedEvent.providerLabel} />
                  </>
                ) : (
                  ""
                )}
              </div>
              {selectedEvent.source === "session" && selectedEvent.description && (
                <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--color-ink-2)]">
                  {selectedEvent.description}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {selectedEvent.source === "session" && onOpenStudyDay && (
                <button
                  type="button"
                  onClick={() => onOpenStudyDay(parseISO(selectedEvent.date))}
                  className="font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
                >
                  Open in Study log
                </button>
              )}
              {selectedEvent.courseId && courseById.get(selectedEvent.courseId) && onEditCourse && (
                <button
                  type="button"
                  onClick={() => {
                    const c = courseById.get(selectedEvent.courseId!);
                    if (c) onEditCourse(c);
                  }}
                  className="font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
                >
                  Edit schedule
                </button>
              )}
              {safeEventUrl && (
                <a
                  href={safeEventUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
                >
                  <span>Open</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Close event details"
                className="rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Day Study Sessions Inspector Bar */}
      {selectedDayIso && selectedDayStudy && (
        <div className="border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
              <span className="font-semibold text-[var(--color-ink)]">
                Study sessions on {format(parseISO(selectedDayIso), "EEE, MMM d")}
              </span>
              <span className="font-mono-tabular rounded-full border border-[var(--color-rule)] bg-[var(--color-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
                {formatDuration(selectedDayStudy.totalMinutes)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenLogSession(undefined, selectedDayIso)}
                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-2 py-1 text-[11px] font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>Log session</span>
              </button>
              {onOpenStudyDay && (
                <button
                  type="button"
                  onClick={() => onOpenStudyDay(parseISO(selectedDayIso))}
                  className="font-medium text-[var(--color-accent)] underline-offset-2 hover:underline"
                >
                  Full day log
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedDayIso(null)}
                aria-label="Close day study sessions"
                className="rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {selectedDayStudy.sessions.length === 0 ? (
            <p className="mt-2 text-[11px] text-[var(--color-muted)]">
              No study sessions logged on this day.
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {selectedDayStudy.sessions.map((sess) => {
                const course = courseById.get(sess.courseId);
                const courseAccent = resolveAccentColorByHue(course?.colorHue);
                return (
                  <div
                    key={sess.id}
                    style={{ borderLeft: `3px solid ${courseAccent}` }}
                    className="flex flex-col gap-0.5 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-2.5 py-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono-tabular truncate font-medium text-[var(--color-ink-2)]">
                        {sess.startTime} · {course?.code ?? "General"}
                      </span>
                      <span className="font-mono-tabular shrink-0 font-medium text-[var(--color-ink)]">
                        {formatDuration(sess.durationMinutes)}
                      </span>
                    </div>
                    <div className="truncate text-xs font-medium text-[var(--color-ink)]">
                      {sess.topic}
                    </div>
                    {sess.notes && (
                      <p className="line-clamp-1 text-[11px] text-[var(--color-muted)]">
                        {sess.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
