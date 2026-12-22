import { useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { formatSyncFailureMessage } from "./settingsStatus";
import type {
  ReducedMotionPreference,
  ThemePreference,
  UserPreferences,
} from "@/types/academic";

interface AppearanceSettingsSectionProps {
  preferences: UserPreferences;
  onUpdatePreferences: (
    patch: Partial<UserPreferences>
  ) => Promise<{ ok: boolean; error?: string }>;
}

interface ThemeSwatchPalette {
  paper: string;
  paper2: string;
  surface: string;
  rule: string;
  ink: string;
  muted: string;
  accent: string;
  heat: string;
}

const LIGHT_PALETTE: ThemeSwatchPalette = {
  paper: "#fcfbfc",
  paper2: "#f2f1f5",
  surface: "#ffffff",
  rule: "#d1d0d3",
  ink: "#18171d",
  muted: "#74717a",
  accent: "#1a7f37",
  heat: "#26a641",
};

const DARK_PALETTE: ThemeSwatchPalette = {
  paper: "#36353a",
  paper2: "#48474f",
  surface: "#3f3e45",
  rule: "#52505b",
  ink: "#fcfbfc",
  muted: "#bcbac2",
  accent: "#56d364",
  heat: "#39d353",
};

const HER_PALETTE: ThemeSwatchPalette = {
  paper: "oklch(96.5% 0.014 48)",
  paper2: "oklch(93.8% 0.020 42)",
  surface: "oklch(98.5% 0.010 52)",
  rule: "oklch(85.0% 0.024 38)",
  ink: "oklch(22.0% 0.028 28)",
  muted: "oklch(52.0% 0.026 32)",
  accent: "oklch(58.5% 0.175 28)",
  heat: "oklch(62.5% 0.170 28)",
};

interface ThemeOption {
  id: ThemePreference;
  label: string;
  description: string;
}

const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: "system",
    label: "System",
    description: "Follows your OS light or dark setting.",
  },
  {
    id: "light",
    label: "Light",
    description: "Cool slate daylight palette.",
  },
  {
    id: "dark",
    label: "Dark",
    description: "Low-glare cool slate night palette.",
  },
  {
    id: "her",
    label: "Her",
    description: "Warm cream, blush, and coral OS1 light theme.",
  },
];

const MOTION_OPTIONS: readonly {
  id: ReducedMotionPreference;
  label: string;
  description: string;
}[] = [
  {
    id: "system",
    label: "System",
    description: "Respect OS reduced-motion setting",
  },
  {
    id: "on",
    label: "On",
    description: "Minimize transitions and animations",
  },
  {
    id: "off",
    label: "Off",
    description: "Keep standard micro-transitions",
  },
];

function ThemePreviewFrame({ palette }: { palette: ThemeSwatchPalette }) {
  return (
    <div
      aria-hidden="true"
      className="flex h-[76px] w-full flex-col overflow-hidden rounded-[var(--radius-sm)] border"
      style={{
        backgroundColor: palette.paper,
        borderColor: palette.rule,
      }}
    >
      <div
        className="flex h-5 items-center justify-between border-b px-2"
        style={{
          backgroundColor: palette.paper2,
          borderColor: palette.rule,
        }}
      >
        <div className="flex items-center gap-1">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: palette.accent }}
          />
          <span
            className="h-1.5 w-7 rounded-full"
            style={{ backgroundColor: palette.ink }}
          />
        </div>
        <span
          className="h-2 w-5 rounded-[2px]"
          style={{ backgroundColor: palette.accent }}
        />
      </div>

      <div className="flex flex-1 flex-col justify-between p-2">
        <div
          className="flex items-center justify-between rounded-[3px] border px-2 py-1.5"
          style={{
            backgroundColor: palette.surface,
            borderColor: palette.rule,
          }}
        >
          <span
            className="h-1.5 w-10 rounded-full"
            style={{ backgroundColor: palette.ink }}
          />
          <span
            className="h-1.5 w-4 rounded-full"
            style={{ backgroundColor: palette.muted }}
          />
        </div>

        <div className="flex items-center gap-1">
          <span
            className="h-2 w-2 rounded-[2px]"
            style={{ backgroundColor: palette.paper2 }}
          />
          <span
            className="h-2 w-2 rounded-[2px]"
            style={{ backgroundColor: palette.heat }}
          />
          <span
            className="h-2 w-2 rounded-[2px]"
            style={{ backgroundColor: palette.accent }}
          />
        </div>
      </div>
    </div>
  );
}

