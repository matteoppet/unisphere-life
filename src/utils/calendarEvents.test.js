import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildExamCalendarEvents,
  buildSessionCalendarEvents,
  buildUnifiedCalendarEvents,
  deduplicateCalendarEvents,
  expandCourseScheduleEvents,
} from "./calendarEvents.js";

describe("calendarEvents helpers", () => {
  it("expands active courses with scheduleSlots and syncToCalendar !== false within term bounds", () => {
    const courses = [
      {
        id: "c1",
        code: "CS 101",
        name: "Algorithms",
        instructor: "Ada Lovelace",
        credits: 6,
        year: 1,
        semester: 1,
        status: "active",
        weeklyTargetHours: 6,
        url: "",
        colorHue: 258,
        schedule: "Mon 09:00–11:00",
        scheduleSlots: [{ day: "mon", startTime: "09:00", endTime: "11:00" }],
        syncToCalendar: true,
        termStartDate: "2026-12-07",
        termEndDate: "2026-12-20",
      },
      {
        id: "c2",
        code: "CS 102",
        name: "Hidden Course",
        instructor: "Staff",
        credits: 6,
        year: 1,
        semester: 1,
        status: "active",
        weeklyTargetHours: 4,
        url: "",
        colorHue: 155,
        schedule: "Tue 10:00–12:00",
        scheduleSlots: [{ day: "tue", startTime: "10:00", endTime: "12:00" }],
        syncToCalendar: false,
      },
    ];

    const events = expandCourseScheduleEvents(courses, "2026-12-01", "2026-12-31");
    assert.deepEqual(
      events.map((e) => e.date),
      ["2026-12-07", "2026-12-14"]
    );
    assert.equal(events[0].source, "class");
    assert.equal(events[0].startTime, "09:00");
    assert.equal(events[0].endTime, "11:00");
    assert.equal(events[0].location, "Prof. Ada Lovelace");

    const prefixed = expandCourseScheduleEvents(
      [
        {
          id: "c3",
          code: "CS 201",
          name: "DSA",
          instructor: "Prof. Elena Rossi",
          status: "active",
          scheduleSlots: [{ day: "mon", startTime: "09:00", endTime: "10:30" }],
        },
      ],
      "2026-12-07",
      "2026-12-07"
    );
    assert.equal(prefixed[0].location, "Prof. Elena Rossi");
  });

  it("maps exams including split esonero parts and respects syncToCalendar === false", () => {
    const courses = [{ id: "c1", code: "MATH 1", name: "Calculus", colorHue: 200 }];
    const exams = [
      {
        id: "e1",
        courseId: "c1",
        title: "Calculus",
        date: "2026-12-15",
        time: "09:00",
        room: "Aula A",
        weightPercent: 50,
        prepStatus: "reviewing",
        completed: false,
        examParts: [
          {
            label: "Esonero 1",
            date: "2026-12-15",
            time: "09:00",
            room: "Aula A",
            grade: null,
            completed: false,
          },
          {
            label: "Esonero 2",
            date: "2027-01-20",
            time: "14:00",
            room: "Aula B",
            grade: null,
            completed: false,
          },
        ],
      },
      {
        id: "e2",
        courseId: "c1",
        title: "Skipped Exam",
        date: "2026-12-16",
        time: "10:00",
        room: "Aula C",
        weightPercent: 50,
        prepStatus: "not_started",
        completed: false,
        syncToCalendar: false,
      },
    ];

    const evs = buildExamCalendarEvents(exams, courses, "2026-12-01", "2027-02-01");
    assert.equal(evs.length, 2);
    assert.match(evs[0].title, /Esonero 1/);
    assert.match(evs[1].title, /Esonero 2/);
  });

  it("merges and sorts all-day and timed events chronologically by date", () => {
    const courses = [
      {
        id: "c1",
        code: "CS 101",
        name: "Algorithms",
        instructor: "Ada",
        credits: 6,
        year: 1,
        semester: 1,
        status: "active",
        weeklyTargetHours: 6,
        url: "",
        colorHue: 258,
        schedule: "Mon 14:00–16:00",
        scheduleSlots: [{ day: "mon", startTime: "14:00", endTime: "16:00" }],
        syncToCalendar: true,
      },
    ];
    const sessions = [
      {
        id: "s1",
        courseId: "c1",
        date: "2026-12-14",
        startTime: "10:00",
        durationMinutes: 60,
        topic: "Dynamic Programming",
        notes: "",
        syncToCalendar: true,
      },
    ];
    const externalEvents = [
      {
        id: "g1",
        source: "google",
        title: "Dean's Holiday",
        date: "2026-12-14",
        allDay: true,
        colorHue: 210,
      },
    ];

    const { events, byDate } = buildUnifiedCalendarEvents({
      courses,
      exams: [],
      sessions,
      externalEvents,
      rangeStartIso: "2026-12-14",
      rangeEndIso: "2026-12-14",
    });

    assert.equal(events.length, 3);
    assert.equal(events[0].allDay, true);
    assert.equal(events[1].startTime, "10:00");
    assert.equal(events[2].startTime, "14:00");
    assert.equal(byDate.get("2026-12-14").length, 3);
  });

  it("excludes study sessions with syncToCalendar === false by default", () => {
    const res = buildSessionCalendarEvents(
      [
        {
          id: "s1",
          courseId: "c1",
          date: "2026-12-14",
          startTime: "10:00",
          durationMinutes: 45,
          topic: "Silent",
          notes: "",
          syncToCalendar: false,
        },
      ],
      []
    );
    assert.equal(res.length, 0);
  });

  it("includes all study sessions with sessionId, durationMinutes, and description when includeAllSessions is true", () => {
    const sessions = [
      {
        id: "s1",
        courseId: "c1",
        date: "2026-12-14",
        startTime: "10:00",
        durationMinutes: 90,
        topic: "Graph Traversal",
        notes: "BFS and DFS exercises",
        syncToCalendar: false,
      },
    ];
    const courses = [{ id: "c1", code: "CS 101", name: "Algorithms", colorHue: 200 }];

    const direct = buildSessionCalendarEvents(sessions, courses, "2026-12-01", "2026-12-31", {
      includeAllSessions: true,
    });
    assert.equal(direct.length, 1);
    assert.equal(direct[0].sessionId, "s1");
    assert.equal(direct[0].durationMinutes, 90);
    assert.equal(direct[0].description, "BFS and DFS exercises");

    const unified = buildUnifiedCalendarEvents({
      courses,
      exams: [],
      sessions,
      externalEvents: [],
      rangeStartIso: "2026-12-14",
      rangeEndIso: "2026-12-14",
      includeAllSessions: true,
    });
    assert.equal(unified.events.length, 1);
    assert.equal(unified.events[0].sessionId, "s1");
    assert.equal(unified.events[0].durationMinutes, 90);
  });

  it("deduplicates identical events from Moodle and Google Calendar and enriches missing metadata", () => {
    const externalEvents = [
      {
        id: "google-primary-g1",
        source: "google",
        title: "Analisi 1 — Homework 3",
        date: "2026-12-16",
        startTime: "14:00",
        endTime: "15:00",
        location: "Aula Magna",
        url: "https://calendar.google.com/event?eid=1",
        providerLabel: "Google",
      },
      {
        id: "moodle-ev-101",
        source: "moodle",
        title: "Analisi 1 - Homework 3",
        date: "2026-12-16",
        startTime: "14:00",
        providerLabel: "Moodle",
      },
    ];

    const { events } = buildUnifiedCalendarEvents({
      courses: [],
      exams: [],
      sessions: [],
      externalEvents,
      rangeStartIso: "2026-12-16",
      rangeEndIso: "2026-12-16",
    });

    assert.equal(events.length, 1);
    assert.equal(events[0].source, "moodle");
    assert.equal(events[0].location, "Aula Magna");
    assert.equal(events[0].endTime, "15:00");
    assert.equal(events[0].url, "https://calendar.google.com/event?eid=1");
  });

  it("deduplicates Moodle ICS and Google Calendar events sharing the same iCalUid even with slightly different titles", () => {
    const deduped = deduplicateCalendarEvents([
      {
        id: "google-cal-1",
        source: "google",
        iCalUid: "moodle-9876@elearning.uni.it",
        title: "Consegna Progetto Reti (Google copy)",
        date: "2026-12-18",
        startTime: "23:59",
      },
      {
        id: "moodle-9876@elearning.uni.it",
        source: "moodle",
        iCalUid: "MOODLE-9876@elearning.uni.it",
        title: "Consegna Progetto Reti",
        date: "2026-12-18",
        startTime: "23:59",
      },
    ]);

    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].source, "moodle");
  });

  it("deduplicates Moodle API event (numeric externalId) with Google Calendar copy via iCalUid prefix", () => {
    const deduped = deduplicateCalendarEvents([
      {
        id: "google-cal-2",
        source: "google",
        iCalUid: "12345@moodle.uni.it",
        title: "Esercitazione Fisica",
        date: "2026-12-17",
        startTime: "10:00",
        location: "Lab 2",
      },
      {
        id: "moodle-ev-12345",
        externalId: "12345",
        source: "moodle",
        title: "Esercitazione Fisica",
        date: "2026-12-17",
        startTime: "10:00",
      },
    ]);

    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].source, "moodle");
    assert.equal(deduped[0].location, "Lab 2");
  });

  it("deduplicates UniSphere native class with matching Google/Moodle lecture event and picks native class", () => {
    const courses = [
      {
        id: "c1",
        code: "MATH-03/A",
        name: "Analisi 1",
        instructor: "Rossi",
        credits: 9,
        year: 1,
        semester: 1,
        status: "active",
        weeklyTargetHours: 6,
        url: "",
        colorHue: 258,
        schedule: "Mon 16:00–18:00",
        scheduleSlots: [{ day: "mon", startTime: "16:00", endTime: "18:00" }],
        syncToCalendar: true,
      },
    ];
    const externalEvents = [
      {
        id: "google-lec-1",
        source: "google",
        title: "[LECTURE] Analisi 1",
        date: "2026-12-14",
        startTime: "16:00",
        endTime: "18:00",
        location: "Aula 3",
      },
      {
        id: "moodle-lec-1",
        source: "moodle",
        title: "[LECTURE] Analisi 1",
        date: "2026-12-14",
        startTime: "16:00",
      },
    ];

    const { events } = buildUnifiedCalendarEvents({
      courses,
      exams: [],
      sessions: [],
      externalEvents,
      rangeStartIso: "2026-12-14",
      rangeEndIso: "2026-12-14",
    });

    assert.equal(events.length, 1);
    assert.equal(events[0].source, "class");
    assert.equal(events[0].courseId, "c1");
  });

  it("deduplicates matching all-day events across Moodle and Google", () => {
    const deduped = deduplicateCalendarEvents([
      {
        id: "google-allday",
        source: "google",
        title: "Christmas Break",
        date: "2026-12-24",
        allDay: true,
      },
      {
        id: "moodle-allday",
        source: "moodle",
        title: "Christmas Break",
        date: "2026-12-24",
        allDay: true,
      },
    ]);

    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].source, "moodle");
  });

  it("keeps distinct events at the same time or same course at different times", () => {
    const deduped = deduplicateCalendarEvents([
      {
        id: "g-gym",
        source: "google",
        title: "Gym",
        date: "2026-12-16",
        startTime: "16:00",
      },
      {
        id: "m-analisi-16",
        source: "moodle",
        title: "Analisi 1",
        date: "2026-12-16",
        startTime: "16:00",
      },
      {
        id: "m-analisi-09",
        source: "moodle",
        title: "Analisi 1",
        date: "2026-12-16",
        startTime: "09:00",
      },
    ]);

    assert.equal(deduped.length, 3);
  });

  it("keeps two distinct native study sessions at the same time", () => {
    const deduped = deduplicateCalendarEvents([
      {
        id: "session-s1",
        sessionId: "s1",
        source: "session",
        title: "CS 101: Topic",
        date: "2026-12-16",
        startTime: "14:00",
      },
      {
        id: "session-s2",
        sessionId: "s2",
        source: "session",
        title: "CS 101: Topic",
        date: "2026-12-16",
        startTime: "14:00",
      },
    ]);

    assert.equal(deduped.length, 2);
  });

  it("falls back to showing the Google event when Moodle source chip is toggled off", () => {
    const externalEvents = [
      {
        id: "google-1",
        source: "google",
        title: "Analisi 1 Lab",
        date: "2026-12-16",
        startTime: "14:00",
      },
      {
        id: "moodle-1",
        source: "moodle",
        title: "Analisi 1 Lab",
        date: "2026-12-16",
        startTime: "14:00",
      },
    ];

    const { events } = buildUnifiedCalendarEvents({
      courses: [],
      exams: [],
      sessions: [],
      externalEvents,
      rangeStartIso: "2026-12-16",
      rangeEndIso: "2026-12-16",
      enabledSources: new Set(["google"]),
    });

    assert.equal(events.length, 1);
    assert.equal(events[0].source, "google");
  });
});
