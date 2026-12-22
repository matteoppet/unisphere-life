import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeDailyTimelineLayout,
  formatMinutesAsTime,
  MIN_BLOCK_HEIGHT_PX,
  parseTimeToMinutes,
} from "../lib/timelineLayout.ts";

function makeSession(overrides = {}) {
  return {
    id: "sess-1",
    courseId: "math",
    date: "2026-12-10",
    startTime: "14:00",
    durationMinutes: 60,
    topic: "Simulazione Esonero",
    notes: "",
    ...overrides,
  };
}

describe("timelineLayout helpers", () => {
  it("parses valid HH:mm strings and falls back on malformed inputs", () => {
    assert.equal(parseTimeToMinutes("00:00"), 0);
    assert.equal(parseTimeToMinutes("07:30"), 450);
    assert.equal(parseTimeToMinutes("14:00"), 840);
    assert.equal(parseTimeToMinutes("23:59"), 1439);
    assert.equal(parseTimeToMinutes(" 9:05 "), 545);
    assert.equal(parseTimeToMinutes("invalid"), 840);
    assert.equal(parseTimeToMinutes("25:00"), 840);
    assert.equal(parseTimeToMinutes("12:60"), 840);
    assert.equal(parseTimeToMinutes("", 600), 600);
  });

  it("formats minutes to HH:mm and clamps bounds up to 24:00", () => {
    assert.equal(formatMinutesAsTime(0), "00:00");
    assert.equal(formatMinutesAsTime(1005), "16:45");
    assert.equal(formatMinutesAsTime(1439), "23:59");
    assert.equal(formatMinutesAsTime(1440), "24:00");
    assert.equal(formatMinutesAsTime(1600), "24:00");
    assert.equal(formatMinutesAsTime(-20), "00:00");
  });
});

describe("computeDailyTimelineLayout", () => {
  it("positions a 14:00 session lasting 2h 45m (165m) proportionally from 14:00 to 16:45", () => {
    const layout = computeDailyTimelineLayout([
      makeSession({ id: "s1", startTime: "14:00", durationMinutes: 165 }),
    ]);

    assert.equal(layout.startHour, 7);
    assert.equal(layout.endHour, 23);
    assert.equal(layout.hours.length, 16);
    assert.equal(layout.totalHeightPx, 16 * 48);
    assert.equal(layout.blocks.length, 1);

    const block = layout.blocks[0];
    assert.equal(block.startLabel, "14:00");
    assert.equal(block.endLabel, "16:45");
    assert.equal(block.topPx, 336);
    assert.equal(block.heightPx, 132);
    assert.equal(block.column, 0);
    assert.equal(block.totalColumns, 1);
  });

  it("clamps short sessions (15m) to MIN_BLOCK_HEIGHT_PX", () => {
    const layout = computeDailyTimelineLayout([
      makeSession({ id: "short", startTime: "10:00", durationMinutes: 15 }),
    ]);

    assert.equal(layout.blocks[0].heightPx, MIN_BLOCK_HEIGHT_PX);
    assert.equal(layout.blocks[0].startLabel, "10:00");
    assert.equal(layout.blocks[0].endLabel, "10:15");
  });

  it("expands hour bounds dynamically for early and late sessions", () => {
    const layout = computeDailyTimelineLayout([
      makeSession({ id: "early", startTime: "05:30", durationMinutes: 60 }),
      makeSession({ id: "late", startTime: "22:30", durationMinutes: 90 }),
    ]);

    assert.equal(layout.startHour, 5);
    assert.equal(layout.endHour, 24);
    assert.equal(layout.hours[0], 5);
    assert.equal(layout.hours[layout.hours.length - 1], 23);

    const earlyBlock = layout.blocks.find((b) => b.session.id === "early");
    const lateBlock = layout.blocks.find((b) => b.session.id === "late");
    assert.equal(earlyBlock?.topPx, 24);
    assert.equal(lateBlock?.endLabel, "24:00");
  });

  it("keeps back-to-back sessions in a single full-width column", () => {
    const layout = computeDailyTimelineLayout([
      makeSession({ id: "a", startTime: "14:00", durationMinutes: 60 }),
      makeSession({ id: "b", startTime: "15:00", durationMinutes: 60 }),
    ]);

    assert.equal(layout.blocks.length, 2);
    for (const block of layout.blocks) {
      assert.equal(block.column, 0);
      assert.equal(block.totalColumns, 1);
    }
  });

  it("packs overlapping sessions into side-by-side columns", () => {
    const sameStartLayout = computeDailyTimelineLayout([
      makeSession({ id: "a", startTime: "14:00", durationMinutes: 60 }),
      makeSession({ id: "b", startTime: "14:00", durationMinutes: 90 }),
    ]);
    assert.equal(sameStartLayout.blocks.length, 2);
    assert.deepEqual(
      sameStartLayout.blocks.map((b) => b.column).sort(),
      [0, 1]
    );
    assert.ok(sameStartLayout.blocks.every((b) => b.totalColumns === 2));

    const staggeredOverlapLayout = computeDailyTimelineLayout([
      makeSession({ id: "long", startTime: "14:00", durationMinutes: 120 }),
      makeSession({ id: "mid", startTime: "15:00", durationMinutes: 60 }),
    ]);
    assert.equal(staggeredOverlapLayout.blocks.length, 2);
    assert.deepEqual(
      staggeredOverlapLayout.blocks.map((b) => b.column).sort(),
      [0, 1]
    );
    assert.ok(staggeredOverlapLayout.blocks.every((b) => b.totalColumns === 2));
  });
});
