import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COURSE_FOLDER_COLORS,
  SIDEBAR_WORKSPACES_STORAGE_KEY,
  getActiveCourseSidebarItems,
  getActiveCourses,
  getCourseFolderColor,
} from './courseSidebar.js';

describe('courseSidebar helpers', () => {
  test('exports storage key and 12 distinct palette colors', () => {
    assert.equal(SIDEBAR_WORKSPACES_STORAGE_KEY, 'unisphere_sidebar_workspaces_expanded');
    assert.equal(COURSE_FOLDER_COLORS.length, 12);
    assert.equal(new Set(COURSE_FOLDER_COLORS).size, 12);
  });

  test('getActiveCourses filters strictly to status === "active", preserves order, and handles bad input', () => {
    assert.deepEqual(getActiveCourses(null), []);
    assert.deepEqual(getActiveCourses(undefined), []);
    assert.deepEqual(getActiveCourses('not-an-array'), []);

    const sample = [
      null,
      { id: 'c1', name: 'Operations Research', status: 'active' },
      { id: 'c2', name: 'Calc 1', status: 'completed' },
      undefined,
      { id: 'c3', name: 'Discrete Math', status: 'active' },
      { id: 'c4', name: 'Old Seminar', status: 'archived' },
      { id: 'c5', name: 'Probability', status: 'active' },
    ];

    const result = getActiveCourses(sample);
    assert.deepEqual(
      result.map((c) => c.id),
      ['c1', 'c3', 'c5']
    );
  });

  test('getCourseFolderColor returns distinct colors for indices 0..19 and normalizes invalid values', () => {
    const colors = Array.from({ length: 20 }, (_, i) => getCourseFolderColor(i));
    assert.equal(new Set(colors).size, 20);
    assert.equal(colors[0], COURSE_FOLDER_COLORS[0]);
    assert.equal(colors[11], COURSE_FOLDER_COLORS[11]);
    assert.match(colors[12], /^hsl\(\d+ 70% 52%\)$/);

    assert.equal(getCourseFolderColor(-5), COURSE_FOLDER_COLORS[0]);
    assert.equal(getCourseFolderColor(Number.NaN), COURSE_FOLDER_COLORS[0]);
    assert.equal(getCourseFolderColor('abc'), COURSE_FOLDER_COLORS[0]);
    assert.equal(getCourseFolderColor(2.9), COURSE_FOLDER_COLORS[2]);
  });

  test('getActiveCourseSidebarItems pairs only active courses with unique folder colors', () => {
    const courses = [
      { id: 'c1', name: 'Java Final', status: 'active' },
      { id: 'c2', name: 'Psychology', status: 'completed' },
      { id: 'c3', name: 'MAT 238', status: 'active' },
      { id: 'c4', name: 'Calc 2', status: 'archived' },
      { id: 'c5', name: 'Probability 3', status: 'active' },
    ];

    const items = getActiveCourseSidebarItems(courses);
    assert.equal(items.length, 3);
    assert.deepEqual(
      items.map((item) => item.course.id),
      ['c1', 'c3', 'c5']
    );
    assert.equal(new Set(items.map((item) => item.color)).size, 3);
    assert.deepEqual(
      items.map((item) => item.color),
      COURSE_FOLDER_COLORS.slice(0, 3)
    );
  });
});
