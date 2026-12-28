import { sanitizeResourceUrl } from "./sanitize.js";

export const MAX_COURSE_NOTES_LENGTH = 40000;

export const MARKDOWN_BLOCK_TEMPLATES = Object.freeze({
  section: "## New Section\n\nWrite your course notes here.",
  checklist: "### Checklist\n- [ ] First task\n- [ ] Second task",
  table: "| Topic | Details | Notes |\n| --- | --- | --- |\n| Example | Value | Key takeaway |",
  callout: "> **Key Note**\n> Add a theorem, formula, or summary here.",
  code: "```\n// formula or code snippet\n```",
});

/**
 * Sanitizes raw Markdown text while preserving syntax characters (like `>` and `<`)
 * because rendering uses safe React elements without dangerouslySetInnerHTML.
 */
export function sanitizeCourseNotesMarkdown(raw) {
  if (raw === null || raw === undefined) return "";
  let str = String(raw).replace(/\r\n?/g, "\n");
  // Strip null bytes and ASCII control characters except \n and \t
  str = str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  // Remove dangerous container elements completely
  str = str.replace(
    /<(script|style|iframe|object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ""
  );
  if (str.length > MAX_COURSE_NOTES_LENGTH) {
    str = str.slice(0, MAX_COURSE_NOTES_LENGTH);
  }
  return str;
}

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const CHECKLIST_RE = /^\s*[-*]\s+\[([ xX])\]\s*(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;
const UL_RE = /^\s*[-+*]\s+(.+)$/;
const OL_RE = /^\s*\d+[.)]\s+(.+)$/;
const DIVIDER_RE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const FENCE_RE = /^```([\w+-]*)\s*$/;
const CALLOUT_TITLE_RE = /^\*\*([^*]+)\*\*:?\s*$/;

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function isBlockStarter(lines, index) {
  const line = lines[index];
  if (!line.trim()) return true;
  if (FENCE_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (DIVIDER_RE.test(line)) return true;
  if (/^\s*>/.test(line)) return true;
  if (CHECKLIST_RE.test(line)) return true;
  if (UL_RE.test(line)) return true;
  if (OL_RE.test(line)) return true;
  if (
    index + 1 < lines.length &&
    line.includes("|") &&
    TABLE_SEP_RE.test(lines[index + 1])
  ) {
    return true;
  }
  return false;
}

/**
 * Parses course Markdown into structured, typed blocks for safe React rendering.
 */
export function parseCourseMarkdown(markdown) {
  const normalized = sanitizeCourseNotesMarkdown(markdown);
  if (!normalized.trim()) return [];

  const lines = normalized.split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const startLine = i;
      const language = fenceMatch[1] || "";
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // consume closing fence
      blocks.push({
        type: "code",
        language,
        code: codeLines.join("\n"),
        lineIndex: startLine,
      });
      continue;
    }

    // Heading
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    // Horizontal divider
    if (DIVIDER_RE.test(line)) {
      blocks.push({ type: "divider", lineIndex: i });
      i += 1;
      continue;
    }

    // Callout / blockquote
    if (/^\s*>/.test(line)) {
      const startLine = i;
      const rawCalloutLines = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        rawCalloutLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      let title = null;
      const contentLines = [...rawCalloutLines];
      const firstNonEmptyIdx = contentLines.findIndex((l) => l.trim().length > 0);
      if (firstNonEmptyIdx !== -1) {
        const titleMatch = contentLines[firstNonEmptyIdx].trim().match(CALLOUT_TITLE_RE);
        if (titleMatch) {
          title = titleMatch[1].trim();
          contentLines.splice(firstNonEmptyIdx, 1);
        }
      }
      blocks.push({
        type: "callout",
        title,
        lines: contentLines.filter((l, idx, arr) => {
          if (l.trim().length > 0) return true;
          return idx > 0 && idx < arr.length - 1;
        }),
        lineIndex: startLine,
      });
      continue;
    }

    // Interactive checklist
    if (CHECKLIST_RE.test(line)) {
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(CHECKLIST_RE);
        if (!m) break;
        items.push({
          checked: m[1].toLowerCase() === "x",
          text: m[2],
          lineIndex: i,
        });
        i += 1;
      }
      blocks.push({ type: "checklist", items });
      continue;
    }

    // GFM pipe table
    if (
      i + 1 < lines.length &&
      line.includes("|") &&
      TABLE_SEP_RE.test(lines[i + 1])
    ) {
      const startLine = i;
      const headers = splitTableRow(line);
      const colCount = headers.length;
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        const cells = splitTableRow(lines[i]);
        while (cells.length < colCount) cells.push("");
        rows.push(cells.slice(0, colCount));
        i += 1;
      }
      blocks.push({
        type: "table",
        headers,
        rows,
        lineIndex: startLine,
      });
      continue;
    }

    // Unordered list
    if (UL_RE.test(line) && !CHECKLIST_RE.test(line)) {
      const startLine = i;
      const items = [];
      while (i < lines.length) {
        if (CHECKLIST_RE.test(lines[i])) break;
        const m = lines[i].match(UL_RE);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "list", ordered: false, items, lineIndex: startLine });
      continue;
    }

    // Ordered list
    if (OL_RE.test(line)) {
      const startLine = i;
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(OL_RE);
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "list", ordered: true, items, lineIndex: startLine });
      continue;
    }

    // Paragraph (join consecutive plain lines until blank line or next block starter)
    const startLine = i;
    const paraLines = [line.trim()];
    i += 1;
    while (i < lines.length && !isBlockStarter(lines, i)) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({
      type: "paragraph",
      text: paraLines.join(" "),
      lineIndex: startLine,
    });
  }

  return blocks;
}

const INLINE_RE =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\s\n]+\))/g;

/**
 * Tokenizes inline Markdown (`code`, **bold**, ~~strike~~, *italic*, [label](url)).
 * Unsafe URLs are downgraded to plain text.
 */
export function parseInlineMarkdown(text) {
  const input = String(text ?? "");
  if (!input) return [];

  const tokens = [];
  let lastIndex = 0;
  INLINE_RE.lastIndex = 0;

  let match;
  while ((match = INLINE_RE.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "text", text: input.slice(lastIndex, match.index) });
    }
    const raw = match[0];

    if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push({ type: "code", text: raw.slice(1, -1) });
    } else if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push({ type: "bold", text: raw.slice(2, -2) });
    } else if (raw.startsWith("~~") && raw.endsWith("~~")) {
      tokens.push({ type: "strike", text: raw.slice(2, -2) });
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push({ type: "italic", text: raw.slice(1, -1) });
    } else if (raw.startsWith("[")) {
      const linkMatch = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const label = linkMatch[1];
        const safeHref = sanitizeResourceUrl(linkMatch[2]);
        if (safeHref) {
          tokens.push({ type: "link", text: label, href: safeHref });
        } else {
          tokens.push({ type: "text", text: label });
        }
      } else {
        tokens.push({ type: "text", text: raw });
      }
    } else {
      tokens.push({ type: "text", text: raw });
    }

    lastIndex = match.index + raw.length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: "text", text: input.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Toggles the checkbox marker (`[ ]` <-> `[x]`) on the exact 0-based lineIndex.
 */
export function toggleMarkdownChecklistLine(markdown, lineIndex) {
  const normalized = sanitizeCourseNotesMarkdown(markdown);
  const lines = normalized.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return normalized;
  }
  const line = lines[lineIndex];
  if (!CHECKLIST_RE.test(line)) {
    return normalized;
  }
  lines[lineIndex] = line.replace(
    /^(\s*[-*]\s+\[)([ xX])(\])/,
    (_, prefix, state, suffix) => `${prefix}${state.toLowerCase() === "x" ? " " : "x"}${suffix}`
  );
  return lines.join("\n");
}

/**
 * Computes live stats displayed in the Markdown workspace toolbar.
 */
export function getMarkdownStats(markdown) {
  const normalized = sanitizeCourseNotesMarkdown(markdown);
  const blocks = parseCourseMarkdown(normalized);
  let sectionCount = 0;
  let totalTasks = 0;
  let completedTasks = 0;

  for (const block of blocks) {
    if (block.type === "heading") {
      sectionCount += 1;
    } else if (block.type === "checklist") {
      totalTasks += block.items.length;
      for (const item of block.items) {
        if (item.checked) completedTasks += 1;
      }
    }
  }

  const lineCount = normalized.length > 0 ? normalized.split("\n").length : 0;
  const byteCount =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(normalized).length
      : normalized.length;

  return { sectionCount, totalTasks, completedTasks, lineCount, byteCount };
}

/**
 * Inserts a Notion-style Markdown block template cleanly at the cursor or end of the document.
 */
export function insertMarkdownBlock(markdown, kind, selectionStart, selectionEnd) {
  const current = sanitizeCourseNotesMarkdown(markdown);
  const template = MARKDOWN_BLOCK_TEMPLATES[kind] || MARKDOWN_BLOCK_TEMPLATES.section;

  if (typeof selectionStart === "number" && Number.isFinite(selectionStart)) {
    const start = Math.max(0, Math.min(current.length, Math.round(selectionStart)));
    const end =
      typeof selectionEnd === "number" && Number.isFinite(selectionEnd)
        ? Math.max(start, Math.min(current.length, Math.round(selectionEnd)))
        : start;
    const before = current.slice(0, start);
    const after = current.slice(end);
    const prefix =
      before.length === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const suffix =
      after.length === 0 ? "" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    const nextMarkdown = sanitizeCourseNotesMarkdown(`${before}${prefix}${template}${suffix}${after}`);
    const cursorOffset = Math.min(nextMarkdown.length, before.length + prefix.length + template.length);
    return { nextMarkdown, cursorOffset };
  }

  const trimmedEnd = current.replace(/\s+$/, "");
  const separator = trimmedEnd.length > 0 ? "\n\n" : "";
  const nextMarkdown = sanitizeCourseNotesMarkdown(`${trimmedEnd}${separator}${template}`);
  return { nextMarkdown, cursorOffset: nextMarkdown.length };
}
