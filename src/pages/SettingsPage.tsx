import React from "react";
import {
  Calendar,
  Clock,
  Database,
  Palette,
  SlidersHorizontal,
  UserCog,
} from "lucide-react";
import { GeneralSettingsSection } from "@/components/settings/GeneralSettingsSection";
import { AppearanceSettingsSection } from "@/components/settings/AppearanceSettingsSection";
import { IntegrationsSettingsSection } from "@/components/settings/IntegrationsSettingsSection";
import { StudyFocusSettingsSection } from "@/components/settings/StudyFocusSettingsSection";
import { AccountSecuritySettingsSection } from "@/components/settings/AccountSecuritySettingsSection";
import { DataPrivacySettingsSection } from "@/components/settings/DataPrivacySettingsSection";
import { BrandColoredText } from "@/components/ui/BrandColoredText";
import { PageHeader } from "@/components/21st/page-header";
import type { ValidatedBackup } from "@/utils/dataExport.js";
import type {
  AcademicData,
  CalendarIntegrationsConfig,
  MoodleCourseCandidate,
  ResolvedGradingSystem,
  SettingsSection,
  UserPreferences,
  UserProfileMeta,
} from "@/types/academic";

export interface SettingsPageProps {
  section: SettingsSection;
  onSelectSection: (section: SettingsSection) => void;
  uid?: string | null;
  data: AcademicData;
  profileMeta: UserProfileMeta;
  preferences: UserPreferences;
  gradingSystem: ResolvedGradingSystem;
  calendarIntegrations: CalendarIntegrationsConfig;
  googleNeedsReconnect?: boolean;
  hasPasswordProvider?: boolean;
  oauthProvider?: "google" | "github" | null;
  onUpdateProfileMeta: (
    patch: Partial<UserProfileMeta>
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdatePreferences: (
    patch: Partial<UserPreferences>
  ) => Promise<{ ok: boolean; error?: string }>;
  onSetSocialDiscoveryEnabled?: (
    enabled: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateCalendarIntegrations: (
    patchOrUpdater:
      | Partial<CalendarIntegrationsConfig>
      | ((prev: CalendarIntegrationsConfig) => CalendarIntegrationsConfig)
  ) => Promise<{ ok: boolean; error?: string }>;
  onImportMoodleCourses: (candidates: readonly MoodleCourseCandidate[]) => number;
  onSyncExternalCalendars: () => Promise<{ ok: boolean; error?: string }>;
  onImportWorkspaceBackup: (
    backup: ValidatedBackup,
    mode: "merge" | "replace"
  ) => Promise<{ ok: boolean; error?: string }>;
  onChangeUserPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendPasswordReset: () => Promise<{ ok: boolean; error?: string }>;
  onDeleteCurrentUserAccount: (
    currentPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const SECTION_ITEMS: readonly {
  id: SettingsSection;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: "general",
    label: "General",
    subtitle:
      "Academic profile, country grading scale, calendar alignment, and workspace defaults.",
    icon: SlidersHorizontal,
  },
  {
    id: "appearance",
    label: "Appearance",
    subtitle: "Theme palette and reduced motion preferences.",
    icon: Palette,
  },
  {
    id: "integrations",
    label: "Calendars & Moodle",
    subtitle: "Link Google Calendar, Apple Calendar, and Moodle course & schedule syncing.",
    icon: Calendar,
  },
  {
    id: "study",
    label: "Study & Goals",
    subtitle: "Weekly study goals and default session logging duration.",
    icon: Clock,
  },
  {
    id: "account",
    label: "Account & Security",
    subtitle: "Profile identity, password security, and account management.",
    icon: UserCog,
  },
  {
    id: "privacy",
    label: "Data & Privacy",
    subtitle: "Squad live presence visibility, data exports, and workspace backups.",
    icon: Database,
  },
];

export function SettingsPage(props: SettingsPageProps) {
  const {
    section,
    onSelectSection,
    uid,
    data,
    profileMeta,
    preferences,
    gradingSystem,
    calendarIntegrations,
    googleNeedsReconnect = false,
    hasPasswordProvider = true,
    oauthProvider = null,
    onUpdateProfileMeta,
    onUpdatePreferences,
    onSetSocialDiscoveryEnabled,
    onUpdateCalendarIntegrations,
    onImportMoodleCourses,
    onSyncExternalCalendars,
    onImportWorkspaceBackup,
    onChangeUserPassword,
    onSendPasswordReset,
    onDeleteCurrentUserAccount,
  } = props;

  const activeMeta =
    SECTION_ITEMS.find((item) => item.id === section) ?? SECTION_ITEMS[0];
  const mobileTabListRef = React.useRef<HTMLDivElement | null>(null);

  const handleMobileTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % SECTION_ITEMS.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + SECTION_ITEMS.length) % SECTION_ITEMS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = SECTION_ITEMS.length - 1;
    if (nextIdx < 0) return;
    e.preventDefault();
    onSelectSection(SECTION_ITEMS[nextIdx].id);
    const tabs =
      mobileTabListRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs?.[nextIdx]?.focus();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1060px] flex-col gap-5">
      <PageHeader
        title="Settings"
        description={activeMeta.subtitle}
      />

      {/* Mobile horizontal section strip */}
      <div
        ref={mobileTabListRef}
        role="tablist"
        aria-label="Settings sections"
        className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 md:hidden"
      >
        {SECTION_ITEMS.map((item, idx) => {
          const Icon = item.icon;
          const isActive = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              tabIndex={isActive ? 0 : -1}
              aria-selected={isActive}
              onClick={() => onSelectSection(item.id)}
              onKeyDown={(e) => handleMobileTabKeyDown(e, idx)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                isActive
                  ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]"
                  : "border-[var(--color-rule)] bg-[var(--color-surface)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                <BrandColoredText text={item.label} />
              </span>
            </button>
          );
        })}
      </div>

