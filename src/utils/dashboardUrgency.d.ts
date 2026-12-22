export type DashboardExamUrgencyTone = "empty" | "urgent" | "soon" | "normal";

export function resolveDashboardExamsUrgency(
  tones: ReadonlyArray<"urgent" | "soon" | "normal" | "done" | null | undefined>
): {
  collapsed: boolean;
  accentTone: DashboardExamUrgencyTone;
}
