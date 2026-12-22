import React from "react";
import {
  GITHUB_BUG_REPORT_URL,
  SUPPORT_EMAIL,
  buildSupportMailtoUrl,
} from "@/utils/feedbackLinks.js";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("UniSphere render error caught by ErrorBoundary:", error, info);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-[var(--color-paper)] px-4 text-[var(--color-ink)]">
          <div className="gh-panel flex w-full max-w-md flex-col gap-3 p-6">
            <h1 className="text-base font-semibold text-[var(--color-ink)]">
              Could not display this view
            </h1>
            <p className="text-xs text-[var(--color-muted)]">
              {this.state.message}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-[var(--radius-md)] border border-[var(--color-rule-strong)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-paper-2)]"
              >
                Reload workspace
              </button>
              <a
                href="/pages/dashboard.html"
                className="text-xs font-medium text-[var(--color-accent)] hover:underline"
              >
                Back to Dashboard
              </a>
            </div>
            <p className="border-t border-[var(--color-rule)] pt-3 text-xs text-[var(--color-muted)]">
              Still stuck?{" "}
              <a
                href={GITHUB_BUG_REPORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[var(--color-accent)] hover:underline"
              >
                Report on GitHub Issues
              </a>{" "}
              or email{" "}
              <a
                href={buildSupportMailtoUrl({
                  kind: "bug",
                  title: "Unexpected rendering error",
                  details: this.state.message,
                })}
                className="font-medium text-[var(--color-accent)] hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
