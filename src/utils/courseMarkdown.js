import { sanitizeResourceUrl } from "./sanitize.js";

export const MAX_COURSE_NOTES_LENGTH = 40000;

export const MARKDOWN_BLOCK_TEMPLATES = Object.freeze({
  h1: "# Heading 1",
  h2: "## Heading 2",
  h3: "### Heading 3",
  section: "## New Section\n\nWrite your course notes here.",
  checklist: "### Checklist\n- [ ] First task\n- [ ] Second task",
  table: "| Topic | Details | Notes |\n| --- | --- | --- |\n| Example | Value | Key takeaway |",
  callout: "> **Key Note**\n> Add a theorem, formula, or summary here.",
  math: "$$\n\\sum_{i=1}^{n} x_i = \\frac{n(n+1)}{2}\n$$",
  code: "```\n// formula or code snippet\n```",
});

/**
 * KaTeX-valid zero-argument LaTeX commands (without leading `\`) that render
 * automatically as inline math even outside `$...$` delimiters.
 * Note: `\degree` is intentionally excluded because KaTeX does not define it by default.
 */
export const BARE_LATEX_SYMBOLS = new Set([
  // Greek lowercase
  "alpha",
  "beta",
  "gamma",
  "delta",
  "epsilon",
  "varepsilon",
  "zeta",
  "eta",
  "theta",
  "vartheta",
  "iota",
  "kappa",
  "lambda",
  "mu",
  "nu",
  "xi",
  "pi",
  "rho",
  "sigma",
  "tau",
  "upsilon",
  "phi",
  "varphi",
  "chi",
  "psi",
  "omega",
  // Greek uppercase
  "Gamma",
  "Delta",
  "Theta",
  "Lambda",
  "Xi",
  "Pi",
  "Sigma",
  "Upsilon",
  "Phi",
  "Psi",
  "Omega",
  // Operators & relations
  "pm",
  "mp",
  "times",
  "cdot",
  "div",
  "ast",
  "star",
  "circ",
  "bullet",
  "oplus",
  "otimes",
  "le",
  "leq",
  "ge",
  "geq",
  "neq",
  "ne",
  "approx",
  "equiv",
  "sim",
  "simeq",
  "cong",
  "propto",
  "ll",
  "gg",
  // Arrows
  "to",
  "rightarrow",
  "leftarrow",
  "leftrightarrow",
  "Rightarrow",
  "Leftarrow",
  "Leftrightarrow",
  "iff",
  "implies",
  "mapsto",
  "uparrow",
  "downarrow",
  // Logic & sets
  "in",
  "notin",
  "ni",
  "subset",
  "subseteq",
  "supset",
  "supseteq",
  "cup",
  "cap",
  "setminus",
  "emptyset",
  "varnothing",
  "forall",
  "exists",
  "nexists",
  "neg",
  "lnot",
  "land",
  "lor",
  "therefore",
  "because",
  // Calculus & miscellaneous
  "infty",
  "partial",
  "nabla",
  "sum",
  "prod",
  "int",
  "iint",
  "oint",
  "angle",
  "perp",
  "parallel",
  "triangle",
  "hbar",
  "ell",
  "Re",
  "Im",
  "aleph",
  "dots",
  "cdots",
  "ldots",
  "vdots",
  "ddots",
]);

