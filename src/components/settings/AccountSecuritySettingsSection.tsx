import React, { useEffect, useState } from "react";
import { AlertCircle, BadgeCheck, Check, KeyRound, Mail, ShieldAlert } from "lucide-react";
import { Button, Modal } from "@heroui/react";
import type { UserProfileMeta } from "@/types/academic";

interface AccountSecuritySettingsSectionProps {
  profileMeta: UserProfileMeta;
  hasPasswordProvider?: boolean;
  oauthProvider?: "google" | "github" | null;
  onUpdateProfileMeta: (
    patch: Partial<UserProfileMeta>
  ) => Promise<{ ok: boolean; error?: string }>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSendPasswordReset: () => Promise<{ ok: boolean; error?: string }>;
  onDeleteAccount: (
    currentPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

type CardStatus = { kind: "saved" | "error"; text: string } | null;

export function AccountSecuritySettingsSection({
  profileMeta,
  hasPasswordProvider = true,
  oauthProvider = null,
  onUpdateProfileMeta,
  onChangePassword,
  onSendPasswordReset,
  onDeleteAccount,
}: AccountSecuritySettingsSectionProps) {
  const providerLabel = oauthProvider === "github" ? "GitHub" : "Google";
  // Card 1: Profile Identity
  const [displayName, setDisplayName] = useState(profileMeta.name);
  const [savingName, setSavingName] = useState(false);
  const [nameStatus, setNameStatus] = useState<CardStatus>(null);

  useEffect(() => {
    setDisplayName(profileMeta.name);
  }, [profileMeta.name]);

  // Card 2: Password & Security
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<CardStatus>(null);

  const [sendingReset, setSendingReset] = useState(false);
  const [resetStatus, setResetStatus] = useState<CardStatus>(null);

  // Card 3: Delete Account
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameStatus(null);

    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameStatus({
        kind: "error",
        text: "Display name cannot be empty.",
      });
      return;
    }

    setSavingName(true);
    try {
      const res = await onUpdateProfileMeta({ name: trimmed.slice(0, 120) });
      if (res.ok) {
        setNameStatus({
          kind: "saved",
          text: "Display name saved.",
        });
      } else {
        setNameStatus({
          kind: "error",
          text: res.error || "Could not update display name.",
        });
      }
    } catch (err: unknown) {
      setNameStatus({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "Could not update display name.",
      });
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);

    if (!currentPassword) {
      setPasswordStatus({
        kind: "error",
        text: "Enter your current password.",
      });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordStatus({
        kind: "error",
        text: "New password must be at least 6 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus({
        kind: "error",
        text: "New password and confirmation do not match.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const res = await onChangePassword(currentPassword, newPassword);
      if (res.ok) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPasswordStatus({
          kind: "saved",
          text: "Password updated.",
        });
      } else {
        setPasswordStatus({
          kind: "error",
          text: res.error || "Could not update password.",
        });
      }
    } catch (err: unknown) {
      setPasswordStatus({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "Could not update password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendReset = async () => {
    setResetStatus(null);
    setSendingReset(true);
    try {
      const res = await onSendPasswordReset();
      if (res.ok) {
        setResetStatus({
          kind: "saved",
          text: profileMeta.email
            ? `Password reset email sent to ${profileMeta.email}.`
            : "Password reset email sent.",
        });
      } else {
        setResetStatus({
          kind: "error",
          text: res.error || "Could not send password reset email.",
        });
      }
    } catch (err: unknown) {
      setResetStatus({
        kind: "error",
        text:
          err instanceof Error && err.message
            ? err.message
            : "Could not send password reset email.",
      });
    } finally {
      setSendingReset(false);
    }
  };

  const openDeleteModal = () => {
    setDeletePassword("");
    setDeleteConfirmText("");
    setDeleteError(null);
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);

    if (hasPasswordProvider && !deletePassword) {
      setDeleteError("Enter your current password to confirm deletion.");
      return;
    }

    if (deleteConfirmText.trim() !== "DELETE") {
      setDeleteError('Type "DELETE" exactly to confirm account deletion.');
      return;
    }

    setDeletingAccount(true);
    try {
      const res = await onDeleteAccount(hasPasswordProvider ? deletePassword : "");
      if (!res.ok) {
        setDeleteError(
          res.error || "Could not delete your account. Please try again."
        );
      } else {
        setDeleteModalOpen(false);
      }
    } catch (err: unknown) {
      setDeleteError(
        err instanceof Error && err.message
          ? err.message
          : "Could not delete your account. Please try again."
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const canConfirmDelete =
    (!hasPasswordProvider || Boolean(deletePassword)) &&
    deleteConfirmText.trim() === "DELETE" &&
    !deletingAccount;

  return (
    <div className="flex flex-col gap-5">
      {/* Card 1: Profile Identity */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Profile identity
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Your display name and verified sign-in email across UniSphere and Squads.
          </p>
        </div>

        <form onSubmit={handleSaveName} noValidate className="flex flex-col gap-4 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-display-name"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Display name
              </label>
              <input
                id="settings-display-name"
                type="text"
                maxLength={120}
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setNameStatus(null);
                }}
                placeholder="Your name"
                className="gh-input"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--color-ink-2)]">
                Email address
              </span>
              <div className="flex min-h-[34px] items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-1.5">
                <span className="font-mono-tabular truncate text-xs text-[var(--color-ink)]">
                  {profileMeta.email || "No email on file"}
                </span>
                {profileMeta.email && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--color-success)] bg-[var(--color-success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-success)]">
                    <BadgeCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Verified</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[var(--color-muted)]">
            Saving your display name updates your sign-in profile and syncs across your Squad and Friend cards.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
            <div className="min-h-[20px] text-xs">
              {nameStatus && (
                <span
                  role={nameStatus.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    nameStatus.kind === "error"
                      ? "text-[var(--color-danger)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {nameStatus.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{nameStatus.text}</span>
                </span>
              )}
            </div>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isDisabled={savingName}
              className="h-[34px] px-4 text-xs font-medium"
            >
              {savingName ? "Saving…" : "Save name"}
            </Button>
          </div>
        </form>
      </section>

      {/* Card 2: Password & Security */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Password &amp; security
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            {hasPasswordProvider
              ? "Update your password or request a password reset email."
              : `Your sign-in credentials are managed through ${providerLabel}.`}
          </p>
        </div>

        {!hasPasswordProvider ? (
          <div className="flex flex-col gap-2 p-5">
            <div className="inline-flex w-fit items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2 text-xs font-medium text-[var(--color-ink)]">
              <BadgeCheck className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
              <span>Signed in with {providerLabel}</span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--color-muted)]">
              Password changes and resets are not used for {providerLabel} accounts. Manage two-factor authentication and security settings directly in your {providerLabel} account.
            </p>
          </div>
        ) : (
        <div className="flex flex-col gap-5 p-5">
          <form
            onSubmit={handleChangePassword}
            noValidate
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="settings-current-password"
                className="text-xs font-medium text-[var(--color-ink-2)]"
              >
                Current password
              </label>
              <input
                id="settings-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setPasswordStatus(null);
                }}
                placeholder="Enter current password"
                className="gh-input"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="settings-new-password"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  New password
                </label>
                <input
                  id="settings-new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPasswordStatus(null);
                  }}
                  placeholder="At least 6 characters"
                  className="gh-input"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="settings-confirm-password"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Confirm new password
                </label>
                <input
                  id="settings-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setPasswordStatus(null);
                  }}
                  placeholder="Re-enter new password"
                  className="gh-input"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-rule)] pt-4">
              <div className="min-h-[20px] text-xs">
                {passwordStatus && (
                  <span
                    role={passwordStatus.kind === "error" ? "alert" : "status"}
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      passwordStatus.kind === "error"
                        ? "text-[var(--color-danger)]"
                        : "text-[var(--color-success)]"
                    }`}
                  >
                    {passwordStatus.kind === "error" ? (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{passwordStatus.text}</span>
                  </span>
                )}
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isDisabled={savingPassword}
                className="h-[34px] gap-1.5 px-4 text-xs font-medium"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{savingPassword ? "Updating…" : "Update password"}</span>
              </Button>
            </div>
          </form>

          <div className="flex flex-col gap-3 border-t border-[var(--color-rule)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[var(--color-ink)]">
                  Forgot your current password?
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  {profileMeta.email
                    ? `Send a password reset link to ${profileMeta.email}.`
                    : "Send a password reset link to your registered email address."}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                isDisabled={sendingReset || !profileMeta.email}
                onPress={() => void handleSendReset()}
                className="h-[34px] shrink-0 gap-1.5 px-3 text-xs font-medium"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {sendingReset ? "Sending…" : "Send password reset email"}
                </span>
              </Button>
            </div>

            {resetStatus && (
              <div className="text-xs">
                <span
                  role={resetStatus.kind === "error" ? "alert" : "status"}
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    resetStatus.kind === "error"
                      ? "text-[var(--color-danger)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {resetStatus.kind === "error" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{resetStatus.text}</span>
                </span>
              </div>
            )}
          </div>
        </div>
        )}
      </section>

      {/* Card 3: Delete account */}
      <section className="gh-panel overflow-hidden">
        <div className="gh-panel-header">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">
            Delete account
          </h2>
          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
            Permanently remove your UniSphere account and personal academic records.
          </p>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <p className="text-xs leading-relaxed text-[var(--color-ink-2)]">
            Deleting your account permanently erases your courses, study logs, exams, school links, friend connections, and sign-in credentials. Any Squad you created with other members will randomly transfer ownership to another remaining member; solo Squads you created will be deleted.
          </p>
          <p className="text-[11px] text-[var(--color-muted)]">
            This action cannot be undone. Export a JSON backup in Data &amp; Privacy first if you want a local copy of your workspace.
          </p>

          <div className="flex items-center justify-end border-t border-[var(--color-rule)] pt-4">
            <Button
              type="button"
              variant="danger-soft"
              size="sm"
              onPress={openDeleteModal}
              className="h-[34px] px-4 text-xs font-medium"
            >
              Delete account
            </Button>
          </div>
        </div>
      </section>

      {/* Account deletion confirmation modal */}
      <Modal.Backdrop
        isOpen={deleteModalOpen}
        onOpenChange={(open) => {
          if (!deletingAccount) {
            setDeleteModalOpen(open);
          }
        }}
        isDismissable={!deletingAccount}
      >
        <Modal.Container size="md">
          <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
            <form onSubmit={handleConfirmDelete} noValidate>
              <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-danger)]"
                    aria-hidden="true"
                  />
                  <div>
                    <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                      Delete account
                    </Modal.Heading>
                    <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                      This permanently deletes your account and cannot be undone.
                    </p>
                  </div>
                </div>
              </Modal.Header>

              <Modal.Body className="flex flex-col gap-4 px-5 py-4">
                {deleteError && (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-soft)] px-3 py-2 text-xs text-[var(--color-danger)]"
                  >
                    {deleteError}
                  </div>
                )}

                <p className="text-xs leading-relaxed text-[var(--color-ink-2)]">
                  Your courses, study logs, exams, school links, and friend connections will be permanently deleted, and any owned Squads with other members will randomly transfer ownership.
                </p>

                {hasPasswordProvider ? (
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="delete-account-password"
                      className="text-xs font-medium text-[var(--color-ink-2)]"
                    >
                      Current password
                    </label>
                    <input
                      id="delete-account-password"
                      type="password"
                      autoComplete="current-password"
                      value={deletePassword}
                      onChange={(e) => {
                        setDeletePassword(e.target.value);
                        setDeleteError(null);
                      }}
                      placeholder="Enter your password"
                      disabled={deletingAccount}
                      className="gh-input"
                    />
                  </div>
                ) : (
                  <p className="rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-2 text-xs text-[var(--color-ink-2)]">
                    Confirming deletion will open a {providerLabel} re-authentication popup to verify your identity.
                  </p>
                )}

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="delete-account-confirm"
                    className="text-xs font-medium text-[var(--color-ink-2)]"
                  >
                    Type <span className="font-mono-tabular font-semibold text-[var(--color-ink)]">DELETE</span> to confirm
                  </label>
                  <input
                    id="delete-account-confirm"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={deleteConfirmText}
                    onChange={(e) => {
                      setDeleteConfirmText(e.target.value);
                      setDeleteError(null);
                    }}
                    placeholder="DELETE"
                    disabled={deletingAccount}
                    className="gh-input font-mono-tabular"
                  />
                </div>
              </Modal.Body>

              <Modal.Footer className="flex items-center justify-end gap-2 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  isDisabled={deletingAccount}
                  onPress={() => setDeleteModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  size="sm"
                  isDisabled={!canConfirmDelete}
                >
                  {deletingAccount ? "Deleting account…" : "Permanently delete account"}
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  );
}
