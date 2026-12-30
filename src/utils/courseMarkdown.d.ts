export declare const MAX_COURSE_NOTES_LENGTH: number;

export type MarkdownBlockKind =
  | "h1"
  | "h2"
  | "h3"
  | "section"
  | "checklist"
  | "table"
  | "callout"
  | "math"
  | "code";

export interface MarkdownChecklistItem {
  text: string;
  checked: boolean;
  lineIndex: number;
}

export type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string; lineIndex: number }
  | { type: "code"; language: string; code: string; lineIndex: number }
  | { type: "math"; expression: string; lineIndex: number }
  | { type: "callout"; title: string | null; lines: string[]; lineIndex: number }
  | { type: "checklist"; items: MarkdownChecklistItem[] }
  | { type: "table"; headers: string[]; rows: string[][]; lineIndex: number }
  | { type: "list"; ordered: boolean; items: string[]; lineIndex: number }
  | { type: "divider"; lineIndex: number }
  | { type: "paragraph"; text: string; lineIndex: number };

export interface InlineMarkdownToken {
  type: "text" | "bold" | "italic" | "code" | "strike" | "link" | "math";
  text: string;
  href?: string;
  display?: boolean;
}

export interface MarkdownStats {
  sectionCount: number;
  totalTasks: number;
  completedTasks: number;
  lineCount: number;
  byteCount: number;
}

export interface InsertMarkdownSnippetOptions {
  wrapMathIfOutside?: boolean;
}

export declare const MARKDOWN_BLOCK_TEMPLATES: Readonly<Record<MarkdownBlockKind, string>>;

export declare const BARE_LATEX_SYMBOLS: ReadonlySet<string>;

export declare function sanitizeCourseNotesMarkdown(raw: unknown): string;

export declare function parseCourseMarkdown(markdown: string): MarkdownBlock[];

export declare function parseInlineMarkdown(text: string): InlineMarkdownToken[];

export declare function isInsideMathContext(markdown: string, cursorPos: number): boolean;

export declare function toggleMarkdownChecklistLine(
  markdown: string,
  lineIndex: number
): string;

export declare function getMarkdownStats(markdown: string): MarkdownStats;

export declare function insertMarkdownBlock(
  markdown: string,
  kind: MarkdownBlockKind,
  selectionStart?: number,
  selectionEnd?: number
): { nextMarkdown: string; cursorOffset: number };

export declare function insertMarkdownSnippet(
  markdown: string,
  snippet: string,
  selectionStart?: number,
  selectionEnd?: number,
  options?: InsertMarkdownSnippetOptions
): { nextMarkdown: string; cursorOffset: number };