      {/* Centered two-column Settings layout */}
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[224px_minmax(0,1fr)]">
        <nav
          aria-label="Settings navigation"
          className="obsidian-glass hidden rounded-[var(--radius-lg)] p-2 md:sticky md:top-[76px] md:flex md:flex-col md:gap-1"
        >
          {SECTION_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = section === item.id;
            return (
              <a
                key={item.id}
                href={`/pages/settings.html?section=${item.id}`}
                aria-current={isActive ? "page" : undefined}
                onClick={(e) => {
                  if (
                    e.metaKey ||
                    e.ctrlKey ||
                    e.shiftKey ||
                    e.altKey ||
                    e.button !== 0
                  ) {
                    return;
                  }
                  e.preventDefault();
                  onSelectSection(item.id);
                }}
                className={`flex w-full items-center gap-2.5 rounded-[var(--radius-md)] px-3 py-2 text-left text-sm font-medium no-underline transition-colors ${
                  isActive
                    ? "border border-[var(--color-rule)] bg-[var(--color-surface)] text-[var(--color-ink)]"
                    : "border border-transparent text-[var(--color-ink-2)] hover:bg-[var(--color-paper-2)] hover:text-[var(--color-ink)]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? "text-[var(--color-accent)]"
                      : "text-[var(--color-muted)]"
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">
                  <BrandColoredText text={item.label} />
                </span>
              </a>
            );
          })}
        </nav>

        <div className="min-w-0 max-w-[760px]">
          {section === "general" && (
            <GeneralSettingsSection
              profileMeta={profileMeta}
              preferences={preferences}
              gradingSystem={gradingSystem}
              onUpdateProfileMeta={onUpdateProfileMeta}
              onUpdatePreferences={onUpdatePreferences}
            />
          )}

          {section === "appearance" && (
            <AppearanceSettingsSection
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
            />
          )}

          {section === "integrations" && (
            <IntegrationsSettingsSection
              uid={uid}
              courses={data.courses}
              exams={data.exams}
              sessions={data.sessions}
              preferences={preferences}
              defaultCredits={gradingSystem.defaultCourseCredits}
              integrations={calendarIntegrations}
              googleNeedsReconnect={googleNeedsReconnect}
              onUpdatePreferences={onUpdatePreferences}
              onUpdateIntegrations={onUpdateCalendarIntegrations}
              onImportMoodleCourses={onImportMoodleCourses}
              onSyncNow={onSyncExternalCalendars}
            />
          )}

          {section === "study" && (
            <StudyFocusSettingsSection
              profileMeta={profileMeta}
              preferences={preferences}
              onUpdateProfileMeta={onUpdateProfileMeta}
              onUpdatePreferences={onUpdatePreferences}
            />
          )}

          {section === "account" && (
            <AccountSecuritySettingsSection
              profileMeta={profileMeta}
              hasPasswordProvider={hasPasswordProvider}
              oauthProvider={oauthProvider}
              onUpdateProfileMeta={onUpdateProfileMeta}
              onChangePassword={onChangeUserPassword}
              onSendPasswordReset={onSendPasswordReset}
              onDeleteAccount={onDeleteCurrentUserAccount}
            />
          )}

          {section === "privacy" && (
            <DataPrivacySettingsSection
              data={data}
              profileMeta={profileMeta}
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
              onSetSocialDiscoveryEnabled={onSetSocialDiscoveryEnabled}
              onImportWorkspaceBackup={onImportWorkspaceBackup}
            />
          )}
        </div>
      </div>
    </div>
  );
}
