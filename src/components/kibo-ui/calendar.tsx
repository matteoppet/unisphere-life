import React, { createContext, useContext } from "react";
import { format, isSameMonth, isToday } from "date-fns";
import { formatDuration, getMonthGridDays, toISODate } from "@/lib/dateUtils";
import { cn } from "@/lib/cn";

export interface CalendarDayMeta {
  minutes: number;
  sessions: number;
  level: 0 | 1 | 2 | 3 | 4;
}

interface CalendarContextValue {
  monthAnchor: Date;
  selectedDateIso: string;
  onSelectDate: (isoDate: string) => void;
  dayMap: Map<string, CalendarDayMeta>;
  weekStartsOn: 0 | 1;
}

const CalendarContext = createContext<CalendarContextValue | null>(null);

function useKiboCalendar() {
  const ctx = useContext(CalendarContext);
  if (!ctx) {
    throw new Error("Calendar subcomponents must be used within <Calendar>");
  }
  return ctx;
}

export interface CalendarProps {
  monthAnchor: Date;
  selectedDateIso: string;
  onSelectDate: (isoDate: string) => void;
  dayMap: Map<string, CalendarDayMeta>;
  weekStartsOn?: 0 | 1;
  className?: string;
  children?: React.ReactNode;
}

export function Calendar({
  monthAnchor,
  selectedDateIso,
  onSelectDate,
  dayMap,
  weekStartsOn = 1,
  className,
  children,
}: CalendarProps) {
  return (
    <CalendarContext.Provider
      value={{ monthAnchor, selectedDateIso, onSelectDate, dayMap, weekStartsOn }}
    >
      <div className={cn("flex flex-col", className)}>{children}</div>
    </CalendarContext.Provider>
  );
}

const WEEKDAYS_MON = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAYS_SUN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarHeader({
  weekStartsOn: weekStartsOnProp,
}: {
  weekStartsOn?: 0 | 1;
} = {}) {
  const { weekStartsOn: contextWeekStartsOn } = useKiboCalendar();
  const effectiveWeekStartsOn = weekStartsOnProp ?? contextWeekStartsOn;
  const weekdays = effectiveWeekStartsOn === 0 ? WEEKDAYS_SUN : WEEKDAYS_MON;
  return (
    <div className="grid grid-cols-7 border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]">
      {weekdays.map((day) => (
        <div
          key={day}
          className="px-2 py-2 text-left text-xs font-medium text-[var(--color-ink-2)]"
        >
          {day}
        </div>
      ))}
    </div>
  );
}

const LEVEL_TINTS = [
  "transparent",
  "var(--color-heat-1)",
  "var(--color-heat-2)",
  "var(--color-heat-3)",
  "var(--color-heat-4)",
];

export function CalendarBody() {
  const { monthAnchor, selectedDateIso, onSelectDate, dayMap, weekStartsOn } =
    useKiboCalendar();
  const days = getMonthGridDays(monthAnchor, weekStartsOn);

  return (
    <div className="grid grid-cols-7">
      {days.map((dateObj, idx) => {
        const iso = toISODate(dateObj);
        const inMonth = isSameMonth(dateObj, monthAnchor);
        const today = isToday(dateObj);
        const selected = iso === selectedDateIso;
        const meta = dayMap.get(iso);
        const mins = meta?.minutes ?? 0;
        const sessions = meta?.sessions ?? 0;
        const level = meta?.level ?? 0;
        const isLastCol = (idx + 1) % 7 === 0;
        const isLastRow = idx >= 35;

        return (
          <button
            key={iso}
            type="button"
            onClick={() => onSelectDate(iso)}
            className={cn(
              "group flex min-h-[76px] flex-col justify-between p-2 text-left transition-colors duration-[var(--dur-micro)]",
              !isLastCol && "border-r border-[var(--color-rule)]",
              !isLastRow && "border-b border-[var(--color-rule)]",
              selected
                ? "bg-[var(--color-accent-soft)]"
                : inMonth
                  ? "bg-[var(--color-surface)] hover:bg-[var(--color-paper-2)]"
                  : "bg-[var(--color-paper)] opacity-55 hover:bg-[var(--color-paper-2)]"
            )}
            aria-pressed={selected}
            aria-label={`${format(dateObj, "MMMM d, yyyy")}: ${formatDuration(mins)}`}
          >
            <div className="flex w-full items-center justify-between gap-1">
              <span
                className={cn(
                  "font-mono-tabular inline-flex h-5 min-w-[20px] items-center justify-center rounded-[var(--radius-sm)] px-1 text-xs",
                  today
                    ? "bg-[var(--color-accent)] font-medium text-[var(--color-accent-ink)]"
                    : selected
                      ? "font-semibold text-[var(--color-accent)]"
                      : "text-[var(--color-ink-2)]"
                )}
              >
                {format(dateObj, "d")}
              </span>
              {sessions > 0 && (
                <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                  {sessions}x
                </span>
              )}
            </div>

            {mins > 0 ? (
              <div className="flex w-full flex-col gap-1">
                <span className="font-mono-tabular text-xs font-medium text-[var(--color-ink)]">
                  {formatDuration(mins)}
                </span>
                <span
                  className="block h-1 w-full rounded-[2px]"
                  style={{ backgroundColor: LEVEL_TINTS[level] }}
                />
              </div>
            ) : (
              <span className="h-4" aria-hidden="true" />
            )}
          </button>
        );
      })}
    </div>
  );
}
