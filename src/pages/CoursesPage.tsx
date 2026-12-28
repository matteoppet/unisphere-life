import { useEffect, useMemo, useState } from "react";
import { BookOpen, ExternalLink, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button, ProgressBar } from "@heroui/react";
import { PageHeader } from "@/components/21st/page-header";
import { SpotlightCard } from "@/components/21st/spotlight-card";
import { SegmentedTabs } from "@/components/ui/WorkspaceControls";
import type { Course, CourseStatus, StudySession } from "@/types/academic";
import { resolveAccentColorByHue } from "@/lib/cardPalette";
import {
  formatDuration,
  formatMediumDate,
  getCourseWeeklyMinutes,
  isValidISODateString,
} from "@/lib/dateUtils";
import { formatCourseTerm } from "../utils/courseMetadata.js";

interface CoursesPageProps {
  courses: Course[];
  sessions: StudySession[];
  weekStartsOn?: 0 | 1;
  statusFilterHint?: { key: number; status: CourseStatus } | null;
  onOpenAddCourse: () => void;
  onOpenEditCourse: (course: Course) => void;
  onOpenLogSession: (courseId: string) => void;
  onSetCourseStatus: (id: string, status: CourseStatus) => void;
  onDeleteCourse: (course: Course) => void;
  onOpenCourseWorkspace?: (courseId: string) => void;
}

type StatusFilter = "all" | CourseStatus;
type SortKey = "weekly" | "term" | "code";

const VALID_STATUS_FILTERS: readonly StatusFilter[] = [
  "active",
  "completed",
  "archived",
  "all",
];

function readInitialCourseStatus(): StatusFilter {
  try {
    const raw = new URLSearchParams(window.location.search).get("status") as StatusFilter | null;
    if (raw && VALID_STATUS_FILTERS.includes(raw)) return raw;
  } catch {
    // Ignore
  }
  return "active";
}