/**
 * Sanitizes raw Markdown text while preserving syntax characters (like `>`, `<`, and `\`)
 * because rendering uses safe React elements and KaTeX with `trust: false`.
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

const HEADING_RE = /^ {0,3}(#{1,4})\s+(.+)$/;
const CHECKLIST_RE = /^\s*[-*]\s+\[([ xX])\]\s*(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;
const UL_RE = /^\s*[-+*]\s+(.+)$/;
const OL_RE = /^\s*\d+[.)]\s+(.+)$/;
const DIVIDER_RE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const FENCE_RE = /^```([\w+-]*)\s*$/;
const CALLOUT_TITLE_RE = /^\*\*([^*]+)\*\*:?\s*$/;
const SINGLE_LINE_DOLLAR_MATH_RE = /^ {0,3}\$\$(.+?)\$\$\s*$/;
const OPEN_DOLLAR_MATH_RE = /^ {0,3}\$\$(.*)$/;
const CLOSE_DOLLAR_MATH_RE = /^(.*?)\$\$\s*$/;
const SINGLE_LINE_BRACKET_MATH_RE = /^ {0,3}\\\[(.+?)\\\]\s*$/;
const OPEN_BRACKET_MATH_RE = /^ {0,3}\\\[(.*)$/;
const CLOSE_BRACKET_MATH_RE = /^(.*?)\\\]\s*$/;
const HEADING_LEVEL_MAP = Object.freeze({
  h1: "#",
  h2: "##",
  h3: "###",
});
const ESCAPABLE_MARKDOWN_CHARS = new Set([
  "*",
  "_",
  "#",
  "$",
  "`",
  "~",
  "[",
  "]",
  "(",
  ")",
  "|",
  "{",
  "}",
  "<",
  ">",
  "!",
  "+",
  "-",
  ".",
]);
const BARE_CMD_PREV_INVALID_RE = /[A-Za-z0-9_:\\]/;

function findClosingInlineDollar(text, openIndex) {
  let i = openIndex + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") return -1;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "$") {
      const prev = text[i - 1];
      const next = text[i + 1];
      if (!/\s/.test(prev) && next !== "$" && !(next && /\d/.test(next))) {
        return i;
      }
    }
    i += 1;
  }
  return -1;
}

/**
 * Splits a GFM table row while preserving `|` characters inside code spans,
 * inline math (`$...$`, `\(...\)`), and backslash escapes (`\|`).
 */
function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) {
    let bsCount = 0;
    let k = trimmed.length - 2;
    while (k >= 0 && trimmed[k] === "\\") {
      bsCount += 1;
      k -= 1;
    }
    if (bsCount % 2 === 0) {
      trimmed = trimmed.slice(0, -1);
    }
  }

  const cells = [];
  let current = "";
  let inCode = false;
  let inDollarMath = false;
  let inDoubleDollarMath = false;
  let inParenMath = false;

  let i = 0;
  while (i < trimmed.length) {
    const ch = trimmed[i];
    const next = trimmed[i + 1];

    // Inside backtick code span
    if (inCode) {
      current += ch;
      if (ch === "`") inCode = false;
      i += 1;
      continue;
    }

    // Inside double-dollar inline math
    if (inDoubleDollarMath) {
      if (ch === "\\" && next !== undefined) {
        current += ch + next;
        i += 2;
        continue;
      }
      if (ch === "$" && next === "$") {
        current += "$$";
        inDoubleDollarMath = false;
        i += 2;
        continue;
      }
      current += ch;
      i += 1;
      continue;
    }

    // Inside single-dollar inline math
    if (inDollarMath) {
      if (ch === "\\" && next !== undefined) {
        current += ch + next;
        i += 2;
        continue;
      }
      if (ch === "$") {
        current += "$";
        inDollarMath = false;
        i += 1;
        continue;
      }
      current += ch;
      i += 1;
      continue;
    }

    // Inside \( ... \) inline math
    if (inParenMath) {
      if (ch === "\\" && next === ")") {
        current += "\\)";
        inParenMath = false;
        i += 2;
        continue;
      }
      if (ch === "\\" && next !== undefined) {
        current += ch + next;
        i += 2;
        continue;
      }
      current += ch;
      i += 1;
      continue;
    }

    // Outside code and math
    if (ch === "`") {
      const closing = trimmed.indexOf("`", i + 1);
      if (closing !== -1) {
        inCode = true;
      }
      current += ch;
      i += 1;
      continue;
    }

    if (ch === "$" && next === "$") {
      const closing = trimmed.indexOf("$$", i + 2);
      if (closing !== -1) {
        inDoubleDollarMath = true;
      }
      current += "$$";
      i += 2;
      continue;
    }

    if (ch === "$" && next && next !== "$" && !/\s/.test(next)) {
      const closing = findClosingInlineDollar(trimmed, i);
      if (closing !== -1) {
        inDollarMath = true;
      }
      current += "$";
      i += 1;
      continue;
    }

    if (ch === "\\" && next === "(") {
      const closing = trimmed.indexOf("\\)", i + 2);
      if (closing !== -1) {
        inParenMath = true;
      }
      current += "\\(";
      i += 2;
      continue;
    }

    if (ch === "\\" && next === "|") {
      current += "|";
      i += 2;
      continue;
    }

    if (ch === "|") {
      cells.push(current.trim());
      current = "";
      i += 1;
      continue;
    }

    current += ch;
    i += 1;
  }

  cells.push(current.trim());
  return cells;
}

