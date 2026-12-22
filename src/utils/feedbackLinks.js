export const SUPPORT_EMAIL = "support@unispherelife.me";
export const BUY_ME_A_COFFEE_URL = "https://buymeacoffee.com/matteopet";
export const GITHUB_REPO_URL = "https://github.com/matteoppet/unisphere-life";
export const GITHUB_ISSUES_URL = "https://github.com/matteoppet/unisphere-life/issues";
export const GITHUB_BUG_REPORT_URL =
  "https://github.com/matteoppet/unisphere-life/issues/new?labels=bug&template=bug-report.md";
export const GITHUB_FEATURE_REQUEST_URL =
  "https://github.com/matteoppet/unisphere-life/issues/new?labels=enhancement";

export const TAB_LABELS = {
  dashboard: "Dashboard",
  courses: "Courses",
  study: "Study log",
  exams: "Exams",
  squad: "Squad",
};

const MAX_TITLE_LENGTH = 160;
const MAX_DETAILS_LENGTH = 1500;

function normalizeInput(value, maxLength) {
  return String(value ?? "")
    .trim()
    .slice(0, maxLength);
}

function resolveSectionLabel(activeTab) {
  const cleanTab = String(activeTab ?? "").trim();
  if (!cleanTab) return "";
  return TAB_LABELS[cleanTab] || cleanTab;
}

/**
 * Builds a GitHub "New Issue" URL for either a bug report or feature request,
 * pre-filling title, details, and active section when supplied.
 */
export function buildGitHubIssueUrl({
  kind = "bug",
  title = "",
  details = "",
  activeTab = "",
} = {}) {
  const isFeature = kind === "feature";
  const cleanTitle = normalizeInput(title, MAX_TITLE_LENGTH);
  const cleanDetails = normalizeInput(details, MAX_DETAILS_LENGTH);

  if (!cleanTitle && !cleanDetails) {
    return isFeature ? GITHUB_FEATURE_REQUEST_URL : GITHUB_BUG_REPORT_URL;
  }

  const params = new URLSearchParams();
  if (isFeature) {
    params.set("labels", "enhancement");
  } else {
    params.set("labels", "bug");
    params.set("template", "bug-report.md");
  }

  if (cleanTitle) {
    params.set("title", `${isFeature ? "[Feature]" : "[BUG]"} ${cleanTitle}`);
  }

  const section = resolveSectionLabel(activeTab);
  const bodyParts = [];
  if (cleanDetails) {
    bodyParts.push(cleanDetails);
  }
  if (section) {
    bodyParts.push(`Section: ${section}`);
  }
  if (bodyParts.length > 0) {
    params.set("body", bodyParts.join("\n\n"));
  }

  return `${GITHUB_ISSUES_URL}/new?${params.toString()}`;
}

/**
 * Builds a mailto: URL targeting support@unispherelife.me using encodeURIComponent
 * so spaces encode as %20 instead of literal + signs in email clients.
 */
export function buildSupportMailtoUrl({
  kind = "bug",
  title = "",
  details = "",
  activeTab = "",
} = {}) {
  const isFeature = kind === "feature";
  const cleanTitle = normalizeInput(title, MAX_TITLE_LENGTH);
  const cleanDetails = normalizeInput(details, MAX_DETAILS_LENGTH);
  const prefix = isFeature ? "[Feature Request]" : "[Bug Report]";
  const subject = cleanTitle ? `${prefix} ${cleanTitle}` : `${prefix} UniSphere`;

  const bodyLines = [
    cleanDetails ||
      (isFeature
        ? "Describe the feature you would like to see:"
        : "Describe the bug and steps to reproduce:"),
  ];

  const section = resolveSectionLabel(activeTab);
  if (section) {
    bodyLines.push("", `Section: ${section}`);
  }

  const body = bodyLines.join("\n");
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