function SystemSplitPreview() {
  return (
    <div
      aria-hidden="true"
      className="grid h-[76px] w-full grid-cols-2 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-rule)]"
    >
      <div
        className="flex flex-col justify-between border-r p-2"
        style={{
          backgroundColor: LIGHT_PALETTE.paper,
          borderColor: LIGHT_PALETTE.rule,
        }}
      >
        <div className="flex items-center gap-1">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: LIGHT_PALETTE.accent }}
          />
          <span
            className="h-1.5 w-6 rounded-full"
            style={{ backgroundColor: LIGHT_PALETTE.ink }}
          />
        </div>
        <div
          className="rounded-[3px] border p-1.5"
          style={{
            backgroundColor: LIGHT_PALETTE.surface,
            borderColor: LIGHT_PALETTE.rule,
          }}
        >
          <span
            className="block h-1.5 w-7 rounded-full"
            style={{ backgroundColor: LIGHT_PALETTE.ink }}
          />
        </div>
      </div>

      <div
        className="flex flex-col justify-between p-2"
        style={{ backgroundColor: DARK_PALETTE.paper }}
      >
        <div className="flex items-center gap-1">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: DARK_PALETTE.accent }}
          />
          <span
            className="h-1.5 w-6 rounded-full"
            style={{ backgroundColor: DARK_PALETTE.ink }}
          />
        </div>
        <div
          className="rounded-[3px] border p-1.5"
          style={{
            backgroundColor: DARK_PALETTE.surface,
            borderColor: DARK_PALETTE.rule,
          }}
        >
          <span
            className="block h-1.5 w-7 rounded-full"
            style={{ backgroundColor: DARK_PALETTE.ink }}
          />
        </div>
      </div>
    </div>
  );
}

export function AppearanceSettingsSection({
  preferences,
  onUpdatePreferences,
}: AppearanceSettingsSectionProps) {
  const [syncError, setSyncError] = useState<string | null>(null);

  const applyPreferencePatch = async (patch: Partial<UserPreferences>) => {
    setSyncError(null);
    try {
      const res = await onUpdatePreferences(patch);
      if (!res.ok) {
        setSyncError(formatSyncFailureMessage(res.error));
      }
    } catch {
      setSyncError(formatSyncFailureMessage());
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {syncError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--color-danger)]"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{syncError}</span>
        </div>
      )}
      {/* Card 1: Theme */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Theme
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Choose your workspace palette. Header quick-toggle switches between Light and Dark.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2">
          {THEME_OPTIONS.map((opt) => {
            const isSelected = preferences.theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => void applyPreferencePatch({ theme: opt.id })}
                className={`flex flex-col gap-2.5 rounded-[var(--radius-md)] border p-3 text-left transition-colors ${
                  isSelected
                    ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                    : "border-[var(--color-rule)] bg-[var(--color-surface)] hover:border-[var(--color-rule-strong)] hover:bg-[var(--color-paper-2)]"
                }`}
              >
                {opt.id === "system" ? (
                  <SystemSplitPreview />
                ) : opt.id === "light" ? (
                  <ThemePreviewFrame palette={LIGHT_PALETTE} />
                ) : opt.id === "dark" ? (
                  <ThemePreviewFrame palette={DARK_PALETTE} />
                ) : (
                  <ThemePreviewFrame palette={HER_PALETTE} />
                )}

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[var(--color-ink)]">
                      {opt.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                      {opt.description}
                    </div>
                  </div>

                  {isSelected && (
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-ink)]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Card 2: Motion */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Motion
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Control transitions and animations throughout the workspace.
          </p>
        </div>

        <div className="p-5">
          <div
            role="group"
            aria-label="Reduced motion"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            {MOTION_OPTIONS.map((opt) => {
              const isSelected = preferences.reducedMotion === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    void applyPreferencePatch({ reducedMotion: opt.id })
                  }
                  className={`flex flex-col gap-1 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-left transition-colors ${
                    isSelected
                      ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
                      : "border-[var(--color-rule)] bg-[var(--color-paper-2)] hover:border-[var(--color-rule-strong)] hover:bg-[var(--color-surface)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--color-ink)]">
                      {opt.label}
                    </span>
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--color-muted)]">
                    {opt.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
