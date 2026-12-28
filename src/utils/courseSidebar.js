export const SIDEBAR_WORKSPACES_STORAGE_KEY = 'unisphere_sidebar_workspaces_expanded';

export const COURSE_FOLDER_COLORS = Object.freeze([
  '#EAB308',
  '#EC4899',
  '#EF4444',
  '#8B5CF6',
  '#3B82F6',
  '#14B8A6',
  '#22C55E',
  '#F97316',
  '#06B6D4',
  '#6366F1',
  '#D946EF',
  '#84CC16',
]);

export function getActiveCourses(courses) {
  if (!Array.isArray(courses)) {
    return [];
  }
  return courses.filter((course) => Boolean(course) && course.status === 'active');
}

export function getCourseFolderColor(index) {
  const normalized = Math.max(0, Math.floor(Number(index) || 0));
  if (normalized < COURSE_FOLDER_COLORS.length) {
    return COURSE_FOLDER_COLORS[normalized];
  }
  const hue = Math.round(((normalized * 137.508) + 25) % 360);
  return `hsl(${hue} 70% 52%)`;
}

export function getActiveCourseSidebarItems(courses) {
  return getActiveCourses(courses).map((course, index) => ({
    course,
    color: getCourseFolderColor(index),
  }));
}