function isBlockStarter(lines, index) {
  const line = lines[index];
  if (!line.trim()) return true;
  if (FENCE_RE.test(line)) return true;
  const openDollar = line.match(OPEN_DOLLAR_MATH_RE);
  if (openDollar && (SINGLE_LINE_DOLLAR_MATH_RE.test(line) || !openDollar[1].includes("$$"))) {
    return true;
  }
  const openBracket = line.match(OPEN_BRACKET_MATH_RE);
  if (openBracket && (SINGLE_LINE_BRACKET_MATH_RE.test(line) || !openBracket[1].includes("\\]"))) {
    return true;
  }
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

    // Single-line display math: $$ ... $$
    const singleDollarMath = line.match(SINGLE_LINE_DOLLAR_MATH_RE);
    if (singleDollarMath && singleDollarMath[1].trim()) {
      blocks.push({
        type: "math",
        expression: singleDollarMath[1].trim(),
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    // Multi-line display math: $$ ... $$
    const openDollarMath = line.match(OPEN_DOLLAR_MATH_RE);
    if (openDollarMath && !openDollarMath[1].includes("$$")) {
      const startLine = i;
      const exprLines = [];
      if (openDollarMath[1].trim()) {
        exprLines.push(openDollarMath[1]);
      }
      i += 1;
      let closed = false;
      while (i < lines.length) {
        const closeMatch = lines[i].match(CLOSE_DOLLAR_MATH_RE);
        if (closeMatch) {
          if (closeMatch[1].trim()) {
            exprLines.push(closeMatch[1]);
          }
          i += 1;
          closed = true;
          break;
        }
        exprLines.push(lines[i]);
        i += 1;
      }
      const expression = exprLines.join("\n").trim();
      if (expression || closed) {
        if (expression) {
          blocks.push({
            type: "math",
            expression,
            lineIndex: startLine,
          });
        }
        continue;
      }
    }

    // Single-line display math: \[ ... \]
    const singleBracketMath = line.match(SINGLE_LINE_BRACKET_MATH_RE);
    if (singleBracketMath && singleBracketMath[1].trim()) {
      blocks.push({
        type: "math",
        expression: singleBracketMath[1].trim(),
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    // Multi-line display math: \[ ... \]
    const openBracketMath = line.match(OPEN_BRACKET_MATH_RE);
    if (openBracketMath && !openBracketMath[1].includes("\\]")) {
      const startLine = i;
      const exprLines = [];
      if (openBracketMath[1].trim()) {
        exprLines.push(openBracketMath[1]);
      }
      i += 1;
      let closed = false;
      while (i < lines.length) {
        const closeMatch = lines[i].match(CLOSE_BRACKET_MATH_RE);
        if (closeMatch) {
          if (closeMatch[1].trim()) {
            exprLines.push(closeMatch[1]);
          }
          i += 1;
          closed = true;
          break;
        }
        exprLines.push(lines[i]);
        i += 1;
      }
      const expression = exprLines.join("\n").trim();
      if (expression || closed) {
        if (expression) {
          blocks.push({
            type: "math",
            expression,
            lineIndex: startLine,
          });
        }
        continue;
      }
    }

    // Heading
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const cleanedText = headingMatch[2].replace(/\s+#+\s*$/, "").trim();
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: cleanedText,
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

function findUnescapedDelimiterOnLine(input, startIndex, delimiter) {
  let i = startIndex;
  while (i < input.length) {
    const ch = input[i];
    if (ch === "\n") return -1;
    if (input.startsWith(delimiter, i)) {
      return i;
    }
    if (ch === "\\") {
      i += 2;
      continue;
    }
    i += 1;
  }
  return -1;
}

function findClosingInlineDoubleDollar(input, openIndex) {
  let i = openIndex + 2;
  while (i < input.length - 1) {
    const ch = input[i];
    if (ch === "\n") return -1;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "$" && input[i + 1] === "$") {
      return i;
    }
    i += 1;
  }
  return -1;
}

/**
 * Tokenizes inline Markdown (`code`, **bold**, ~~strike~~, *italic*, [label](url)),
 * inline/display LaTeX math ($...$, $$...$$, \(...\), \[...\]), bare LaTeX symbols,
 * and backslash escapes (`\\`, `\*`, `\#`, `\$`, etc.).
 * Unsafe URLs are downgraded to plain text.
 */
export function parseInlineMarkdown(text) {
  const input = String(text ?? "");
  if (!input) return [];

  const tokens = [];
  let textBuf = "";
  const flushText = () => {
    if (textBuf) {
      tokens.push({ type: "text", text: textBuf });
      textBuf = "";
    }
  };
  let pos = 0;

  while (pos < input.length) {
    const ch = input[pos];
    const next = input[pos + 1];

    // 1. Inline code: `...`
    if (ch === "`") {
      const closing = input.indexOf("`", pos + 1);
      const newline = input.indexOf("\n", pos + 1);
      if (closing !== -1 && closing > pos + 1 && (newline === -1 || closing < newline)) {
        flushText();
        tokens.push({ type: "code", text: input.slice(pos + 1, closing) });
        pos = closing + 1;
        continue;
      }
      textBuf += ch;
      pos += 1;
      continue;
    }

    // 2. Inline display math: $$...$$
    if (ch === "$" && next === "$") {
      const closing = findClosingInlineDoubleDollar(input, pos);
      if (closing !== -1) {
        const expr = input.slice(pos + 2, closing).trim();
        if (expr) {
          flushText();
          tokens.push({ type: "math", text: expr, display: true });
          pos = closing + 2;
          continue;
        }
      }
      textBuf += "$$";
      pos += 2;
      continue;
    }

    // 3. Inline math: $...$
    if (ch === "$" && next && next !== "$" && !/\s/.test(next)) {
      const closing = findClosingInlineDollar(input, pos);
      if (closing !== -1 && closing > pos + 1) {
        flushText();
        const expr = input.slice(pos + 1, closing);
        tokens.push({ type: "math", text: expr, display: false });
        pos = closing + 1;
        continue;
      }
      textBuf += ch;
      pos += 1;
      continue;
    }

    // 4. Backslash handling
    if (ch === "\\") {
      // 4a. \[...\]
      if (next === "[") {
        const closing = findUnescapedDelimiterOnLine(input, pos + 2, "\\]");
        if (closing !== -1) {
          const expr = input.slice(pos + 2, closing).trim();
          if (expr) {
            flushText();
            tokens.push({ type: "math", text: expr, display: true });
            pos = closing + 2;
            continue;
          }
        }
      }

      // 4b. \(...\)
      if (next === "(") {
        const closing = findUnescapedDelimiterOnLine(input, pos + 2, "\\)");
        if (closing !== -1) {
          const expr = input.slice(pos + 2, closing).trim();
          if (expr) {
            flushText();
            tokens.push({ type: "math", text: expr, display: false });
            pos = closing + 2;
            continue;
          }
        }
      }

      // 4c. \\ -> literal backslash
      if (next === "\\") {
        textBuf += "\\";
        pos += 2;
        continue;
      }

      // 4d. Escaped Markdown punctuation
      if (next && ESCAPABLE_MARKDOWN_CHARS.has(next)) {
        textBuf += next;
        pos += 2;
        continue;
      }

      // 4e & 4f. Bare \mathbb{A..Z} or bare \command in BARE_LATEX_SYMBOLS
      const prevChar = pos > 0 ? input[pos - 1] : "";
      const hasValidPrev = !prevChar || !BARE_CMD_PREV_INVALID_RE.test(prevChar);
      if (hasValidPrev) {
        const slice = input.slice(pos);
        const mathbbMatch = slice.match(/^\\mathbb\{[A-Z]\}/);
        if (mathbbMatch) {
          flushText();
          tokens.push({ type: "math", text: mathbbMatch[0], display: false });
          pos += mathbbMatch[0].length;
          continue;
        }
        const cmdMatch = slice.match(/^\\([A-Za-z]+)(?![A-Za-z])/);
        if (cmdMatch && BARE_LATEX_SYMBOLS.has(cmdMatch[1])) {
          flushText();
          tokens.push({ type: "math", text: `\\${cmdMatch[1]}`, display: false });
          pos += cmdMatch[0].length;
          continue;
        }
      }

      // 4g. Any other backslash -> literal \
      textBuf += "\\";
      pos += 1;
      continue;
    }

    // 5a. Bold: **...**
    if (ch === "*" && next === "*") {
      const closing = findUnescapedDelimiterOnLine(input, pos + 2, "**");
      if (closing !== -1 && closing > pos + 2) {
        flushText();
        tokens.push({ type: "bold", text: input.slice(pos + 2, closing) });
        pos = closing + 2;
        continue;
      }
      textBuf += "**";
      pos += 2;
      continue;
    }

    // 5b. Strikethrough: ~~...~~
    if (ch === "~" && next === "~") {
      const closing = findUnescapedDelimiterOnLine(input, pos + 2, "~~");
      if (closing !== -1 && closing > pos + 2) {
        flushText();
        tokens.push({ type: "strike", text: input.slice(pos + 2, closing) });
        pos = closing + 2;
        continue;
      }
      textBuf += "~~";
      pos += 2;
      continue;
    }

    // 5c. Italic: *...*
    if (ch === "*" && next !== "*") {
      const closing = findUnescapedDelimiterOnLine(input, pos + 1, "*");
      if (closing !== -1 && closing > pos + 1) {
        flushText();
        tokens.push({ type: "italic", text: input.slice(pos + 1, closing) });
        pos = closing + 1;
        continue;
      }
      textBuf += ch;
      pos += 1;
      continue;
    }

    // 5d. Link: [label](url)
    if (ch === "[") {
      const closeBracket = findUnescapedDelimiterOnLine(input, pos + 1, "]");
      if (closeBracket !== -1 && closeBracket > pos + 1 && input[closeBracket + 1] === "(") {
        const closeParen = findUnescapedDelimiterOnLine(input, closeBracket + 2, ")");
        if (closeParen !== -1 && closeParen > closeBracket + 2) {
          const label = input.slice(pos + 1, closeBracket);
          const rawUrl = input.slice(closeBracket + 2, closeParen);
          if (!/[\s\n]/.test(rawUrl)) {
            flushText();
            const safeHref = sanitizeResourceUrl(rawUrl);
            if (safeHref) {
              tokens.push({ type: "link", text: label, href: safeHref });
            } else {
              tokens.push({ type: "text", text: label });
            }
            pos = closeParen + 1;
            continue;
          }
        }
      }
      textBuf += ch;
      pos += 1;
      continue;
    }

    // Plain character
    textBuf += ch;
    pos += 1;
  }

  flushText();
  return tokens;
}

/**
 * Determines whether `cursorPos` inside `markdown` sits inside an open math
 * delimiter (`$$...$$`, `$...$`, `\[...\]`, or `\(...\)`), ignoring fenced
 * code blocks, inline code spans, and escaped `\$`.
 */
export function isInsideMathContext(markdown, cursorPos) {
  const text = String(markdown ?? "");
  const limit = Math.max(0, Math.min(text.length, Math.round(cursorPos ?? 0)));

  let inFence = false;
  let inCode = false;
  let mathMode = null; // null | "doubleDollar" | "singleDollar" | "bracket" | "paren"

  let i = 0;
  let atLineStart = true;

  while (i < limit) {
    const ch = text[i];
    const next = text[i + 1];

    // Check fenced code block delimiter at start of line
    if (atLineStart && !inCode && mathMode === null) {
      if (text.startsWith("```", i)) {
        let j = i + 3;
        while (j < text.length && text[j] !== "\n") j += 1;
        inFence = !inFence;
        i = j < text.length ? j + 1 : j;
        atLineStart = true;
        continue;
      }
    }

    if (inFence) {
      atLineStart = ch === "\n";
      i += 1;
      continue;
    }

    if (inCode) {
      if (ch === "`") inCode = false;
      atLineStart = ch === "\n";
      i += 1;
      continue;
    }

    if (mathMode === "doubleDollar") {
      if (ch === "\\" && next !== undefined) {
        i += 2;
        atLineStart = false;
        continue;
      }
      if (ch === "$" && next === "$") {
        mathMode = null;
        i += 2;
        atLineStart = false;
        continue;
      }
      atLineStart = ch === "\n";
      i += 1;
      continue;
    }

    if (mathMode === "singleDollar") {
      if (ch === "\\" && next !== undefined) {
        i += 2;
        atLineStart = false;
        continue;
      }
      if (ch === "\n") {
        mathMode = null;
        i += 1;
        atLineStart = true;
        continue;
      }
      if (ch === "$") {
        mathMode = null;
        i += 1;
        atLineStart = false;
        continue;
      }
      i += 1;
      atLineStart = false;
      continue;
    }

    if (mathMode === "bracket") {
      if (ch === "\\" && next === "]") {
        mathMode = null;
        i += 2;
        atLineStart = false;
        continue;
      }
      if (ch === "\\" && next !== undefined) {
        i += 2;
        atLineStart = false;
        continue;
      }
      atLineStart = ch === "\n";
      i += 1;
      continue;
    }

    if (mathMode === "paren") {
      if (ch === "\\" && next === ")") {
        mathMode = null;
        i += 2;
        atLineStart = false;
        continue;
      }
      if (ch === "\n") {
        mathMode = null;
        i += 1;
        atLineStart = true;
        continue;
      }
      if (ch === "\\" && next !== undefined) {
        i += 2;
        atLineStart = false;
        continue;
      }
      i += 1;
      atLineStart = false;
      continue;
    }

    // Not inside fence, code, or math
    if (ch === "\\") {
      if (next === "[") {
        mathMode = "bracket";
        i += 2;
        atLineStart = false;
        continue;
      }
      if (next === "(") {
        mathMode = "paren";
        i += 2;
        atLineStart = false;
        continue;
      }
      // Escaped char (including \\ and \$)
      i += next !== undefined ? 2 : 1;
      atLineStart = false;
      continue;
    }

    if (ch === "`") {
      inCode = true;
      i += 1;
      atLineStart = false;
      continue;
    }

    if (ch === "$" && next === "$") {
      mathMode = "doubleDollar";
      i += 2;
      atLineStart = false;
      continue;
    }

    if (ch === "$") {
      mathMode = "singleDollar";
      i += 1;
      atLineStart = false;
      continue;
    }

    atLineStart = ch === "\n";
    i += 1;
  }

  return mathMode !== null;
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
 * When text is selected:
 *  - `h1`/`h2`/`h3` formats a single-line selection as that heading level (stripping existing `#` prefixes).
 *  - `math` wraps single-line selection in `$...$` or multi-line selection in `$$\n...\n$$`.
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
    const selected = current.slice(start, end);
    const after = current.slice(end);

    if (end > start) {
      if (kind in HEADING_LEVEL_MAP && !selected.includes("\n")) {
        const cleaned = selected.trim().replace(/^#{1,4}\s+/, "");
        const replacement = `${HEADING_LEVEL_MAP[kind]} ${cleaned}`;
        const prefix =
          before.length === 0 || before.endsWith("\n") ? "" : "\n\n";
        const suffix =
          after.length === 0 || after.startsWith("\n") ? "" : "\n\n";
        const nextMarkdown = sanitizeCourseNotesMarkdown(
          `${before}${prefix}${replacement}${suffix}${after}`
        );
        const cursorOffset = Math.min(
          nextMarkdown.length,
          before.length + prefix.length + replacement.length
        );
        return { nextMarkdown, cursorOffset };
      }

      if (kind === "math") {
        const replacement = selected.includes("\n")
          ? `$$\n${selected}\n$$`
          : `$${selected}$`;
        const nextMarkdown = sanitizeCourseNotesMarkdown(`${before}${replacement}${after}`);
        const cursorOffset = Math.min(
          nextMarkdown.length,
          before.length + replacement.length
        );
        return { nextMarkdown, cursorOffset };
      }
    }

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

/**
 * Inserts an inline snippet (such as a math symbol or LaTeX template) at the cursor,
 * optionally wrapping it in `$...$` if the cursor is outside math delimiters.
 */
export function insertMarkdownSnippet(markdown, snippet, selectionStart, selectionEnd, options) {
  const current = sanitizeCourseNotesMarkdown(markdown);
  const rawSnippet = String(snippet ?? "");
  const hasPos = typeof selectionStart === "number" && Number.isFinite(selectionStart);
  const start = hasPos
    ? Math.max(0, Math.min(current.length, Math.round(selectionStart)))
    : current.length;
  const end =
    hasPos && typeof selectionEnd === "number" && Number.isFinite(selectionEnd)
      ? Math.max(start, Math.min(current.length, Math.round(selectionEnd)))
      : start;

  const shouldWrap =
    Boolean(options?.wrapMathIfOutside) && !isInsideMathContext(current, start);
  const insertion = shouldWrap ? `$${rawSnippet}$` : rawSnippet;

  const before = current.slice(0, start);
  const after = current.slice(end);
  const nextMarkdown = sanitizeCourseNotesMarkdown(`${before}${insertion}${after}`);
  const cursorOffset = Math.min(nextMarkdown.length, before.length + insertion.length);
  return { nextMarkdown, cursorOffset };
}
