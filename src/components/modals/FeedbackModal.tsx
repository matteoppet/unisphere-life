import { useEffect, useMemo, useRef, useState } from "react";
import { Bug, Check, Copy, ExternalLink, Lightbulb, Mail } from "lucide-react";
import { Button, Modal } from "@heroui/react";
import {
  GITHUB_ISSUES_URL,
  SUPPORT_EMAIL,
  buildGitHubIssueUrl,
  buildSupportMailtoUrl,
  type FeedbackKind,
} from "@/utils/feedbackLinks.js";
import type { NavTab } from "@/types/academic";

interface FeedbackModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  initialKind: FeedbackKind;
  activeTab: NavTab;
}

export function FeedbackModal({
  isOpen,
  onOpenChange,
  initialKind,
  activeTab,
}: FeedbackModalProps) {
  const [kind, setKind] = useState<FeedbackKind>(initialKind);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setKind(initialKind);
      setTitle("");
      setDetails("");
      setCopied(false);
    }
  }, [isOpen, initialKind]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const githubUrl = useMemo(
    () => buildGitHubIssueUrl({ kind, title, details, activeTab }),
    [kind, title, details, activeTab]
  );

  const mailtoUrl = useMemo(
    () => buildSupportMailtoUrl({ kind, title, details, activeTab }),
    [kind, title, details, activeTab]
  );

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // Clipboard API unavailable or blocked; user can still read or click mailto link
    }
  };

  const isFeature = kind === "feature";

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange} isDismissable>
      <Modal.Container size="md">
        <Modal.Dialog className="rounded-[var(--radius-lg)] border border-[var(--color-rule)] bg-[var(--color-surface)] p-0">
          <Modal.Header className="border-b border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3.5">
            <div>
              <Modal.Heading className="text-base font-semibold text-[var(--color-ink)]">
                Report a bug or request a feature
              </Modal.Heading>
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                Open an issue on GitHub or email support directly.
              </p>
            </div>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-4 px-5 py-4">
            <div
              role="tablist"
              aria-label="Feedback type"
              className="grid grid-cols-2 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!isFeature}
                onClick={() => setKind("bug")}
                className={`flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] py-1.5 text-xs font-medium transition-colors ${
                  !isFeature
                    ? "bg-[var(--color-surface)] text-[var(--color-ink)] shadow-xs"
                    : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                }`}
              >
                <Bug className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Report a bug</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isFeature}
                onClick={() => setKind("feature")}
                className={`flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] py-1.5 text-xs font-medium transition-colors ${
                  isFeature
                    ? "bg-[var(--color-surface)] text-[var(--color-ink)] shadow-xs"
                    : "text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Request a feature</span>
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="feedback-title"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Short summary
                </label>
                <input
                  id="feedback-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isFeature
                      ? "e.g. Export exam dates to .ics calendar"
                      : "e.g. Timer stops after switching tabs"
                  }
                  className="gh-input"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="feedback-details"
                  className="text-xs font-medium text-[var(--color-ink-2)]"
                >
                  Details
                </label>
                <textarea
                  id="feedback-details"
                  rows={3}
                  maxLength={1500}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder={
                    isFeature
                      ? "What problem would this solve, and how should it work?"
                      : "What happened, what you expected, and steps to reproduce…"
                  }
                  className="gh-textarea"
                />
              </div>

              <p className="text-[11px] text-[var(--color-muted)]">
                Optional — anything you enter here is pre-filled when you open GitHub or your email app.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 border-t border-[var(--color-rule)] pt-3.5">
              <div className="flex flex-col gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-ink)]">
                    GitHub Issues
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                    Best for tracking bugs, voting, and public discussion.
                  </p>
                  <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-accent)] hover:underline"
                  >
                    <span>View all issues on GitHub</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-[32px] shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-accent)] px-3 text-xs font-medium text-[var(--color-accent-ink)] transition-colors hover:bg-[var(--color-accent-hover)]"
                >
                  <span>Open on GitHub</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="flex flex-col gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-paper-2)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-ink)]">
                    Email directly
                  </div>
                  <p className="font-mono-tabular mt-0.5 truncate text-xs text-[var(--color-ink-2)]">
                    {SUPPORT_EMAIL}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <a
                    href={mailtoUrl}
                    className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 text-xs font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-paper-3)]"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open email app</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail()}
                    aria-label="Copy support email address"
                    className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-2.5 text-xs font-medium text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--color-success)]" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy address</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </Modal.Body>

          <Modal.Footer className="flex items-center justify-end border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] px-5 py-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => onOpenChange(false)}
            >
              Close
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
