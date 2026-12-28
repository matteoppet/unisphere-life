import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatDuration, formatHoursMinutes } from "../lib/dateUtils.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

describe("formatDuration", () => {
  it("formats zero, negative, and non-finite inputs as 0h", () => {
    assert.equal(formatDuration(0), "0h");
    assert.equal(formatDuration(-15), "0h");
    assert.equal(formatDuration(Number.NaN), "0h");
    assert.equal(formatDuration(Number.POSITIVE_INFINITY), "0h");
    assert.equal(formatDuration(Number.NEGATIVE_INFINITY), "0h");
  });

  it("formats sub-hour durations in minutes", () => {
    assert.equal(formatDuration(25), "25m");
    assert.equal(formatDuration(30), "30m");
    assert.equal(formatDuration(45), "45m");
  });

  it("handles rounding boundaries cleanly", () => {
    assert.equal(formatDuration(0.4), "0h");
    assert.equal(formatDuration(59.6), "1h");
    assert.equal(formatDuration(164.6), "2h 45m");
  });

  it("formats exact hours without trailing minutes", () => {
    assert.equal(formatDuration(60), "1h");
    assert.equal(formatDuration(120), "2h");
  });

  it("formats mixed hours and minutes in standard h m format", () => {
    assert.equal(formatDuration(90), "1h 30m");
    assert.equal(formatDuration(130), "2h 10m");
    assert.equal(formatDuration(165), "2h 45m");
    assert.equal(formatDuration(505), "8h 25m");
  });
});

describe("formatHoursMinutes", () => {
  it("formats zero, negative, and non-finite inputs as 0h 0m", () => {
    assert.equal(formatHoursMinutes(0), "0h 0m");
    assert.equal(formatHoursMinutes(-10), "0h 0m");
    assert.equal(formatHoursMinutes(Number.NaN), "0h 0m");
    assert.equal(formatHoursMinutes(Number.POSITIVE_INFINITY), "0h 0m");
    assert.equal(formatHoursMinutes(Number.NEGATIVE_INFINITY), "0h 0m");
  });

  it("always includes both hours and minutes", () => {
    assert.equal(formatHoursMinutes(25), "0h 25m");
    assert.equal(formatHoursMinutes(45), "0h 45m");
    assert.equal(formatHoursMinutes(60), "1h 0m");
    assert.equal(formatHoursMinutes(120), "2h 0m");
    assert.equal(formatHoursMinutes(155), "2h 35m");
    assert.equal(formatHoursMinutes(180), "3h 0m");
    assert.equal(formatHoursMinutes(59.6), "1h 0m");
  });
});

describe("decimal study hour regression guard", () => {
  const checkedFiles = [
    "src/pages/DashboardPage.tsx",
    "src/pages/StudyLogPage.tsx",
    "src/pages/CoursesPage.tsx",
    "src/pages/SquadPage.tsx",
    "src/components/kibo-ui/calendar.tsx",
    "src/components/kibo-ui/contribution-graph.tsx",
    "src/components/hairline/IndexTrayFigure.tsx",
    "src/lib/firestoreAdapter.ts",
  ];

  it("does not use .toFixed(1) for study hour formatting in UI or adapter", () => {
    for (const relPath of checkedFiles) {
      const content = fs.readFileSync(path.join(repoRoot, relPath), "utf8");
      assert.equal(
        content.includes(".toFixed(1)"),
        false,
        `${relPath} must not use .toFixed(1) for study hours`
      );
    }
  });
});
