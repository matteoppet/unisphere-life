import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Code2,
  ExternalLink,
  Pencil,
  Plus,
  Quote,
  Sigma,
  Table2,
  User,
} from "lucide-react";
import { SegmentedTabs } from "@/components/ui/WorkspaceControls";
import { MarkdownMath } from "@/components/ui/MarkdownMath";
import type {
  Course,
  Exam,
  ResolvedGradingSystem,
  StudySession,
} from "@/types/academic";
import {
  formatDuration,
  formatMediumDate,
  getCourseWeeklyMinutes,
  isValidISODateString,
} from "@/lib/dateUtils";
import { formatCourseTerm } from "../utils/courseMetadata.js";
import {
  getMarkdownStats,
  insertMarkdownBlock,
  insertMarkdownSnippet,
  parseCourseMarkdown,
  parseInlineMarkdown,
  toggleMarkdownChecklistLine,
  type MarkdownBlockKind,
} from "@/utils/courseMarkdown.js";
import { cn } from "@/lib/cn";

export interface CourseWorkspacePageProps {
  course: Course;
  folderColor: string;
  sessions: StudySession[];
  exams: Exam[];
  gradingSystem: ResolvedGradingSystem;
  weekStartsOn?: 0 | 1;
  calendarSynced?: boolean;
  onOpenEditCourse: (course: Course) => void;
  onOpenLogSession: (courseId: string) => void;
  onOpenEditExam: (exam: Exam) => void;
  onOpenAddExam: () => void;
  onUpdateCourseNotes: (courseId: string, notesMarkdown: string) => void;
  onBackToCourses?: () => void;
}

type EditorMode = "preview" | "raw";

const PREVIEW_HEADING_ACTIONS: readonly {
  kind: Extract<MarkdownBlockKind, "h1" | "h2" | "h3">;
  label: string;
  title: string;
}[] = [
  { kind: "h1", label: "H1", title: "Insert Heading 1 (#)" },
  { kind: "h2", label: "H2", title: "Insert Heading 2 (##)" },
  { kind: "h3", label: "H3", title: "Insert Heading 3 (###)" },
];

const PREVIEW_INSERT_ACTIONS: readonly {
  kind: MarkdownBlockKind;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { kind: "checklist", label: "Checklist", icon: CheckSquare },
  { kind: "table", label: "Table", icon: Table2 },
  { kind: "callout", label: "Callout", icon: Quote },
  { kind: "math", label: "Math", icon: Sigma },
  { kind: "code", label: "Code", icon: Code2 },
];

const RAW_SYNTAX_ACTIONS: readonly {
  kind: MarkdownBlockKind;
  label: string;
}[] = [
  { kind: "h1", label: "# H1" },
  { kind: "h2", label: "## H2" },
  { kind: "h3", label: "### H3" },
  { kind: "checklist", label: "- [ ]" },
  { kind: "table", label: "| Table |" },
  { kind: "callout", label: "> Callout" },
  { kind: "math", label: "$$ Math" },
  { kind: "code", label: "`Code`" },
];

interface SymbolPaletteItem {
  label: string;
  snippet: string;
  title: string;
  wrapMathIfOutside?: boolean;
  cursorBack?: number;
}

