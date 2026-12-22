export const GOOGLE_LETTER_COLOR_VARS = Object.freeze([
  "var(--brand-google-blue)",
  "var(--brand-google-red)",
  "var(--brand-google-yellow)",
  "var(--brand-google-blue)",
  "var(--brand-google-green)",
  "var(--brand-google-red)",
]);

/**
 * Splits a display string into plain text and matched brand segments
 * ("google", "apple", "moodle", case-insensitive, word-boundary matched),
 * preserving exact original casing.
 *
 * @param {string} text
 * @returns {Array<{ type: "text"; text: string } | { type: "brand"; brand: "google" | "apple" | "moodle"; text: string }>}
 */
export function tokenizeBrandText(text) {
  if (typeof text !== "string" || text.length === 0) {
    return [];
  }

  const pattern = /\b(google|apple|moodle)\b/gi;
  const segments = [];
  let lastIndex = 0;

  for (const match of text.matchAll(pattern)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      segments.push({
        type: "text",
        text: text.slice(lastIndex, matchIndex),
      });
    }
    segments.push({
      type: "brand",
      brand: match[1].toLowerCase(),
      text: match[0],
    });
    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: "text",
      text: text.slice(lastIndex),
    });
  }

  return segments;
}
