/**
 * Resolve Dashboard "Exams coming soon" collapse state and highest urgency accent tone.
 * @param {ReadonlyArray<"urgent" | "soon" | "normal" | "done" | null | undefined>} tones
 * @returns {{ collapsed: boolean; accentTone: "empty" | "urgent" | "soon" | "normal" }}
 */
export function resolveDashboardExamsUrgency(tones) {
  if (!Array.isArray(tones) || tones.length === 0) {
    return { collapsed: true, accentTone: "empty" };
  }
  if (tones.includes("urgent")) {
    return { collapsed: false, accentTone: "urgent" };
  }
  if (tones.includes("soon")) {
    return { collapsed: false, accentTone: "soon" };
  }
  return { collapsed: false, accentTone: "normal" };
}
