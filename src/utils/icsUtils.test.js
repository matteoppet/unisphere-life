import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractCoursesFromMoodleIcs,
  generateIcsFeed,
  generateIcsFromSanitizedFeedEvents,
  parseIcsText,
  unfoldIcsLines,
} from "./icsUtils.js";

describe("icsUtils helpers", () => {
  it("unfolds RFC 5545 continuation lines cleanly", () => {
    const lines = unfoldIcsLines("SUMMARY:Advanced Algo\r\n rithms & Data\r\n  Structures\r\nUID:123");
    assert.equal(lines[0], "SUMMARY:Advanced Algorithms & Data Structures");
    assert.equal(lines[1], "UID:123");
  });

  it("parses VEVENTs including all-day and weekly RRULE recurrence", () => {
    const sample = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:ev-1",
      "DTSTART;VALUE=DATE:20261214",
      "SUMMARY:Registration Deadline",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:ev-2",
      "DTSTART:20261207T090000",
      "DTEND:20261207T110000",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE",
      "LOCATION:Room B2",
      "SUMMARY:Linear Algebra",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const events = parseIcsText(sample, {
      rangeStartIso: "2026-12-14",
      rangeEndIso: "2026-12-20",
      provider: "apple",
      providerLabel: "Apple",
    });

    assert.equal(events.length, 3);
    assert.equal(events[0].allDay, true);
    assert.equal(events[0].date, "2026-12-14");
    assert.equal(events[1].date, "2026-12-14");
    assert.equal(events[1].startTime, "09:00");
    assert.equal(events[1].location, "Room B2");
    assert.equal(events[2].date, "2026-12-16");
  });

  it("generates RFC 5545 VCALENDAR feed with deterministic UIDs and weekly RRULE for classes", () => {
    const ics = generateIcsFeed({
      courses: [
        {
          id: "c1",
          code: "CS 201",
          name: "Operating Systems",
          instructor: "Linus",
          status: "active",
          syncToCalendar: true,
          scheduleSlots: [{ day: "mon", startTime: "10:00", endTime: "12:00" }],
        },
      ],
      exams: [
        {
          id: "ex1",
          courseId: "c1",
          title: "Final Exam",
          date: "2027-01-25",
          time: "09:30",
          room: "Hall 1",
          syncToCalendar: true,
        },
      ],
      includeClasses: true,
      includeExams: true,
      includeSessions: false,
      nowDate: new Date(Date.UTC(2026, 11, 13, 12, 0, 0)),
    });

    assert.match(ics, /^BEGIN:VCALENDAR/);
    assert.match(ics, /UID:unisphere-class-c1-mon@unispherelife\.me/);
    assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO/);
    assert.match(ics, /UID:unisphere-exam-ex1@unispherelife\.me/);
    assert.match(ics, /END:VCALENDAR\r\n$/);
  });

  it("extracts deduplicated Moodle course candidates without schedules", () => {
    const moodleIcs = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:m1",
      "CATEGORIES:CS 301 Databases",
      "SUMMARY:Assignment 1 due",
      "URL:https://moodle.example.edu/course/view.php?id=42",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:m2",
      "CATEGORIES:CS 301 Databases",
      "SUMMARY:Project milestone",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const candidates = extractCoursesFromMoodleIcs(moodleIcs, {
      defaultCredits: 9,
      existingCourses: [],
      baseSiteUrl: "https://moodle.example.edu",
    });

    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].code, "CS 301");
    assert.equal(candidates[0].name, "CS 301 Databases");
    assert.equal(candidates[0].credits, 9);
    assert.equal(candidates[0].alreadyImported, false);
  });

  it("formats floating UNTIL for course termEndDate, omits when cleared, and skips slots starting after termEndDate", () => {
    const withEnd = generateIcsFeed({
      courses: [
        {
          id: "c1",
          code: "CS 201",
          name: "Operating Systems",
          instructor: "Linus",
          status: "active",
          syncToCalendar: true,
          termStartDate: "2026-10-05",
          termEndDate: "2026-12-20",
          scheduleSlots: [{ day: "mon", startTime: "10:00", endTime: "12:00" }],
        },
        {
          id: "c2",
          code: "CS 202",
          name: "Already Ended",
          instructor: "Staff",
          status: "active",
          syncToCalendar: true,
          termStartDate: "2027-02-01",
          termEndDate: "2027-01-15",
          scheduleSlots: [{ day: "mon", startTime: "10:00", endTime: "12:00" }],
        },
      ],
      includeClasses: true,
      includeExams: false,
      includeSessions: false,
      nowDate: new Date(Date.UTC(2026, 11, 13, 12, 0, 0)),
    });

    assert.match(withEnd, /RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261220T235959\r\n/);
    assert.doesNotMatch(withEnd, /UNTIL=20261220T235959Z/);
    assert.doesNotMatch(withEnd, /Already Ended/);

    const parsed = parseIcsText(withEnd, {
      rangeStartIso: "2026-12-01",
      rangeEndIso: "2027-01-15",
      provider: "apple",
    });
    assert.deepEqual(
      parsed.map((e) => e.date),
      ["2026-12-07", "2026-12-14"]
    );

    const withoutEnd = generateIcsFeed({
      courses: [
        {
          id: "c1",
          code: "CS 201",
          name: "Operating Systems",
          status: "active",
          syncToCalendar: true,
          termStartDate: "2026-10-05",
          scheduleSlots: [{ day: "mon", startTime: "10:00", endTime: "12:00" }],
        },
      ],
      includeClasses: true,
      includeExams: false,
      includeSessions: false,
      nowDate: new Date(Date.UTC(2026, 11, 13, 12, 0, 0)),
    });
    assert.match(withoutEnd, /RRULE:FREQ=WEEKLY;BYDAY=MO\r\n/);
    assert.doesNotMatch(withoutEnd, /UNTIL=/);
  });

  it("handles floating UNTIL and skips past-until sanitized feed events, and omits lectures for completed courses while keeping exams & sessions", () => {
    const sanitizedIcs = generateIcsFromSanitizedFeedEvents(
      [
        {
          uid: "class-c1-mon",
          kind: "class",
          title: "CS 201 · Operating Systems",
          date: "2026-10-05",
          startTime: "10:00",
          endTime: "12:00",
          byDay: "MO",
          untilDate: "2026-12-20",
        },
        {
          uid: "class-c2-mon",
          kind: "class",
          title: "Skipped Ended Class",
          date: "2027-02-01",
          startTime: "10:00",
          endTime: "12:00",
          byDay: "MO",
          untilDate: "2027-01-15",
        },
      ],
      new Date(Date.UTC(2026, 11, 13, 12, 0, 0))
    );
    assert.match(sanitizedIcs, /RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261220T235959\r\n/);
    assert.doesNotMatch(sanitizedIcs, /Skipped Ended Class/);

    const completedCourseFeed = generateIcsFeed({
      courses: [
        {
          id: "c1",
          code: "CS 201",
          name: "Operating Systems",
          status: "completed",
          syncToCalendar: false,
          scheduleSlots: [{ day: "mon", startTime: "10:00", endTime: "12:00" }],
        },
      ],
      exams: [
        {
          id: "ex1",
          courseId: "c1",
          title: "Final Exam",
          date: "2027-01-25",
          time: "09:30",
          room: "Hall 1",
          completed: true,
          syncToCalendar: true,
        },
      ],
      sessions: [
        {
          id: "s1",
          courseId: "c1",
          date: "2027-01-20",
          startTime: "14:00",
          durationMinutes: 60,
          topic: "Review",
          syncToCalendar: true,
        },
      ],
      includeClasses: true,
      includeExams: true,
      includeSessions: true,
      nowDate: new Date(Date.UTC(2026, 11, 13, 12, 0, 0)),
    });
    assert.doesNotMatch(completedCourseFeed, /unisphere-class-c1-mon/);
    assert.match(completedCourseFeed, /unisphere-exam-ex1/);
    assert.match(completedCourseFeed, /unisphere-session-s1/);
  });
});