const MATH_SYMBOL_GROUPS: readonly {
  group: string;
  items: readonly SymbolPaletteItem[];
}[] = [
  {
    group: "Greek",
    items: [
      { label: "α", snippet: "\\alpha", title: "\\alpha" },
      { label: "β", snippet: "\\beta", title: "\\beta" },
      { label: "γ", snippet: "\\gamma", title: "\\gamma" },
      { label: "δ", snippet: "\\delta", title: "\\delta" },
      { label: "θ", snippet: "\\theta", title: "\\theta" },
      { label: "λ", snippet: "\\lambda", title: "\\lambda" },
      { label: "μ", snippet: "\\mu", title: "\\mu" },
      { label: "π", snippet: "\\pi", title: "\\pi" },
      { label: "σ", snippet: "\\sigma", title: "\\sigma" },
      { label: "ω", snippet: "\\omega", title: "\\omega" },
      { label: "Δ", snippet: "\\Delta", title: "\\Delta" },
      { label: "Σ", snippet: "\\Sigma", title: "\\Sigma" },
      { label: "Ω", snippet: "\\Omega", title: "\\Omega" },
    ],
  },
  {
    group: "Operators & Relations",
    items: [
      { label: "±", snippet: "\\pm", title: "\\pm" },
      { label: "×", snippet: "\\times", title: "\\times" },
      { label: "·", snippet: "\\cdot", title: "\\cdot" },
      { label: "÷", snippet: "\\div", title: "\\div" },
      { label: "≤", snippet: "\\le", title: "\\le" },
      { label: "≥", snippet: "\\ge", title: "\\ge" },
      { label: "≠", snippet: "\\neq", title: "\\neq" },
      { label: "≈", snippet: "\\approx", title: "\\approx" },
      { label: "≡", snippet: "\\equiv", title: "\\equiv" },
      { label: "∞", snippet: "\\infty", title: "\\infty" },
      { label: "°", snippet: "^\\circ", title: "^\\circ (degrees)", wrapMathIfOutside: true },
      { label: "\\", snippet: "\\\\", title: "Literal backslash (\\\\)" },
    ],
  },
  {
    group: "Calculus & Algebra",
    items: [
      { label: "a/b", snippet: "\\frac{a}{b}", title: "\\frac{a}{b}", wrapMathIfOutside: true },
      { label: "√x", snippet: "\\sqrt{x}", title: "\\sqrt{x}", wrapMathIfOutside: true },
      { label: "∑", snippet: "\\sum_{i=1}^{n}", title: "\\sum_{i=1}^{n}", wrapMathIfOutside: true },
      { label: "∏", snippet: "\\prod_{i=1}^{n}", title: "\\prod_{i=1}^{n}", wrapMathIfOutside: true },
      { label: "∫", snippet: "\\int_{a}^{b}", title: "\\int_{a}^{b}", wrapMathIfOutside: true },
      { label: "lim", snippet: "\\lim_{x \\to \\infty}", title: "\\lim_{x \\to \\infty}", wrapMathIfOutside: true },
      { label: "∂", snippet: "\\partial", title: "\\partial" },
      { label: "∇", snippet: "\\nabla", title: "\\nabla" },
    ],
  },
  {
    group: "Logic & Sets",
    items: [
      { label: "∈", snippet: "\\in", title: "\\in" },
      { label: "∉", snippet: "\\notin", title: "\\notin" },
      { label: "⊂", snippet: "\\subset", title: "\\subset" },
      { label: "⊆", snippet: "\\subseteq", title: "\\subseteq" },
      { label: "∪", snippet: "\\cup", title: "\\cup" },
      { label: "∩", snippet: "\\cap", title: "\\cap" },
      { label: "∅", snippet: "\\emptyset", title: "\\emptyset" },
      { label: "∀", snippet: "\\forall", title: "\\forall" },
      { label: "∃", snippet: "\\exists", title: "\\exists" },
      { label: "→", snippet: "\\to", title: "\\to" },
      { label: "⇒", snippet: "\\Rightarrow", title: "\\Rightarrow" },
      { label: "⇔", snippet: "\\Leftrightarrow", title: "\\Leftrightarrow" },
      { label: "ℝ", snippet: "\\mathbb{R}", title: "\\mathbb{R}" },
      { label: "ℕ", snippet: "\\mathbb{N}", title: "\\mathbb{N}" },
      { label: "ℤ", snippet: "\\mathbb{Z}", title: "\\mathbb{Z}" },
    ],
  },
  {
    group: "Delimiters",
    items: [
      { label: "$…$", snippet: "$$", title: "Inline math ($…$)", cursorBack: 1 },
      { label: "$$…$$", snippet: "$$\n\n$$", title: "Display math block ($$…$$)", cursorBack: 3 },
      { label: "\\(…\\)", snippet: "\\(\\)", title: "Inline math (\\(…\\))", cursorBack: 2 },
      { label: "\\[…\\]", snippet: "\\[\\]", title: "Display math (\\[…\\])", cursorBack: 2 },
    ],
  },
];

const DAY_LABELS: Readonly<Record<string, string>> = {
  mon: "MON",
  tue: "TUE",
  wed: "WED",
  thu: "THU",
  fri: "FRI",
  sat: "SAT",
  sun: "SUN",
};

