import type { CalendarEventSource, UnifiedCalendarEvent } from "@/types/academic";

export const CARD_ACCENTS = {
  coral: "#eb8573",
  amber: "#e5b352",
  emerald: "#63bf8f",
  teal: "#5bb9c7",
  slateBlue: "#5ca8e0",
  indigo: "#a798e8",
  rose: "#e07e9e",
} as const;

/**
 * Deterministically maps a course colorHue (0..360) to a clean accent color
 * used for thin left side bars and small indicator dots.
 */
export function resolveAccentColorByHue(hue?: number | null): string {
  if (typeof hue !== "number" || !Number.isFinite(hue)) {
    return CARD_ACCENTS.slateBlue;
  }
  const normalized = ((hue % 360) + 360) % 360;
  if (normalized < 30) return CARD_ACCENTS.coral;
  if (normalized < 86) return CARD_ACCENTS.amber;
  if (normalized < 180) return CARD_ACCENTS.emerald;
  if (normalized < 220) return CARD_ACCENTS.teal;
  if (normalized < 256) return CARD_ACCENTS.slateBlue;
  if (normalized < 316) return CARD_ACCENTS.indigo;
  return CARD_ACCENTS.rose;
}

export function resolveCalendarEventAccent(
  ev: Pick<UnifiedCalendarEvent, "source" | "colorHue">
): string {
  if (ev.source === "exam") return CARD_ACCENTS.coral;
  if (ev.source === "google") return CARD_ACCENTS.slateBlue;
  if (ev.source === "apple") return CARD_ACCENTS.teal;
  if (ev.source === "moodle") return CARD_ACCENTS.amber;
  return resolveAccentColorByHue(ev.colorHue);
}

export function resolveCalendarSourceAccent(src: CalendarEventSource): string {
  if (src === "class") return CARD_ACCENTS.slateBlue;
  if (src === "exam") return CARD_ACCENTS.coral;
  if (src === "session") return CARD_ACCENTS.emerald;
  if (src === "google") return CARD_ACCENTS.slateBlue;
  if (src === "apple") return CARD_ACCENTS.teal;
  return CARD_ACCENTS.amber;
}
