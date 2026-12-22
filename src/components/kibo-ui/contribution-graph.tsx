import React, { createContext, useContext, useMemo, useState } from "react";
import {
  eachDayOfInterval,
  endOfWeek,
  format,
  getDay,
  parseISO,
  startOfWeek,
  subWeeks,
} from "date-fns";
import { cn } from "@/lib/cn";
import { formatDuration } from "@/lib/dateUtils";

export interface ActivityDay {
  date: string; // YYYY-MM-DD
  count: number; // minutes studied
  sessions: number;
  level: 0 | 1 | 2 | 3 | 4;
}

interface ContributionGraphContextValue {
  weeks: (ActivityDay | null)[][];
  monthLabels: { weekIndex: number; label: string }[];
  totalMinutes: number;
  totalSessions: number;
  maxLevel: number;
  weekStartsOn: 0 | 1;
  hoveredDay: ActivityDay | null;
  setHoveredDay: (day: ActivityDay | null) => void;
  onSelectDate?: (date: string) => void;
}

const ContributionGraphContext =
  createContext<ContributionGraphContextValue | null>(null);

function useContributionGraph() {
  const ctx = useContext(ContributionGraphContext);
  if (!ctx) {
    throw new Error(
      "ContributionGraph subcomponents must be used within <ContributionGraph>"
    );
  }
  return ctx;
}

export interface ContributionGraphProps {
  data: ActivityDay[];
  weeksCount?: number;
  endDate?: Date;
  calendarYear?: number;
  maxLevel?: number;
  weekStartsOn?: 0 | 1;
  onSelectDate?: (date: string) => void;
  className?: string;
  children?: React.ReactNode;
}

export function ContributionGraph({
  data,
  weeksCount = 52,
  endDate = new Date(),
  calendarYear,
  maxLevel = 4,
  weekStartsOn = 1,
  onSelectDate,
  className,
  children,
}: ContributionGraphProps) {
  const [hoveredDay, setHoveredDay] = useState<ActivityDay | null>(null);

  const computed = useMemo(() => {
    const byDate = new Map<string, ActivityDay>();
    for (const item of data) {
      byDate.set(item.date, item);
    }

    const startGrid =
      typeof calendarYear === "number"
        ? startOfWeek(new Date(calendarYear, 0, 1), { weekStartsOn })
        : startOfWeek(subWeeks(endOfWeek(endDate, { weekStartsOn }), weeksCount - 1), {
            weekStartsOn,
          });
    const endGrid =
      typeof calendarYear === "number"
        ? endOfWeek(new Date(calendarYear, 11, 31), { weekStartsOn })
        : endOfWeek(endDate, { weekStartsOn });

    const allDays = eachDayOfInterval({ start: startGrid, end: endGrid });
    const weeks: (ActivityDay | null)[][] = [];
    const monthLabels: { weekIndex: number; label: string }[] = [];
    let lastMonth = "";
    let totalMinutes = 0;
    let totalSessions = 0;

    for (let i = 0; i < allDays.length; i += 7) {
      const weekSlice = allDays.slice(i, i + 7);
      const weekIdx = weeks.length;
      const monthAnchorDay =
        typeof calendarYear === "number"
          ? weekSlice.find((d) => d.getFullYear() === calendarYear) ?? weekSlice[0]
          : weekSlice[0];
      const monthName = format(monthAnchorDay, "MMM");
      if (monthName !== lastMonth && (weekIdx === 0 || weekIdx > 1)) {
        monthLabels.push({ weekIndex: weekIdx, label: monthName });
        lastMonth = monthName;
      }

      const col: (ActivityDay | null)[] = new Array(7).fill(null);
      for (const day of weekSlice) {
        const iso = format(day, "yyyy-MM-dd");
        const dayRowIndex =
          weekStartsOn === 0 ? getDay(day) : (getDay(day) + 6) % 7;
        const entry = byDate.get(iso) ?? {
          date: iso,
          count: 0,
          sessions: 0,
          level: 0,
        };
        const inRange =
          typeof calendarYear === "number"
            ? day.getFullYear() === calendarYear
            : day <= endDate;
        if (inRange) {
          totalMinutes += entry.count;
          totalSessions += entry.sessions;
          col[dayRowIndex] = entry;
        } else {
          col[dayRowIndex] = null;
        }
      }
      weeks.push(col);
    }

    return { weeks, monthLabels, totalMinutes, totalSessions };
  }, [data, endDate, calendarYear, weeksCount, weekStartsOn]);

  return (
    <ContributionGraphContext.Provider
      value={{
        ...computed,
        maxLevel,
        weekStartsOn,
        hoveredDay,
        setHoveredDay,
        onSelectDate,
      }}
    >
      <div className={cn("flex flex-col gap-3", className)}>{children}</div>
    </ContributionGraphContext.Provider>
  );
}

const HEAT_VARS = [
  "var(--color-heat-0)",
  "var(--color-heat-1)",
  "var(--color-heat-2)",
  "var(--color-heat-3)",
  "var(--color-heat-4)",
];

export interface ContributionGraphBlockProps {
  activity: ActivityDay;
  dayIndex: number;
  weekIndex: number;
  blockSize?: number;
  blockMargin?: number;
}

