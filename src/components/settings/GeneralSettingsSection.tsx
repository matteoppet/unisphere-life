import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { Button } from "@heroui/react";
import {
  COUNTRY_PRESET_MAP,
  resolveGradingSystem,
  sanitizeCustomGrading,
} from "../../utils/gradingSystems.js";
import { clampProgramYears } from "../../utils/courseMetadata.js";
import { formatSyncFailureMessage, type CardStatus } from "./settingsStatus";
import type {
  ResolvedGradingSystem,
  StartOfWeekPreference,
  StudyViewMode,
  UserPreferences,
  UserProfileMeta,
} from "@/types/academic";

interface GeneralSettingsSectionProps {
  profileMeta: UserProfileMeta;
  preferences: UserPreferences;
  gradingSystem: ResolvedGradingSystem;
  onUpdateProfileMeta: (
    patch: Partial<UserProfileMeta>
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdatePreferences: (
    patch: Partial<UserPreferences>
  ) => Promise<{ ok: boolean; error?: string }>;
}

interface CountryOption {
  code: string;
  label: string;
}

const COUNTRY_OPTIONS: readonly CountryOption[] = [
  { code: "IT", label: "Italy (0–30, /110, CFU)" },
  { code: "US", label: "United States (4.0 GPA, Credits)" },
  { code: "GB", label: "United Kingdom (0–100%, Credits)" },
  { code: "DE", label: "Germany (1.0–5.0, ECTS)" },
  { code: "FR", label: "France (0–20, ECTS)" },
  { code: "ES", label: "Spain (0–10, ECTS)" },
  { code: "NL", label: "Netherlands (1–10, ECTS)" },
  { code: "CH", label: "Switzerland (1–6, ECTS)" },
  { code: "CA", label: "Canada (4.0 GPA, Credits)" },
  { code: "AU", label: "Australia (0–100%, CP)" },
  { code: "CUSTOM", label: "Other / Custom scale" },
];

const STUDENT_ID_LABELS: Readonly<Record<string, string>> = {
  IT: "Matricola / Student ID",
  DE: "Matrikelnummer / Student ID",
  FR: "Numéro Étudiant / Student ID",
  ES: "NIA / Student ID",
  NL: "Studentnummer / Student ID",
  CH: "Legi / Student ID",
};

const STUDY_VIEW_OPTIONS: readonly { value: StudyViewMode; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];

function parseStrictNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed || !/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function parseStrictInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) ? n : null;
}

function readCustomFieldStrings(custom: Record<string, unknown> | null) {
  const clean = sanitizeCustomGrading(custom);
  return {
    countryName: String(clean?.countryName ?? ""),
    direction: (clean?.direction === "desc" ? "desc" : "asc") as "asc" | "desc",
    min: String(clean?.min ?? 0),
    max: String(clean?.max ?? 100),
    passing: String(clean?.passing ?? 50),
    isPercentage: Boolean(clean?.isPercentage ?? true),
    creditLabel: String(clean?.creditLabel ?? "Credits"),
    midtermLabel: String(clean?.midtermLabel ?? "Midterm"),
  };
}

function formatScaleSummaryText(sys: ResolvedGradingSystem): string {
  const label = sys.code === "CUSTOM" ? sys.name : `${sys.name} (${sys.code})`;
  if (sys.archetype === "letter-gpa") {
    return `${label} · Letter A+–F / 0.0–4.0 GPA · Pass ≥ ${sys.passing} · ${sys.creditLabel} · ${sys.midtermLabel}`;
  }
  const suffix = sys.isPercentage ? "%" : "";
  const passOp = sys.direction === "desc" ? "≤" : "≥";
  const dirText = sys.direction === "desc" ? " (lower is better)" : "";
  return `${label} · ${sys.min}${suffix}–${sys.max}${suffix}${dirText}, pass ${passOp} ${sys.passing}${suffix} · ${sys.creditLabel} · ${sys.midtermLabel}`;
}

