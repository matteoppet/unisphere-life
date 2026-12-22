import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PREFERENCES,
  PREFERENCE_STORAGE_KEYS,
  SETTINGS_SECTIONS,
  resolveEffectiveTheme,
  resolveReducedMotion,
  resolveSettingsSection,
  sanitizePreferences,
} from "./settingsPreferences.js";

describe("settingsPreferences helpers", () => {
  it("returns full defaults for null, undefined, or non-object inputs", () => {
    assert.deepEqual(sanitizePreferences(null), DEFAULT_PREFERENCES);
    assert.deepEqual(sanitizePreferences(undefined), DEFAULT_PREFERENCES);
    assert.deepEqual(sanitizePreferences("bad"), DEFAULT_PREFERENCES);
    assert.deepEqual(sanitizePreferences(42), DEFAULT_PREFERENCES);
    assert.deepEqual(sanitizePreferences(["her"]), DEFAULT_PREFERENCES);
    assert.deepEqual(SETTINGS_SECTIONS, [
      "general",
      "appearance",
      "integrations",
      "study",
      "account",
      "privacy",
    ]);
    assert.deepEqual(PREFERENCE_STORAGE_KEYS, {
      theme: "unisphere_theme",
      reducedMotion: "unisphere_reduced_motion",
    });
    assert.equal(Object.isFrozen(DEFAULT_PREFERENCES), true);
    assert.equal(Object.isFrozen(SETTINGS_SECTIONS), true);
    assert.equal(Object.isFrozen(PREFERENCE_STORAGE_KEYS), true);
  });

  it("sanitizes enums, clamps numeric bounds, strips unknown keys, and enforces examWarnDays > examUrgentDays", () => {
    const clean = sanitizePreferences({
      theme: "her",
      liquidGlass: true,
      density: "compact",
      reducedMotion: "on",
      startOfWeek: "sun",
      defaultStudyView: "month",
      examUrgentDays: 20,
      examWarnDays: 15,
      timerMode: "pomodoro",
      pomodoroPreset: "custom",
      pomodoroFocusMinutes: 999,
      pomodoroBreakMinutes: 0,
      timerSound: false,
      defaultSessionMinutes: 5,
      hideLiveStatus: true,
      socialDiscoveryEnabled: true,
      calendarSyncClasses: false,
      calendarSyncExams: false,
      calendarSyncSessions: true,
      injectedKey: "xss",
    });
    assert.equal(clean.theme, "her");
    assert.equal("liquidGlass" in clean, false);
    assert.equal("density" in clean, false);
    assert.equal(clean.reducedMotion, "on");
    assert.equal(clean.startOfWeek, "sun");
    assert.equal(clean.defaultStudyView, "month");
    assert.equal(clean.examUrgentDays, 20);
    assert.equal(clean.examWarnDays, 21);
    assert.equal("timerMode" in clean, false);
    assert.equal("pomodoroPreset" in clean, false);
    assert.equal("pomodoroFocusMinutes" in clean, false);
    assert.equal("pomodoroBreakMinutes" in clean, false);
    assert.equal("timerSound" in clean, false);
    assert.equal(clean.defaultSessionMinutes, 15);
    assert.equal(clean.hideLiveStatus, true);
    assert.equal(clean.socialDiscoveryEnabled, true);
    assert.equal(clean.calendarSyncClasses, false);
    assert.equal(clean.calendarSyncExams, false);
    assert.equal(clean.calendarSyncSessions, true);
    assert.equal("injectedKey" in clean, false);
  });

  it("falls back to defaults on invalid enum, boolean, and non-finite numeric values and clamps examWarnDays ceiling", () => {
    const clean = sanitizePreferences({
      theme: "sepia",
      density: "ultra",
      reducedMotion: "maybe",
      startOfWeek: "wed",
      defaultStudyView: "decade",
      examUrgentDays: 99,
      examWarnDays: 10,
      timerMode: "hourglass",
      pomodoroPreset: "90/20",
      pomodoroFocusMinutes: Number.NaN,
      pomodoroBreakMinutes: Number.POSITIVE_INFINITY,
      timerSound: "no",
      defaultSessionMinutes: 1000,
      hideLiveStatus: 1,
    });
    assert.equal(clean.theme, DEFAULT_PREFERENCES.theme);
    assert.equal("density" in clean, false);
    assert.equal(clean.reducedMotion, DEFAULT_PREFERENCES.reducedMotion);
    assert.equal(clean.startOfWeek, DEFAULT_PREFERENCES.startOfWeek);
    assert.equal(clean.defaultStudyView, DEFAULT_PREFERENCES.defaultStudyView);
    assert.equal(clean.examUrgentDays, 30);
    assert.equal(clean.examWarnDays, 31);
    assert.equal(clean.defaultSessionMinutes, 240);
    assert.equal(clean.hideLiveStatus, DEFAULT_PREFERENCES.hideLiveStatus);
    assert.equal(clean.socialDiscoveryEnabled, false);
  });

  it("resolves themes, reduced motion, and section query params", () => {
    assert.equal(resolveEffectiveTheme("system", true), "dark");
    assert.equal(resolveEffectiveTheme("system", false), "light");
    assert.equal(resolveEffectiveTheme("her", true), "her");
    assert.equal(resolveEffectiveTheme("dark", false), "dark");
    assert.equal(resolveEffectiveTheme("light", true), "light");
    assert.equal(resolveEffectiveTheme("unknown", true), "dark");
    assert.equal(resolveReducedMotion("system", true), true);
    assert.equal(resolveReducedMotion("system", false), false);
    assert.equal(resolveReducedMotion("off", true), false);
    assert.equal(resolveReducedMotion("on", false), true);
    assert.equal(resolveSettingsSection("?section=privacy"), "privacy");
    assert.equal(resolveSettingsSection("?section=integrations"), "integrations");
    assert.equal(resolveSettingsSection("section=appearance"), "appearance");
    assert.equal(resolveSettingsSection("?section=unknown"), "general");
    assert.equal(resolveSettingsSection(""), "general");
  });
});
