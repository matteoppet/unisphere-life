import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Bug,
  CalendarClock,
  Clock,
  Coffee,
  ExternalLink,
  LayoutDashboard,
  Lightbulb,
  Search,
  Settings,
  Users,
} from "lucide-react";
import { Modal } from "@heroui/react";
import type {
  AcademicData,
  NavTab,
  SettingsSection,
  StudyViewMode,
} from "@/types/academic";
import { BUY_ME_A_COFFEE_URL, type FeedbackKind } from "@/utils/feedbackLinks.js";
import { formatShortDate } from "@/lib/dateUtils";

interface CommandPaletteProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  data: AcademicData;
  onNavigate: (tab: NavTab, studyView?: StudyViewMode) => void;
  onNavigateToSettings?: (section?: SettingsSection) => void;
  onOpenFeedback?: (kind?: FeedbackKind) => void;
}

interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  meta: string;
  icon: "dashboard" | "course" | "study" | "exam" | "squad" | "settings" | "link" | "bug" | "feature" | "coffee";
  action: () => void;
}

export function CommandPalette({
  isOpen,
  onOpenChange,
  data,
  onNavigate,
  onNavigateToSettings,
  onOpenFeedback,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!isOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [isOpen]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const navEntries: PaletteEntry[] = [
      {
        id: "nav-dashboard",
        group: "Views",
        label: "Dashboard",
        meta: "Home overview",
        icon: "dashboard",
        action: () => onNavigate("dashboard"),
      },
      {
        id: "nav-courses",
        group: "Views",
        label: "Courses",
        meta: `${data.courses.length} total`,
        icon: "course",
        action: () => onNavigate("courses"),
      },
      {
        id: "nav-study-day",
        group: "Views",
        label: "Study log: Day view",
        meta: "Hourly timeline",
        icon: "study",
        action: () => onNavigate("study", "day"),
      },
      {
        id: "nav-study-week",
        group: "Views",
        label: "Study log: Week view",
        meta: "7-day chart",
        icon: "study",
        action: () => onNavigate("study", "week"),
      },
      {
        id: "nav-study-month",
        group: "Views",
        label: "Study log: Month view",
        meta: "Calendar grid",
        icon: "study",
        action: () => onNavigate("study", "month"),
      },
      {
        id: "nav-study-year",
        group: "Views",
        label: "Study log: Year view",
        meta: "52-week contribution graph",
        icon: "study",
        action: () => onNavigate("study", "year"),
      },
      {
        id: "nav-exams",
        group: "Views",
        label: "Exams",
        meta: "Upcoming schedule",
        icon: "exam",
        action: () => onNavigate("exams"),
      },
      {
        id: "nav-squad",
        group: "Views",
        label: "Squad",
        meta: "Study groups and friends",
        icon: "squad",
        action: () => onNavigate("squad"),
      },
    ];

    const courseEntries: PaletteEntry[] = data.courses.map((c) => ({
      id: `course-${c.id}`,
      group: "Courses",
      label: `${c.code} ${c.name}`,
      meta: c.instructor,
      icon: "course",
      action: () => onNavigate("courses"),
    }));

    const examEntries: PaletteEntry[] = data.exams
      .filter((e) => !e.completed)
      .map((e) => ({
        id: `exam-${e.id}`,
        group: "Upcoming exams",
        label: e.title,
        meta: `${formatShortDate(e.date)} at ${e.time}`,
        icon: "exam",
        action: () => onNavigate("exams"),
      }));

    const linkEntries: PaletteEntry[] = data.schoolLinks.map((l) => ({
      id: `link-${l.id}`,
      group: "School websites",
      label: l.label,
      meta: l.category,
      icon: "link",
      action: () => window.open(l.url, "_blank", "noopener,noreferrer"),
    }));

    const goToSettings = (section: SettingsSection) => {
      if (onNavigateToSettings) onNavigateToSettings(section);
      else onNavigate("settings");
    };

    const settingsEntries: PaletteEntry[] = [
      {
        id: "settings-home",
        group: "Settings",
        label: "Settings",
        meta: "Workspace preferences",
        icon: "settings",
        action: () => goToSettings("general"),
      },
      {
        id: "settings-general",
        group: "Settings",
        label: "Settings: General",
        meta: "Profile, grading & defaults",
        icon: "settings",
        action: () => goToSettings("general"),
      },
      {
        id: "settings-appearance",
        group: "Settings",
        label: "Settings: Appearance",
        meta: "Theme & reduced motion",
        icon: "settings",
        action: () => goToSettings("appearance"),
      },
      {
        id: "settings-study",
        group: "Settings",
        label: "Settings: Study & Goals",
        meta: "Weekly goals & session defaults",
        icon: "settings",
        action: () => goToSettings("study"),
      },
      {
        id: "settings-account",
        group: "Settings",
        label: "Settings: Account & Security",
        meta: "Identity, password & account",
        icon: "settings",
        action: () => goToSettings("account"),
      },
      {
        id: "settings-privacy",
        group: "Settings",
        label: "Settings: Data & Privacy",
        meta: "Live status, export & backup",
        icon: "settings",
        action: () => goToSettings("privacy"),
      },
    ];

    const supportEntries: PaletteEntry[] = [
      ...(onOpenFeedback
        ? [
            {
              id: "support-bug",
              group: "Support",
              label: "Report a bug",
              meta: "GitHub Issues or email",
              icon: "bug" as const,
              action: () => onOpenFeedback("bug"),
            },
            {
              id: "support-feature",
              group: "Support",
              label: "Request a feature",
              meta: "GitHub Issues or email",
              icon: "feature" as const,
              action: () => onOpenFeedback("feature"),
            },
          ]
        : []),
      {
        id: "support-coffee",
        group: "Support",
        label: "Buy me a coffee",
        meta: "buymeacoffee.com/matteopet",
        icon: "coffee",
        action: () => window.open(BUY_ME_A_COFFEE_URL, "_blank", "noopener,noreferrer"),
      },
    ];

    return [
      ...navEntries,
      ...settingsEntries,
      ...courseEntries,
      ...examEntries,
      ...linkEntries,
      ...supportEntries,
    ];
  }, [data.courses, data.exams, data.schoolLinks, onNavigate, onNavigateToSettings, onOpenFeedback]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 14);
    return entries
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.meta.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [entries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= filtered.length) {
      setActiveIndex(Math.max(0, filtered.length - 1));
    }
  }, [activeIndex, filtered.length]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-index="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const runItem = (item: PaletteEntry | undefined) => {
    if (!item) return;
    item.action();
    onOpenChange(false);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(filtered.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      runItem(filtered[activeIndex]);
    }
  };

  const renderIcon = (kind: PaletteEntry["icon"]) => {
    if (kind === "dashboard") return <LayoutDashboard className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "course") return <BookOpen className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "study") return <Clock className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "exam") return <CalendarClock className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "squad") return <Users className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "settings") return <Settings className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "bug") return <Bug className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "feature") return <Lightbulb className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    if (kind === "coffee") return <Coffee className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
    return <ExternalLink className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />;
  };

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
      <Modal.Container size="md" placement="top">
        <Modal.Dialog className="mt-16 overflow-hidden rounded-[16px] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0 shadow-[var(--shadow-level-3)]">
          <div className="flex items-center gap-2.5 border-b border-[var(--color-rule)] px-4 py-3 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--color-focus)]">
            <Search className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <input
              type="text"
              autoFocus
              role="combobox"
              aria-expanded={true}
              aria-controls="command-palette-list"
              aria-activedescendant={
                filtered[activeIndex] ? `palette-opt-${filtered[activeIndex].id}` : undefined
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Jump to a view, setting, course, exam, or school link…"
              aria-label="Command palette search"
              // unslop-anything-ignore focus-removed -- parent wrapper renders focus-within:ring-2
              className="w-full bg-transparent text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] outline-none"
            />
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="font-mono-tabular rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-1.5 py-0.5 text-[11px] text-[var(--color-muted)]"
            >
              Esc
            </button>
          </div>
          <div
            ref={listRef}
            id="command-palette-list"
            role="listbox"
            aria-label="Command results"
            className="max-h-[360px] divide-y divide-[var(--color-rule)] overflow-y-auto"
          >
            {filtered.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-[var(--color-muted)]">
                No matching views, courses, exams, or links.
              </div>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    id={`palette-opt-${item.id}`}
                    data-palette-index={idx}
                    role="option"
                    aria-selected={isSelected}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runItem(item)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      isSelected
                        ? "bg-[var(--color-accent-soft)]"
                        : "hover:bg-[var(--color-paper-2)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {renderIcon(item.icon)}
                      <span className="truncate text-sm font-medium text-[var(--color-ink)]">
                        {item.label}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-[var(--color-muted)]">
                      {item.meta}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <div className="flex items-center justify-between border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-4 py-2 text-[11px] text-[var(--color-muted)]">
            <span className="inline-flex items-center gap-2">
              <span>↑↓ Navigate</span>
              <span>↵ Open</span>
            </span>
            <span>⌘K Toggle</span>
          </div>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