export function CoursesPage({
  courses,
  sessions,
  weekStartsOn = 1,
  statusFilterHint,
  onOpenAddCourse,
  onOpenEditCourse,
  onOpenLogSession,
  onSetCourseStatus,
  onDeleteCourse,
  onOpenCourseWorkspace,
}: CoursesPageProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(readInitialCourseStatus);
  const [sortBy, setSortBy] = useState<SortKey>("weekly");

  const updateStatusFilter = (next: StatusFilter) => {
    setStatusFilter(next);
    try {
      const url = new URL(window.location.href);
      if (next === "active") url.searchParams.delete("status");
      else url.searchParams.set("status", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (statusFilterHint) {
      setQuery("");
      updateStatusFilter(statusFilterHint.status);
    }
  }, [statusFilterHint]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = courses.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.instructor.toLowerCase().includes(q) ||
        formatCourseTerm(c.year, c.semester).toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "code") return a.code.localeCompare(b.code);
      if (sortBy === "term") {
        return (
          a.year - b.year ||
          a.semester - b.semester ||
          a.code.localeCompare(b.code)
        );
      }
      const wa = getCourseWeeklyMinutes(sessions, a.id, undefined, weekStartsOn);
      const wb = getCourseWeeklyMinutes(sessions, b.id, undefined, weekStartsOn);
      return wb - wa;
    });
  }, [courses, sessions, query, statusFilter, sortBy, weekStartsOn]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Courses"
        description="Track active, completed, and archived courses with weekly pace goals."
        actions={
          <Button
            type="button"
            variant="primary"
            size="sm"
            onPress={onOpenAddCourse}
            className="gap-1.5 rounded-[var(--radius-md)] text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New course</span>
          </Button>
        }
      />

      {/* Filter & search bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a course…"
            aria-label="Filter courses"
            className="gh-input pl-8"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SegmentedTabs
            aria-label="Course status filter"
            value={statusFilter}
            onValueChange={updateStatusFilter}
            options={(["active", "completed", "archived", "all"] as StatusFilter[]).map(
              (st) => ({
                value: st,
                label: <span className="capitalize">{st}</span>,
              })
            )}
          />

          <select
            aria-label="Sort courses"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="gh-select text-xs"
          >
            <option value="weekly">Sort: Weekly hours</option>
            <option value="term">Sort: Year &amp; semester</option>
            <option value="code">Sort: Course code</option>
          </select>
        </div>
      </div>

      {/* Spotlight Bento Course Grid */}
      {filtered.length === 0 ? (
        <section className="gh-panel flex flex-col items-start gap-3 p-6">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)]">
            <BookOpen className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />
            <span>No courses match your current filter.</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onPress={() => {
                setQuery("");
                updateStatusFilter("all");
              }}
            >
              Reset filters
            </Button>
            <Button variant="secondary" size="sm" onPress={onOpenAddCourse}>
              Add course
            </Button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((course) => {
            const weeklyMins = getCourseWeeklyMinutes(sessions, course.id, undefined, weekStartsOn);
            const weeklyHrs = weeklyMins / 60;
            const safeTarget = Math.max(1, course.weeklyTargetHours || 1);
            const targetPct = Math.min(
              100,
              Math.round((weeklyHrs / safeTarget) * 100)
            );
            const hasPortalUrl =
              Boolean(course.url?.trim()) &&
              !/^https?:\/\/example\.edu(?:\/|$)/i.test(course.url.trim());

            const accentColor = resolveAccentColorByHue(course.colorHue);

            return (
              <SpotlightCard
                key={course.id}
                tone="neutral"
                accentTopColor={accentColor}
                onClick={(e) => {
                  if (!onOpenCourseWorkspace) return;
                  if (
                    (e.target as HTMLElement).closest(
                      "button, a, select, input, label"
                    )
                  ) {
                    return;
                  }
                  onOpenCourseWorkspace(course.id);
                }}
                className={`flex h-full flex-col justify-between gap-4 p-5${
                  onOpenCourseWorkspace ? " cursor-pointer" : ""
                }`}
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="font-mono-tabular inline-flex items-center rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-ink-2)]"
                        >
                          {course.code}
                        </span>
                        <span className="font-mono-tabular rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-muted)]">
                          {formatCourseTerm(course.year, course.semester)}
                        </span>
                      </div>
                      <h2 className="text-[15px] font-semibold tracking-tight text-[var(--color-ink)]">
                        <a
                          href={`/pages/courses.html?course=${encodeURIComponent(course.id)}`}
                          onClick={(e) => {
                            if (
                              !onOpenCourseWorkspace ||
                              e.metaKey ||
                              e.ctrlKey ||
                              e.shiftKey ||
                              e.altKey ||
                              e.button !== 0
                            ) {
                              return;
                            }
                            e.preventDefault();
                            onOpenCourseWorkspace(course.id);
                          }}
                          className="no-underline underline-offset-2 hover:text-[var(--color-link)] hover:underline"
                        >
                          {course.name}
                        </a>
                      </h2>
                    </div>

                    <select
                      aria-label={`Change status for ${course.code}`}
                      value={course.status}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onSetCourseStatus(
                          course.id,
                          e.target.value as CourseStatus
                        )
                      }
                      className="gh-select h-7 shrink-0 px-2.5 text-[11px]"
                    >
                      <option value="active">Active</option>
                      <option value="completed">Completed</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-muted)]">
                    <span>{course.instructor}</span>
                    {course.schedule && <span>{course.schedule}</span>}
                    <span className="font-mono-tabular">{course.credits} credits</span>
                    {course.termEndDate && isValidISODateString(course.termEndDate) && (
                      <span className="font-mono-tabular">
                        Ends {formatMediumDate(course.termEndDate)}
                      </span>
                    )}
                    {hasPortalUrl && (
                      <a
                        href={course.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[var(--color-link)] hover:underline"
                      >
                        <span>Course portal</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="space-y-3 border-t border-[var(--color-rule)] pt-3">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-[var(--color-muted)]">This week</span>
                      <span className="font-mono-tabular font-semibold text-[var(--color-ink)]">
                        {formatDuration(weeklyMins)} / {formatDuration(Math.round(safeTarget * 60))}
                      </span>
                    </div>
                    <ProgressBar
                      aria-label={`${course.code} weekly progress`}
                      value={targetPct}
                      size="sm"
                    >
                      <ProgressBar.Track className="h-1.5 rounded-full bg-[var(--color-paper-3)]">
                        <ProgressBar.Fill
                          className="rounded-full"
                          style={{ backgroundColor: accentColor }}
                        />
                      </ProgressBar.Track>
                    </ProgressBar>
                  </div>

                  <div
                    className="flex items-center justify-between gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={() => onOpenLogSession(course.id)}
                      className="h-8 rounded-[var(--radius-md)] px-3 text-xs font-medium"
                    >
                      Log study
                    </Button>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        isIconOnly
                        onPress={() => onOpenEditCourse(course)}
                        aria-label={`Edit ${course.code}`}
                        className="h-8 w-8"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        isIconOnly
                        onPress={() => onDeleteCourse(course)}
                        aria-label={`Delete ${course.code}`}
                        className="h-8 w-8 text-[var(--color-muted)] hover:text-[var(--color-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
