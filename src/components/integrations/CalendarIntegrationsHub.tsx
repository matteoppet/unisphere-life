import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  GraduationCap,
  Link2,
  RefreshCw,
  Trash2,
  Unlink,
} from "lucide-react";
import { Button } from "@heroui/react";
import {
  AsyncActionButton,
  FormCheckbox,
  SegmentedTabs,
  ToggleSwitch,
} from "@/components/ui/WorkspaceControls";
import { BrandColoredText } from "@/components/ui/BrandColoredText";
import {
  downloadUniSphereIcs,
  generateFeedToken,
  getAppleSubscriptionUrls,
  revokeAppleFeedSnapshot,
} from "@/lib/appleCalendarService";
import {
  clearCachedGoogleCalendarToken,
  connectGoogleCalendarPopup,
  ensureUniSphereGoogleCalendar,
  resolveKnownGoogleCalendarId,
  revokeGoogleCalendarRefreshToken,
} from "@/lib/googleCalendarService";
import { fetchMoodlePreview } from "@/lib/moodleService";
import { getFirebaseAuthHeaders } from "@/lib/firebaseAuthHeader";
import {
  readPrivateCalendarSecrets,
  writePrivateCalendarSecrets,
} from "@/lib/firestoreAdapter";
import type {
  CalendarIntegrationsConfig,
  Course,
  Exam,
  MoodleCourseCandidate,
  StudySession,
  UserPreferences,
} from "@/types/academic";

