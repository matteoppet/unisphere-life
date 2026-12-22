import type { StudySession } from "@/types/academic";

export const DEFAULT_TIMELINE_START_HOUR = 7;
export const DEFAULT_TIMELINE_END_HOUR = 23;
export const HOUR_HEIGHT_PX = 48;
export const MIN_BLOCK_HEIGHT_PX = 28;

export interface TimelineSessionBlock {
  session: StudySession;
  startMinutes: number;
  endMinutes: number;
  startLabel: string;
  endLabel: string;
  topPx: number;
  heightPx: number;
  column: number;
  totalColumns: number;
}

export interface DailyTimelineLayout {
  startHour: number;
  endHour: number;
  hours: number[];
  hourHeightPx: number;
  totalHeightPx: number;
  blocks: TimelineSessionBlock[];
}

export interface DailyTimelineOptions {
  defaultStartHour?: number;
  defaultEndHour?: number;
  hourHeightPx?: number;
  minBlockHeightPx?: number;
}

export function parseTimeToMinutes(
  startTime: string,
  fallbackMinutes = 14 * 60
): number {
  if (typeof startTime !== "string") return fallbackMinutes;
  const match = /^(\d{1,2}):(\d{2})/.exec(startTime.trim());
  if (!match) return fallbackMinutes;

  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(mins) ||
    hours < 0 ||
    hours > 23 ||
    mins < 0 ||
    mins > 59
  ) {
    return fallbackMinutes;
  }

  return hours * 60 + mins;
}

export function formatMinutesAsTime(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes)) return "00:00";
  const clamped = Math.min(24 * 60, Math.max(0, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

interface PreparedTimelineItem {
  session: StudySession;
  startMinutes: number;
  endMinutes: number;
  visualEndMinutes: number;
  column: number;
  totalColumns: number;
}

export function computeDailyTimelineLayout(
  sessions: StudySession[],
  options: DailyTimelineOptions = {}
): DailyTimelineLayout {
  const defaultStartHour =
    options.defaultStartHour ?? DEFAULT_TIMELINE_START_HOUR;
  const defaultEndHour = options.defaultEndHour ?? DEFAULT_TIMELINE_END_HOUR;
  const hourHeightPx = options.hourHeightPx ?? HOUR_HEIGHT_PX;
  const minBlockHeightPx = options.minBlockHeightPx ?? MIN_BLOCK_HEIGHT_PX;

  const minVisualDurationMinutes = Math.ceil(
    (minBlockHeightPx / hourHeightPx) * 60
  );

  const items: PreparedTimelineItem[] = sessions.map((session) => {
    const startMinutes = parseTimeToMinutes(session.startTime);
    const safeDuration = Math.max(
      1,
      Math.round(
        Number.isFinite(session.durationMinutes) ? session.durationMinutes : 1
      )
    );
    const endMinutes = Math.min(24 * 60, startMinutes + safeDuration);
    const visualDurationMinutes = Math.max(
      endMinutes - startMinutes,
      minVisualDurationMinutes
    );
    const visualEndMinutes = Math.min(
      24 * 60,
      startMinutes + visualDurationMinutes
    );

    return {
      session,
      startMinutes,
      endMinutes,
      visualEndMinutes,
      column: 0,
      totalColumns: 1,
    };
  });

  const startHour =
    items.length === 0
      ? defaultStartHour
      : Math.max(
          0,
          Math.min(
            defaultStartHour,
            ...items.map((item) => Math.floor(item.startMinutes / 60))
          )
        );

  const endHour =
    items.length === 0
      ? defaultEndHour
      : Math.min(
          24,
          Math.max(
            defaultEndHour,
            ...items.map((item) => Math.ceil(item.endMinutes / 60))
          )
        );

  const hours = Array.from(
    { length: Math.max(0, endHour - startHour) },
    (_, i) => startHour + i
  );
  const totalHeightPx = hours.length * hourHeightPx;

  items.sort(
    (a, b) =>
      a.startMinutes - b.startMinutes ||
      b.endMinutes - a.endMinutes ||
      a.session.id.localeCompare(b.session.id)
  );

  // Pack overlapping sessions into connected clusters and greedy columns
  let cluster: PreparedTimelineItem[] = [];
  let clusterMaxVisualEnd = -1;

  const finalizeCluster = (group: PreparedTimelineItem[]) => {
    if (group.length === 0) return;
    const colVisualEnds: number[] = [];
    for (const item of group) {
      let assignedCol = colVisualEnds.findIndex(
        (colEnd) => colEnd <= item.startMinutes
      );
      if (assignedCol === -1) {
        assignedCol = colVisualEnds.length;
        colVisualEnds.push(item.visualEndMinutes);
      } else {
        colVisualEnds[assignedCol] = item.visualEndMinutes;
      }
      item.column = assignedCol;
    }
    const totalColumns = Math.max(1, colVisualEnds.length);
    for (const item of group) {
      item.totalColumns = totalColumns;
    }
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMinutes >= clusterMaxVisualEnd) {
      finalizeCluster(cluster);
      cluster = [];
      clusterMaxVisualEnd = -1;
    }
    cluster.push(item);
    clusterMaxVisualEnd = Math.max(clusterMaxVisualEnd, item.visualEndMinutes);
  }
  finalizeCluster(cluster);

  const timelineStartMinutes = startHour * 60;
  const blocks: TimelineSessionBlock[] = items.map((item) => {
    const topPx = ((item.startMinutes - timelineStartMinutes) / 60) * hourHeightPx;
    const rawHeightPx =
      ((item.endMinutes - item.startMinutes) / 60) * hourHeightPx;
    const heightPx = Math.min(
      Math.max(minBlockHeightPx, rawHeightPx),
      Math.max(minBlockHeightPx, totalHeightPx - topPx)
    );

    return {
      session: item.session,
      startMinutes: item.startMinutes,
      endMinutes: item.endMinutes,
      startLabel: formatMinutesAsTime(item.startMinutes),
      endLabel: formatMinutesAsTime(item.endMinutes),
      topPx,
      heightPx,
      column: item.column,
      totalColumns: item.totalColumns,
    };
  });

  return {
    startHour,
    endHour,
    hours,
    hourHeightPx,
    totalHeightPx,
    blocks,
  };
}
