import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getCourseWeeklyMinutes,
  getExamCountdown,
  getMonthGridDays,
  getWeekBounds,
  toISODate,
} from "../lib/dateUtils.ts";

describe("dateUtils settings extensions (startOfWeek & exam thresholds)", () => {
  it("computes ISO Monday-Sunday week bounds by default and Sunday-Saturday when weekStartsOn is 0", () => {
    // Wednesday 2026-12-09
    const anchor = new Date(2026, 11, 9, 12, 0, 0);

    const monWeek = getWeekBounds(anchor);
    assert.equal(toISODate(monWeek.start), "2026-12-07");
    assert.equal(toISODate(monWeek.end), "2026-12-13");
    assert.equal(monWeek.days.length, 7);
    assert.equal(toISODate(monWeek.days[0]), "2026-12-07");
    assert.equal(toISODate(monWeek.days[6]), "2026-12-13");

    const sunWeek = getWeekBounds(anchor, 0);
    assert.equal(toISODate(sunWeek.start), "2026-12-06");
    assert.equal(toISODate(sunWeek.end), "2026-12-12");
    assert.equal(sunWeek.days.length, 7);
    assert.equal(toISODate(sunWeek.days[0]), "2026-12-06");
    assert.equal(toISODate(sunWeek.days[6]), "2026-12-12");
  });

  it("aligns 42-cell month grids to Monday or Sunday start-of-week", () => {
    // December 2026 starts on Tuesday (2026-12-01)
    const decAnchor = new Date(2026, 11, 15);

    const monGrid = getMonthGridDays(decAnchor, 1);
    assert.equal(monGrid.length, 42);
    assert.equal(toISODate(monGrid[0]), "2026-11-30"); // Monday before Dec 1
    assert.equal(monGrid[0].getDay(), 1);

    const sunGrid = getMonthGridDays(decAnchor, 0);
    assert.equal(sunGrid.length, 42);
    assert.equal(toISODate(sunGrid[0]), "2026-11-29"); // Sunday before Dec 1
    assert.equal(sunGrid[0].getDay(), 0);
  });

  it("scopes getCourseWeeklyMinutes by weekStartsOn while keeping ISO Monday default", () => {
    // Reference date: Wednesday 2026-12-09
    // Sunday 2026-12-06 belongs to Sunday-first week [2026-12-06..2026-12-12],
    // NOT Monday-first week [2026-12-07..2026-12-13].
    const ref = new Date(2026, 11, 9, 12, 0, 0);
    const sessions = [
      {
        id: "s-sun",
        courseId: "c1",
        date: "2026-12-06",
        startTime: "10:00",
        durationMinutes: 45,
        topic: "Sunday review",
        notes: "",
      },
      {
        id: "s-tue",
        courseId: "c1",
        date: "2026-12-08",
        startTime: "14:00",
        durationMinutes: 60,
        topic: "Tuesday study",
        notes: "",
      },
      {
        id: "s-next-sun",
        courseId: "c1",
        date: "2026-12-13",
        startTime: "11:00",
        durationMinutes: 30,
        topic: "Next Sunday",
        notes: "",
      },
    ];

    assert.equal(getCourseWeeklyMinutes(sessions, "c1", ref), 90); // Dec 8 + Dec 13
    assert.equal(getCourseWeeklyMinutes(sessions, "c1", ref, 1), 90);
    assert.equal(getCourseWeeklyMinutes(sessions, "c1", ref, 0), 105); // Dec 6 + Dec 8
  });

  it("applies custom urgentDays and warnDays thresholds in getExamCountdown", () => {
    const ref = new Date(2026, 11, 8, 9, 0, 0); // 2026-12-08

    // Default thresholds: urgent <= 6, soon <= 14
    assert.equal(getExamCountdown("2026-12-14", false, ref).tone, "urgent"); // 6d
    assert.equal(getExamCountdown("2026-12-15", false, ref).tone, "soon"); // 7d
    assert.equal(getExamCountdown("2026-12-23", false, ref).tone, "normal"); // 15d

    // Custom thresholds: urgent <= 3, soon <= 21
    const custom = { urgentDays: 3, warnDays: 21 };
    assert.equal(getExamCountdown("2026-12-11", false, ref, custom).tone, "urgent"); // 3d
    assert.equal(getExamCountdown("2026-12-12", false, ref, custom).tone, "soon"); // 4d
    assert.equal(getExamCountdown("2026-12-29", false, ref, custom).tone, "soon"); // 21d
    assert.equal(getExamCountdown("2026-12-30", false, ref, custom).tone, "normal"); // 22d

    // Completed always resolves to done regardless of thresholds
    assert.equal(getExamCountdown("2026-12-09", true, ref, custom).tone, "done");

    // Invariant guard if warnDays <= urgentDays is passed directly
    assert.equal(
      getExamCountdown("2026-12-19", false, ref, { urgentDays: 10, warnDays: 5 }).tone,
      "soon"
    ); // 11d <= (10 + 1)
  });
});
