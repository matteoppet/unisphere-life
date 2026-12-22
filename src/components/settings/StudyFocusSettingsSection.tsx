import React, { useEffect, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { Button } from "@heroui/react";
import { formatSyncFailureMessage, type CardStatus } from "./settingsStatus";
import type {
  UserPreferences,
  UserProfileMeta,
} from "@/types/academic";

interface StudyFocusSettingsSectionProps {
  profileMeta: UserProfileMeta;
  preferences: UserPreferences;
  onUpdateProfileMeta: (
    patch: Partial<UserProfileMeta>
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdatePreferences: (
    patch: Partial<UserPreferences>
  ) => Promise<{ ok: boolean; error?: string }>;
}

const GOAL_PRESETS = [10, 15, 20, 30] as const;
const SESSION_DURATION_PRESETS = [25, 45, 60, 90] as const;

function parseStrictInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

export function StudyFocusSettingsSection({
  profileMeta,
  preferences,
  onUpdateProfileMeta,
  onUpdatePreferences,
}: StudyFocusSettingsSectionProps) {
  // Card 1: Weekly Study Goal
  const [goalHoursStr, setGoalHoursStr] = useState(
    String(profileMeta.weeklyGoalHours)
  );
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalStatus, setGoalStatus] = useState<CardStatus>(null);

  useEffect(() => {
    setGoalHoursStr(String(profileMeta.weeklyGoalHours));
  }, [profileMeta.weeklyGoalHours]);

  // Card 2: Default Manual Session Duration
  const [defaultSessionStr, setDefaultSessionStr] = useState(
    String(preferences.defaultSessionMinutes)
  );
  const [savingDefaultSession, setSavingDefaultSession] = useState(false);
  const [defaultSessionStatus, setDefaultSessionStatus] =
    useState<CardStatus>(null);

  useEffect(() => {
    setDefaultSessionStr(String(preferences.defaultSessionMinutes));
  }, [preferences.defaultSessionMinutes]);

  const applyWeeklyGoal = async (hours: number) => {
    setGoalStatus(null);
    setSavingGoal(true);
    try {
      const res = await onUpdateProfileMeta({ weeklyGoalHours: hours });
      if (res.ok) {
        setGoalStatus({ kind: "saved", text: `Weekly goal set to ${hours}h.` });
      } else {
        setGoalStatus({
          kind: "error",
          text: res.error || "Could not save weekly study goal.",
        });
      }
    } finally {
      setSavingGoal(false);
    }
  };

  const handleGoalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGoalStatus(null);
    const parsed = parseStrictInt(goalHoursStr);
    if (parsed === null || parsed < 1 || parsed > 168) {
      setGoalStatus({
        kind: "error",
        text: "Weekly study goal must be a whole number between 1 and 168 hours.",
      });
      return;
    }
    await applyWeeklyGoal(parsed);
  };

  const applyDefaultSessionMinutes = async (minutes: number) => {
    setDefaultSessionStatus(null);
    setSavingDefaultSession(true);
    try {
      const res = await onUpdatePreferences({ defaultSessionMinutes: minutes });
      if (res.ok) {
        setDefaultSessionStatus({
          kind: "saved",
          text: `Default session duration set to ${minutes}m.`,
        });
      } else {
        setDefaultSessionStatus({
          kind: "error",
          text: formatSyncFailureMessage(res.error),
        });
      }
    } catch {
      setDefaultSessionStatus({
        kind: "error",
        text: "Could not save default session duration.",
      });
    } finally {
      setSavingDefaultSession(false);
    }
  };

  const handleDefaultSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDefaultSessionStatus(null);
    const parsed = parseStrictInt(defaultSessionStr);
    if (parsed === null || parsed < 15 || parsed > 240) {
      setDefaultSessionStatus({
        kind: "error",
        text: "Default session duration must be a whole number between 15 and 240 minutes.",
      });
      return;
    }
    await applyDefaultSessionMinutes(parsed);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Card 1: Weekly Study Goal */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Weekly study goal
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Target hours per week displayed across Dashboard and synced with your Squad profile.
          </p>
        </div>

        <form onSubmit={handleGoalSubmit} noValidate className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-2">
            <label
              htmlFor="settings-weekly-goal"
              className="text-xs font-medium text-[var(--color-ink-2)]"
            >
              Target hours per week (1–168)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="settings-weekly-goal"
                type="number"
                min={1}
                max={168}
                step={1}
                value={goalHoursStr}
                onChange={(e) => {
                  setGoalHoursStr(e.target.value);
                  setGoalStatus(null);
                }}
                className="gh-input font-mono-tabular w-28"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {GOAL_PRESETS.map((preset) => {
                  const isActive =
                    parseStrictInt(goalHoursStr) === preset &&
                    profileMeta.weeklyGoalHours === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={savingGoal}
                      onClick={() => {
                        setGoalHoursStr(String(preset));
                        void applyWeeklyGoal(preset);
                      }}
                      className={`font-mono-tabular h-[34px] rounded-[var(--radius-md)] border px-3 text-xs ${
                        isActive
                          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]"
                          : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
                      }`}
                    >
                      {preset}h
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
            <div className="min-h-[20px] text-xs">
              {goalStatus && (
                <span
                  role={goalStatus.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    goalStatus.kind === "error"
                      ? "text-[var(--color-danger)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {goalStatus.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{goalStatus.text}</span>
                </span>
              )}
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isDisabled={savingGoal}
              className="h-[34px] px-4 text-xs font-medium"
            >
              {savingGoal ? "Saving…" : "Save goal"}
            </Button>
          </div>
        </form>
      </section>

      {/* Card 2: Manual Session Logging */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Manual session logging
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Pre-fills the duration field whenever you open the Log study session dialog.
          </p>
        </div>

        <form
          onSubmit={handleDefaultSessionSubmit}
          noValidate
          className="flex flex-col gap-4 p-5"
        >
          <div className="flex flex-col gap-2">
            <label
              htmlFor="settings-default-session"
              className="text-xs font-medium text-[var(--color-ink-2)]"
            >
              Default session duration in minutes (15–240)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="settings-default-session"
                type="number"
                min={15}
                max={240}
                step={1}
                value={defaultSessionStr}
                onChange={(e) => {
                  setDefaultSessionStr(e.target.value);
                  setDefaultSessionStatus(null);
                }}
                className="gh-input font-mono-tabular w-28"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {SESSION_DURATION_PRESETS.map((preset) => {
                  const isActive =
                    parseStrictInt(defaultSessionStr) === preset &&
                    preferences.defaultSessionMinutes === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={savingDefaultSession}
                      onClick={() => {
                        setDefaultSessionStr(String(preset));
                        void applyDefaultSessionMinutes(preset);
                      }}
                      className={`font-mono-tabular h-[34px] rounded-[var(--radius-md)] border px-3 text-xs ${
                        isActive
                          ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]"
                          : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)]"
                      }`}
                    >
                      {preset}m
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
            <div className="min-h-[20px] text-xs">
              {defaultSessionStatus && (
                <span
                  role={defaultSessionStatus.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    defaultSessionStatus.kind === "error"
                      ? "text-[var(--color-danger)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {defaultSessionStatus.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{defaultSessionStatus.text}</span>
                </span>
              )}
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isDisabled={savingDefaultSession}
              className="h-[34px] px-4 text-xs font-medium"
            >
              {savingDefaultSession ? "Saving…" : "Save default"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
