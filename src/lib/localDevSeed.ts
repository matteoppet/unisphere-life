import { toISODate } from "@/lib/dateUtils";
import type {
  Course,
  Exam,
  SchoolLink,
  StudySession,
  UnifiedCalendarEvent,
} from "@/types/academic";

export interface LocalDevSeedData {
  courses: Course[];
  exams: Exam[];
  sessions: StudySession[];
  schoolLinks: SchoolLink[];
  externalCalendarEvents: UnifiedCalendarEvent[];
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function getMondayOfWeek(base: Date): Date {
  const day = base.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDays(base, diffToMonday);
}

/**
 * Generates realistic, current-week-anchored demo data exclusively for
 * localhost developer sessions (`local-dev-user`).
 */
export function buildLocalDevSeedData(now: Date = new Date()): LocalDevSeedData {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = getMondayOfWeek(today);

  const termStartDate = toISODate(addDays(today, -45));
  const termEndDate = toISODate(addDays(today, 75));

  const courses: Course[] = [
    {
      id: "seed-course-cs201",
      code: "CS 201",
      name: "Algorithms & Data Structures",
      instructor: "Prof. Elena Rossi",
      credits: 9,
      year: 2,
      semester: 1,
      status: "active",
      weeklyTargetHours: 6,
      url: "https://moodle.unisphere.local/course/view.php?id=201",
      colorHue: 205,
      schedule: "Mon / Wed / Fri 09:00–10:30 · Aula B2",
      scheduleSlots: [
        { day: "mon", startTime: "09:00", endTime: "10:30" },
        { day: "wed", startTime: "09:00", endTime: "10:30" },
        { day: "fri", startTime: "09:00", endTime: "10:30" },
      ],
      syncToCalendar: true,
      termStartDate,
      termEndDate,
    },
    {
      id: "seed-course-math204",
      code: "MATH 204",
      name: "Linear Algebra & Geometry",
      instructor: "Prof. Marco Conti",
      credits: 9,
      year: 2,
      semester: 1,
      status: "active",
      weeklyTargetHours: 5,
      url: "https://moodle.unisphere.local/course/view.php?id=204",
      colorHue: 265,
      schedule: "Tue / Thu 11:00–12:30 · Aula A1",
      scheduleSlots: [
        { day: "tue", startTime: "11:00", endTime: "12:30" },
        { day: "thu", startTime: "11:00", endTime: "12:30" },
      ],
      syncToCalendar: true,
      termStartDate,
      termEndDate,
    },
    {
      id: "seed-course-sys305",
      code: "SYS 305",
      name: "Operating Systems",
      instructor: "Prof. Davide Bianchi",
      credits: 6,
      year: 2,
      semester: 1,
      status: "active",
      weeklyTargetHours: 4,
      url: "https://moodle.unisphere.local/course/view.php?id=305",
      colorHue: 165,
      schedule: "Mon / Thu 14:30–16:00 · Lab Sistemi 2",
      scheduleSlots: [
        { day: "mon", startTime: "14:30", endTime: "16:00" },
        { day: "thu", startTime: "14:30", endTime: "16:00" },
      ],
      syncToCalendar: true,
      termStartDate,
      termEndDate,
    },
    {
      id: "seed-course-ai310",
      code: "AI 310",
      name: "Machine Learning Foundations",
      instructor: "Prof. Giulia Neri",
      credits: 6,
      year: 2,
      semester: 1,
      status: "active",
      weeklyTargetHours: 4,
      url: "https://moodle.unisphere.local/course/view.php?id=4012",
      colorHue: 38,
      schedule: "Schedule TBA",
      scheduleSlots: [],
      syncToCalendar: false,
      moodleCourseId: 4012,
      termStartDate,
      termEndDate,
    },
    {
      id: "seed-course-cs101",
      code: "CS 101",
      name: "Programming Fundamentals",
      instructor: "Prof. Luca Ferri",
      credits: 9,
      year: 1,
      semester: 1,
      status: "completed",
      weeklyTargetHours: 5,
      url: "https://moodle.unisphere.local/course/view.php?id=101",
      colorHue: 145,
      schedule: "Completed",
      scheduleSlots: [],
      syncToCalendar: false,
    },
  ];

  const exam1Date = toISODate(addDays(today, 4));
  const esonero1Date = toISODate(addDays(today, -24));
  const esonero2Date = toISODate(addDays(today, 11));
  const exam3Date = toISODate(addDays(today, 19));
  const completedExamDate = toISODate(addDays(today, -45));

  const exams: Exam[] = [
    {
      id: "seed-exam-cs201-midterm",
      courseId: "seed-course-cs201",
      title: "Midterm — Graph Traversal & DP",
      date: exam1Date,
      time: "09:30",
      room: "Aula Magna B",
      weightPercent: 50,
      prepStatus: "reviewing",
      completed: false,
      grade: null,
      syncToCalendar: true,
    },
    {
      id: "seed-exam-sys305-esonero",
      courseId: "seed-course-sys305",
      title: "Operating Systems (Esoneri)",
      date: esonero2Date,
      time: "14:00",
      room: "Lab Sistemi 2",
      weightPercent: 100,
      prepStatus: "reviewing",
      completed: false,
      grade: null,
      examParts: [
        {
          label: "Esonero 1 — Scheduling & Concurrency",
          date: esonero1Date,
          time: "14:00",
          room: "Lab Sistemi 2",
          completed: true,
          grade: 28,
        },
        {
          label: "Esonero 2 — Virtual Memory & File Systems",
          date: esonero2Date,
          time: "14:00",
          room: "Lab Sistemi 2",
          completed: false,
          grade: null,
        },
      ],
      syncToCalendar: true,
    },
    {
      id: "seed-exam-math204-written",
      courseId: "seed-course-math204",
      title: "Written Exam — Eigenvalues & Diagonalization",
      date: exam3Date,
      time: "10:00",
      room: "Edificio Matematica A1",
      weightPercent: 100,
      prepStatus: "not_started",
      completed: false,
      grade: null,
      syncToCalendar: true,
    },
    {
      id: "seed-exam-cs101-final",
      courseId: "seed-course-cs101",
      title: "Final Exam — C & Data Structures",
      date: completedExamDate,
      time: "09:00",
      room: "Aula 3",
      weightPercent: 100,
      prepStatus: "ready",
      completed: true,
      grade: 29,
      syncToCalendar: false,
    },
  ];

  // Anchor 7 study sessions so both the consecutive streak ending today and
  // current-week (Mon-Sun) bars show populated hours regardless of weekday.
  const todayISO = toISODate(today);
  const minus1ISO = toISODate(addDays(today, -1));
  const minus2ISO = toISODate(addDays(today, -2));
  const minus3ISO = toISODate(addDays(today, -3));
  const mondayISO = toISODate(monday);
  const wednesdayISO = toISODate(addDays(monday, 2));

  const sessions: StudySession[] = [
    {
      id: "seed-session-1",
      courseId: "seed-course-cs201",
      date: todayISO,
      startTime: "09:15",
      durationMinutes: 95,
      topic: "Dijkstra, Bellman-Ford & shortest-path proofs",
      notes: "Worked through 4 past midterm graph problems and edge relaxation invariants.",
      syncToCalendar: true,
    },
    {
      id: "seed-session-2",
      courseId: "seed-course-sys305",
      date: todayISO,
      startTime: "14:00",
      durationMinutes: 60,
      topic: "Page replacement algorithms & TLB miss cost",
      notes: "Compared LRU vs Clock approximation for Esonero 2.",
      syncToCalendar: true,
    },
    {
      id: "seed-session-3",
      courseId: "seed-course-math204",
      date: minus1ISO,
      startTime: "16:30",
      durationMinutes: 110,
      topic: "Spectral theorem & orthogonal diagonalization",
      notes: "Solved Problem Set 6 exercises 1–8.",
      syncToCalendar: true,
    },
    {
      id: "seed-session-4",
      courseId: "seed-course-ai310",
      date: minus2ISO,
      startTime: "10:30",
      durationMinutes: 75,
      topic: "Bias-variance decomposition & ridge regularization",
      notes: "Reviewed Moodle lecture slides and implemented cross-validation check.",
      syncToCalendar: true,
    },
    {
      id: "seed-session-5",
      courseId: "seed-course-cs201",
      date: minus3ISO,
      startTime: "15:00",
      durationMinutes: 120,
      topic: "Dynamic programming on trees & knapsack variants",
      notes: "Completed timed practice sheet (55 min mock).",
      syncToCalendar: true,
    },
    {
      id: "seed-session-6",
      courseId: "seed-course-math204",
      date: mondayISO === todayISO || mondayISO === minus1ISO || mondayISO === minus2ISO || mondayISO === minus3ISO
        ? toISODate(addDays(today, -4))
        : mondayISO,
      startTime: "11:00",
      durationMinutes: 50,
      topic: "Singular value decomposition overview",
      notes: "Summarized geometric intuition and matrix rank connections.",
      syncToCalendar: true,
    },
    {
      id: "seed-session-7",
      courseId: "seed-course-sys305",
      date: wednesdayISO === todayISO || wednesdayISO === minus1ISO || wednesdayISO === minus2ISO || wednesdayISO === minus3ISO
        ? toISODate(addDays(today, -5))
        : wednesdayISO,
      startTime: "17:15",
      durationMinutes: 45,
      topic: "POSIX inode structure & ext4 journaling",
      notes: "Annotated lecture notes from Lab Sistemi 2.",
      syncToCalendar: true,
    },
  ];

  const schoolLinks: SchoolLink[] = [
    {
      id: "seed-link-portal",
      label: "University Portal",
      url: "https://portal.unisphere.local",
      category: "Portal",
    },
    {
      id: "seed-link-moodle",
      label: "Moodle E-Learning",
      url: "https://moodle.unisphere.local",
      category: "Courses",
    },
    {
      id: "seed-link-library",
      label: "Library Catalog",
      url: "https://library.unisphere.local",
      category: "Library",
    },
  ];

  const externalCalendarEvents: UnifiedCalendarEvent[] = [
    {
      id: "seed-ext-google-1",
      source: "google",
      title: "Algorithms Office Hours — TA Review",
      date: toISODate(addDays(today, 1)),
      startTime: "15:00",
      endTime: "16:00",
      courseId: "seed-course-cs201",
      courseCode: "CS 201",
      colorHue: 205,
      location: "Room B4 / Google Meet",
      providerLabel: "Google Calendar",
      externalId: "gcal-seed-1",
    },
    {
      id: "seed-ext-google-2",
      source: "google",
      title: "Research Colloquium: Distributed Storage",
      date: toISODate(addDays(today, 3)),
      startTime: "17:00",
      endTime: "18:15",
      location: "Auditorium Nord",
      providerLabel: "Google Calendar",
      externalId: "gcal-seed-2",
    },
    {
      id: "seed-ext-apple-1",
      source: "apple",
      title: "Library Quiet Study Slot Reserved",
      date: toISODate(addDays(today, 2)),
      startTime: "13:30",
      endTime: "15:30",
      location: "Central Library · Desk 24",
      providerLabel: "Apple Calendar",
      externalId: "ical-seed-1",
    },
    {
      id: "seed-ext-moodle-1",
      source: "moodle",
      title: "AI 310 Lab 3 Submission Due",
      date: toISODate(addDays(today, 5)),
      startTime: "23:59",
      allDay: false,
      courseId: "seed-course-ai310",
      courseCode: "AI 310",
      colorHue: 38,
      description: "Upload notebook & evaluation report to Moodle.",
      providerLabel: "Moodle",
      externalId: "moodle-seed-4012",
    },
  ];

  return {
    courses,
    exams,
    sessions,
    schoolLinks,
    externalCalendarEvents,
  };
}
