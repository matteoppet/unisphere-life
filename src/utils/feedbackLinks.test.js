import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BUY_ME_A_COFFEE_URL,
  GITHUB_BUG_REPORT_URL,
  GITHUB_FEATURE_REQUEST_URL,
  GITHUB_ISSUES_URL,
  SUPPORT_EMAIL,
  buildGitHubIssueUrl,
  buildSupportMailtoUrl,
} from "./feedbackLinks.js";

describe("Feedback Links Helpers", () => {
  it("exports the Buy Me a Coffee URL", () => {
    assert.equal(BUY_ME_A_COFFEE_URL, "https://buymeacoffee.com/matteopet");
  });

  it("returns default GitHub template URLs when title and details are empty", () => {
    assert.equal(buildGitHubIssueUrl({ kind: "bug" }), GITHUB_BUG_REPORT_URL);
    assert.equal(
      buildGitHubIssueUrl({ kind: "feature", title: "   ", details: "\n" }),
      GITHUB_FEATURE_REQUEST_URL
    );
    assert.ok(GITHUB_BUG_REPORT_URL.includes("labels=bug"));
    assert.ok(GITHUB_BUG_REPORT_URL.includes("template=bug-report.md"));
    assert.ok(GITHUB_FEATURE_REQUEST_URL.includes("labels=enhancement"));
    assert.equal(GITHUB_ISSUES_URL, "https://github.com/matteoppet/unisphere-life/issues");
  });

  it("pre-fills GitHub issue URL with kind prefix, details, and active section", () => {
    const bugUrl = buildGitHubIssueUrl({
      kind: "bug",
      title: "Timer resets on tab switch",
      details: "Steps to reproduce...",
      activeTab: "dashboard",
    });
    const parsedBug = new URL(bugUrl);
    assert.equal(parsedBug.origin + parsedBug.pathname, `${GITHUB_ISSUES_URL}/new`);
    assert.equal(parsedBug.searchParams.get("labels"), "bug");
    assert.equal(parsedBug.searchParams.get("template"), "bug-report.md");
    assert.equal(parsedBug.searchParams.get("title"), "[BUG] Timer resets on tab switch");
    assert.equal(
      parsedBug.searchParams.get("body"),
      "Steps to reproduce...\n\nSection: Dashboard"
    );

    const featureUrl = buildGitHubIssueUrl({
      kind: "feature",
      title: "Dark mode auto schedule",
      details: "Sync with sunset.",
      activeTab: "study",
    });
    const parsedFeature = new URL(featureUrl);
    assert.equal(parsedFeature.searchParams.get("labels"), "enhancement");
    assert.equal(parsedFeature.searchParams.get("template"), null);
    assert.equal(
      parsedFeature.searchParams.get("title"),
      "[Feature] Dark mode auto schedule"
    );
    assert.equal(
      parsedFeature.searchParams.get("body"),
      "Sync with sunset.\n\nSection: Study log"
    );
  });

  it("builds mailto: URLs targeting support@unispherelife.me with %20 spaces", () => {
    const emptyBugMail = buildSupportMailtoUrl({ kind: "bug", activeTab: "exams" });
    assert.ok(emptyBugMail.startsWith(`mailto:${SUPPORT_EMAIL}?`));
    assert.equal(emptyBugMail.includes("+"), false);
    assert.ok(emptyBugMail.includes(encodeURIComponent("[Bug Report] UniSphere")));
    assert.ok(
      emptyBugMail.includes(
        encodeURIComponent("Describe the bug and steps to reproduce:\n\nSection: Exams")
      )
    );

    const featureMail = buildSupportMailtoUrl({
      kind: "feature",
      title: "ICS calendar export",
      details: "Export exam dates as .ics",
      activeTab: "courses",
    });
    assert.equal(featureMail.includes("+"), false);
    assert.ok(
      featureMail.includes(`subject=${encodeURIComponent("[Feature Request] ICS calendar export")}`)
    );
    assert.ok(
      featureMail.includes(
        `body=${encodeURIComponent("Export exam dates as .ics\n\nSection: Courses")}`
      )
    );
  });

  it("clamps overly long titles and details safely", () => {
    const longTitle = "A".repeat(300);
    const longDetails = "B".repeat(2500);

    const ghUrl = new URL(
      buildGitHubIssueUrl({ kind: "bug", title: longTitle, details: longDetails })
    );
    assert.equal(ghUrl.searchParams.get("title"), `[BUG] ${"A".repeat(160)}`);
    assert.equal(ghUrl.searchParams.get("body"), "B".repeat(1500));

    const mailUrl = buildSupportMailtoUrl({
      kind: "feature",
      title: longTitle,
      details: longDetails,
    });
    assert.ok(mailUrl.includes(encodeURIComponent(`[Feature Request] ${"A".repeat(160)}`)));
    assert.ok(mailUrl.includes(encodeURIComponent("B".repeat(1500))));
  });
});
