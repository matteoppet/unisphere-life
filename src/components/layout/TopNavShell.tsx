import React, { useMemo } from "react";
import {
  AlertCircle,
  BookOpen,
  Bug,
  CalendarClock,
  Check,
  Clock,
  Coffee,
  ExternalLink,
  Folder,
  HardDrive,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Users,
  X,
} from "lucide-react";
import { Avatar, Button, Dropdown } from "@heroui/react";
import { UniSphereLogoMark } from "@/components/ui/UniSphereLogo";
import { WorkspacesSidebarSection } from "@/components/layout/WorkspacesSidebarSection";
import type { Course, EffectiveTheme, NavTab, SyncStatus } from "@/types/academic";
import { getActiveCourseSidebarItems } from "@/utils/courseSidebar.js";
import {
  BUY_ME_A_COFFEE_URL,
  GITHUB_ISSUES_URL,
  type FeedbackKind,
} from "@/utils/feedbackLinks.js";
import { cn } from "@/lib/cn";

export interface UndoBannerState {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

interface TopNavShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenSettings?: () => void;
  onOpenLogSession: () => void;
  onOpenCommandPalette: () => void;
  onOpenFeedback: (kind?: FeedbackKind) => void;
  theme: "light" | "dark" | "her";
  resolvedTheme?: EffectiveTheme;
  onToggleTheme: () => void;
  onSignOut: () => void;
  userDisplayName: string;
  userEmail: string;
  studentId?: string;
  degreeName?: string;
  syncStatus: SyncStatus;
  syncError?: string | null;
  onRetrySync?: () => void;
  undoBanner?: UndoBannerState | null;
  counts: {
    courses: number;
    upcomingExams: number;
    joinedGroups: number;
  };
  courses?: Course[];
  selectedCourseId?: string | null;
  onSelectCourse?: (courseId: string) => void;
  onOpenAddCourse?: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  countKey?: "courses" | "upcomingExams" | "joinedGroups";
}[] = [
  { id: "dashboard", label: "Dashboard", shortLabel: "Home", href: "/pages/dashboard.html", icon: LayoutDashboard },
  { id: "courses", label: "Courses", shortLabel: "Courses", href: "/pages/courses.html", icon: BookOpen, countKey: "courses" },
  { id: "study", label: "Study log", shortLabel: "Log", href: "/pages/logs.html", icon: Clock },
  { id: "exams", label: "Exams", shortLabel: "Exams", href: "/pages/assignments.html", icon: CalendarClock, countKey: "upcomingExams" },
  { id: "squad", label: "Squad", shortLabel: "Squad", href: "/pages/squads.html", icon: Users, countKey: "joinedGroups" },
];

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: "Dashboard",
  courses: "Courses",
  study: "Study log",
  exams: "Exams",
  squad: "Squad",
  settings: "Settings",
};