export interface CalendarIntegrationsHubProps {
  uid?: string | null;
  courses: readonly Course[];
  exams: readonly Exam[];
  sessions: readonly StudySession[];
  preferences: Pick<
    UserPreferences,
    "calendarSyncClasses" | "calendarSyncExams" | "calendarSyncSessions"
  >;
  defaultCredits?: number;
  integrations: CalendarIntegrationsConfig;
  onUpdatePreferences?: (
    patch: Partial<UserPreferences>
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateIntegrations: (
    patchOrUpdater:
      | Partial<CalendarIntegrationsConfig>
      | ((prev: CalendarIntegrationsConfig) => CalendarIntegrationsConfig)
  ) => Promise<{ ok: boolean; error?: string }> | void;
  onImportMoodleCourses: (candidates: readonly MoodleCourseCandidate[]) => number;
  onSyncNow?: () => Promise<{ ok: boolean; error?: string } | void>;
  onSaveMoodleTokenDraft?: (token: string) => void;
  googleNeedsReconnect?: boolean;
  compact?: boolean;
  hideGoogle?: boolean;
  hideSyncDefaults?: boolean;
}

export function CalendarIntegrationsHub({
  uid,
  courses,
  exams,
  sessions,
  preferences,
  defaultCredits = 6,
  integrations,
  onUpdatePreferences,
  onUpdateIntegrations,
  onImportMoodleCourses,
  onSyncNow,
  onSaveMoodleTokenDraft,
  googleNeedsReconnect = false,
  compact = false,
  hideGoogle = false,
  hideSyncDefaults = false,
}: CalendarIntegrationsHubProps) {
  const [moodleMode, setMoodleMode] = useState<"api" | "ics">(
    integrations.moodle.mode || "api"
  );
  const [moodleSiteUrl, setMoodleSiteUrl] = useState(
    integrations.moodle.siteUrl || ""
  );
  const [moodleTokenInput, setMoodleTokenInput] = useState("");
  const [moodleIcsInput, setMoodleIcsInput] = useState(
    integrations.moodle.calendarIcsUrl || ""
  );
  const [moodleBusy, setMoodleBusy] = useState(false);
  const [moodleCandidates, setMoodleCandidates] = useState<MoodleCourseCandidate[]>([]);
  const [selectedMoodleKeys, setSelectedMoodleKeys] = useState<Set<number>>(new Set());
  const [moodleStatus, setMoodleStatus] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);

  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);

  const [feedNameInput, setFeedNameInput] = useState("");
  const [feedUrlInput, setFeedUrlInput] = useState("");
  const [appleStatus, setAppleStatus] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);
  const [copiedFeed, setCopiedFeed] = useState(false);

  const googleIsHealthy = integrations.googleConnected && !googleNeedsReconnect;

  const appleUrls = useMemo(() => {
    if (!integrations.appleFeedEnabled || !integrations.appleFeedToken) return null;
    return getAppleSubscriptionUrls(integrations.appleFeedToken);
  }, [integrations.appleFeedEnabled, integrations.appleFeedToken]);

  const handleFetchMoodle = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setMoodleStatus(null);
    setMoodleBusy(true);
    try {
      let effectiveToken = moodleTokenInput.trim();
      if (moodleMode === "api" && !effectiveToken && uid) {
        const secrets = await readPrivateCalendarSecrets(uid);
        if (secrets.moodleToken) {
          effectiveToken = secrets.moodleToken;
        }
      }
      const res = await fetchMoodlePreview({
        mode: moodleMode,
        siteUrl: moodleSiteUrl,
        token: effectiveToken,
        calendarIcsUrl: moodleIcsInput,
        defaultCredits,
        existingCourses: courses,
      });
      if (!res.ok) {
        setMoodleStatus({
          kind: "error",
          text: res.error || "Could not connect to Moodle.",
        });
        setMoodleCandidates([]);
        return;
      }

      setMoodleCandidates(res.candidates);
      const initialSelected = new Set<number>();
      res.candidates.forEach((c, idx) => {
        if (!c.alreadyImported) initialSelected.add(idx);
      });
      setSelectedMoodleKeys(initialSelected);

      if (uid && moodleMode === "api" && moodleTokenInput.trim()) {
        await writePrivateCalendarSecrets(uid, {
          moodleToken: moodleTokenInput.trim(),
        }).catch(() => {});
      } else if (moodleMode === "api" && moodleTokenInput.trim()) {
        onSaveMoodleTokenDraft?.(moodleTokenInput.trim());
      }

      await onUpdateIntegrations((prev) => ({
        ...prev,
        moodle: {
          ...prev.moodle,
          connected: true,
          mode: moodleMode,
          siteUrl: res.normalizedBaseUrl || moodleSiteUrl.trim(),
          siteName: res.siteName || prev.moodle.siteName,
          calendarIcsUrl:
            moodleMode === "ics" ? moodleIcsInput.trim() : prev.moodle.calendarIcsUrl,
          lastSyncAt: new Date().toISOString(),
        },
      }));

      setMoodleStatus({
        kind: "info",
        text:
          res.candidates.length > 0
            ? `Connected to ${res.siteName || "Moodle"}. Review ${res.candidates.length} course${res.candidates.length === 1 ? "" : "s"} below to import.`
            : `Connected to ${res.siteName || "Moodle"}, but no active courses were found.`,
      });
    } finally {
      setMoodleBusy(false);
    }
  };

  const handleConfirmMoodleImport = () => {
    const chosen = moodleCandidates.filter((_, idx) => selectedMoodleKeys.has(idx));
    if (chosen.length === 0) return;
    const count = onImportMoodleCourses(chosen);
    setMoodleCandidates((prev) =>
      prev.map((c, idx) =>
        selectedMoodleKeys.has(idx) ? { ...c, alreadyImported: true } : c
      )
    );
    setSelectedMoodleKeys(new Set());
    setMoodleStatus({
      kind: "info",
      text: `Imported ${count} course${count === 1 ? "" : "s"} (without schedules). Add weekly hours in Courses and enable "Sync to Calendar?" when ready.`,
    });
    void onSyncNow?.();
  };

  const handleDisconnectMoodle = async () => {
    setMoodleCandidates([]);
    setMoodleTokenInput("");
    if (uid) {
      await writePrivateCalendarSecrets(uid, { moodleToken: null }).catch(
        () => {}
      );
    }
    await onUpdateIntegrations((prev) => ({
      ...prev,
      moodle: {
        ...prev.moodle,
        connected: false,
      },
    }));
    setMoodleStatus({ kind: "info", text: "Moodle disconnected." });
  };

  const handleConnectGoogle = async () => {
    setGoogleStatus(null);
    setGoogleBusy(true);
    try {
      const authRes = await connectGoogleCalendarPopup(uid, {
        getAuthHeaders: getFirebaseAuthHeaders,
      });
      if (!authRes.ok || !authRes.accessToken) {
        setGoogleStatus({
          kind: "error",
          text: authRes.error || "Google Calendar authorization failed.",
        });
        return;
      }

      if (uid && authRes.encryptedRefreshToken) {
        await writePrivateCalendarSecrets(uid, {
          googleRefreshTokenEnc: authRes.encryptedRefreshToken,
        }).catch(() => {});
      }

      const knownCalendarId = resolveKnownGoogleCalendarId(
        integrations.googleEmail,
        authRes.email,
        integrations.googleCalendarId
      );
      const calRes = await ensureUniSphereGoogleCalendar(
        authRes.accessToken,
        knownCalendarId
      );
      if (!calRes.ok || !calRes.calendarId) {
        setGoogleStatus({
          kind: "error",
          text: calRes.error || "Could not create UniSphere calendar.",
        });
        return;
      }

      await onUpdateIntegrations((prev) => ({
        ...prev,
        googleConnected: true,
        googleEmail: authRes.email || (knownCalendarId ? prev.googleEmail : undefined),
        googleCalendarId: calRes.calendarId,
      }));
      await onSyncNow?.();
      setGoogleStatus({
        kind: "info",
        text: `Connected Google Calendar${authRes.email ? ` (${authRes.email})` : ""} using dedicated "UniSphere" calendar.`,
      });
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    clearCachedGoogleCalendarToken();
    if (uid) {
      const secrets = await readPrivateCalendarSecrets(uid);
      if (secrets.googleRefreshTokenEnc) {
        const authHeaders = await getFirebaseAuthHeaders();
        await revokeGoogleCalendarRefreshToken({
          encryptedRefreshToken: secrets.googleRefreshTokenEnc,
          authHeaders,
        });
      }
      await writePrivateCalendarSecrets(uid, {
        googleRefreshTokenEnc: null,
      }).catch(() => {});
    }
    await onUpdateIntegrations((prev) => ({
      ...prev,
      googleConnected: false,
      googleEmail: undefined,
      googleCalendarId: undefined,
    }));
    void onSyncNow?.();
    setGoogleStatus({ kind: "info", text: "Google Calendar disconnected." });
  };

  const handleToggleAppleFeed = async (enabled: boolean) => {
    setAppleStatus(null);
    if (enabled) {
      const token = integrations.appleFeedToken || generateFeedToken();
      await onUpdateIntegrations((prev) => ({
        ...prev,
        appleFeedEnabled: true,
        appleFeedToken: token,
        appleFeedUpdatedAt: new Date().toISOString(),
      }));
      setAppleStatus({
        kind: "info",
        text: "Live Apple Calendar webcal:// feed enabled.",
      });
    } else {
      const oldToken = integrations.appleFeedToken;
      if (oldToken) {
        await revokeAppleFeedSnapshot(oldToken);
      }
      await onUpdateIntegrations((prev) => ({
        ...prev,
        appleFeedEnabled: false,
        appleFeedToken: undefined,
        appleFeedUpdatedAt: undefined,
      }));
      setAppleStatus({ kind: "info", text: "Live feed revoked." });
    }
  };

  const handleRegenerateAppleToken = async () => {
    const oldToken = integrations.appleFeedToken;
    if (oldToken) {
      await revokeAppleFeedSnapshot(oldToken);
    }
    const nextToken = generateFeedToken();
    await onUpdateIntegrations((prev) => ({
      ...prev,
      appleFeedEnabled: true,
      appleFeedToken: nextToken,
      appleFeedUpdatedAt: new Date().toISOString(),
    }));
    setAppleStatus({
      kind: "info",
      text: "Feed link rotated. Re-subscribe in Apple Calendar with the new URL.",
    });
  };

  const handleAddExternalFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    setAppleStatus(null);
    const cleanUrl = feedUrlInput.trim().replace(/^webcal:\/\//i, "https://");
    if (!cleanUrl.startsWith("https://")) {
      setAppleStatus({
        kind: "error",
        text: "Enter a valid https:// or webcal:// calendar URL.",
      });
      return;
    }
    const label = feedNameInput.trim() || "Apple Calendar";
    await onUpdateIntegrations((prev) => ({
      ...prev,
      externalFeeds: [
        ...prev.externalFeeds,
        {
          id: `feed-${Date.now()}`,
          provider: cleanUrl.includes("icloud.com") ? "apple" : "ics",
          name: label,
          url: cleanUrl,
          colorHue: 205,
          enabled: true,
          lastSyncedAt: new Date().toISOString(),
        },
      ],
    }));
    setFeedNameInput("");
    setFeedUrlInput("");
    void onSyncNow?.();
    setAppleStatus({ kind: "info", text: `Added "${label}" feed.` });
  };

  const handleRemoveExternalFeed = async (feedId: string) => {
    await onUpdateIntegrations((prev) => ({
      ...prev,
      externalFeeds: prev.externalFeeds.filter((f) => f.id !== feedId),
    }));
    void onSyncNow?.();
  };

  const handleCopyAppleUrl = async () => {
    if (!appleUrls) return;
    try {
      await navigator.clipboard.writeText(appleUrls.webcalUrl);
      setCopiedFeed(true);
      window.setTimeout(() => setCopiedFeed(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className={compact ? "flex flex-col gap-4" : "flex flex-col gap-5"}>
      {/* 1. Moodle Course & Deadline Integration */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-[var(--brand-moodle-orange)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--color-ink)]">
              <BrandColoredText text="Moodle" />
            </h2>
            {integrations.moodle.connected && (
              <span className="rounded-full bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-success)]">
                Connected{integrations.moodle.siteName ? ` · ${integrations.moodle.siteName}` : ""}
              </span>
            )}
          </div>
          {integrations.moodle.connected && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onPress={() => void handleDisconnectMoodle()}
              className="text-xs text-[var(--color-danger)]"
            >
              <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Disconnect</span>
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <p className="text-xs text-[var(--color-muted)]">
            Automatically import your enrolled university courses (code, title, instructor, year, semester, credits, and course link). Imported courses start with no weekly schedule so you can add class hours and choose when to sync them to your calendar.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedTabs
              aria-label="Moodle connection method"
              value={moodleMode}
              onValueChange={(next) => {
                setMoodleMode(next);
                setMoodleStatus(null);
              }}
              options={[
                { value: "api", label: "Moodle API Token" },
                { value: "ics", label: "Moodle .ics URL (SSO)" },
              ]}
            />
          </div>

          {moodleStatus && (
            <div
              role={moodleStatus.kind === "error" ? "alert" : "status"}
              className={`flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs ${
                moodleStatus.kind === "error"
                  ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                  : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink)]"
              }`}
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{moodleStatus.text}</span>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="moodle-site-url"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Moodle portal URL
              </label>
              <input
                id="moodle-site-url"
                type="url"
                value={moodleSiteUrl}
                onChange={(e) => setMoodleSiteUrl(e.target.value)}
                placeholder="https://elearning.youruniversity.edu"
                className="gh-input text-xs"
              />
            </div>

            {moodleMode === "api" ? (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="moodle-token"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Moodle Security Key (API Token)
                </label>
                <input
                  id="moodle-token"
                  type="password"
                  value={moodleTokenInput}
                  onChange={(e) => setMoodleTokenInput(e.target.value)}
                  placeholder={
                    integrations.moodle.connected
                      ? "Saved securely — paste a new token to update"
                      : "Paste token from Moodle → Preferences → Security keys"
                  }
                  className="gh-input font-mono tabular-nums text-xs"
                />
                <p className="text-[11px] text-[var(--color-muted)]">
                  Find it in Moodle: User menu → Preferences → User account → Security keys (Moodle mobile web service).
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="moodle-ics-url"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Moodle Calendar Export URL (.ics)
                </label>
                <input
                  id="moodle-ics-url"
                  type="url"
                  value={moodleIcsInput}
                  onChange={(e) => setMoodleIcsInput(e.target.value)}
                  placeholder="https://moodle.edu/calendar/export_execute.php?..."
                  className="gh-input text-xs"
                />
                <p className="text-[11px] text-[var(--color-muted)]">
                  Great for SSO-locked universities: Moodle → Calendar → Export calendar → Get calendar URL.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                isDisabled={moodleBusy}
                onPress={() => void handleFetchMoodle()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{moodleBusy ? "Fetching courses…" : "Connect & fetch courses"}</span>
              </Button>
            </div>
          </div>

          {moodleCandidates.length > 0 && (
            <div className="flex flex-col gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--color-ink)]">
                  Preview Moodle courses ({moodleCandidates.length})
                </span>
                <span className="text-[11px] text-[var(--color-muted)]">
                  Schedules stay empty until you add class hours
                </span>
              </div>

              <div className="flex max-h-56 flex-col divide-y divide-[var(--color-rule)] overflow-y-auto rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)]">
                {moodleCandidates.map((cand, idx) => {
                  const isChecked = selectedMoodleKeys.has(idx);
                  return (
                    <div
                      key={`${cand.moodleCourseId ?? cand.code}-${idx}`}
                      className="flex items-start justify-between gap-3 px-3 py-2.5"
                    >
                      <FormCheckbox
                        checked={isChecked}
                        disabled={cand.alreadyImported}
                        onChange={(checked) => {
                          setSelectedMoodleKeys((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(idx);
                            else next.delete(idx);
                            return next;
                          });
                        }}
                        label={`${cand.code} — ${cand.name}`}
                        description={`${cand.instructor} · Year ${cand.year} Sem ${cand.semester} · ${cand.credits} credits`}
                      />
                      {cand.alreadyImported && (
                        <span className="shrink-0 rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-muted)]">
                          Already added
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--color-muted)]">
                  {selectedMoodleKeys.size} selected
                </span>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  isDisabled={selectedMoodleKeys.size === 0}
                  onPress={handleConfirmMoodleImport}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Import selected courses</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. Google Calendar */}
      {!hideGoogle && (
        <section className="gh-panel overflow-hidden">
          <div className="gh-panel-header flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--color-ink)]">
                <BrandColoredText text="Google Calendar" />
              </h2>
              {integrations.googleConnected && (
                <span className="rounded-full bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-success)]">
                  Connected{integrations.googleEmail ? ` · ${integrations.googleEmail}` : ""}
                </span>
              )}
            </div>
            {integrations.googleConnected && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onPress={() => void handleDisconnectGoogle()}
                className="text-xs text-[var(--color-danger)]"
              >
                <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Disconnect</span>
              </Button>
            )}
          </div>

          <div className="flex flex-col gap-3 p-4 sm:p-5">
            <p className="text-xs text-[var(--color-muted)]">
              Syncs UniSphere classes, exams, and sessions into a dedicated &ldquo;UniSphere&rdquo; calendar inside any Google account you choose and displays your Google Calendar events on the Dashboard.
            </p>

            {googleStatus && (
              <div
                role={googleStatus.kind === "error" ? "alert" : "status"}
                className={`flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs ${
                  googleStatus.kind === "error"
                    ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                    : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink)]"
                }`}
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{googleStatus.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={googleBusy}
                onClick={() => void handleConnectGoogle()}
                className={
                  googleIsHealthy
                    ? "inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3.5 text-xs font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-2)] disabled:cursor-not-allowed disabled:opacity-60"
                    : "inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--color-accent)] px-3.5 text-xs font-medium text-[var(--color-accent-ink)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                }
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {googleBusy
                    ? "Authorizing…"
                    : integrations.googleConnected
                      ? googleNeedsReconnect
                        ? "Reconnect Google"
                        : "Reconnect / Switch account"
                      : "Connect Google Calendar"}
                </span>
              </button>

              {googleIsHealthy && onSyncNow && (
                <AsyncActionButton
                  pendingLabel="Syncing…"
                  successLabel="Synced"
                  onAction={() => onSyncNow()}
                >
                  Sync now
                </AsyncActionButton>
              )}
            </div>

            {integrations.googleConnected && (
              <ToggleSwitch
                checked={integrations.googleIncludeInbound}
                onChange={(next) => {
                  void onUpdateIntegrations((prev) => ({
                    ...prev,
                    googleIncludeInbound: next,
                  }));
                }}
                label="Show Google Calendar events in Dashboard"
                description="Reads events from your primary/selected Google calendars without duplicating UniSphere events."
              />
            )}
          </div>
        </section>
      )}

      {/* 3. Apple Calendar (webcal:// outbound + iCloud .ics inbound) */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[var(--brand-apple-text)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--color-ink)]">
              <BrandColoredText text="Apple Calendar & iCal Feeds" />
            </h2>
            {integrations.appleFeedEnabled && (
              <span className="rounded-full bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-success)]">
                Live feed on
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onPress={() =>
              downloadUniSphereIcs({
                courses,
                exams,
                sessions,
                preferences,
              })
            }
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download .ics</span>
          </Button>
        </div>

        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {appleStatus && (
            <div
              role={appleStatus.kind === "error" ? "alert" : "status"}
              className={`flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs ${
                appleStatus.kind === "error"
                  ? "border-[var(--color-danger)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]"
                  : "border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink)]"
              }`}
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{appleStatus.text}</span>
            </div>
          )}

          <ToggleSwitch
            checked={integrations.appleFeedEnabled}
            onChange={(next) => void handleToggleAppleFeed(next)}
            label="Live Apple Calendar subscription (webcal://)"
            description="Auto-updates your Apple Calendar on Mac, iPhone, and iPad without exposing grades or emails."
          />

          {appleUrls && (
            <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3">
              <div className="font-mono tabular-nums truncate rounded-[var(--radius-sm)] border border-[var(--color-rule)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px] text-[var(--color-ink-2)]">
                {appleUrls.webcalUrl}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={appleUrls.webcalUrl}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-accent)] px-3 text-xs font-medium text-[var(--color-accent-ink)] hover:opacity-90"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open in Apple Calendar</span>
                </a>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onPress={() => void handleCopyAppleUrl()}
                >
                  {copiedFeed ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedFeed ? "Copied" : "Copy link"}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onPress={() => void handleRegenerateAppleToken()}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rotate link</span>
                </Button>
              </div>
            </div>
          )}

          <div className="border-t border-[var(--color-rule)] pt-3">
            <div className="mb-2 text-xs font-semibold text-[var(--color-ink)]">
              <BrandColoredText text="Show an Apple / external .ics calendar on your Dashboard" />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[160px_minmax(0,1fr)_auto]">
              <input
                type="text"
                value={feedNameInput}
                onChange={(e) => setFeedNameInput(e.target.value)}
                placeholder="Calendar name"
                aria-label="External calendar name"
                className="gh-input text-xs"
              />
              <input
                type="url"
                value={feedUrlInput}
                onChange={(e) => setFeedUrlInput(e.target.value)}
                placeholder="webcal://pXX-caldav.icloud.com/published/..."
                aria-label="External calendar URL"
                className="gh-input text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={() => void handleAddExternalFeed({ preventDefault: () => {} } as React.FormEvent)}
              >
                <span>Add feed</span>
              </Button>
            </div>

            {integrations.externalFeeds.length > 0 && (
              <div className="mt-3 flex flex-col divide-y divide-[var(--color-rule)] rounded-[var(--radius-md)] border border-[var(--color-rule)]">
                {integrations.externalFeeds.map((feed) => (
                  <div
                    key={feed.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--color-ink)]">
                        <BrandColoredText text={feed.name} />
                      </div>
                      <div className="truncate text-[11px] text-[var(--color-muted)]">
                        {feed.url}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveExternalFeed(feed.id)}
                      aria-label={`Remove ${feed.name}`}
                      className="rounded p-1 text-[var(--color-muted)] hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Calendar Sync Defaults */}
      {!hideSyncDefaults && onUpdatePreferences && (
        <section className="gh-panel overflow-hidden">
          <div className="gh-panel-header">
            <h2 className="text-sm font-semibold text-[var(--color-ink)]">
              Calendar Sync Defaults
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              <BrandColoredText text="Choose which UniSphere items sync to connected Google & Apple calendars by default." />
            </p>
          </div>
          <div className="flex flex-col gap-3 p-4 sm:p-5">
            <ToggleSwitch
              checked={preferences.calendarSyncClasses}
              onChange={(next) => void onUpdatePreferences({ calendarSyncClasses: next })}
              label="Sync course class schedules"
              description="Applies to active courses with weekly hours and Sync to Calendar enabled."
            />
            <ToggleSwitch
              checked={preferences.calendarSyncExams}
              onChange={(next) => void onUpdatePreferences({ calendarSyncExams: next })}
              label="Sync exams & split esoneri"
            />
            <ToggleSwitch
              checked={preferences.calendarSyncSessions}
              onChange={(next) => void onUpdatePreferences({ calendarSyncSessions: next })}
              label="Sync logged study sessions"
            />
          </div>
        </section>
      )}
    </div>
  );
}