function parseMinutesHHMM(value: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(String(value || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

function getSlotMinutes(startTime: string, endTime: string): number {
  const start = parseMinutesHHMM(startTime);
  const end = parseMinutesHHMM(endTime);
  if (start === null || end === null || end <= start) return 0;
  return end - start;
}

function formatClockHHMM(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function resolveExamBadge(exam: Exam): {
  label: string;
  className: string;
} {
  if (exam.completed) {
    return {
      label: "Completed",
      className: "bg-[var(--color-success-soft)] text-[var(--color-success)]",
    };
  }
  if (exam.prepStatus === "ready") {
    return {
      label: "Ready",
      className: "bg-[var(--color-success-soft)] text-[var(--color-success)]",
    };
  }
  if (exam.prepStatus === "reviewing") {
    return {
      label: "Reviewing",
      className: "bg-[var(--color-warning-soft)] text-[var(--color-warning)]",
    };
  }
  return {
    label: "Not started",
    className: "bg-[var(--color-paper-2)] text-[var(--color-muted)]",
  };
}

function resolveFocusBadgeClass(text: string): string | null {
  const normalized = text.trim().toLowerCase();
  if (normalized === "high") {
    return "bg-[var(--color-warning-soft)] text-[var(--color-warning)]";
  }
  if (normalized === "medium") {
    return "bg-[var(--color-paper-2)] text-[var(--color-ink-2)]";
  }
  if (normalized === "low") {
    return "bg-[var(--color-success-soft)] text-[var(--color-success)]";
  }
  return null;
}

function renderInlineNodes(text: string, keyPrefix: string): React.ReactNode {
  const tokens = parseInlineMarkdown(text);
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (tok.type === "bold") {
      return (
        <strong key={key} className="font-[660] text-[var(--color-ink)]">
          {tok.text}
        </strong>
      );
    }
    if (tok.type === "italic") {
      return (
        <em key={key} className="italic">
          {tok.text}
        </em>
      );
    }
    if (tok.type === "strike") {
      return (
        <del key={key} className="text-[var(--color-muted)] line-through">
          {tok.text}
        </del>
      );
    }
    if (tok.type === "code") {
      return (
        <code
          key={key}
          className="rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--color-link)]"
        >
          {tok.text}
        </code>
      );
    }
    if (tok.type === "math") {
      return (
        <MarkdownMath
          key={key}
          expression={tok.text}
          display={Boolean(tok.display)}
        />
      );
    }
    if (tok.type === "link" && tok.href) {
      return (
        <a
          key={key}
          href={tok.href}
          target="_blank"
          rel="noopener noreferrer"
          className="gl-text-link underline decoration-[var(--color-rule-strong)] underline-offset-2"
        >
          {tok.text}
        </a>
      );
    }
    return <React.Fragment key={key}>{tok.text}</React.Fragment>;
  });
}

export function CourseWorkspacePage({
  course,
  folderColor,
  sessions,
  exams,
  gradingSystem,
  weekStartsOn = 1,
  calendarSynced = false,
  onOpenEditCourse,
  onOpenLogSession,
  onOpenEditExam,
  onOpenAddExam,
  onUpdateCourseNotes,
  onBackToCourses,
}: CourseWorkspacePageProps) {
  const [mode, setMode] = useState<EditorMode>("preview");
  const [symbolPaletteOpen, setSymbolPaletteOpen] = useState(false);
  const [draft, setDraft] = useState<string>(() => course.notesMarkdown ?? "");
  const [saveState, setSaveState] = useState<"saved" | "saving">("saved");
  const [lastSavedLabel, setLastSavedLabel] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({
    line: 1,
    col: 1,
  });

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const symbolPaletteRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef<string>(draft);
  const courseIdRef = useRef<string>(course.id);
  const dirtyRef = useRef<boolean>(false);
  const saveTimerRef = useRef<number | null>(null);
  const onUpdateCourseNotesRef = useRef(onUpdateCourseNotes);
  const pendingFocusCursorRef = useRef<number | null>(null);

  draftRef.current = draft;
  onUpdateCourseNotesRef.current = onUpdateCourseNotes;

  const clearSaveTimer = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }, []);

  const commitNotes = useCallback(
    (targetCourseId: string, nextValue: string) => {
      clearSaveTimer();
      dirtyRef.current = false;
      onUpdateCourseNotesRef.current(targetCourseId, nextValue);
      setSaveState("saved");
      setLastSavedLabel(formatClockHHMM());
    },
    [clearSaveTimer]
  );

  const scheduleNotesSave = useCallback(
    (nextValue: string) => {
      clearSaveTimer();
      dirtyRef.current = true;
      setSaveState("saving");
      const targetCourseId = courseIdRef.current;
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        if (dirtyRef.current) {
          dirtyRef.current = false;
          onUpdateCourseNotesRef.current(targetCourseId, nextValue);
          setSaveState("saved");
          setLastSavedLabel(formatClockHHMM());
        }
      }, 600);
    },
    [clearSaveTimer]
  );

  // Flush unsaved edits when switching courses and load the newly selected course's notes
  useEffect(() => {
    if (courseIdRef.current !== course.id) {
      if (dirtyRef.current) {
        clearSaveTimer();
        onUpdateCourseNotesRef.current(courseIdRef.current, draftRef.current);
        dirtyRef.current = false;
      }
      courseIdRef.current = course.id;
      const nextInitial = course.notesMarkdown ?? "";
      setDraft(nextInitial);
      draftRef.current = nextInitial;
      setSaveState("saved");
      setLastSavedLabel(null);
      setCursorPos({ line: 1, col: 1 });
      return;
    }
    if (!dirtyRef.current) {
      const incoming = course.notesMarkdown ?? "";
      if (incoming !== draftRef.current) {
        setDraft(incoming);
        draftRef.current = incoming;
      }
    }
  }, [course.id, course.notesMarkdown, clearSaveTimer]);

  // Flush pending edits on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        onUpdateCourseNotesRef.current(courseIdRef.current, draftRef.current);
      }
    };
  }, []);

  // Restore focus & caret position after inserting a block from Preview mode
  useEffect(() => {
    if (mode === "raw" && pendingFocusCursorRef.current !== null) {
      const pos = pendingFocusCursorRef.current;
      pendingFocusCursorRef.current = null;
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        const safePos = Math.max(0, Math.min(el.value.length, pos));
        el.setSelectionRange(safePos, safePos);
        updateCursorFromTextarea(el);
      });
    }
  }, [mode, draft]);

  const updateCursorFromTextarea = (el: HTMLTextAreaElement) => {
    const pos = el.selectionStart ?? 0;
    const before = el.value.slice(0, pos);
    const lines = before.split("\n");
    setCursorPos({
      line: lines.length,
      col: lines[lines.length - 1].length + 1,
    });
  };

  const handleRawChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value;
    setDraft(nextValue);
    draftRef.current = nextValue;
    updateCursorFromTextarea(e.target);
    scheduleNotesSave(nextValue);
  };

  const handleRawKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      commitNotes(course.id, draftRef.current);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? start;
      const nextValue = `${el.value.slice(0, start)}  ${el.value.slice(end)}`;
      setDraft(nextValue);
      draftRef.current = nextValue;
      scheduleNotesSave(nextValue);
      pendingFocusCursorRef.current = start + 2;
      window.requestAnimationFrame(() => {
        const node = textareaRef.current;
        if (!node) return;
        node.setSelectionRange(start + 2, start + 2);
        updateCursorFromTextarea(node);
      });
    }
  };

  const handleToggleChecklistItem = (lineIndex: number) => {
    const nextValue = toggleMarkdownChecklistLine(draftRef.current, lineIndex);
    setDraft(nextValue);
    draftRef.current = nextValue;
    commitNotes(course.id, nextValue);
  };

  const handleInsertBlock = (kind: MarkdownBlockKind) => {
    const el = mode === "raw" ? textareaRef.current : null;
    const { nextMarkdown, cursorOffset } = insertMarkdownBlock(
      draftRef.current,
      kind,
      el?.selectionStart,
      el?.selectionEnd
    );
    setDraft(nextMarkdown);
    draftRef.current = nextMarkdown;
    commitNotes(course.id, nextMarkdown);
    pendingFocusCursorRef.current = cursorOffset;
    if (mode !== "raw") {
      setMode("raw");
    } else {
      window.requestAnimationFrame(() => {
        const node = textareaRef.current;
        if (!node) return;
        node.focus();
        const safePos = Math.max(0, Math.min(node.value.length, cursorOffset));
        node.setSelectionRange(safePos, safePos);
        updateCursorFromTextarea(node);
      });
    }
  };

  // Close symbol palette on mode switch, Escape, or outside click
  useEffect(() => {
    if (mode !== "raw" && symbolPaletteOpen) {
      setSymbolPaletteOpen(false);
    }
  }, [mode, symbolPaletteOpen]);

  useEffect(() => {
    if (!symbolPaletteOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (
        symbolPaletteRef.current &&
        !symbolPaletteRef.current.contains(event.target as Node)
      ) {
        setSymbolPaletteOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSymbolPaletteOpen(false);
        textareaRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [symbolPaletteOpen]);

  const handleInsertSymbol = (item: SymbolPaletteItem) => {
    const el = textareaRef.current;
    const start = el?.selectionStart;
    const end = el?.selectionEnd;
    const { nextMarkdown, cursorOffset } = insertMarkdownSnippet(
      draftRef.current,
      item.snippet,
      start,
      end,
      item.wrapMathIfOutside ? { wrapMathIfOutside: true } : undefined
    );
    const targetOffset = item.cursorBack
      ? Math.max(0, cursorOffset - item.cursorBack)
      : cursorOffset;
    setDraft(nextMarkdown);
    draftRef.current = nextMarkdown;
    commitNotes(course.id, nextMarkdown);
    setSymbolPaletteOpen(false);
    window.requestAnimationFrame(() => {
      const node = textareaRef.current;
      if (!node) return;
      node.focus();
      const safePos = Math.max(0, Math.min(node.value.length, targetOffset));
      node.setSelectionRange(safePos, safePos);
      updateCursorFromTextarea(node);
    });
  };

  const openRawEditor = () => {
    pendingFocusCursorRef.current = draftRef.current.length;
    setMode("raw");
  };

  const weeklyMins = useMemo(
    () => getCourseWeeklyMinutes(sessions, course.id, undefined, weekStartsOn),
    [sessions, course.id, weekStartsOn]
  );
  const safeWeeklyTarget = Math.max(1, course.weeklyTargetHours || 1);
  const targetPct = Math.min(
    100,
    Math.round((weeklyMins / (safeWeeklyTarget * 60)) * 100)
  );

  const hasPortalUrl =
    Boolean(course.url?.trim()) &&
    !/^https?:\/\/example\.edu(?:\/|$)/i.test(course.url.trim());

  const totalLectureMinutes = useMemo(
    () =>
      course.scheduleSlots.reduce(
        (sum, slot) => sum + getSlotMinutes(slot.startTime, slot.endTime),
        0
      ),
    [course.scheduleSlots]
  );

  const courseExams = useMemo(() => {
    return exams
      .filter((e) => e.courseId === course.id)
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return (a.date || "9999-99-99").localeCompare(b.date || "9999-99-99");
      });
  }, [exams, course.id]);

  const parsedBlocks = useMemo(() => parseCourseMarkdown(draft), [draft]);
  const stats = useMemo(() => getMarkdownStats(draft), [draft]);

  const rawLinesCount = useMemo(() => {
    const actual = draft.length > 0 ? draft.split("\n").length : 1;
    return Math.max(18, actual);
  }, [draft]);

  const courseStatusBadge =
    course.status === "completed"
      ? {
          label: "Completed",
          className: "bg-[var(--color-paper-2)] text-[var(--color-ink-2)]",
        }
      : course.status === "archived"
        ? {
            label: "Archived",
            className: "bg-[var(--color-paper-2)] text-[var(--color-muted)]",
          }
        : {
            label: "Active",
            className: "bg-[var(--color-success-soft)] text-[var(--color-success)]",
          };

  const subtitleText =
    course.termEndDate && isValidISODateString(course.termEndDate)
      ? `${course.instructor || "Faculty"} · ${formatCourseTerm(course.year, course.semester)} · Ends ${formatMediumDate(course.termEndDate)}`
      : `${course.instructor || "Faculty"} · ${course.schedule || "Schedule TBA"}`;

  return (
    <div
      data-course-id={course.id}
      className="space-y-6"
    >
      {onBackToCourses && (
        <button
          type="button"
          onClick={onBackToCourses}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)] md:hidden"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Courses</span>
        </button>
      )}
      {/* Section A — Course Header */}
      <header className="flex flex-col gap-4 border-b border-[var(--color-rule)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {course.code && (
              <span className="font-mono-tabular inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
                {course.code}
              </span>
            )}
            <span className="font-mono-tabular inline-flex items-center rounded-full bg-[var(--color-paper-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-muted)]">
              {formatCourseTerm(course.year, course.semester)}
            </span>
            <span
              className={cn(
                "font-mono-tabular inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                courseStatusBadge.className
              )}
            >
              {courseStatusBadge.label}
            </span>
            <span className="font-mono-tabular inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
              {course.credits} {gradingSystem.creditLabel}
            </span>
          </div>

          <h1 className="font-[var(--font-display)] text-2xl font-[660] tracking-[-0.025em] text-[var(--color-ink)] sm:text-[28px]">
            {course.name}
          </h1>

          <p className="text-xs text-[var(--color-muted)]">{subtitleText}</p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {hasPortalUrl && (
            <a
              href={course.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-surface)] px-3 text-xs font-[660] text-[var(--color-ink)] no-underline transition-colors hover:bg-[var(--color-paper-2)]"
            >
              <span>Course portal</span>
              <ExternalLink className="h-3.5 w-3.5 text-[var(--color-ink-2)]" aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            onClick={() => onOpenEditCourse(course)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-surface)] px-3 text-xs font-[660] text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-2)]"
          >
            <span>Edit course</span>
            <Pencil className="h-3.5 w-3.5 text-[var(--color-ink-2)]" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Section B — 3-Column Metadata & Related Exams Grid */}
      <section
        aria-label="Course overview"
        className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      >
        {/* Card 1: Professor & Goal */}
        <div className="gh-panel flex flex-col justify-between gap-3 p-4">
          <div className="space-y-3">
            <div className="gl-eyebrow-sm text-[var(--color-muted)]">
              Professor &amp; Goal
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)]">
                <User className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-[15px] font-[660] tracking-[-0.01em] text-[var(--color-ink)]">
                  {course.instructor || "Faculty"}
                </div>
                <div className="truncate text-xs text-[var(--color-muted)]">
                  {course.credits} {gradingSystem.creditLabel} · {safeWeeklyTarget}h weekly target
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-[var(--color-rule)] pt-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--color-muted)]">This week</span>
              <span className="font-mono-tabular font-medium text-[var(--color-ink)]">
                {formatDuration(weeklyMins)} / {formatDuration(Math.round(safeWeeklyTarget * 60))}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={`${course.name} weekly study progress`}
              aria-valuenow={targetPct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-paper-3)]"
            >
              <div
                className="h-full rounded-full transition-all duration-[var(--dur-short)]"
                style={{ width: `${targetPct}%`, backgroundColor: folderColor }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
              <span>{targetPct}% of weekly study target completed</span>
              {weeklyMins === 0 && (
                <button
                  type="button"
                  onClick={() => onOpenLogSession(course.id)}
                  className="shrink-0 font-medium text-[var(--color-link)] hover:underline"
                >
                  Log study
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Card 2: Lecture Hours */}
        <div className="gh-panel flex flex-col justify-between gap-3 p-4">
          <div className="space-y-2.5">
            <div className="gl-eyebrow-sm text-[var(--color-muted)]">
              Lecture Hours
            </div>

            {course.scheduleSlots.length > 0 ? (
              <ul className="space-y-1.5">
                {course.scheduleSlots.map((slot, idx) => {
                  const mins = getSlotMinutes(slot.startTime, slot.endTime);
                  return (
                    <li
                      key={`${slot.day}-${slot.startTime}-${idx}`}
                      className="flex items-center justify-between gap-3 py-1"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="font-mono-tabular inline-flex w-10 shrink-0 items-center justify-center rounded-[4px] bg-[var(--color-paper-2)] py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
                          {DAY_LABELS[slot.day] ?? slot.day.toUpperCase()}
                        </span>
                        <span className="font-mono-tabular truncate text-[12px] font-medium text-[var(--color-ink)]">
                          {slot.startTime} – {slot.endTime}
                        </span>
                      </span>
                      {mins > 0 && (
                        <span className="font-mono-tabular shrink-0 text-xs text-[var(--color-muted)]">
                          {formatDuration(mins)}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : course.schedule && course.schedule !== "Schedule TBA" ? (
              <p className="text-sm text-[var(--color-ink-2)]">{course.schedule}</p>
            ) : (
              <div className="flex items-center justify-between gap-2 py-2 text-xs text-[var(--color-muted)]">
                <span>No lecture hours scheduled</span>
                <button
                  type="button"
                  onClick={() => onOpenEditCourse(course)}
                  className="shrink-0 font-medium text-[var(--color-link)] hover:underline"
                >
                  Add hours
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 border-t border-[var(--color-rule)] pt-2.5 text-xs">
            {totalLectureMinutes > 0 ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-link)]" aria-hidden="true" />
                <span className="text-[var(--color-link)]">
                  {formatDuration(totalLectureMinutes)} / week
                  {course.syncToCalendar !== false && calendarSynced
                    ? " · Synced to Calendar"
                    : ""}
                </span>
              </>
            ) : (
              <span className="text-[var(--color-muted)]">
                Add schedule slots in Edit course
              </span>
            )}
          </div>
        </div>

        {/* Card 3: Related Exams */}
        <div className="gh-panel flex flex-col justify-between gap-3 p-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="gl-eyebrow-sm text-[var(--color-muted)]">
                Related Exams
              </div>
              <span className="font-mono-tabular inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ink-2)]">
                {courseExams.length}
              </span>
            </div>

            {courseExams.length === 0 ? (
              <div className="space-y-2 py-2 text-xs text-[var(--color-muted)]">
                <p>No exams linked to this course yet.</p>
                <button
                  type="button"
                  onClick={onOpenAddExam}
                  className="inline-flex items-center gap-1 font-medium text-[var(--color-link)] hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add exam</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-rule)]">
                {courseExams.slice(0, 4).map((exam) => {
                  const badge = resolveExamBadge(exam);
                  const dateLabel =
                    exam.date && isValidISODateString(exam.date)
                      ? formatMediumDate(exam.date)
                      : "Date TBA";
                  return (
                    <button
                      key={exam.id}
                      type="button"
                      onClick={() => onOpenEditExam(exam)}
                      className="block w-full py-2 text-left transition-colors first:pt-1 last:pb-0 hover:bg-[var(--color-paper-2)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-medium text-[var(--color-ink)]">
                          {exam.title}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="font-mono-tabular truncate text-[11px] text-[var(--color-muted)]">
                          {dateLabel}
                          {exam.time ? ` · ${exam.time}` : ""}
                        </span>
                        <span
                          className={cn(
                            "font-mono-tabular inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
                            badge.className
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
                {courseExams.length > 4 && (
                  <p className="pt-2 text-xs text-[var(--color-muted)]">
                    +{courseExams.length - 4} more linked exam
                    {courseExams.length - 4 === 1 ? "" : "s"} in Exams
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section C — Notion-Style Markdown Workspace */}
      <section aria-label="Course notes" className="gh-panel overflow-hidden">
        {/* Toolbar Header */}
        <div className="gh-panel-header flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <SegmentedTabs<EditorMode>
              aria-label="Markdown view mode"
              value={mode}
              onValueChange={setMode}
              options={[
                { value: "preview", label: "Preview" },
                { value: "raw", label: "Raw" },
              ]}
            />

            <span
              aria-hidden="true"
              className="hidden h-5 w-px bg-[var(--color-rule)] sm:block"
            />

            <div className="flex flex-wrap items-center gap-1">
              {mode === "preview" ? (
                <>
                  <div
                    role="group"
                    aria-label="Insert heading"
                    className="inline-flex items-center overflow-hidden rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-surface)] divide-x divide-[var(--color-rule)]"
                  >
                    {PREVIEW_HEADING_ACTIONS.map(({ kind, label, title }) => (
                      <button
                        key={kind}
                        type="button"
                        title={title}
                        onClick={() => handleInsertBlock(kind)}
                        className="font-mono-tabular inline-flex h-7 items-center px-2 text-[11px] font-medium text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {PREVIEW_INSERT_ACTIONS.map(({ kind, label, icon: Icon }) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => handleInsertBlock(kind)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-surface)] px-2.5 text-xs font-medium text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-strong)] hover:text-[var(--color-ink)]"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {RAW_SYNTAX_ACTIONS.map(({ kind, label }) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => handleInsertBlock(kind)}
                      className="font-mono-tabular inline-flex h-7 items-center rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-surface)] px-2 text-[11px] font-medium text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-strong)] hover:text-[var(--color-ink)]"
                    >
                      {label}
                    </button>
                  ))}
                  <div ref={symbolPaletteRef} className="relative">
                    <button
                      type="button"
                      aria-expanded={symbolPaletteOpen}
                      aria-haspopup="menu"
                      onClick={() => setSymbolPaletteOpen((prev) => !prev)}
                      className={cn(
                        "font-mono-tabular inline-flex h-7 items-center gap-1 rounded-[4px] border px-2 text-[11px] font-medium transition-colors",
                        symbolPaletteOpen
                          ? "border-[var(--color-rule-strong)] bg-[var(--color-paper-2)] text-[var(--color-ink)]"
                          : "border-[var(--color-rule)] bg-[var(--color-surface)] text-[var(--color-ink-2)] hover:border-[var(--color-rule-strong)] hover:text-[var(--color-ink)]"
                      )}
                    >
                      <Sigma className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Symbols</span>
                    </button>
                    {symbolPaletteOpen && (
                      <div
                        role="menu"
                        aria-label="Math symbols"
                        className="absolute left-0 top-[calc(100%+6px)] z-30 w-[300px] max-w-[calc(100vw-2rem)] space-y-2.5 rounded-[4px] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] p-3 shadow-lg sm:w-[360px]"
                      >
                        {MATH_SYMBOL_GROUPS.map(({ group, items }) => (
                          <div key={group} className="space-y-1">
                            <div className="font-mono-tabular text-[10px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
                              {group}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {items.map((item) => (
                                <button
                                  key={`${group}-${item.label}`}
                                  type="button"
                                  role="menuitem"
                                  title={item.title}
                                  onClick={() => handleInsertSymbol(item)}
                                  className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 font-mono text-[12px] text-[var(--color-ink)] transition-colors hover:border-[var(--color-rule-strong)] hover:bg-[var(--color-surface)]"
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
              {mode === "preview"
                ? `${stats.sectionCount} ${stats.sectionCount === 1 ? "section" : "sections"} · ${stats.totalTasks} ${stats.totalTasks === 1 ? "task" : "tasks"}`
                : `${stats.lineCount} ${stats.lineCount === 1 ? "line" : "lines"} · ${stats.byteCount.toLocaleString()} bytes`}
            </span>
            <span
              role="status"
              aria-live="polite"
              className={cn(
                "font-mono-tabular inline-flex items-center gap-1.5 text-[11px] font-medium",
                saveState === "saving"
                  ? "text-[var(--color-warning)]"
                  : "text-[var(--color-success)]"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  saveState === "saving"
                    ? "bg-[var(--color-warning)]"
                    : "bg-[var(--color-success)]"
                )}
              />
              <span>
                {saveState === "saving"
                  ? "Saving…"
                  : lastSavedLabel
                    ? `Saved ${lastSavedLabel}`
                    : "Saved"}
              </span>
            </span>
          </div>
        </div>

        {/* Preview Mode Canvas */}
        {mode === "preview" ? (
          <div className="bg-[var(--color-surface)] p-6 sm:p-8">
            {draft.trim().length === 0 ? (
              <div className="flex flex-col items-start gap-4 py-8">
                <div className="space-y-1">
                  <h2 className="text-base font-[660] text-[var(--color-ink)]">
                    Start your {course.name} workspace
                  </h2>
                  <p className="max-w-xl text-sm leading-relaxed text-[var(--color-muted)]">
                    Write notes with multi-level headings (H1, H2, H3),
                    interactive checklists, tables, callouts, and LaTeX math
                    using Markdown.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openRawEditor}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[var(--color-accent)] px-3 text-xs font-[660] text-[var(--color-accent-ink)] transition-opacity hover:opacity-90"
                  >
                    <span>Start writing</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertBlock("h1")}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Heading</span>
                  </button>
                  {PREVIEW_INSERT_ACTIONS.filter((a) => a.kind !== "code").map(
                    ({ kind, label, icon: Icon }) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => handleInsertBlock(kind)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[4px] border border-[var(--color-rule)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    )
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {parsedBlocks.map((block, idx) => {
                  const nextBlock = parsedBlocks[idx + 1];

                  if (block.type === "heading") {
                    const HeadingTag =
                      block.level === 1
                        ? "h2"
                        : block.level === 2
                          ? "h3"
                          : block.level === 3
                            ? "h4"
                            : "h5";
                    const headingClass =
                      block.level === 1
                        ? "text-2xl font-[660] tracking-[-0.025em] text-[var(--color-ink)]"
                        : block.level === 2
                          ? "pt-1 text-[19px] font-[660] tracking-[-0.02em] text-[var(--color-ink)]"
                          : block.level === 3
                            ? "text-[15px] font-[660] tracking-[-0.01em] text-[var(--color-ink)]"
                            : "text-sm font-[660] tracking-[-0.005em] text-[var(--color-ink-2)]";

                    const checklistSummary =
                      nextBlock?.type === "checklist"
                        ? {
                            done: nextBlock.items.filter((it) => it.checked).length,
                            total: nextBlock.items.length,
                          }
                        : null;

                    return (
                      <div
                        key={`h-${block.lineIndex}-${idx}`}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2",
                          block.level === 1 && "border-b border-[var(--color-rule)] pb-2"
                        )}
                      >
                        <HeadingTag
                          data-heading-level={block.level}
                          className={cn("min-w-0", headingClass)}
                        >
                          {renderInlineNodes(block.text, `h-${idx}`)}
                        </HeadingTag>
                        {checklistSummary && (
                          <span className="font-mono-tabular inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-muted)]">
                            {checklistSummary.done} / {checklistSummary.total} done
                          </span>
                        )}
                      </div>
                    );
                  }

                  if (block.type === "math") {
                    return (
                      <div
                        key={`math-${block.lineIndex}-${idx}`}
                        className="overflow-x-auto border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-3 text-[var(--color-ink)]"
                      >
                        <MarkdownMath expression={block.expression} display />
                      </div>
                    );
                  }

                  if (block.type === "paragraph") {
                    return (
                      <p
                        key={`p-${block.lineIndex}-${idx}`}
                        className="max-w-4xl text-sm leading-relaxed text-[var(--color-ink-2)]"
                      >
                        {renderInlineNodes(block.text, `p-${idx}`)}
                      </p>
                    );
                  }

                  if (block.type === "callout") {
                    return (
                      <div
                        key={`co-${block.lineIndex}-${idx}`}
                        className="space-y-1 border border-[var(--color-rule)] border-l-[3px] border-l-[var(--color-tab-active)] bg-[var(--color-paper-2)] px-4 py-3"
                      >
                        {block.title && (
                          <div className="text-xs font-[660] text-[var(--color-ink)]">
                            {renderInlineNodes(block.title, `co-title-${idx}`)}
                          </div>
                        )}
                        {block.lines.map((line, lIdx) => (
                          <p
                            key={`col-${lIdx}`}
                            className="text-sm leading-relaxed text-[var(--color-ink-2)]"
                          >
                            {renderInlineNodes(line, `co-${idx}-${lIdx}`)}
                          </p>
                        ))}
                      </div>
                    );
                  }

                  if (block.type === "checklist") {
                    return (
                      <ul
                        key={`cl-${idx}`}
                        className="space-y-1.5"
                      >
                        {block.items.map((item) => (
                          <li key={`cli-${item.lineIndex}`}>
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={item.checked}
                              onClick={() => handleToggleChecklistItem(item.lineIndex)}
                              className="group flex w-full items-start gap-2.5 rounded-[4px] py-1 text-left transition-colors hover:bg-[var(--color-paper-2)]"
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                                  item.checked
                                    ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                                    : "border-[var(--color-rule-strong)] bg-[var(--color-surface)] group-hover:border-[var(--color-ink)]"
                                )}
                              >
                                {item.checked && (
                                  <Check className="h-3 w-3 stroke-[2.8]" aria-hidden="true" />
                                )}
                              </span>
                              <span
                                className={cn(
                                  "text-sm leading-[22px]",
                                  item.checked
                                    ? "text-[var(--color-muted)] line-through"
                                    : "text-[var(--color-ink)]"
                                )}
                              >
                                {renderInlineNodes(item.text, `cl-${idx}-${item.lineIndex}`)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    );
                  }

                  if (block.type === "table") {
                    return (
                      <div
                        key={`tbl-${block.lineIndex}-${idx}`}
                        className="overflow-x-auto border border-[var(--color-rule)]"
                      >
                        <table className="w-full border-collapse text-left">
                          <thead>
                            <tr className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)]">
                              {block.headers.map((header, hIdx) => (
                                <th
                                  key={`th-${hIdx}`}
                                  className="px-3.5 py-2.5 text-xs font-[660] text-[var(--color-ink-2)]"
                                >
                                  {renderInlineNodes(header, `th-${idx}-${hIdx}`)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--color-rule)]">
                            {block.rows.map((row, rIdx) => (
                              <tr
                                key={`tr-${rIdx}`}
                                className="bg-[var(--color-surface)]"
                              >
                                {row.map((cell, cIdx) => {
                                  const focusClass = resolveFocusBadgeClass(cell);
                                  return (
                                    <td
                                      key={`td-${rIdx}-${cIdx}`}
                                      className={cn(
                                        "px-3.5 py-2.5 align-top text-xs",
                                        cIdx === 0
                                          ? "font-medium text-[var(--color-ink)]"
                                          : "text-[var(--color-ink-2)]"
                                      )}
                                    >
                                      {focusClass ? (
                                        <span
                                          className={cn(
                                            "font-mono-tabular inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
                                            focusClass
                                          )}
                                        >
                                          {cell.trim()}
                                        </span>
                                      ) : (
                                        renderInlineNodes(cell, `td-${idx}-${rIdx}-${cIdx}`)
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }

                  if (block.type === "code") {
                    return (
                      <div
                        key={`code-${block.lineIndex}-${idx}`}
                        className="overflow-x-auto border border-[var(--color-rule)] bg-[var(--color-paper-2)]"
                      >
                        {block.language && (
                          <div className="border-b border-[var(--color-rule)] px-3.5 py-1.5 font-mono text-[11px] text-[var(--color-muted)]">
                            {block.language}
                          </div>
                        )}
                        <pre className="p-3.5 font-mono text-[13px] leading-relaxed text-[var(--color-ink)]">
                          <code>{block.code}</code>
                        </pre>
                      </div>
                    );
                  }

                  if (block.type === "list") {
                    const ListTag = block.ordered ? "ol" : "ul";
                    return (
                      <ListTag
                        key={`list-${block.lineIndex}-${idx}`}
                        className={cn(
                          "space-y-1 pl-5 text-sm leading-relaxed text-[var(--color-ink-2)]",
                          block.ordered ? "list-decimal" : "list-disc"
                        )}
                      >
                        {block.items.map((item, iIdx) => (
                          <li key={`li-${iIdx}`}>
                            {renderInlineNodes(item, `li-${idx}-${iIdx}`)}
                          </li>
                        ))}
                      </ListTag>
                    );
                  }

                  return (
                    <hr
                      key={`hr-${block.lineIndex}-${idx}`}
                      className="border-[var(--color-rule)]"
                    />
                  );
                })}

                <button
                  type="button"
                  onClick={openRawEditor}
                  className="inline-flex items-center gap-2 pt-2 text-xs text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Switch to Raw or click here to add headings, checklists,
                    tables, math, or code blocks…
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Raw Markdown Editor */
          <div>
            <div className="flex min-h-[440px] bg-[var(--color-surface)]">
              <div
                aria-hidden="true"
                className="font-mono-tabular w-12 shrink-0 select-none border-r border-[var(--color-rule)] bg-[var(--color-paper-2)] py-4 pr-3 text-right text-[13px] leading-[23px] text-[var(--color-muted)]"
              >
                {Array.from({ length: rawLinesCount }, (_, idx) => (
                  <div key={idx}>{String(idx + 1).padStart(2, "0")}</div>
                ))}
              </div>
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={handleRawChange}
                onKeyDown={handleRawKeyDown}
                onClick={(e) => updateCursorFromTextarea(e.currentTarget)}
                onKeyUp={(e) => updateCursorFromTextarea(e.currentTarget)}
                onSelect={(e) => updateCursorFromTextarea(e.currentTarget)}
                aria-label={`${course.name} markdown notes`}
                placeholder={`# ${course.name}\n\n## Key Formulas\nUse inline math like $E = mc^2$, bare symbols like \\alpha or \\le, or display blocks:\n\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$\n\nUse \\\\ for a literal backslash.`}
                spellCheck={false}
                className="min-h-[440px] w-full flex-1 resize-y bg-[var(--color-surface)] p-4 font-mono text-[13px] leading-[23px] text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:outline-none"
              />
            </div>

            <div className="font-mono-tabular flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-2 text-[11px] text-[var(--color-muted)]">
              <span>Markdown (GFM) · LaTeX Math · UTF-8</span>
              <span>
                Ln {cursorPos.line}, Col {cursorPos.col} · Autosave on
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
