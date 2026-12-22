import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveDashboardExamsUrgency } from "./dashboardUrgency.js";

describe("resolveDashboardExamsUrgency", () => {
  it("collapses and returns empty accent tone when no upcoming exams exist", () => {
    assert.deepEqual(resolveDashboardExamsUrgency([]), {
      collapsed: true,
      accentTone: "empty",
    });
  });

  it("prioritizes urgent over soon and normal when multiple exams exist", () => {
    assert.deepEqual(
      resolveDashboardExamsUrgency(["normal", "soon", "urgent"]),
      {
        collapsed: false,
        accentTone: "urgent",
      }
    );
  });

  it("returns soon when soon is the highest urgency", () => {
    assert.deepEqual(resolveDashboardExamsUrgency(["normal", "soon"]), {
      collapsed: false,
      accentTone: "soon",
    });
  });

  it("handles undated exams (null/undefined tones) safely as normal", () => {
    assert.deepEqual(
      resolveDashboardExamsUrgency([null, undefined, "normal"]),
      {
        collapsed: false,
        accentTone: "normal",
      }
    );
  });
});