export function GeneralSettingsSection({
  profileMeta,
  preferences,
  gradingSystem,
  onUpdateProfileMeta,
  onUpdatePreferences,
}: GeneralSettingsSectionProps) {
  // Card 1: Academic Profile
  const [institution, setInstitution] = useState(profileMeta.institution);
  const [degreeName, setDegreeName] = useState(profileMeta.degreeName);
  const [degreeType, setDegreeType] = useState(profileMeta.degreeType);
  const [programLength, setProgramLength] = useState(
    profileMeta.programLengthYears !== null
      ? String(profileMeta.programLengthYears)
      : ""
  );
  const [targetCredits, setTargetCredits] = useState(
    String(profileMeta.totalTargetCFU)
  );
  const [thesisPoints, setThesisPoints] = useState(
    profileMeta.thesisPointsExpected !== null
      ? String(profileMeta.thesisPointsExpected)
      : ""
  );
  const [studentId, setStudentId] = useState(profileMeta.studentId);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<CardStatus>(null);

  useEffect(() => {
    setInstitution(profileMeta.institution);
    setDegreeName(profileMeta.degreeName);
    setDegreeType(profileMeta.degreeType);
    setProgramLength(
      profileMeta.programLengthYears !== null
        ? String(profileMeta.programLengthYears)
        : ""
    );
    setTargetCredits(String(profileMeta.totalTargetCFU));
    setThesisPoints(
      profileMeta.thesisPointsExpected !== null
        ? String(profileMeta.thesisPointsExpected)
        : ""
    );
    setStudentId(profileMeta.studentId);
  }, [
    profileMeta.institution,
    profileMeta.degreeName,
    profileMeta.degreeType,
    profileMeta.programLengthYears,
    profileMeta.totalTargetCFU,
    profileMeta.thesisPointsExpected,
    profileMeta.studentId,
  ]);

  // Card 2: Country & Grading System
  const initialCustom = useMemo(
    () => readCustomFieldStrings(profileMeta.customGrading),
    [profileMeta.customGrading]
  );
  const [selectedCountry, setSelectedCountry] = useState(
    profileMeta.country in COUNTRY_PRESET_MAP ? profileMeta.country : "IT"
  );
  const [customCountryName, setCustomCountryName] = useState(
    initialCustom.countryName
  );
  const [customDirection, setCustomDirection] = useState<"asc" | "desc">(
    initialCustom.direction
  );
  const [customMin, setCustomMin] = useState(initialCustom.min);
  const [customMax, setCustomMax] = useState(initialCustom.max);
  const [customPassing, setCustomPassing] = useState(initialCustom.passing);
  const [customIsPercentage, setCustomIsPercentage] = useState<boolean>(
    initialCustom.isPercentage
  );
  const [customCreditLabel, setCustomCreditLabel] = useState(
    initialCustom.creditLabel
  );
  const [customMidtermLabel, setCustomMidtermLabel] = useState(
    initialCustom.midtermLabel
  );
  const [savingGrading, setSavingGrading] = useState(false);
  const [gradingStatus, setGradingStatus] = useState<CardStatus>(null);

  useEffect(() => {
    setSelectedCountry(
      profileMeta.country in COUNTRY_PRESET_MAP ? profileMeta.country : "IT"
    );
    const nextCustom = readCustomFieldStrings(profileMeta.customGrading);
    setCustomCountryName(nextCustom.countryName);
    setCustomDirection(nextCustom.direction);
    setCustomMin(nextCustom.min);
    setCustomMax(nextCustom.max);
    setCustomPassing(nextCustom.passing);
    setCustomIsPercentage(nextCustom.isPercentage);
    setCustomCreditLabel(nextCustom.creditLabel);
    setCustomMidtermLabel(nextCustom.midtermLabel);
  }, [profileMeta.country, profileMeta.customGrading]);

  // Card 3: Calendar & Workspace Defaults
  const [startOfWeek, setStartOfWeek] = useState<StartOfWeekPreference>(
    preferences.startOfWeek
  );
  const [defaultStudyView, setDefaultStudyView] = useState<StudyViewMode>(
    preferences.defaultStudyView
  );
  const [urgentDaysStr, setUrgentDaysStr] = useState(
    String(preferences.examUrgentDays)
  );
  const [warnDaysStr, setWarnDaysStr] = useState(
    String(preferences.examWarnDays)
  );
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [defaultsStatus, setDefaultsStatus] = useState<CardStatus>(null);

  useEffect(() => {
    setStartOfWeek(preferences.startOfWeek);
    setDefaultStudyView(preferences.defaultStudyView);
    setUrgentDaysStr(String(preferences.examUrgentDays));
    setWarnDaysStr(String(preferences.examWarnDays));
  }, [
    preferences.startOfWeek,
    preferences.defaultStudyView,
    preferences.examUrgentDays,
    preferences.examWarnDays,
  ]);

  const previewGradingSystem = useMemo<ResolvedGradingSystem>(() => {
    if (selectedCountry !== "CUSTOM") {
      return resolveGradingSystem(selectedCountry) as ResolvedGradingSystem;
    }
    const minNum = parseStrictNumber(customMin);
    const maxNum = parseStrictNumber(customMax);
    const passNum = parseStrictNumber(customPassing);
    const sanitized = sanitizeCustomGrading({
      countryName: customCountryName,
      direction: customDirection,
      min: minNum ?? 0,
      max: maxNum ?? 100,
      passing: passNum ?? 50,
      isPercentage: customIsPercentage,
      creditLabel: customCreditLabel,
      midtermLabel: customMidtermLabel,
    });
    return resolveGradingSystem({
      country: "CUSTOM",
      customGrading: sanitized,
    }) as ResolvedGradingSystem;
  }, [
    selectedCountry,
    customCountryName,
    customDirection,
    customMin,
    customMax,
    customPassing,
    customIsPercentage,
    customCreditLabel,
    customMidtermLabel,
  ]);

  const studentIdLabel =
    STUDENT_ID_LABELS[gradingSystem.code] ?? "Student ID";

  const hasLegacyDegreeType =
    Boolean(degreeType.trim()) &&
    !gradingSystem.degreeTypes.some((d) => d.value === degreeType);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileStatus(null);

    const parsedCredits = parseStrictInt(targetCredits);
    if (parsedCredits === null || parsedCredits < 30 || parsedCredits > 600) {
      setProfileStatus({
        kind: "error",
        text: `Target ${gradingSystem.creditLabel} must be a whole number between 30 and 600.`,
      });
      return;
    }

    let nextThesis: number | null = null;
    if (thesisPoints.trim() !== "") {
      const parsedThesis = parseStrictNumber(thesisPoints);
      if (parsedThesis === null || parsedThesis < 0 || parsedThesis > 100) {
        setProfileStatus({
          kind: "error",
          text: "Expected thesis points must be between 0 and 100.",
        });
        return;
      }
      nextThesis = Math.round(parsedThesis * 100) / 100;
    }

    let nextProgramYears: number | null = null;
    if (programLength !== "") {
      const parsedYears = parseStrictInt(programLength);
      if (parsedYears === null || parsedYears < 1 || parsedYears > 6) {
        setProfileStatus({
          kind: "error",
          text: "Program length must be between 1 and 6 years.",
        });
        return;
      }
      nextProgramYears = clampProgramYears(parsedYears, 3);
    }

    setSavingProfile(true);
    try {
      const res = await onUpdateProfileMeta({
        institution: institution.trim().slice(0, 160),
        degreeName: degreeName.trim().slice(0, 160),
        degreeType: degreeType.trim().slice(0, 64),
        programLengthYears: nextProgramYears,
        totalTargetCFU: parsedCredits,
        thesisPointsExpected: nextThesis,
        studentId: studentId.trim().slice(0, 64),
      });
      if (res.ok) {
        setProfileStatus({
          kind: "saved",
          text: "Academic profile saved.",
        });
      } else {
        setProfileStatus({
          kind: "error",
          text: res.error || "Could not save academic profile.",
        });
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveGrading = async (e: React.FormEvent) => {
    e.preventDefault();
    setGradingStatus(null);

    let nextCustomGrading: Record<string, unknown> | null = null;
    if (selectedCountry === "CUSTOM") {
      const minNum = parseStrictNumber(customMin);
      const maxNum = parseStrictNumber(customMax);
      const passNum = parseStrictNumber(customPassing);

      if (minNum === null || minNum < 0 || minNum > 999) {
        setGradingStatus({
          kind: "error",
          text: "Custom minimum grade must be between 0 and 999.",
        });
        return;
      }
      if (maxNum === null || maxNum < 1 || maxNum > 1000 || maxNum <= minNum) {
        setGradingStatus({
          kind: "error",
          text: "Custom maximum grade must be greater than minimum (up to 1000).",
        });
        return;
      }
      if (passNum === null || passNum < minNum || passNum > maxNum) {
        setGradingStatus({
          kind: "error",
          text: `Passing grade must be between ${minNum} and ${maxNum}.`,
        });
        return;
      }

      nextCustomGrading = sanitizeCustomGrading({
        countryName: customCountryName,
        direction: customDirection,
        min: minNum,
        max: maxNum,
        passing: passNum,
        isPercentage: customIsPercentage,
        creditLabel: customCreditLabel,
        midtermLabel: customMidtermLabel,
      });
    }

    setSavingGrading(true);
    try {
      const res = await onUpdateProfileMeta({
        country: selectedCountry,
        customGrading: nextCustomGrading,
      });
      if (res.ok) {
        setGradingStatus({
          kind: "saved",
          text: "Grading system saved.",
        });
      } else {
        setGradingStatus({
          kind: "error",
          text: res.error || "Could not save grading system.",
        });
      }
    } finally {
      setSavingGrading(false);
    }
  };

  const handleSaveDefaults = async (e: React.FormEvent) => {
    e.preventDefault();
    setDefaultsStatus(null);

    const urgent = parseStrictInt(urgentDaysStr);
    if (urgent === null || urgent < 1 || urgent > 30) {
      setDefaultsStatus({
        kind: "error",
        text: "Urgent exam threshold must be a whole number between 1 and 30 days.",
      });
      return;
    }

    const warn = parseStrictInt(warnDaysStr);
    if (warn === null || warn < 2 || warn > 90) {
      setDefaultsStatus({
        kind: "error",
        text: "Upcoming warning threshold must be a whole number between 2 and 90 days.",
      });
      return;
    }

    if (warn <= urgent) {
      setDefaultsStatus({
        kind: "error",
        text: "Warning threshold must be strictly greater than the urgent threshold.",
      });
      return;
    }

    setSavingDefaults(true);
    try {
      const res = await onUpdatePreferences({
        startOfWeek,
        defaultStudyView,
        examUrgentDays: urgent,
        examWarnDays: warn,
      });
      if (res.ok) {
        setDefaultsStatus({
          kind: "saved",
          text: "Workspace defaults saved.",
        });
      } else {
        setDefaultsStatus({
          kind: "error",
          text: formatSyncFailureMessage(res.error),
        });
      }
    } catch {
      setDefaultsStatus({
        kind: "error",
        text: "Could not save workspace defaults.",
      });
    } finally {
      setSavingDefaults(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Card 1: Academic Profile */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Academic profile
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            University, degree structure, and credit targets used across Courses and Exams.
          </p>
        </div>

        <form onSubmit={handleSaveProfile} noValidate className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-institution"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                University / Institution
              </label>
              <input
                id="settings-institution"
                type="text"
                maxLength={160}
                value={institution}
                onChange={(e) => {
                  setInstitution(e.target.value);
                  setProfileStatus(null);
                }}
                placeholder={gradingSystem.placeholders.institution}
                className="gh-input"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-degree-name"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Degree name
              </label>
              <input
                id="settings-degree-name"
                type="text"
                maxLength={160}
                value={degreeName}
                onChange={(e) => {
                  setDegreeName(e.target.value);
                  setProfileStatus(null);
                }}
                placeholder={gradingSystem.placeholders.degreeName}
                className="gh-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-degree-type"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Degree type
              </label>
              <select
                id="settings-degree-type"
                value={degreeType}
                onChange={(e) => {
                  setDegreeType(e.target.value);
                  setProfileStatus(null);
                }}
                className="gh-select w-full"
              >
                <option value="">Select degree type…</option>
                {hasLegacyDegreeType && (
                  <option value={degreeType}>{degreeType}</option>
                )}
                {gradingSystem.degreeTypes.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    {dt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-program-length"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Program length
              </label>
              <select
                id="settings-program-length"
                value={programLength}
                onChange={(e) => {
                  setProgramLength(e.target.value);
                  setProfileStatus(null);
                }}
                className="gh-select w-full"
              >
                <option value="">Not specified</option>
                {[1, 2, 3, 4, 5, 6].map((yrs) => (
                  <option key={yrs} value={String(yrs)}>
                    {yrs === 1 ? "1 year" : `${yrs} years`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-target-credits"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Target {gradingSystem.creditLabel}
              </label>
              <input
                id="settings-target-credits"
                type="number"
                min={30}
                max={600}
                step={1}
                value={targetCredits}
                onChange={(e) => {
                  setTargetCredits(e.target.value);
                  setProfileStatus(null);
                }}
                className="gh-input font-mono-tabular"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-thesis-points"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Expected thesis points (optional)
              </label>
              <input
                id="settings-thesis-points"
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={thesisPoints}
                onChange={(e) => {
                  setThesisPoints(e.target.value);
                  setProfileStatus(null);
                }}
                placeholder="0–100"
                className="gh-input font-mono-tabular"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-student-id"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                {studentIdLabel}
              </label>
              <input
                id="settings-student-id"
                type="text"
                maxLength={64}
                value={studentId}
                onChange={(e) => {
                  setStudentId(e.target.value);
                  setProfileStatus(null);
                }}
                placeholder={gradingSystem.placeholders.studentId}
                className="gh-input font-mono-tabular"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
            <div className="min-h-[20px] text-xs">
              {profileStatus && (
                <span
                  role={profileStatus.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    profileStatus.kind === "error"
                      ? "text-[var(--color-danger)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {profileStatus.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{profileStatus.text}</span>
                </span>
              )}
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isDisabled={savingProfile}
              className="h-[34px] px-4 text-xs font-medium"
            >
              {savingProfile ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </form>
      </section>

      {/* Card 2: Country & Grading System */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Country &amp; grading system
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Sets grade validation, weighted averages, credit labels, and midterm terminology.
          </p>
        </div>

        <form onSubmit={handleSaveGrading} noValidate className="flex flex-col gap-4 p-5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="settings-country"
              className="text-xs font-medium text-[var(--color-ink-2)]"
            >
              Country / scale preset
            </label>
            <select
              id="settings-country"
              value={selectedCountry}
              onChange={(e) => {
                setSelectedCountry(e.target.value);
                setGradingStatus(null);
              }}
              className="gh-select w-full"
            >
              {COUNTRY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-2.5 text-xs">
            <div className="font-medium text-[var(--color-ink)]">
              Active scale preview
            </div>
            <div className="font-mono-tabular mt-0.5 text-[var(--color-ink-2)]">
              {formatScaleSummaryText(previewGradingSystem)}
            </div>
          </div>

          {selectedCountry === "CUSTOM" && (
            <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-4">
              <div className="text-xs font-semibold text-[var(--color-ink)]">
                Custom scale builder
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-custom-country"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Country / region name
                  </label>
                  <input
                    id="settings-custom-country"
                    type="text"
                    maxLength={60}
                    value={customCountryName}
                    onChange={(e) => {
                      setCustomCountryName(e.target.value);
                      setGradingStatus(null);
                    }}
                    placeholder="e.g. Brazil, Poland"
                    className="gh-input"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-custom-direction"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Scale direction
                  </label>
                  <select
                    id="settings-custom-direction"
                    value={customDirection}
                    onChange={(e) => {
                      setCustomDirection(
                        e.target.value === "desc" ? "desc" : "asc"
                      );
                      setGradingStatus(null);
                    }}
                    className="gh-select w-full"
                  >
                    <option value="asc">Higher is better</option>
                    <option value="desc">Lower is better</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-custom-min"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Min grade
                  </label>
                  <input
                    id="settings-custom-min"
                    type="number"
                    step="0.1"
                    min={0}
                    max={999}
                    value={customMin}
                    onChange={(e) => {
                      setCustomMin(e.target.value);
                      setGradingStatus(null);
                    }}
                    className="gh-input font-mono-tabular"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-custom-max"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Max grade
                  </label>
                  <input
                    id="settings-custom-max"
                    type="number"
                    step="0.1"
                    min={1}
                    max={1000}
                    value={customMax}
                    onChange={(e) => {
                      setCustomMax(e.target.value);
                      setGradingStatus(null);
                    }}
                    className="gh-input font-mono-tabular"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-custom-passing"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Passing grade
                  </label>
                  <input
                    id="settings-custom-passing"
                    type="number"
                    step="0.1"
                    value={customPassing}
                    onChange={(e) => {
                      setCustomPassing(e.target.value);
                      setGradingStatus(null);
                    }}
                    className="gh-input font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-custom-credit-label"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Credit unit label
                  </label>
                  <input
                    id="settings-custom-credit-label"
                    type="text"
                    maxLength={24}
                    value={customCreditLabel}
                    onChange={(e) => {
                      setCustomCreditLabel(e.target.value);
                      setGradingStatus(null);
                    }}
                    placeholder="Credits"
                    className="gh-input"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="settings-custom-midterm-label"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Split-exam label
                  </label>
                  <input
                    id="settings-custom-midterm-label"
                    type="text"
                    maxLength={32}
                    value={customMidtermLabel}
                    onChange={(e) => {
                      setCustomMidtermLabel(e.target.value);
                      setGradingStatus(null);
                    }}
                    placeholder="Midterm"
                    className="gh-input"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[var(--color-ink-2)]">
                <input
                  type="checkbox"
                  checked={customIsPercentage}
                  onChange={(e) => {
                    setCustomIsPercentage(e.target.checked);
                    setGradingStatus(null);
                  }}
                />
                <span>Display grades as percentage</span>
              </label>
            </div>
          )}

          <p className="text-xs text-[var(--color-muted)]">
            Switching grading scales updates display and validation rules without converting or clamping historical grades.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
            <div className="min-h-[20px] text-xs">
              {gradingStatus && (
                <span
                  role={gradingStatus.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    gradingStatus.kind === "error"
                      ? "text-[var(--color-danger)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {gradingStatus.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{gradingStatus.text}</span>
                </span>
              )}
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isDisabled={savingGrading}
              className="h-[34px] px-4 text-xs font-medium"
            >
              {savingGrading ? "Saving…" : "Save grading system"}
            </Button>
          </div>
        </form>
      </section>

      {/* Card 3: Calendar & Workspace Defaults */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Calendar &amp; workspace defaults
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Solo calendar alignment, default Study log time scale, and exam urgency thresholds.
          </p>
        </div>

        <form onSubmit={handleSaveDefaults} noValidate className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--color-ink-2)]">
                Start of week
              </span>
              <div
                role="group"
                aria-label="Start of week"
                className="grid grid-cols-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0.5"
              >
                {(
                  [
                    { value: "mon", label: "Monday" },
                    { value: "sun", label: "Sunday" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={startOfWeek === opt.value}
                    onClick={() => {
                      setStartOfWeek(opt.value);
                      setDefaultsStatus(null);
                    }}
                    className={`rounded-[var(--radius-sm)] py-1.5 text-xs font-medium ${
                      startOfWeek === opt.value
                        ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                        : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[var(--color-muted)]">
                Applies to your solo Dashboard &amp; Study log. Squad leaderboards stay Monday–Sunday.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--color-ink-2)]">
                Default Study log view
              </span>
              <div
                role="group"
                aria-label="Default Study log view"
                className="grid grid-cols-4 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0.5"
              >
                {STUDY_VIEW_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={defaultStudyView === opt.value}
                    onClick={() => {
                      setDefaultStudyView(opt.value);
                      setDefaultsStatus(null);
                    }}
                    className={`rounded-[var(--radius-sm)] py-1.5 text-xs font-medium ${
                      defaultStudyView === opt.value
                        ? "bg-[var(--color-surface)] text-[var(--color-ink)]"
                        : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[var(--color-muted)]">
                Used whenever you open Study log from navigation.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-urgent-days"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Urgent exam badge threshold (days)
              </label>
              <input
                id="settings-urgent-days"
                type="number"
                min={1}
                max={30}
                step={1}
                value={urgentDaysStr}
                onChange={(e) => {
                  setUrgentDaysStr(e.target.value);
                  setDefaultsStatus(null);
                }}
                className="gh-input font-mono-tabular"
              />
              <span className="text-[11px] text-[var(--color-muted)]">
                Highlights exams due within this many days in red (1–30).
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-warn-days"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Soon exam badge threshold (days)
              </label>
              <input
                id="settings-warn-days"
                type="number"
                min={2}
                max={90}
                step={1}
                value={warnDaysStr}
                onChange={(e) => {
                  setWarnDaysStr(e.target.value);
                  setDefaultsStatus(null);
                }}
                className="gh-input font-mono-tabular"
              />
              <span className="text-[11px] text-[var(--color-muted)]">
                Highlights upcoming exams in amber (2–90, must exceed urgent days).
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
            <div className="min-h-[20px] text-xs">
              {defaultsStatus && (
                <span
                  role={defaultsStatus.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    defaultsStatus.kind === "error"
                      ? "text-[var(--color-danger)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {defaultsStatus.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{defaultsStatus.text}</span>
                </span>
              )}
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isDisabled={savingDefaults}
              className="h-[34px] px-4 text-xs font-medium"
            >
              {savingDefaults ? "Saving…" : "Save defaults"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
