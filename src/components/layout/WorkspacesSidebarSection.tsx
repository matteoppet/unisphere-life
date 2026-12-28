import React, { useMemo, useState } from "react";
import { ChevronDown, Folder, Plus } from "lucide-react";
import type { Course } from "@/types/academic";
import {
  SIDEBAR_WORKSPACES_STORAGE_KEY,
  getActiveCourseSidebarItems,
} from "@/utils/courseSidebar.js";
import { cn } from "@/lib/cn";

export interface WorkspacesSidebarSectionProps {
  courses: Course[];
  selectedCourseId: string | null;
  onSelectCourse: (courseId: string) => void;
  onOpenAddCourse?: () => void;
}

function readInitialExpanded(): boolean {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_WORKSPACES_STORAGE_KEY);
    if (stored === "0" || stored === "false") {
      return false;
    }
  } catch {
    // Ignore storage access errors
  }
  return true;
}

export function WorkspacesSidebarSection({
  courses,
  selectedCourseId,
  onSelectCourse,
  onOpenAddCourse,
}: WorkspacesSidebarSectionProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(readInitialExpanded);

  const items = useMemo(() => getActiveCourseSidebarItems(courses), [courses]);

  const toggleExpanded = () => {
    setIsExpanded((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          SIDEBAR_WORKSPACES_STORAGE_KEY,
          next ? "1" : "0"
        );
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  };

  const handleCourseClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    courseId: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onSelectCourse(courseId);
  };

  return (
    <div className="mt-3 border-t border-[var(--color-rule)] pt-3">
      <div className="flex items-center justify-between gap-1 px-1.5 pb-1">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls="sidebar-workspaces-list"
          onClick={toggleExpanded}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-[var(--radius-md)] px-1.5 py-0.5 text-left text-xs font-semibold text-[var(--color-muted)] transition-colors duration-[var(--dur-micro)] hover:text-[var(--color-ink)]"
        >
          <span className="truncate">Workspaces</span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 transition-transform duration-[var(--dur-micro)]",
              !isExpanded && "-rotate-90"
            )}
            aria-hidden="true"
          />
        </button>

        {onOpenAddCourse && (
          <button
            type="button"
            aria-label="Add course"
            title="Add course"
            onClick={onOpenAddCourse}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-muted)] transition-colors duration-[var(--dur-micro)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {isExpanded && (
        <div id="sidebar-workspaces-list">
          {items.length === 0 ? (
            <p className="px-3 py-1.5 text-xs text-[var(--color-muted)]">
              No active courses
            </p>
          ) : (
            <ul className="space-y-0.5">
              {items.map(({ course, color }) => {
                const isSelected = selectedCourseId === course.id;
                return (
                  <li key={course.id}>
                    <a
                      href={`/pages/courses.html?course=${encodeURIComponent(course.id)}`}
                      aria-current={isSelected ? "page" : undefined}
                      title={
                        course.code
                          ? `${course.code} · ${course.name}`
                          : course.name
                      }
                      onClick={(e) => handleCourseClick(e, course.id)}
                      className={cn(
                        "relative flex h-8 items-center gap-2.5 rounded-none px-3 text-[13px] no-underline transition-colors duration-[var(--dur-micro)]",
                        isSelected
                          ? "bg-[var(--color-paper-2)] font-[660] text-[var(--color-ink)]"
                          : "text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                      )}
                    >
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 w-[3px] bg-[var(--color-tab-active)]"
                        />
                      )}
                      <Folder
                        className="h-4 w-4 shrink-0"
                        strokeWidth={1.6}
                        style={{ color, fill: color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{course.name}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