export function TopNavShell({
  activeTab,
  onSelectTab,
  onOpenSettings,
  onOpenLogSession,
  onOpenCommandPalette,
  onOpenFeedback,
  theme,
  resolvedTheme,
  onToggleTheme,
  onSignOut,
  userDisplayName,
  userEmail,
  studentId,
  degreeName,
  syncStatus,
  syncError,
  onRetrySync,
  undoBanner,
  counts,
  courses,
  selectedCourseId,
  onSelectCourse,
  onOpenAddCourse,
  children,
}: TopNavShellProps) {
  const effectiveTheme: EffectiveTheme = resolvedTheme ?? theme;
  const isDarkTheme = effectiveTheme === "dark";
  const selectedCourse = useMemo(
    () =>
      selectedCourseId
        ? (courses ?? []).find((c) => c.id === selectedCourseId) ?? null
        : null,
    [courses, selectedCourseId]
  );
  const selectedCourseColor = useMemo(() => {
    if (!selectedCourse) return null;
    const match = getActiveCourseSidebarItems(courses).find(
      (item) => item.course.id === selectedCourse.id
    );
    return match?.color ?? null;
  }, [courses, selectedCourse]);
  const userInitial = (userDisplayName || userEmail || "U").trim().charAt(0).toUpperCase();
  const syncLabel =
    syncStatus === "synced"
      ? "Synced"
      : syncStatus === "syncing"
        ? "Syncing…"
        : syncStatus === "error"
          ? "Sync error"
          : "Local";
  const syncFullLabel =
    syncStatus === "synced"
      ? "Cloud synced"
      : syncStatus === "syncing"
        ? "Syncing…"
        : syncStatus === "error"
          ? "Sync error"
          : "Local mode";

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, id: NavTab) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onSelectTab(id);
  };

  const renderAccountMenu = (triggerClassName: string, showName = false) => (
    <Dropdown>
      <Dropdown.Trigger aria-label="Account menu" className={triggerClassName}>
        <Avatar size="sm" className="h-7 w-7 shrink-0 border border-[var(--color-rule-strong)]">
          <Avatar.Fallback className="bg-[var(--color-accent-soft)] text-xs font-semibold text-[var(--color-accent)]">
            {userInitial}
          </Avatar.Fallback>
        </Avatar>
        {showName && (
          <div className="min-w-0 flex-1 text-left">
            <div className="truncate text-xs font-semibold text-[var(--color-ink)]">
              {userDisplayName}
            </div>
            <div className="truncate text-[10px] text-[var(--color-muted)]">
              {studentId?.trim()
                ? `Matr. ${studentId.trim()}${degreeName?.trim() ? ` · ${degreeName.trim()}` : ""}`
                : userEmail || syncFullLabel}
            </div>
          </div>
        )}
      </Dropdown.Trigger>
      <Dropdown.Popover placement={showName ? "top start" : "bottom end"}>
        <Dropdown.Menu
          aria-label="Account actions"
          onAction={(key) => {
            if (key === "settings") {
              if (onOpenSettings) onOpenSettings();
              else onSelectTab("settings");
            }
            if (key === "overview") window.location.assign("/?intro=1");
            if (key === "theme") onToggleTheme();
            if (key === "report-bug") onOpenFeedback("bug");
            if (key === "request-feature") onOpenFeedback("feature");
            if (key === "signout") onSignOut();
          }}
          className="min-w-[230px] rounded-[16px] border border-[var(--color-rule)] bg-[var(--color-surface)] p-1.5 text-sm text-[var(--color-ink)] shadow-[var(--shadow-level-3)]"
        >
          <Dropdown.Item
            id="profile"
            textValue="Account"
            isDisabled
            className="rounded-[var(--radius-sm)] px-2.5 py-2 text-xs opacity-100"
          >
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-[var(--color-ink)]">{userDisplayName}</span>
              <span className="truncate text-[11px] text-[var(--color-muted)]">{userEmail}</span>
              <span className="inline-flex items-center gap-1.5 text-[10px] text-[var(--color-muted)]">
                <span
                  className={cn(
                    "inline-block h-1.5 w-1.5 rounded-full",
                    syncStatus === "synced"
                      ? "bg-[var(--color-success)]"
                      : syncStatus === "syncing"
                        ? "bg-[var(--color-warning)]"
                        : syncStatus === "error"
                          ? "bg-[var(--color-danger)]"
                          : "bg-[var(--color-muted)]"
                  )}
                  aria-hidden="true"
                />
                <span>{syncFullLabel}</span>
              </span>
            </div>
          </Dropdown.Item>
          <Dropdown.Item id="settings" textValue="Settings" className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs">
            <span className="flex items-center gap-2">
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Settings</span>
            </span>
          </Dropdown.Item>
          <Dropdown.Item id="overview" textValue="Overview" className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs">
            <span className="flex items-center gap-2">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Overview page</span>
            </span>
          </Dropdown.Item>
          <Dropdown.Item id="theme" textValue="Toggle theme" className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs">
            <span className="flex items-center gap-2">
              {isDarkTheme ? (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isDarkTheme ? "Switch to light theme" : "Switch to dark theme"}
              </span>
            </span>
          </Dropdown.Item>
          <Dropdown.Item id="report-bug" textValue="Report a bug" className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs">
            <span className="flex items-center gap-2">
              <Bug className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Report a bug</span>
            </span>
          </Dropdown.Item>
          <Dropdown.Item id="request-feature" textValue="Request a feature" className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs">
            <span className="flex items-center gap-2">
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Request a feature</span>
            </span>
          </Dropdown.Item>
          <Dropdown.Item
            id="buy-me-a-coffee"
            textValue="Buy me a coffee"
            href={BUY_ME_A_COFFEE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs text-[var(--color-ink-2)] no-underline hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <span className="flex items-center gap-2">
              <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Support UniSphere</span>
            </span>
          </Dropdown.Item>
          <Dropdown.Item id="signout" textValue="Sign out" className="mt-1 rounded-[var(--radius-sm)] border-t border-[var(--color-rule)] px-2.5 py-1.5 pt-2 text-xs text-[var(--color-danger)]">
            <span className="flex items-center gap-2">
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </span>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );

  return (
    <div className="flex min-h-dvh bg-[var(--color-paper)] text-[var(--color-ink)]">
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[var(--z-tooltip)] focus:rounded-[var(--radius-md)] focus:border focus:border-[var(--color-rule-strong)] focus:bg-[var(--color-surface)] focus:px-3 py-1.5 focus:text-xs focus:font-semibold focus:text-[var(--color-ink)]"
      >
        Skip to main content
      </a>

      {/* Desktop Fixed Engineering-Console Sidebar */}
      <aside className="hidden w-[244px] shrink-0 flex-col border-r border-[var(--color-rule)] bg-[var(--color-paper)] md:sticky md:top-0 md:flex md:h-dvh">
        <div className="flex h-14 items-center gap-2.5 border-b border-[var(--color-rule)] px-4">
          <button
            type="button"
            onClick={() => onSelectTab("dashboard")}
            className="flex min-w-0 items-center gap-2.5 rounded-[var(--radius-md)] py-1 pr-2 text-left transition-opacity hover:opacity-85"
            aria-label="UniSphere Life home"
          >
            <UniSphereLogoMark size={26} className="shrink-0" />
            <span className="truncate text-[15px] font-semibold tracking-tight text-[var(--color-ink)]">
              UniSphere Life
            </span>
          </button>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="flex h-9 w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 text-xs text-[var(--color-muted)] transition-colors hover:border-[var(--color-rule-strong)] hover:text-[var(--color-ink-2)]"
            aria-label="Search courses, exams, and school links"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Search…</span>
            </span>
            <kbd className="rounded border border-[var(--color-rule)] bg-[var(--color-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-muted)]">
              ⌘K
            </kbd>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-1">
          <nav aria-label="Primary sections" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const count = item.countKey ? counts[item.countKey] : undefined;
              const isActive =
                activeTab === item.id &&
                !(item.id === "courses" && Boolean(selectedCourse));
              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  onClick={(e) => handleNavClick(e, item.id)}
                  className={cn(
                    "group relative flex h-9 items-center justify-between gap-2.5 rounded-none px-3 text-[13px] font-medium no-underline transition-colors duration-[var(--dur-micro)]",
                    isActive
                      ? "bg-[var(--color-paper-2)] font-[660] text-[var(--color-ink)]"
                      : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-[3px] bg-[var(--color-tab-active)]"
                    />
                  )}
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        isActive
                          ? "text-[var(--color-link)]"
                          : "text-[var(--color-muted)] group-hover:text-[var(--color-ink-2)]"
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof count === "number" && (
                    <span
                      className={cn(
                        "font-mono-tabular rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                        isActive
                          ? "bg-[var(--color-surface)] text-[var(--color-accent)]"
                          : "bg-[var(--color-paper-3)] text-[var(--color-ink-2)]"
                      )}
                    >
                      {count}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>

          {onSelectCourse && (
            <WorkspacesSidebarSection
              courses={courses ?? []}
              selectedCourseId={selectedCourseId ?? null}
              onSelectCourse={onSelectCourse}
              onOpenAddCourse={onOpenAddCourse}
            />
          )}
        </div>

        <div className="mt-auto space-y-2 border-t border-[var(--color-rule)] p-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => (onOpenSettings ? onOpenSettings() : onSelectTab("settings"))}
              aria-current={activeTab === "settings" ? "page" : undefined}
              className={cn(
                "flex h-8 flex-1 items-center gap-2 rounded-[var(--radius-md)] px-2.5 text-xs font-medium transition-colors",
                activeTab === "settings"
                  ? "bg-[var(--color-accent-soft)] text-[var(--color-ink)]"
                  : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
              )}
            >
              <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleTheme()}
              aria-label={
                isDarkTheme ? "Switch to light appearance" : "Switch to dark appearance"
              }
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] transition-colors hover:border-[var(--color-rule-strong)] hover:text-[var(--color-ink)]"
            >
              {isDarkTheme ? (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          <div
            role="status"
            title={syncFullLabel}
            aria-label={syncFullLabel}
            className={cn(
              "flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-[11px] font-medium",
              syncStatus === "error"
                ? "bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                : syncStatus === "syncing"
                  ? "bg-[var(--color-warning-soft)] text-[var(--color-warning)]"
                  : syncStatus === "synced"
                    ? "bg-[var(--color-success-soft)] text-[var(--color-success)]"
                    : "bg-[var(--color-paper-2)] text-[var(--color-muted)]"
            )}
          >
            {syncStatus === "synced" ? (
              <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : syncStatus === "syncing" ? (
              <RefreshCw className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
            ) : syncStatus === "error" ? (
              <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <HardDrive className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{syncFullLabel}</span>
          </div>

          {renderAccountMenu(
            "flex w-full items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-2 transition-colors hover:border-[var(--color-rule-strong)]",
            true
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Engineering-Console Top Header */}
        <header className="sticky top-0 z-[var(--z-sticky-nav)] border-b border-[var(--color-rule)] bg-[var(--color-paper)]">
          <div className="mx-auto flex h-14 max-w-[1320px] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => onSelectTab("dashboard")}
                className="flex items-center gap-2 md:hidden"
                aria-label="UniSphere Life home"
              >
                <UniSphereLogoMark size={24} className="shrink-0" />
              </button>
              {selectedCourse ? (
                <span className="flex min-w-0 items-center gap-2">
                  {selectedCourseColor && (
                    <Folder
                      className="h-4 w-4 shrink-0"
                      strokeWidth={1.6}
                      style={{
                        color: selectedCourseColor,
                        fill: selectedCourseColor,
                      }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate text-sm font-semibold tracking-tight text-[var(--color-ink)]">
                    {selectedCourse.name}
                  </span>
                </span>
              ) : (
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="truncate text-sm font-semibold tracking-tight text-[var(--color-ink)]">
                    {TAB_TITLES[activeTab]}
                  </span>
                  {activeTab === "dashboard" && studentId?.trim() && (
                    <span className="font-mono-tabular hidden shrink-0 items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-ink-2)] sm:inline-flex">
                      MATR. {studentId.trim()}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Search courses, exams, and school links"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] md:hidden"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <span
                role="status"
                title={syncFullLabel}
                aria-label={syncFullLabel}
                className={cn(
                  "hidden items-center gap-1 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2.5 py-1 text-[11px] font-medium sm:inline-flex md:hidden",
                  syncStatus === "error"
                    ? "text-[var(--color-danger)]"
                    : syncStatus === "syncing"
                      ? "text-[var(--color-warning)]"
                      : syncStatus === "synced"
                        ? "text-[var(--color-success)]"
                        : "text-[var(--color-muted)]"
                )}
              >
                {syncLabel}
              </span>

              <Button
                variant="primary"
                size="sm"
                onPress={onOpenLogSession}
                aria-label="Log study session"
                className="h-8 gap-1.5 rounded-[var(--radius-md)] px-3 text-xs font-semibold whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Log session</span>
                <span className="sm:hidden">Log</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                isIconOnly
                onPress={() => onToggleTheme()}
                aria-label={
                  isDarkTheme ? "Switch to light appearance" : "Switch to dark appearance"
                }
                className="h-8 w-8 rounded-[var(--radius-md)] border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] md:hidden"
              >
                {isDarkTheme ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>

              <div className="md:hidden">
                {renderAccountMenu(
                  "inline-flex h-8 items-center rounded-full p-0.5 hover:bg-[var(--color-paper-3)]",
                  false
                )}
              </div>
            </div>
          </div>
        </header>

        <main
          id="workspace-main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-5 pb-24 sm:px-6 md:pb-8"
        >
          {undoBanner && (
            <div
              role="status"
              aria-live="polite"
              className="obsidian-glass mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] px-4 py-2.5 text-xs text-[var(--color-ink)]"
            >
              <span>{undoBanner.message}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={undoBanner.onUndo}
                  className="rounded-[var(--radius-sm)] border border-[var(--color-rule-strong)] bg-[var(--color-paper-2)] px-2.5 py-1 text-xs font-semibold text-[var(--color-accent)] hover:bg-[var(--color-paper-3)]"
                >
                  Undo
                </button>
                <button
                  type="button"
                  onClick={undoBanner.onDismiss}
                  aria-label="Dismiss notification"
                  className="rounded-[var(--radius-sm)] p-1 text-[var(--color-muted)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
          {syncStatus === "error" && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-4 py-2.5 text-xs text-[var(--color-danger)]"
            >
              <span>
                {syncError ||
                  "Could not sync your changes with Firestore. Changes remain saved locally."}
              </span>
              {onRetrySync && (
                <button
                  type="button"
                  onClick={onRetrySync}
                  className="rounded-[var(--radius-sm)] border border-[var(--color-danger)] bg-[var(--color-surface)] px-2.5 py-1 text-xs font-medium text-[var(--color-danger)] hover:opacity-90"
                >
                  Retry sync
                </button>
              )}
            </div>
          )}
          {children}
        </main>

        <footer className="hidden border-t border-[var(--color-rule)] md:block">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3 text-xs text-[var(--color-muted)]">
            <span>UniSphere · Open Source</span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <button
                type="button"
                onClick={() => onOpenFeedback("bug")}
                className="hover:text-[var(--color-ink)]"
              >
                Report a bug
              </button>
              <button
                type="button"
                onClick={() => onOpenFeedback("feature")}
                className="hover:text-[var(--color-ink)]"
              >
                Request a feature
              </button>
              <a
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[var(--color-ink)]"
              >
                GitHub Issues
              </a>
              <a href="/pages/privacy.html" className="hover:text-[var(--color-ink)]">
                Privacy
              </a>
              <a href="/pages/terms.html" className="hover:text-[var(--color-ink)]">
                Terms
              </a>
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile Flat Hairline Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-[var(--z-sticky-nav)] flex h-14 items-center justify-around border-t border-[var(--color-rule)] bg-[var(--color-paper)] px-1 md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <a
              key={item.id}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              onClick={(e) => handleNavClick(e, item.id)}
              className={cn(
                "relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium no-underline transition-colors",
                isActive
                  ? "border-t-2 border-t-[var(--color-tab-active)] text-[var(--color-ink)]"
                  : "border-t-2 border-t-transparent text-[var(--color-muted)] hover:text-[var(--color-ink)]"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.shortLabel}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
