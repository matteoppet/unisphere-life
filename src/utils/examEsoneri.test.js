import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isItalianGradingSystem,
  isSplitEsoneroExam,
  computeEsoneroMedia,
  resolveNextExamSchedule,
  toggleSplitExamCompletion,
  toggleSplitExamPartCompletion,
  computeWorkspaceMediaSummary,
  computeItalianExamCfuImpact,
  isExamPassed,
  resolvePassedExamCoursePrompt,
} from './examEsoneri.js';
import { sanitizeAssignmentItem } from '../lib/authService.js';
import { parseGradeInput } from './gradingSystems.js';

describe('Italian Esonero 1 & Esonero 2 split exams', () => {
  it('gates split esoneri strictly to the Italian grading system', () => {
    assert.equal(isItalianGradingSystem('IT'), true);
    assert.equal(isItalianGradingSystem({ country: 'it' }), true);
    assert.equal(isItalianGradingSystem('US'), false);
    assert.equal(isItalianGradingSystem('GB'), false);
    assert.equal(isItalianGradingSystem('DE'), false);
    assert.equal(isItalianGradingSystem('FR'), false);
    assert.equal(
      isItalianGradingSystem({
        country: 'CUSTOM',
        customGrading: { min: 0, max: 30, passing: 18 },
      }),
      false
    );
  });

  it('computes automatic Media between Esonero 1 and Esonero 2 and enforces >= 18 on both parts', () => {
    const passEven = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 28 },
      { label: 'Esonero 2', grade: 30 },
    ]);
    assert.equal(passEven.status, 'pass');
    assert.equal(passEven.rawAverage, 29);
    assert.equal(passEven.finalGrade, 29);
    assert.equal(passEven.failReason, null);
    assert.equal(passEven.mediaText, '29/30');

    const passDecimal = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 27 },
      { label: 'Esonero 2', grade: 28 },
    ]);
    assert.equal(passDecimal.status, 'pass');
    assert.equal(passDecimal.rawAverage, 27.5);
    assert.equal(passDecimal.finalGrade, 27.5);
    assert.equal(passDecimal.mediaText, '27.5/30');

    const passBoundary = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 18 },
      { label: 'Esonero 2', grade: 18 },
    ]);
    assert.equal(passBoundary.status, 'pass');
    assert.equal(passBoundary.finalGrade, 18);

    const failPart1 = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 16 },
      { label: 'Esonero 2', grade: 30 },
    ]);
    assert.equal(failPart1.status, 'fail');
    assert.equal(failPart1.rawAverage, 23);
    assert.equal(failPart1.finalGrade, null);
    assert.match(failPart1.failReason, /Esonero 1/);

    const failPart2 = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 26 },
      { label: 'Esonero 2', grade: 17 },
    ]);
    assert.equal(failPart2.status, 'fail');
    assert.equal(failPart2.finalGrade, null);
    assert.match(failPart2.failReason, /Esonero 2/);

    const failBoth = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 14 },
      { label: 'Esonero 2', grade: 15 },
    ]);
    assert.equal(failBoth.status, 'fail');
    assert.equal(failBoth.finalGrade, null);
    assert.match(failBoth.failReason, /Both esoneri/);

    const pending = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 27 },
      { label: 'Esonero 2', grade: null },
    ]);
    assert.equal(pending.status, 'pending');
    assert.equal(pending.rawAverage, null);
    assert.equal(pending.finalGrade, null);
    assert.equal(pending.mediaText, '-');
  });

  it('resolves the active schedule from separate Esonero 1 and Esonero 2 dates, times, and rooms', () => {
    const bothUpcoming = {
      id: 'ex-1',
      date: '2026-11-10',
      time: '09:00',
      room: 'Aula 1',
      completed: false,
      examParts: [
        {
          label: 'Esonero 1',
          date: '2026-11-10',
          time: '09:30',
          room: 'Aula A',
          grade: null,
          completed: false,
        },
        {
          label: 'Esonero 2',
          date: '2027-01-15',
          time: '14:00',
          room: 'Aula B',
          grade: null,
          completed: false,
        },
      ],
    };

    assert.equal(isSplitEsoneroExam(bothUpcoming), true);
    assert.deepEqual(resolveNextExamSchedule(bothUpcoming), {
      date: '2026-11-10',
      time: '09:30',
      room: 'Aula A',
      activePartLabel: 'Esonero 1',
    });

    const afterFirst = toggleSplitExamPartCompletion(bothUpcoming, 0);
    assert.equal(afterFirst.completed, false);
    assert.equal(afterFirst.examParts[0].completed, true);
    assert.equal(afterFirst.examParts[1].completed, false);
    assert.deepEqual(resolveNextExamSchedule(afterFirst), {
      date: '2027-01-15',
      time: '14:00',
      room: 'Aula B',
      activePartLabel: 'Esonero 2',
    });

    const afterBoth = toggleSplitExamPartCompletion(afterFirst, 1);
    assert.equal(afterBoth.completed, true);
    assert.deepEqual(resolveNextExamSchedule(afterBoth), {
      date: '2027-01-15',
      time: '14:00',
      room: 'Aula B',
      activePartLabel: 'Esonero 2',
    });

    const secondTba = {
      ...bothUpcoming,
      examParts: [
        { ...bothUpcoming.examParts[0], completed: true },
        { ...bothUpcoming.examParts[1], date: '', room: 'TBA', completed: false },
      ],
    };
    assert.deepEqual(resolveNextExamSchedule(secondTba), {
      date: '',
      time: '14:00',
      room: 'TBA',
      activePartLabel: 'Esonero 2',
    });

    const toggledFromUndated = toggleSplitExamPartCompletion(
      {
        ...bothUpcoming,
        examParts: [
          { ...bothUpcoming.examParts[0], completed: false },
          { ...bothUpcoming.examParts[1], date: '', room: 'TBA', completed: false },
        ],
      },
      0
    );
    assert.equal(toggledFromUndated.completed, false);
    assert.equal(toggledFromUndated.date, '2026-11-10');
    assert.deepEqual(resolveNextExamSchedule(toggledFromUndated), {
      date: '',
      time: '14:00',
      room: 'TBA',
      activePartLabel: 'Esonero 2',
    });

    const toggledAll = toggleSplitExamCompletion(bothUpcoming);
    assert.equal(toggledAll.completed, true);
    assert.equal(toggledAll.examParts[0].completed, true);
    assert.equal(toggledAll.examParts[1].completed, true);
  });

  it('computes workspace weighted Media and /110 graduation base across single and split exams', () => {
    const courses = [
      { id: 'c1', code: 'MAT1', name: 'Analisi 1', credits: 12 },
      { id: 'c2', code: 'INF1', name: 'Programmazione', credits: 6 },
      { id: 'c3', code: 'FIS1', name: 'Fisica 1', credits: 9 },
    ];

    const exams = [
      {
        id: 'e1',
        courseId: 'c1',
        title: 'Analisi 1',
        date: '2026-11-10',
        time: '09:00',
        room: 'Aula 1',
        weightPercent: 100,
        prepStatus: 'ready',
        completed: true,
        examParts: [
          { label: 'Esonero 1', date: '2026-11-10', time: '09:00', room: 'Aula A', grade: 26, completed: true },
          { label: 'Esonero 2', date: '2027-01-20', time: '11:00', room: 'Aula B', grade: 30, completed: true },
        ],
      },
      {
        id: 'e2',
        courseId: 'c2',
        title: 'Programmazione',
        date: '2027-01-25',
        time: '10:00',
        room: 'Lab 2',
        weightPercent: 100,
        prepStatus: 'ready',
        completed: true,
        grade: 25,
      },
      {
        id: 'e3',
        courseId: 'c3',
        title: 'Fisica 1 (failed esonero)',
        date: '2026-11-20',
        time: '15:00',
        room: 'Aula 3',
        weightPercent: 100,
        prepStatus: 'reviewing',
        completed: true,
        examParts: [
          { label: 'Esonero 1', date: '2026-11-20', time: '15:00', room: 'Aula 3', grade: 16, completed: true },
          { label: 'Esonero 2', date: '2027-01-28', time: '15:00', room: 'Aula 4', grade: 28, completed: true },
        ],
      },
    ];

    const summary = computeWorkspaceMediaSummary(exams, courses, 'IT');
    // Analisi 1: Media = 28 (12 CFU), Programmazione: 25 (6 CFU), Fisica 1 excluded (part < 18)
    // Weighted = (28 * 12 + 25 * 6) / 18 = 486 / 18 = 27
    // Arithmetic = (28 + 25) / 2 = 26.5
    // Laurea base = (27 * 110) / 30 = 99
    assert.equal(summary.gradedExamsCount, 2);
    assert.equal(summary.totalGradedCFU, 18);
    assert.equal(summary.weightedAverage, 27);
    assert.equal(summary.arithmeticAverage, 26.5);
    assert.equal(summary.laureaBase, 99);
    assert.equal(summary.primaryAverageText, '27 / 30');
    assert.equal(summary.secondarySummaryText, '99 / 110');
  });

  it('preserves per-part date, time, room, completed, and grade in sanitizeAssignmentItem without altering legacy shape', () => {
    const withSchedule = sanitizeAssignmentItem(
      {
        id: 'asg-es-1',
        courseName: 'Analisi 1',
        type: 'Midterm',
        dueDate: '2026-11-10',
        status: 'in-progress',
        examParts: [
          {
            label: 'Esonero 1',
            date: '2026-11-10',
            time: '09:30',
            room: 'Aula Magna',
            grade: 27.5,
            completed: true,
          },
          {
            label: 'Esonero 2',
            date: '2027-01-18',
            time: '14:15',
            room: 'Aula 4',
            grade: null,
            completed: false,
          },
        ],
      },
      { gradingSystem: 'IT' }
    );

    assert.ok(withSchedule);
    assert.equal(withSchedule.examParts.length, 2);
    assert.deepEqual(withSchedule.examParts[0], {
      label: 'Esonero 1',
      grade: 27.5,
      date: '2026-11-10',
      time: '09:30',
      room: 'Aula Magna',
      completed: true,
    });
    assert.deepEqual(withSchedule.examParts[1], {
      label: 'Esonero 2',
      date: '2027-01-18',
      time: '14:15',
      room: 'Aula 4',
      completed: false,
    });

    const legacy = sanitizeAssignmentItem({
      id: 'asg-legacy',
      courseName: 'Fisica 1',
      type: 'Midterm',
      dueDate: '2026-11-20',
      status: 'todo',
      examParts: [
        { label: 'Esonero 1', grade: 24 },
        { label: 'Esonero 2', grade: 28 },
      ],
    });
    assert.deepEqual(legacy.examParts, [
      { label: 'Esonero 1', grade: 24 },
      { label: 'Esonero 2', grade: 28 },
    ]);
  });

  it('supports decimal grades (dot and comma) across input parsing, Media, summary, and sanitization', () => {
    assert.equal(parseGradeInput('27.5', 'IT').value, 27.5);
    assert.equal(parseGradeInput('27,5', 'IT').value, 27.5);
    assert.equal(parseGradeInput('29.65', 'IT').value, 29.65);
    assert.equal(parseGradeInput('17,75', 'IT').value, 17.75);
    assert.equal(parseGradeInput('30.0', 'IT').value, 30);

    const passDec = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 27.5 },
      { label: 'Esonero 2', grade: 28.25 },
    ]);
    assert.equal(passDec.status, 'pass');
    assert.equal(passDec.rawAverage, 27.88);
    assert.equal(passDec.finalGrade, 27.88);
    assert.equal(passDec.mediaText, '27.88/30');

    const failDec = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 17.5 },
      { label: 'Esonero 2', grade: 29.5 },
    ]);
    assert.equal(failDec.status, 'fail');
    assert.equal(failDec.finalGrade, null);

    const passLowDec = computeEsoneroMedia([
      { label: 'Esonero 1', grade: 18.25 },
      { label: 'Esonero 2', grade: 18.75 },
    ]);
    assert.equal(passLowDec.status, 'pass');
    assert.equal(passLowDec.finalGrade, 18.5);

    const courses = [
      { id: 'c1', code: 'MAT1', name: 'Analisi 1', credits: 10 },
      { id: 'c2', code: 'INF1', name: 'Algoritmi', credits: 10 },
    ];
    const summary = computeWorkspaceMediaSummary(
      [
        {
          id: 'e1',
          courseId: 'c1',
          title: 'Analisi 1',
          date: '2026-11-10',
          time: '09:00',
          room: 'Aula A',
          weightPercent: 100,
          prepStatus: 'ready',
          completed: true,
          examParts: [
            { label: 'Esonero 1', date: '2026-11-10', time: '09:00', room: 'Aula A', grade: 27.5, completed: true },
            { label: 'Esonero 2', date: '2027-01-20', time: '09:00', room: 'Aula B', grade: 28.25, completed: true },
          ],
        },
        {
          id: 'e2',
          courseId: 'c2',
          title: 'Algoritmi',
          date: '2027-01-25',
          time: '10:00',
          room: 'Lab 1',
          weightPercent: 100,
          prepStatus: 'ready',
          completed: true,
          grade: 29.5,
        },
      ],
      courses,
      'IT'
    );
    assert.equal(summary.gradedExamsCount, 2);
    assert.equal(summary.weightedAverage, 28.69);

    const sanitizedSingle = sanitizeAssignmentItem(
      {
        id: 'asg-dec-single',
        courseName: 'Algoritmi',
        type: 'Exam',
        dueDate: '2027-01-25',
        status: 'completed',
        grade: '28,75',
      },
      { gradingSystem: 'IT' }
    );
    assert.equal(sanitizedSingle.grade, 28.75);

    const sanitizedSplit = sanitizeAssignmentItem(
      {
        id: 'asg-dec-split',
        courseName: 'Analisi 1',
        type: 'Midterm',
        dueDate: '2026-11-10',
        status: 'completed',
        examParts: [
          { label: 'Esonero 1', date: '2026-11-10', time: '09:00', room: 'Aula A', grade: '27,5', completed: true },
          { label: 'Esonero 2', date: '2027-01-20', time: '09:00', room: 'Aula B', grade: '28.25', completed: true },
        ],
      },
      { gradingSystem: 'IT' }
    );
    assert.equal(sanitizedSplit.examParts[0].grade, 27.5);
    assert.equal(sanitizedSplit.examParts[1].grade, 28.25);
  });

  it('computes Italian CFU weight and final grade (/30 Media and /110) impact accurately', () => {
    const courses = [
      { id: 'c1', code: 'MAT1', name: 'Analisi 1', credits: 12 },
      { id: 'c2', code: 'INF1', name: 'Informatica', credits: 6 },
      { id: 'c3', code: 'FIS1', name: 'Fisica 1', credits: 6 },
    ];
    const existingExams = [
      {
        id: 'e-existing',
        courseId: 'c3',
        title: 'Fisica 1',
        date: '2026-11-10',
        time: '09:00',
        room: 'Aula 1',
        weightPercent: 3,
        prepStatus: 'ready',
        completed: true,
        grade: 27,
      },
    ];

    // 18 in a 12 CFU class vs existing 27 in a 6 CFU class (180 CFU degree):
    // degreeWeightPercent = 12/180 * 100 = 6.67%
    // maxLaureaPoints = 12/180 * 110 = 7.33
    // pointsPerGradeOn110 = 12/180 * (110/30) = 0.24
    // earnedLaureaPoints = (18*12/180)*(110/30) = 4.4
    // lostFrom30On110 = (12*12/180)*(110/30) = 2.93
    // mediaWith = (27*6 + 18*12) / 18 = 378 / 18 = 21
    // mediaDelta = 21 - 27 = -6; laureaDelta = 77 - 99 = -22
    const impact12Cfu = computeItalianExamCfuImpact({
      cfu: 12,
      grade: 18,
      examId: 'e-new-12',
      otherExams: existingExams,
      courses,
      totalTargetCFU: 180,
    });
    assert.equal(impact12Cfu.degreeWeightPercent, 6.67);
    assert.equal(impact12Cfu.maxLaureaPoints, 7.33);
    assert.equal(impact12Cfu.pointsPerGradeOn110, 0.24);
    assert.equal(impact12Cfu.earnedLaureaPoints, 4.4);
    assert.equal(impact12Cfu.lostFrom30On110, 2.93);
    assert.equal(impact12Cfu.currentMediaSharePercent, 66.67);
    assert.equal(impact12Cfu.projectedWeightedAverage, 21);
    assert.equal(impact12Cfu.projectedLaureaBase, 77);
    assert.equal(impact12Cfu.mediaDelta, -6);
    assert.equal(impact12Cfu.laureaDelta, -22);

    // 25 in a 6 CFU class vs existing 27 in a 6 CFU class:
    // mediaWith = (27*6 + 25*6) / 12 = 26; mediaDelta = -1
    const impact6Cfu = computeItalianExamCfuImpact({
      cfu: 6,
      grade: 25,
      examId: 'e-new-6',
      otherExams: existingExams,
      courses,
      totalTargetCFU: 180,
    });
    assert.equal(impact6Cfu.degreeWeightPercent, 3.33);
    assert.equal(impact6Cfu.maxLaureaPoints, 3.67);
    assert.equal(impact6Cfu.pointsPerGradeOn110, 0.12);
    assert.equal(impact6Cfu.earnedLaureaPoints, 3.06);
    assert.equal(impact6Cfu.lostFrom30On110, 0.61);
    assert.equal(impact6Cfu.currentMediaSharePercent, 50);
    assert.equal(impact6Cfu.projectedWeightedAverage, 26);
    assert.equal(impact6Cfu.projectedLaureaBase, 95.33);
    assert.equal(impact6Cfu.mediaDelta, -1);
    assert.equal(impact6Cfu.laureaDelta, -3.67);

    // Editing an existing exam excludes itself from otherExams (no double counting)
    const editSelf = computeItalianExamCfuImpact({
      cfu: 6,
      grade: 27,
      examId: 'e-existing',
      otherExams: existingExams,
      courses,
      totalTargetCFU: 180,
    });
    assert.equal(editSelf.currentMediaSharePercent, 100);
    assert.equal(editSelf.projectedWeightedAverage, 27);
    assert.equal(editSelf.mediaDelta, null);
    assert.equal(editSelf.laureaDelta, null);

    // Ungraded or failing (< 18) returns static degree weight and null grade impacts
    const ungraded = computeItalianExamCfuImpact({
      cfu: 9,
      grade: null,
      otherExams: existingExams,
      courses,
      totalTargetCFU: 180,
    });
    assert.equal(ungraded.degreeWeightPercent, 5);
    assert.equal(ungraded.maxLaureaPoints, 5.5);
    assert.equal(ungraded.earnedLaureaPoints, null);
    assert.equal(ungraded.mediaDelta, null);

    const failing = computeItalianExamCfuImpact({
      cfu: 9,
      grade: 16,
      otherExams: existingExams,
      courses,
      totalTargetCFU: 180,
    });
    assert.equal(failing.degreeWeightPercent, 5);
    assert.equal(failing.earnedLaureaPoints, null);
  });

  it('detects exam pass states and prompts for active courses only on transition to passed', () => {
    const activeSyncedCourse = {
      id: 'c-sync',
      code: 'CS101',
      name: 'Algorithms',
      status: 'active',
      scheduleSlots: [{ day: 'mon', startTime: '09:00', endTime: '11:00' }],
      syncToCalendar: true,
    };
    const activeUnsyncedCourse = {
      id: 'c-nosync',
      code: 'CS102',
      name: 'Logic',
      status: 'active',
      scheduleSlots: [],
      syncToCalendar: false,
    };
    const completedCourse = {
      id: 'c-done',
      code: 'CS103',
      name: 'History',
      status: 'completed',
      scheduleSlots: [{ day: 'tue', startTime: '10:00', endTime: '12:00' }],
      syncToCalendar: true,
    };
    const courses = [activeSyncedCourse, activeUnsyncedCourse, completedCourse];

    // Single exam marked completed without grade -> passed
    assert.equal(isExamPassed({ completed: true, grade: null }, 'IT'), true);
    // Single exam with passing grade even if completed=false -> passed
    assert.equal(isExamPassed({ completed: false, grade: 24 }, 'IT'), true);
    // Single exam with failing grade even if completed=true -> NOT passed
    assert.equal(isExamPassed({ completed: true, grade: 17 }, 'IT'), false);

    // Split Esoneri: passing Media -> passed; failing Media -> NOT passed; both completed ungraded -> passed
    assert.equal(
      isExamPassed(
        {
          completed: false,
          examParts: [
            { label: 'Esonero 1', grade: 24, completed: true },
            { label: 'Esonero 2', grade: 26, completed: true },
          ],
        },
        'IT'
      ),
      true
    );
    assert.equal(
      isExamPassed(
        {
          completed: true,
          examParts: [
            { label: 'Esonero 1', grade: 16, completed: true },
            { label: 'Esonero 2', grade: 30, completed: true },
          ],
        },
        'IT'
      ),
      false
    );
    assert.equal(
      isExamPassed(
        {
          completed: true,
          examParts: [
            { label: 'Esonero 1', grade: null, completed: true },
            { label: 'Esonero 2', grade: null, completed: true },
          ],
        },
        'IT'
      ),
      true
    );

    // Transition from unpassed -> passed triggers prompt with hasSyncedLectures=true
    const promptSynced = resolvePassedExamCoursePrompt({
      prevExam: { id: 'e1', courseId: 'c-sync', title: 'Final', completed: false, grade: null },
      nextExam: { id: 'e1', courseId: 'c-sync', title: 'Final', completed: true, grade: 28 },
      courses,
      gradingSystem: 'IT',
    });
    assert.ok(promptSynced);
    assert.equal(promptSynced.course.id, 'c-sync');
    assert.equal(promptSynced.hasSyncedLectures, true);

    // Active course without synced lectures still prompts with hasSyncedLectures=false
    const promptUnsynced = resolvePassedExamCoursePrompt({
      prevExam: { id: 'e2', courseId: 'c-nosync', title: 'Midterm', completed: false, grade: null },
      nextExam: { id: 'e2', courseId: 'c-nosync', title: 'Midterm', completed: true, grade: null },
      courses,
      gradingSystem: 'IT',
    });
    assert.ok(promptUnsynced);
    assert.equal(promptUnsynced.hasSyncedLectures, false);

    // Editing an already-passed exam does NOT re-prompt
    assert.equal(
      resolvePassedExamCoursePrompt({
        prevExam: { id: 'e1', courseId: 'c-sync', title: 'Final', completed: true, grade: 28 },
        nextExam: { id: 'e1', courseId: 'c-sync', title: 'Final', completed: true, grade: 29 },
        courses,
        gradingSystem: 'IT',
      }),
      null
    );

    // General or already-completed course does NOT prompt
    assert.equal(
      resolvePassedExamCoursePrompt({
        prevExam: null,
        nextExam: { id: 'e3', courseId: 'general', title: 'Other', completed: true, grade: 25 },
        courses,
        gradingSystem: 'IT',
      }),
      null
    );
    assert.equal(
      resolvePassedExamCoursePrompt({
        prevExam: null,
        nextExam: { id: 'e4', courseId: 'c-done', title: 'History', completed: true, grade: 25 },
        courses,
        gradingSystem: 'IT',
      }),
      null
    );
  });
});