export function ContributionGraphBlock({
  activity,
  dayIndex,
  weekIndex,
  blockSize = 11,
  blockMargin = 3,
}: ContributionGraphBlockProps) {
  const { setHoveredDay, onSelectDate } = useContributionGraph();
  const x = weekIndex * (blockSize + blockMargin);
  const y = dayIndex * (blockSize + blockMargin);
  const fill = HEAT_VARS[activity.level] ?? HEAT_VARS[0];

  return (
    <rect
      x={x}
      y={y}
      width={blockSize}
      height={blockSize}
      rx={2}
      ry={2}
      fill={fill}
      data-level={activity.level}
      tabIndex={0}
      role="button"
      aria-label={`${activity.date}: ${formatDuration(activity.count)} across ${activity.sessions} ${activity.sessions === 1 ? "session" : "sessions"}`}
      className="cursor-pointer outline-none focus-visible:stroke-[var(--color-focus)] focus-visible:stroke-2"
      onMouseEnter={() => setHoveredDay(activity)}
      onMouseLeave={() => setHoveredDay(null)}
      onFocus={() => setHoveredDay(activity)}
      onBlur={() => setHoveredDay(null)}
      onClick={() => onSelectDate?.(activity.date)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectDate?.(activity.date);
        }
      }}
    />
  );
}

export interface ContributionGraphCalendarProps {
  blockSize?: number;
  blockMargin?: number;
  renderBlock?: (
    activity: ActivityDay,
    dayIndex: number,
    weekIndex: number
  ) => React.ReactNode;
}

export function ContributionGraphCalendar({
  blockSize = 11,
  blockMargin = 3,
  renderBlock,
}: ContributionGraphCalendarProps) {
  const { weeks, monthLabels, weekStartsOn } = useContributionGraph();
  const labelWidth = 30;
  const headerHeight = 18;
  const gridWidth = weeks.length * (blockSize + blockMargin) - blockMargin;
  const gridHeight = 7 * (blockSize + blockMargin) - blockMargin;
  const weekdayLabels =
    weekStartsOn === 0
      ? [
          { index: 1, label: "Mon" },
          { index: 3, label: "Wed" },
          { index: 5, label: "Fri" },
        ]
      : [
          { index: 0, label: "Mon" },
          { index: 2, label: "Wed" },
          { index: 4, label: "Fri" },
        ];

  return (
    <div className="w-full overflow-x-auto pb-1">
      <svg
        width={labelWidth + gridWidth}
        height={headerHeight + gridHeight}
        viewBox={`0 0 ${labelWidth + gridWidth} ${headerHeight + gridHeight}`}
        role="img"
        aria-label="Study activity contribution graph"
        className="block max-w-none select-none"
      >
        {monthLabels.map((m) => (
          <text
            key={`${m.label}-${m.weekIndex}`}
            x={labelWidth + m.weekIndex * (blockSize + blockMargin)}
            y={11}
            fontSize={10}
            fill="var(--color-muted)"
            fontFamily="var(--font-sans)"
          >
            {m.label}
          </text>
        ))}

        {weekdayLabels.map((w) => (
          <text
            key={w.label}
            x={0}
            y={headerHeight + w.index * (blockSize + blockMargin) + blockSize - 2}
            fontSize={10}
            fill="var(--color-muted)"
            fontFamily="var(--font-sans)"
          >
            {w.label}
          </text>
        ))}

        <g transform={`translate(${labelWidth}, ${headerHeight})`}>
          {weeks.map((week, weekIdx) =>
            week.map((day, dayIdx) => {
              if (!day) return null;
              if (renderBlock) {
                return renderBlock(day, dayIdx, weekIdx);
              }
              return (
                <ContributionGraphBlock
                  key={day.date}
                  activity={day}
                  dayIndex={dayIdx}
                  weekIndex={weekIdx}
                  blockSize={blockSize}
                  blockMargin={blockMargin}
                />
              );
            })
          )}
        </g>
      </svg>
    </div>
  );
}

export function ContributionGraphFooter({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--color-muted)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function ContributionGraphTotalCount() {
  const { totalMinutes, totalSessions, hoveredDay } = useContributionGraph();

  if (hoveredDay) {
    const formatted = format(parseISO(hoveredDay.date), "EEE, MMM d, yyyy");
    const duration = formatDuration(hoveredDay.count);
    return (
      <span className="font-mono-tabular text-[var(--color-ink-2)]" role="status">
        {formatted}: {duration} ({hoveredDay.sessions}{" "}
        {hoveredDay.sessions === 1 ? "session" : "sessions"})
      </span>
    );
  }

  const totalDuration = formatDuration(totalMinutes);
  return (
    <span className="font-mono-tabular">
      {totalDuration} logged across {totalSessions} sessions
    </span>
  );
}

export function ContributionGraphLegend() {
  return (
    <div className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
      <span>Less</span>
      <div className="flex items-center gap-1" aria-hidden="true">
        {HEAT_VARS.map((bg, idx) => (
          <span
            key={idx}
            className="inline-block h-2.5 w-2.5 rounded-[2px]"
            style={{ backgroundColor: bg }}
          />
        ))}
      </div>
      <span>More</span>
    </div>
  );
}
