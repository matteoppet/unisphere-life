import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Download,
  FileUp,
  Upload,
} from "lucide-react";
import { Button, Modal } from "@heroui/react";
import { ToggleSwitch } from "@/components/ui/WorkspaceControls";
import { toISODate } from "@/lib/dateUtils";
import {
  MAX_IMPORT_BYTES,
  buildExamsIcs,
  buildJsonBackupPayload,
  buildStudyLogsCsv,
  parseAndValidateBackupJson,
  type BackupProfile,
  type ValidatedBackup,
} from "@/utils/dataExport.js";
import { formatSyncFailureMessage, type CardStatus } from "./settingsStatus";
import type {
  AcademicData,
  UserPreferences,
  UserProfileMeta,
} from "@/types/academic";

interface DataPrivacySettingsSectionProps {
  data: AcademicData;
  profileMeta: UserProfileMeta;
  preferences: UserPreferences;
  onUpdatePreferences: (
    patch: Partial<UserPreferences>
  ) => Promise<{ ok: boolean; error?: string }>;
  onSetSocialDiscoveryEnabled?: (
    enabled: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onImportWorkspaceBackup: (
    backup: ValidatedBackup,
    mode: "merge" | "replace"
  ) => Promise<{ ok: boolean; error?: string }>;
}

function formatCountLabel(
  count: number,
  singular: string,
  plural: string
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function DataPrivacySettingsSection({
  data,
  profileMeta,
  preferences,
  onUpdatePreferences,
  onSetSocialDiscoveryEnabled,
  onImportWorkspaceBackup,
}: DataPrivacySettingsSectionProps) {
  // Card 1: Squads & Friends Privacy
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [privacyStatus, setPrivacyStatus] = useState<CardStatus>(null);

  // Card 2: Export Data
  const [exportStatus, setExportStatus] = useState<CardStatus>(null);
  const revokeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const timerId of revokeTimersRef.current) {
        window.clearTimeout(timerId);
      }
      revokeTimersRef.current = [];
    };
  }, []);

  // Card 3: Import Backup
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>("");
  const [parsedBackup, setParsedBackup] = useState<ValidatedBackup | null>(null);
  const [importingMode, setImportingMode] = useState<"merge" | "replace" | null>(
    null
  );
  const [importStatus, setImportStatus] = useState<CardStatus>(null);
  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  const upcomingIcsCheck = useMemo(
    () => buildExamsIcs(data.exams, data.courses),
    [data.exams, data.courses]
  );
  const hasUpcomingDatedExams = upcomingIcsCheck.includes("BEGIN:VEVENT");

  const triggerBlobDownload = (
    content: string,
    mimeType: string,
    filename: string
  ) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    const timerId = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      revokeTimersRef.current = revokeTimersRef.current.filter(
        (id) => id !== timerId
      );
    }, 1000);
    revokeTimersRef.current.push(timerId);
  };

  const handleToggleHideLiveStatus = async () => {
    const nextValue = !preferences.hideLiveStatus;
    setPrivacyStatus(null);
    setSavingPrivacy(true);
    try {
      const res = await onUpdatePreferences({ hideLiveStatus: nextValue });
      if (res.ok) {
        setPrivacyStatus({
          kind: "saved",
          text: nextValue
            ? "Live study status hidden — you appear Offline across Squads and Friends."
            : "Live study status visible — active sessions sync to Squads and Friends.",
        });
      } else {
        setPrivacyStatus({
          kind: "error",
          text: formatSyncFailureMessage(res.error),
        });
      }
    } catch (err: unknown) {
      setPrivacyStatus({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "Could not update live presence setting.",
      });
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleToggleSocialDiscovery = async () => {
    const nextValue = !preferences.socialDiscoveryEnabled;
    setPrivacyStatus(null);
    setSavingPrivacy(true);
    try {
      const res = onSetSocialDiscoveryEnabled
        ? await onSetSocialDiscoveryEnabled(nextValue)
        : await onUpdatePreferences({ socialDiscoveryEnabled: nextValue });
      if (res.ok) {
        setPrivacyStatus({
          kind: "saved",
          text: nextValue
            ? "Squads & Friends enabled — classmates with your exact email can send requests."
            : "Squads & Friends disabled — your lookup entry and friend profile have been deleted.",
        });
      } else {
        setPrivacyStatus({
          kind: "error",
          text: formatSyncFailureMessage(res.error),
        });
      }
    } catch (err: unknown) {
      setPrivacyStatus({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "Could not update Squads & Friends visibility.",
      });
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleExportJson = () => {
    setExportStatus(null);
    const dateStamp = toISODate(new Date());
    const filename = `unisphere-backup-${dateStamp}.json`;
    const backupProfile: BackupProfile = {
      name: profileMeta.name,
      institution: profileMeta.institution,
      degreeName: profileMeta.degreeName,
      degreeType: profileMeta.degreeType,
      degreeLevel: profileMeta.degreeLevel,
      programLengthYears: profileMeta.programLengthYears,
      totalTargetCFU: profileMeta.totalTargetCFU,
      thesisPointsExpected: profileMeta.thesisPointsExpected,
      studentId: profileMeta.studentId,
      country: profileMeta.country,
      customGrading: profileMeta.customGrading,
      weeklyGoalHours: profileMeta.weeklyGoalHours,
    };

    const payload = buildJsonBackupPayload({
      profile: backupProfile,
      preferences,
      courses: data.courses,
      sessions: data.sessions,
      exams: data.exams,
      schoolLinks: data.schoolLinks,
    });

    triggerBlobDownload(
      JSON.stringify(payload, null, 2),
      "application/json;charset=utf-8",
      filename
    );
    setExportStatus({
      kind: "saved",
      text: `Downloaded ${filename}.`,
    });
  };

  const handleExportCsv = () => {
    setExportStatus(null);
    const dateStamp = toISODate(new Date());
    const filename = `unisphere-study-logs-${dateStamp}.csv`;
    const csv = buildStudyLogsCsv(data.sessions, data.courses);

    triggerBlobDownload(csv, "text/csv;charset=utf-8", filename);
    setExportStatus({
      kind: "saved",
      text: `Downloaded ${filename}.`,
    });
  };

  const handleExportIcs = () => {
    setExportStatus(null);
    const ics = buildExamsIcs(data.exams, data.courses, new Date());
    if (!ics.includes("BEGIN:VEVENT")) {
      setExportStatus({
        kind: "error",
        text: "No upcoming dated exams available to export.",
      });
      return;
    }
    const dateStamp = toISODate(new Date());
    const filename = `unisphere-exams-${dateStamp}.ics`;
    triggerBlobDownload(ics, "text/calendar;charset=utf-8", filename);
    setExportStatus({
      kind: "saved",
      text: `Downloaded ${filename}.`,
    });
  };

  const handleBackupFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setImportStatus(null);
    setReplaceError(null);
    setSelectedFileName(file.name);

    if (file.size > MAX_IMPORT_BYTES) {
      setParsedBackup(null);
      setImportStatus({
        kind: "error",
        text: "Backup file exceeds the maximum allowed size of 5 MB.",
      });
      return;
    }

    let rawText = "";
    try {
      rawText = await file.text();
    } catch {
      setParsedBackup(null);
      setImportStatus({
        kind: "error",
        text: "Could not read the selected file.",
      });
      return;
    }

    const result = parseAndValidateBackupJson(rawText, file.size);
    if (!result.ok) {
      setParsedBackup(null);
      setImportStatus({
        kind: "error",
        text: result.error,
      });
      return;
    }

    setParsedBackup(result.data);
  };

  const clearSelectedBackup = () => {
    setParsedBackup(null);
    setSelectedFileName("");
    setImportStatus(null);
    setReplaceError(null);
  };

  const handleMergeImport = async () => {
    if (!parsedBackup) return;
    setImportStatus(null);
    setImportingMode("merge");
    try {
      const res = await onImportWorkspaceBackup(parsedBackup, "merge");
      setParsedBackup(null);
      setSelectedFileName("");
      if (res.ok) {
        setImportStatus({
          kind: "saved",
          text: "Backup merged into your current workspace (existing items, profile, and settings untouched).",
        });
      } else {
        setImportStatus({
          kind: "error",
          text: formatSyncFailureMessage(res.error, "Backup merged locally"),
        });
      }
    } catch (err: unknown) {
      setImportStatus({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "Could not merge backup into your workspace.",
      });
    } finally {
      setImportingMode(null);
    }
  };

  const handleConfirmReplaceImport = async () => {
    if (!parsedBackup) return;
    setReplaceError(null);
    setImportStatus(null);
    setImportingMode("replace");
    try {
      const res = await onImportWorkspaceBackup(parsedBackup, "replace");
      setReplaceModalOpen(false);
      setParsedBackup(null);
      setSelectedFileName("");
      if (res.ok) {
        setImportStatus({
          kind: "saved",
          text: "Workspace, academic profile, and settings replaced from backup.",
        });
      } else {
        setImportStatus({
          kind: "error",
          text: formatSyncFailureMessage(res.error, "Workspace replaced locally"),
        });
      }
    } catch (err: unknown) {
      setReplaceError(
        err instanceof Error && err.message
          ? err.message
          : "Could not replace workspace from backup."
      );
    } finally {
      setImportingMode(null);
    }
  };

  const includesProfile = Boolean(
    parsedBackup?.profile && Object.keys(parsedBackup.profile).length > 0
  );
  const includesPreferences = Boolean(parsedBackup?.preferences);
  const countsPreview = parsedBackup
    ? `${formatCountLabel(parsedBackup.courses.length, "course", "courses")}, ${formatCountLabel(parsedBackup.sessions.length, "study session", "study sessions")}, ${formatCountLabel(parsedBackup.exams.length, "exam", "exams")}, ${formatCountLabel(parsedBackup.schoolLinks.length, "school link", "school links")}`
    : "";

  return (
    <div className="flex flex-col gap-5">
      {/* Card 1: Squads & Friends Privacy */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Squads &amp; Friends privacy
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Control whether Squad members and Friends can see your online and studying presence.
          </p>
        </div>

        <div className="flex flex-col gap-3 p-5">
          <ToggleSwitch
            checked={preferences.socialDiscoveryEnabled}
            disabled={savingPrivacy}
            onChange={() => void handleToggleSocialDiscovery()}
            label="Enable Squads & Friends discoverability"
            description="When off, your account is completely invisible from friend lookups and public friend profiles. Turning this off deletes your lookup entry immediately."
          />

          <div className="border-t border-[var(--color-rule)] pt-3">
            <ToggleSwitch
              checked={preferences.hideLiveStatus}
              disabled={savingPrivacy}
              onChange={() => void handleToggleHideLiveStatus()}
              label="Hide live study status"
              description="Sets your status to Offline and hides live studying indicators and active course labels across Squads and Friends without leaving any Squad."
            />
          </div>

          {privacyStatus && (
            <div className="border-t border-[var(--color-rule)] pt-3 text-xs">
              <span
                role={privacyStatus.kind === "error" ? "alert" : "status"}
                className={`inline-flex items-center gap-1.5 font-medium ${
                  privacyStatus.kind === "error"
                    ? "text-[var(--color-danger)]"
                    : "text-[var(--color-success)]"
                }`}
              >
                {privacyStatus.kind === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{privacyStatus.text}</span>
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Card 2: Export Data */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Export data
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Download your academic workspace backup, study log spreadsheet, or upcoming exam calendar.
          </p>
        </div>

        <div className="flex flex-col gap-3 p-5">
          <div className="divide-y divide-[var(--color-rule)] rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)]">
            {/* JSON Full Backup */}
            <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--color-ink)]">
                  Full workspace backup (JSON)
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  Exports your academic profile, preferences, courses, study sessions, exams, and school links.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={handleExportJson}
                className="h-[34px] shrink-0 gap-1.5 px-3 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export full backup (JSON)</span>
              </Button>
            </div>

            {/* CSV Study Logs */}
            <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--color-ink)]">
                  Study logs spreadsheet (CSV)
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  Exports {formatCountLabel(data.sessions.length, "logged session", "logged sessions")} with dates, durations, courses, topics, and notes.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={handleExportCsv}
                className="h-[34px] shrink-0 gap-1.5 px-3 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export study logs (CSV)</span>
              </Button>
            </div>

            {/* ICS Upcoming Exams */}
            <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--color-ink)]">
                  Upcoming exams calendar (.ics)
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  RFC 5545 calendar file with dates, times, rooms, and preparation status for upcoming exams.
                </p>
                {!hasUpcomingDatedExams && (
                  <p className="mt-1 text-[11px] text-[var(--color-warning)]">
                    No upcoming dated exams found — add an incomplete exam (or split-exam part) with a date to enable calendar export.
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                isDisabled={!hasUpcomingDatedExams}
                onPress={handleExportIcs}
                className="h-[34px] shrink-0 gap-1.5 px-3 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export upcoming exams (.ics)</span>
              </Button>
            </div>
          </div>

          {exportStatus && (
            <div className="text-xs">
              <span
                role={exportStatus.kind === "error" ? "alert" : "status"}
                className={`inline-flex items-center gap-1.5 font-medium ${
                  exportStatus.kind === "error"
                    ? "text-[var(--color-danger)]"
                    : "text-[var(--color-success)]"
                }`}
              >
                {exportStatus.kind === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{exportStatus.text}</span>
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Card 3: Import Backup */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Import backup
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Restore courses, study sessions, exams, and school links from a UniSphere JSON backup (up to 5 MB).
          </p>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[var(--color-ink)]">
                {selectedFileName
                  ? selectedFileName
                  : "Select a UniSphere .json backup file"}
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                Validates schema version 1, strips unsafe URLs, and preserves legacy exam grades without clamping.
              </p>
            </div>

            <input
              ref={fileInputRef}
              id="settings-backup-file"
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleBackupFileSelected(e)}
              className="sr-only"
            />

            <div className="flex shrink-0 items-center gap-2">
              {parsedBackup && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  isDisabled={importingMode !== null}
                  onPress={clearSelectedBackup}
                  className="h-[34px] px-2.5 text-xs"
                >
                  Clear
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                isDisabled={importingMode !== null}
                onPress={() => fileInputRef.current?.click()}
                className="h-[34px] gap-1.5 px-3 text-xs font-medium"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{parsedBackup ? "Choose another file" : "Choose JSON file"}</span>
              </Button>
            </div>
          </div>

          {parsedBackup && (
            <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-xs font-semibold text-[var(--color-ink)]">
                  Backup ready to import
                </div>
                {parsedBackup.exportedAt && (
                  <span className="font-mono-tabular text-[11px] text-[var(--color-muted)]">
                    Exported {parsedBackup.exportedAt}
                  </span>
                )}
              </div>

              <div className="font-mono-tabular rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2 text-xs text-[var(--color-ink)]">
                {countsPreview}
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] text-[var(--color-ink-2)]">
                <span className="rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5">
                  Academic profile:{" "}
                  <strong className="font-medium text-[var(--color-ink)]">
                    {includesProfile ? "Included" : "Not included"}
                  </strong>
                </span>
                <span className="rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5">
                  Settings &amp; preferences:{" "}
                  <strong className="font-medium text-[var(--color-ink)]">
                    {includesPreferences ? "Included" : "Not included"}
                  </strong>
                </span>
              </div>

              <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
                <strong className="font-medium text-[var(--color-ink-2)]">Merge</strong> adds missing items by ID and leaves existing records, your profile, and your settings untouched.{" "}
                <strong className="font-medium text-[var(--color-ink-2)]">Replace</strong> overwrites all workspace collections and restores included profile and settings.
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-rule)] pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  isDisabled={importingMode !== null}
                  onPress={() => void handleMergeImport()}
                  className="h-[34px] gap-1.5 px-3 text-xs font-medium"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {importingMode === "merge"
                      ? "Merging…"
                      : "Merge with current workspace"}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="danger-soft"
                  size="sm"
                  isDisabled={importingMode !== null}
                  onPress={() => {
                    setReplaceError(null);
                    setReplaceModalOpen(true);
                  }}
                  className="h-[34px] px-3 text-xs font-medium"
                >
                  Replace current workspace
                </Button>
              </div>
            </div>
          )}

          {importStatus && (
            <div className="text-xs">
              <span
                role={importStatus.kind === "error" ? "alert" : "status"}
                className={`inline-flex items-center gap-1.5 font-medium ${
                  importStatus.kind === "error"
                    ? "text-[var(--color-danger)]"
                    : "text-[var(--color-success)]"
                }`}
              >
                {importStatus.kind === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{importStatus.text}</span>
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Replace workspace confirmation modal */}
      <Modal.Backdrop
        isOpen={replaceModalOpen}
        onOpenChange={(open) => {
          if (importingMode === null) {
            setReplaceModalOpen(open);
          }
        }}
        isDismissable={importingMode === null}
      >
        <Modal.Container size="md">
          <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
            <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-danger)]"
                  aria-hidden="true"
                />
                <div>
                  <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                    Replace current workspace?
                  </Modal.Heading>
                  <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                    Review what will be overwritten before continuing.
                  </p>
                </div>
              </div>
            </Modal.Header>

            <Modal.Body className="flex flex-col gap-3.5 px-5 py-4">
              {replaceError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger)]"
                >
                  {replaceError}
                </div>
              )}

              <div className="rounded-[var(--radius-md)] border border-[var(--color-warning)] bg-[var(--color-warning-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--color-ink)]">
                Replacing your workspace will overwrite all existing{" "}
                <strong>courses, study sessions, exams, and school links</strong>,{" "}
                <strong>and will also replace your academic profile and settings/preferences</strong>{" "}
                from this backup.
              </div>

              {parsedBackup && (
                <div className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3.5 py-2.5 text-xs">
                  <div className="font-medium text-[var(--color-ink)]">
                    Incoming backup contents
                  </div>
                  <div className="font-mono-tabular text-[var(--color-ink-2)]">
                    {countsPreview}
                  </div>
                  <div className="text-[11px] text-[var(--color-muted)]">
                    Academic profile: {includesProfile ? "will be restored" : "not present in file (current values kept)"} · Settings &amp; preferences:{" "}
                    {includesPreferences ? "will be restored" : "not present in file (current values kept)"}
                  </div>
                </div>
              )}
            </Modal.Body>

            <Modal.Footer className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                isDisabled={importingMode !== null}
                onPress={() => setReplaceModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                isDisabled={importingMode !== null || !parsedBackup}
                onPress={() => void handleConfirmReplaceImport()}
              >
                {importingMode === "replace"
                  ? "Replacing…"
                  : "Replace workspace"}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}
