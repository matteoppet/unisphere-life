export type FeedbackKind = "bug" | "feature";

export interface FeedbackUrlOptions {
  kind?: FeedbackKind;
  title?: string;
  details?: string;
  activeTab?: string;
}

export const SUPPORT_EMAIL: string;
export const BUY_ME_A_COFFEE_URL: string;
export const GITHUB_REPO_URL: string;
export const GITHUB_ISSUES_URL: string;
export const GITHUB_BUG_REPORT_URL: string;
export const GITHUB_FEATURE_REQUEST_URL: string;
export const TAB_LABELS: Record<string, string>;

export function buildGitHubIssueUrl(options?: FeedbackUrlOptions): string;
export function buildSupportMailtoUrl(options?: FeedbackUrlOptions): string;
