import type { Course } from "@/types/academic";

export declare const SIDEBAR_WORKSPACES_STORAGE_KEY: string;
export declare const COURSE_FOLDER_COLORS: readonly string[];

export interface CourseSidebarItem<
  TCourse extends Pick<Course, "id" | "name" | "status"> = Course,
> {
  course: TCourse;
  color: string;
}

export declare function getActiveCourses<
  TCourse extends Pick<Course, "id" | "name" | "status">,
>(courses: readonly TCourse[] | null | undefined): TCourse[];

export declare function getCourseFolderColor(index: number): string;

export declare function getActiveCourseSidebarItems<
  TCourse extends Pick<Course, "id" | "name" | "status">,
>(courses: readonly TCourse[] | null | undefined): CourseSidebarItem<TCourse>[];
