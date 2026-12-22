import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  authorizeGoogleCalendarWithDeps,
  clearCachedGoogleCalendarToken,
  getCachedGoogleCalendarToken,
  syncUniSphereToGoogleCalendar,
} from "../lib/googleCalendarService.ts";

function createFakeStorage() {
  const map = new Map();
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

function createFakeGoogleCalendarApi(initialEvents = []) {
  let nextId = 1;
  const events = new Map();
  for (const ev of initialEvents) {
    events.set(ev.id, structuredClone(ev));
  }
  const calls = { get: 0, post: 0, patch: 0, delete: 0 };

  async function fetchImpl(url, init = {}) {
    const method = (init.method || "GET").toUpperCase();
    const parsedUrl = new URL(url);

    if (method === "GET") {
      calls.get += 1;
      // Simulate async network latency so concurrent syncs would overlap without a mutex
      await new Promise((r) => setTimeout(r, 15));
      const all = Array.from(events.values());
      const pageToken = parsedUrl.searchParams.get("pageToken");
      // If > 2 events and test doesn't disable paging, paginate in chunks of 2 to test nextPageToken
      const startIdx = pageToken ? Number(pageToken) : 0;
      const pageSize = 2;
      const slice = all.slice(startIdx, startIdx + pageSize);
      const nextPageToken = startIdx + pageSize < all.length ? String(startIdx + pageSize) : undefined;
      return new Response(
        JSON.stringify({
          items: slice,
          ...(nextPageToken ? { nextPageToken } : {}),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (method === "POST") {
      calls.post += 1;
      await new Promise((r) => setTimeout(r, 10));
      const body = JSON.parse(init.body || "{}");
      const id = `gcal-ev-${nextId++}`;
      const record = { id, status: "confirmed", ...body };
      events.set(id, record);
      return new Response(JSON.stringify(record), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "PATCH") {
      calls.patch += 1;
      const id = decodeURIComponent(parsedUrl.pathname.split("/").pop() || "");
      const existing = events.get(id);
      if (!existing) {
        return new Response("Not found", { status: 404 });
      }
      const body = JSON.parse(init.body || "{}");
      const updated = { ...existing, ...body };
      events.set(id, updated);
      return new Response(JSON.stringify(updated), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "DELETE") {
      calls.delete += 1;
      const id = decodeURIComponent(parsedUrl.pathname.split("/").pop() || "");
      if (!events.has(id)) {
        return new Response("Not found", { status: 404 });
      }
      events.delete(id);
      return new Response(null, { status: 204 });
    }

    return new Response("Method not allowed", { status: 405 });
  }

  return { fetchImpl, events, calls };
}

const SAMPLE_COURSES = [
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
    termStartDate: "2026-10-05",
    termEndDate: "2027-01-30",
  },
];

const SAMPLE_EXAMS = [
  {
    id: "ex1",
    courseId: "c1",
    title: "Analisi 1 (Esonero 1)",
    date: "2026-12-23",
    time: "09:00",
    room: "Aula A",
    weightPercent: 50,
    prepStatus: "reviewing",
    completed: false,
    syncToCalendar: true,
  },
];

const SAMPLE_PREFS = {
  calendarSyncClasses: true,
  calendarSyncExams: true,
  calendarSyncSessions: false,
};

describe("Google Calendar sync deduplication & token persistence", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    globalThis.window = {
      localStorage: createFakeStorage(),
      sessionStorage: createFakeStorage(),
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it("serializes concurrent syncUniSphereToGoogleCalendar calls and creates exactly 1 event per key", async () => {
    const api = createFakeGoogleCalendarApi();
    const baseParams = {
      accessToken: "token-1",
      calendarId: "cal-concurrent-test",
      courses: SAMPLE_COURSES,
      exams: SAMPLE_EXAMS,
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    };

    const results = await Promise.all([
      syncUniSphereToGoogleCalendar(baseParams),
      syncUniSphereToGoogleCalendar(baseParams),
      syncUniSphereToGoogleCalendar(baseParams),
      syncUniSphereToGoogleCalendar(baseParams),
    ]);

    assert.ok(results.every((r) => r.ok));
    assert.equal(api.events.size, 2);
    assert.equal(api.calls.post, 2);
  });

  it("heals existing duplicate tagged and untagged events in Google Calendar down to 1 copy", async () => {
    const existing = [
      {
        id: "dup-tagged-1",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        location: "Prof. Rossi",
        description: "Synced from UniSphere",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
      {
        id: "dup-tagged-2",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
      {
        id: "dup-tagged-3",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
      {
        id: "dup-tagged-4",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
      {
        id: "dup-untagged-1",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"],
      },
      {
        id: "dup-untagged-2",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"],
      },
    ];
    const api = createFakeGoogleCalendarApi(existing);

    const res = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-heal-test",
      courses: SAMPLE_COURSES,
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });

    assert.equal(res.ok, true);
    assert.equal(res.deleted, 5);
    assert.equal(api.events.size, 1);
    assert.ok(api.events.has("dup-tagged-1"));
    assert.equal(api.calls.post, 0);
  });

  it("paginates through nextPageToken before reconciling so page-2 events are not duplicated", async () => {
    const existing = [
      {
        id: "ev-page1-a",
        status: "confirmed",
        summary: "MATH-03/A: Analisi 1 (Esonero 1)",
        location: "Aula A",
        start: { dateTime: "2026-12-23T09:00:00+01:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-12-23T11:00:00+01:00", timeZone: "Europe/Rome" },
        extendedProperties: { private: { unisphereId: "exam:ex1" } },
      },
      {
        id: "ev-page1-b-stale",
        status: "confirmed",
        summary: "Old Exam",
        start: { dateTime: "2026-11-01T09:00:00+01:00" },
        end: { dateTime: "2026-11-01T11:00:00+01:00" },
        extendedProperties: { private: { unisphereId: "exam:old" } },
      },
      {
        id: "ev-page2-c",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        location: "Prof. Rossi",
        description: "Synced from UniSphere",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
    ];
    const api = createFakeGoogleCalendarApi(existing);

    const res = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-page-test",
      courses: SAMPLE_COURSES,
      exams: SAMPLE_EXAMS,
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });

    assert.equal(res.ok, true);
    assert.equal(api.calls.get, 2);
    assert.equal(api.calls.post, 0);
    assert.equal(res.deleted, 1);
    assert.equal(api.events.size, 2);
    assert.ok(api.events.has("ev-page2-c"));
  });

  it("skips redundant PATCHes on unchanged events including recurring classes without termStartDate", async () => {
    const coursesNoTermStart = [
      {
        ...SAMPLE_COURSES[0],
        termStartDate: undefined,
        termEndDate: undefined,
      },
    ];
    const existing = [
      {
        id: "class-unchanged",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        location: "Prof. Rossi",
        description: "Synced from UniSphere",
        start: { dateTime: "2026-09-07T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-09-07T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
      {
        id: "exam-unchanged",
        status: "confirmed",
        summary: "MATH-03/A: Analisi 1 (Esonero 1)",
        location: "Aula A",
        start: { dateTime: "2026-12-23T09:00:00+01:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-12-23T11:00:00+01:00", timeZone: "Europe/Rome" },
        extendedProperties: { private: { unisphereId: "exam:ex1" } },
      },
    ];
    const api = createFakeGoogleCalendarApi(existing);

    const res = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-noop-test",
      courses: coursesNoTermStart,
      exams: SAMPLE_EXAMS,
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });

    assert.equal(res.ok, true);
    assert.equal(api.calls.patch, 0);
    assert.equal(api.calls.post, 0);
    assert.equal(api.calls.delete, 0);
    assert.equal(res.upserted, 0);
  });

  it("deletes ALL copies when a synced course or exam is removed or disabled", async () => {
    const existing = [
      {
        id: "orphan-1",
        status: "confirmed",
        summary: "Old Course",
        start: { dateTime: "2026-10-05T16:00:00+02:00" },
        end: { dateTime: "2026-10-05T18:00:00+02:00" },
        extendedProperties: { private: { unisphereId: "class:removed:mon" } },
      },
      {
        id: "orphan-2",
        status: "confirmed",
        summary: "Old Course",
        start: { dateTime: "2026-10-05T16:00:00+02:00" },
        end: { dateTime: "2026-10-05T18:00:00+02:00" },
        extendedProperties: { private: { unisphereId: "class:removed:mon" } },
      },
    ];
    const api = createFakeGoogleCalendarApi(existing);

    const res = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-delete-all-test",
      courses: [],
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });

    assert.equal(res.ok, true);
    assert.equal(res.deleted, 2);
    assert.equal(api.events.size, 0);
  });

  it("persists Google Calendar OAuth token in localStorage across browser sessions and clears both storages", async () => {
    const fakeAuth = { name: "__unisphere_gcal_oauth__" };
    const res = await authorizeGoogleCalendarWithDeps({
      getCalendarAuth: () => fakeAuth,
      createProvider: () => ({
        addScope() {},
        setCustomParameters() {},
      }),
      signInWithPopup: async () => ({
        user: { email: "student@gmail.com" },
      }),
      signOut: async () => {},
      credentialFromResult: () => ({ accessToken: "ya29.persisted" }),
      credentialFromError: () => null,
      getEmailFromResult: (r) => r.user?.email,
    });

    assert.equal(res.ok, true);
    assert.ok(window.localStorage.getItem("unisphere_gcal_token_v1"));

    // Simulate closing and reopening the browser (sessionStorage is wiped, localStorage remains)
    window.sessionStorage.map.clear();
    const restored = getCachedGoogleCalendarToken();
    assert.equal(restored?.accessToken, "ya29.persisted");
    assert.equal(restored?.email, "student@gmail.com");

    clearCachedGoogleCalendarToken();
    assert.equal(getCachedGoogleCalendarToken(), null);
    assert.equal(window.localStorage.getItem("unisphere_gcal_token_v1"), null);
    assert.equal(window.sessionStorage.getItem("unisphere_gcal_token_v1"), null);
  });

  it("patches UNTIL when adding, updating, or clearing termEndDate while preserving original start date", async () => {
    const existing = [
      {
        id: "gcal-class-1",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        location: "Prof. Rossi",
        description: "Synced from UniSphere",
        start: { dateTime: "2026-09-21T16:00:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-09-21T18:00:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
    ];
    const api = createFakeGoogleCalendarApi(existing);

    const baseCourse = {
      ...SAMPLE_COURSES[0],
      termStartDate: undefined,
      termEndDate: "2027-01-30",
    };

    const addEndRes = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-until-test",
      courses: [baseCourse],
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });
    assert.equal(addEndRes.ok, true);
    assert.equal(addEndRes.upserted, 1);
    assert.equal(api.calls.patch, 1);
    assert.equal(
      api.events.get("gcal-class-1").recurrence[0],
      "RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270130T235959Z"
    );
    assert.equal(
      api.events.get("gcal-class-1").start.dateTime,
      "2026-09-21T16:00:00"
    );

    const updateEndRes = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-until-test",
      courses: [{ ...baseCourse, termEndDate: "2027-02-15" }],
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });
    assert.equal(updateEndRes.ok, true);
    assert.equal(updateEndRes.upserted, 1);
    assert.equal(api.calls.patch, 2);
    assert.equal(
      api.events.get("gcal-class-1").recurrence[0],
      "RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270215T235959Z"
    );

    const clearEndRes = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-until-test",
      courses: [{ ...baseCourse, termEndDate: undefined }],
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });
    assert.equal(clearEndRes.ok, true);
    assert.equal(clearEndRes.upserted, 1);
    assert.equal(api.calls.patch, 3);
    assert.equal(
      api.events.get("gcal-class-1").recurrence[0],
      "RRULE:FREQ=WEEKLY;BYDAY=MO"
    );
  });

  it("ignores Google-reordered RRULE tokens without redundant PATCHes", async () => {
    const existing = [
      {
        id: "gcal-reordered",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        location: "Prof. Rossi",
        description: "Synced from UniSphere",
        start: { dateTime: "2026-10-05T16:00:00+02:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00+02:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;UNTIL=20270130T235959Z;BYDAY=MO"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
    ];
    const api = createFakeGoogleCalendarApi(existing);

    const res = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-rrule-order",
      courses: SAMPLE_COURSES,
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: api.fetchImpl,
    });
    assert.equal(res.ok, true);
    assert.equal(api.calls.patch, 0);
    assert.equal(api.calls.post, 0);
    assert.equal(api.calls.delete, 0);
  });

  it("skips creating and deletes recurring lecture events whose start date is after termEndDate", async () => {
    const apiEmpty = createFakeGoogleCalendarApi();
    const endedBeforeStart = {
      ...SAMPLE_COURSES[0],
      termStartDate: "2027-02-01",
      termEndDate: "2027-01-15",
    };

    const insertRes = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-ended-skip",
      courses: [endedBeforeStart],
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: apiEmpty.fetchImpl,
    });
    assert.equal(insertRes.ok, true);
    assert.equal(apiEmpty.events.size, 0);
    assert.equal(apiEmpty.calls.post, 0);

    const apiExisting = createFakeGoogleCalendarApi([
      {
        id: "gcal-future-ended",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        start: { dateTime: "2027-02-01T16:00:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2027-02-01T18:00:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
    ]);
    const deleteRes = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-ended-del",
      courses: [endedBeforeStart],
      exams: [],
      sessions: [],
      preferences: SAMPLE_PREFS,
      fetchImpl: apiExisting.fetchImpl,
    });
    assert.equal(deleteRes.ok, true);
    assert.equal(deleteRes.deleted, 1);
    assert.equal(apiExisting.events.size, 0);
  });

  it("deletes ONLY lecture events when a course is completed and unsynced while keeping exams and study sessions", async () => {
    const existing = [
      {
        id: "gcal-lecture",
        status: "confirmed",
        summary: "MATH-03/A · Analisi 1",
        start: { dateTime: "2026-10-05T16:00:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-10-05T18:00:00", timeZone: "Europe/Rome" },
        recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
        extendedProperties: { private: { unisphereId: "class:c1:mon" } },
      },
      {
        id: "gcal-exam",
        status: "confirmed",
        summary: "MATH-03/A: Analisi 1 (Esonero 1)",
        location: "Aula A",
        start: { dateTime: "2026-12-23T09:00:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-12-23T11:00:00", timeZone: "Europe/Rome" },
        extendedProperties: { private: { unisphereId: "exam:ex1" } },
      },
      {
        id: "gcal-session",
        status: "confirmed",
        summary: "MATH-03/A: Derivatives",
        start: { dateTime: "2026-12-10T14:00:00", timeZone: "Europe/Rome" },
        end: { dateTime: "2026-12-10T15:00:00", timeZone: "Europe/Rome" },
        extendedProperties: { private: { unisphereId: "session:s1" } },
      },
    ];
    const api = createFakeGoogleCalendarApi(existing);

    const res = await syncUniSphereToGoogleCalendar({
      accessToken: "token-1",
      calendarId: "cal-lecture-only-del",
      courses: [{ ...SAMPLE_COURSES[0], status: "completed", syncToCalendar: false }],
      exams: SAMPLE_EXAMS,
      sessions: [
        {
          id: "s1",
          courseId: "c1",
          date: "2026-12-10",
          startTime: "14:00",
          durationMinutes: 60,
          topic: "Derivatives",
          notes: "",
          syncToCalendar: true,
        },
      ],
      preferences: { ...SAMPLE_PREFS, calendarSyncSessions: true },
      fetchImpl: api.fetchImpl,
    });

    assert.equal(res.ok, true);
    assert.equal(res.deleted, 1);
    assert.equal(api.events.has("gcal-lecture"), false);
    assert.equal(api.events.has("gcal-exam"), true);
    assert.equal(api.events.has("gcal-session"), true);
  });
});
