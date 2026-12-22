import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { sanitizeAssignmentItem } from "../lib/authService.js";
import { resolveGradingSystem } from "./gradingSystems.js";
import {
  BACKUP_SCHEMA_VERSION,
  MAX_IMPORT_BYTES,
  buildExamsIcs,
  buildJsonBackupPayload,
  buildStudyLogsCsv,
  mergeWorkspaceBackup,
  parseAndValidateBackupJson,
} from "./dataExport.js";

describe("dataExport helpers", () => {
  it("builds JSON backup with schemaVersion 1 and sanitizes CSV cells against formula injection", () => {
    const payload = buildJsonBackupPayload({
      profile: { institution: "Roma Tre", country: "IT" },
      preferences: { theme: "her" },
      courses: [
        {
          id: "c1",
          code: "CS101",
          name: "Algorithms",
          instructor: "Prof",
          credits: 6,
          year: 1,
          semester: 1,
          status: "active",
          weeklyTargetHours: 6,
          url: "",
          colorHue: 258,
          schedule: "",
          scheduleSlots: [],
        },
      ],
      sessions: [
        {
          id: "s1",
          courseId: "c1",
          date: "2026-12-08",
          startTime: "14:00",
          durationMinutes: 60,
          topic: "=CMD()",
          notes: 'He said "hi", ok',
        },
        {
          id: "s2",
          courseId: "missing",
          date: "2026-12-09",
          startTime: "10:00",
          durationMinutes: 30,
          topic: "+SUM(A1)",
          notes: "@calc -1",
        },
      ],
      exams: [],
      schoolLinks: [],
      exportedAt: "2026-12-08T12:00:00.000Z",
    });
    assert.equal(payload.schemaVersion, BACKUP_SCHEMA_VERSION);
    assert.equal(payload.exportedAt, "2026-12-08T12:00:00.000Z");

    const csv = buildStudyLogsCsv(payload.sessions, payload.courses);
    assert.ok(
      csv.startsWith(
        "Date,Start Time,Duration (min),Course Code,Course Name,Topic,Notes\r\n"
      )
    );
    assert.ok(csv.includes("'=CMD()"));
    assert.ok(csv.includes("'+SUM(A1)"));
    assert.ok(csv.includes("'@calc -1"));
    assert.ok(csv.includes('"He said ""hi"", ok"'));
  });

  it("builds RFC 5545 .ics with CRLF, escaped text, split exam parts, all-day fallback, and skips completed or undated exams", () => {
    const ics = buildExamsIcs(
      [
        {
          id: "e1",
          courseId: "c1",
          title: "Calculus, Final; Written",
          date: "2026-12-20",
          time: "09:30",
          room: "Hall B\\2",
          weightPercent: 100,
          prepStatus: "reviewing",
          completed: false,
        },
        {
          id: "e2",
          courseId: "c1",
          title: "Done Exam",
          date: "2026-12-10",
          time: "10:00",
          room: "A1",
          weightPercent: 100,
          prepStatus: "ready",
          completed: true,
        },
        {
          id: "e3",
          courseId: "c1",
          title: "Split Exam",
          date: "",
          time: "10:00",
          room: "",
          weightPercent: 100,
          prepStatus: "not_started",
          completed: false,
          examParts: [
            {
              label: "Esonero 1",
              date: "2026-12-22",
              time: "11:00",
              room: "Room 3",
              grade: null,
              completed: false,
            },
            {
              label: "Esonero 2",
              date: "",
              time: "11:00",
              room: "",
              grade: null,
              completed: false,
            },
          ],
        },
        {
          id: "e4",
          courseId: "c1",
          title: "All Day Exam",
          date: "2026-12-31",
          time: "",
          room: "",
          weightPercent: 100,
          prepStatus: "not_started",
          completed: false,
        },
        {
          id: "e5",
          courseId: "c1",
          title: "Late Exam",
          date: "2026-12-31",
          time: "23:00",
          room: "Night Hall",
          weightPercent: 100,
          prepStatus: "ready",
          completed: false,
        },
      ],
      [{ id: "c1", code: "MATH101", name: "Calculus I" }],
      new Date("2026-12-08T12:00:00.000Z")
    );
    assert.ok(ics.includes("BEGIN:VCALENDAR\r\n"));
    assert.ok(ics.includes("END:VCALENDAR\r\n"));
    assert.ok(ics.includes("DTSTAMP:20261208T120000Z\r\n"));
    assert.ok(ics.includes("SUMMARY:MATH101: Calculus\\, Final\\; Written\r\n"));
    assert.ok(ics.includes("LOCATION:Hall B\\\\2\r\n"));
    assert.ok(ics.includes("DTSTART:20261220T093000\r\n"));
    assert.ok(ics.includes("DTEND:20261220T113000\r\n"));
    assert.ok(ics.includes("Esonero 1"));
    assert.ok(ics.includes("DTSTART;VALUE=DATE:20261231\r\n"));
    assert.ok(ics.includes("DTEND;VALUE=DATE:20270101\r\n"));
    assert.ok(ics.includes("DTSTART:20261231T230000\r\n"));
    assert.ok(ics.includes("DTEND:20270101T010000\r\n"));
    assert.equal(ics.includes("Done Exam"), false);
    assert.equal(ics.includes("Esonero 2"), false);
  });

  it("rejects oversized/invalid JSON, strips javascript: links, preserves out-of-scale grades, and merges by ID", () => {
    assert.equal(parseAndValidateBackupJson("{}", MAX_IMPORT_BYTES + 1).ok, false);
    assert.equal(parseAndValidateBackupJson("not-json").ok, false);
    assert.equal(parseAndValidateBackupJson("[]").ok, false);
    assert.equal(
      parseAndValidateBackupJson(JSON.stringify({ schemaVersion: 2 })).ok,
      false
    );

    const raw = JSON.stringify({
      schemaVersion: 1,
      profile: {
        country: "DE",
        institution: "TUM<script>alert(1)</script>",
        name: "Ada",
      },
      preferences: { theme: "her", examUrgentDays: 5, examWarnDays: 10 },
      courses: [
        {
          id: "c1",
          name: "Linear Algebra",
          code: "MA1",
          credits: 6,
          year: 1,
          semester: 1,
          status: "active",
          url: "javascript:alert(1)",
        },
      ],
      sessions: [
        {
          id: "s1",
          courseId: "c1",
          date: "2026-12-01",
          startTime: "09:00",
          durationMinutes: 45,
          topic: "Matrices",
          notes: "",
        },
      ],
      exams: [
        {
          id: "e1",
          courseId: "c1",
          title: "Legacy Exam",
          date: "2026-12-15",
          time: "09:00",
          room: "H1",
          weightPercent: 100,
          prepStatus: "ready",
          completed: true,
          grade: 28,
        },
        {
          id: "e2",
          courseId: "c1",
          title: "Legacy Split",
          date: "",
          time: "10:00",
          room: "H2",
          weightPercent: 100,
          prepStatus: "reviewing",
          completed: false,
          examParts: [
            {
              label: "Part 1",
              date: "2026-12-20",
              time: "10:00",
              room: "H2",
              grade: 29.5,
              completed: true,
            },
            {
              label: "Part 2",
              date: "",
              time: "10:00",
              room: "H2",
              grade: null,
              completed: false,
            },
          ],
        },
      ],
      schoolLinks: [
        { id: "l1", label: "Evil", url: "javascript:alert(1)", category: "Portal" },
        {
          id: "l2",
          label: "Portal",
          url: "https://uni.example.edu",
          category: "Portal",
        },
      ],
    });
    const parsed = parseAndValidateBackupJson(raw);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.schoolLinks.length, 1);
      assert.equal(parsed.data.schoolLinks[0].id, "l2");
      assert.equal(parsed.data.courses[0].url, "");
      assert.equal(parsed.data.exams[0].grade, 28); // preserved without clamping
      assert.equal(parsed.data.exams[1].examParts?.[0].grade, 29.5);
      assert.equal(parsed.data.profile?.institution, "TUM");
      assert.equal(parsed.data.preferences?.theme, "her");
      const merged = mergeWorkspaceBackup(
        {
          courses: [{ id: "c1", name: "Existing" }],
          sessions: [],
          exams: [],
          schoolLinks: [],
        },
        parsed.data
      );
      assert.equal(merged.courses.length, 1);
      assert.equal(merged.courses[0].name, "Existing");
      assert.equal(merged.sessions.length, 1);
      assert.equal(merged.exams.length, 2);
      assert.equal(merged.schoolLinks.length, 1);
      assert.equal("profile" in merged, false);
      assert.equal("preferences" in merged, false);
    }
  });

  it("preserves thesisPointsExpected 0..100, explicit null, and aligned profile string length limits", () => {
    const exportedNull = buildJsonBackupPayload({
      profile: {
        country: "IT",
        thesisPointsExpected: null,
      },
    });
    assert.equal(exportedNull.profile.thesisPointsExpected, null);
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        exportedNull.profile,
        "thesisPointsExpected"
      ),
      true
    );

    const parsedNull = parseAndValidateBackupJson(JSON.stringify(exportedNull));
    assert.equal(parsedNull.ok, true);
    if (parsedNull.ok) {
      assert.equal(parsedNull.data.profile?.thesisPointsExpected, null);
      assert.equal(
        Object.prototype.hasOwnProperty.call(
          parsedNull.data.profile,
          "thesisPointsExpected"
        ),
        true
      );
    }

    const parsedFifty = parseAndValidateBackupJson(
      JSON.stringify({
        schemaVersion: 1,
        profile: {
          thesisPointsExpected: 50,
          institution: "I".repeat(160),
          degreeName: "D".repeat(160),
          degreeType: "T".repeat(64),
          degreeLevel: "L".repeat(64),
          studentId: "S".repeat(64),
          name: "N".repeat(120),
        },
      })
    );
    assert.equal(parsedFifty.ok, true);
    if (parsedFifty.ok) {
      assert.equal(parsedFifty.data.profile?.thesisPointsExpected, 50);
      assert.equal(parsedFifty.data.profile?.institution?.length, 160);
      assert.equal(parsedFifty.data.profile?.degreeName?.length, 160);
      assert.equal(parsedFifty.data.profile?.degreeType?.length, 64);
      assert.equal(parsedFifty.data.profile?.degreeLevel?.length, 64);
      assert.equal(parsedFifty.data.profile?.studentId?.length, 64);
      assert.equal(parsedFifty.data.profile?.name?.length, 120);
    }
  });

  it("preserves out-of-scale legacy grades without clamping in sanitizeAssignmentItem and toFirestoreAssignments", () => {
    const usSystem = resolveGradingSystem({ country: "US" });
    const sanitized = sanitizeAssignmentItem(
      {
        id: "exam-legacy-it",
        courseName: "Analisi 1",
        title: "Final Exam",
        type: "Exam",
        dueDate: "2026-06-20",
        status: "completed",
        grade: 28,
      },
      { gradingSystem: usSystem, clampOutOfRange: false }
    );
    assert.equal(sanitized?.grade, 28);

    const repoRoot = path.resolve(import.meta.dirname || ".", "../..");
    const adapterSrc = fs.readFileSync(
      path.join(repoRoot, "src/lib/firestoreAdapter.ts"),
      "utf8"
    );
    const fnStart = adapterSrc.indexOf("export function toFirestoreAssignments(");
    const fnEnd = adapterSrc.indexOf("export function fromFirestoreResourceLinks(");
    assert.notEqual(fnStart, -1);
    assert.notEqual(fnEnd, -1);
    const toFirestoreAssignmentsBody = adapterSrc.slice(fnStart, fnEnd);
    assert.ok(
      toFirestoreAssignmentsBody.includes("clampOutOfRange: false"),
      "toFirestoreAssignments must pass clampOutOfRange: false to sanitizeAssignmentItem"
    );
  });

  it("preserves optional course termStartDate, termEndDate, and syncToCalendar in backup import", () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      courses: [
        {
          id: "c-end",
          name: "Compilers",
          code: "CS410",
          credits: 6,
          year: 2,
          semester: 1,
          status: "active",
          syncToCalendar: false,
          termStartDate: "2026-09-21",
          termEndDate: "2026-12-20",
        },
        {
          id: "c-bad-end",
          name: "Networks",
          code: "CS420",
          termEndDate: "not-a-date",
        },
      ],
    });

    const parsed = parseAndValidateBackupJson(raw);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.courses[0].syncToCalendar, false);
      assert.equal(parsed.data.courses[0].termStartDate, "2026-09-21");
      assert.equal(parsed.data.courses[0].termEndDate, "2026-12-20");
      assert.equal("termEndDate" in parsed.data.courses[1], false);
    }
  });
});
