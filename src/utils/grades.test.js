import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  getExamResult,
  getItemExamGrade,
  isExamType,
  calculateMediaGrades,
  getAssignmentDisplayGrade,
  isValidGradeInput,
  clampExamGradeValue,
} from './grades.js';

describe('Grade calculation utilities', () => {
  it('correctly calculates split exam grade (esonero 1 + esonero 2)', () => {
    assert.strictEqual(
      getExamResult([
        { label: 'Esonero 1', grade: 28 },
        { label: 'Esonero 2', grade: 30 },
      ]),
      29
    );

    assert.strictEqual(
      getExamResult([
        { label: 'Esonero 1', grade: 27 },
        { label: 'Esonero 2', grade: 28 },
      ]),
      27.5
    );

    assert.strictEqual(
      getExamResult([
        { label: 'Esonero 1', grade: 29.6 },
        { label: 'Esonero 2', grade: 29.5 },
      ]),
      29.55
    );

    assert.strictEqual(
      getExamResult([
        { label: 'Esonero 1', grade: 16 },
        { label: 'Esonero 2', grade: 28 },
      ]),
      null
    );

    assert.strictEqual(
      getExamResult([
        { label: 'Esonero 1', grade: 25 },
        { label: 'Esonero 2', grade: undefined },
      ]),
      null
    );

    assert.strictEqual(getExamResult(undefined), null);
  });

  it('identifies exam types correctly', () => {
    assert.strictEqual(isExamType('Exam'), true);
    assert.strictEqual(isExamType('Midterm'), true);
    assert.strictEqual(isExamType('Oral'), true);
    assert.strictEqual(isExamType('Final'), true);
    assert.strictEqual(isExamType('Assignment'), false);
    assert.strictEqual(isExamType('Project'), false);
    assert.strictEqual(isExamType('Lab Report'), false);
  });

  it('extracts item exam grade for both single and split exams', () => {
    const splitExam = {
      id: '1',
      title: 'Physics Exam',
      courseName: 'Physics 1',
      type: 'Exam',
      dueDate: '2026-06-15',
      status: 'completed',
      examParts: [
        { label: 'Esonero 1', grade: 26 },
        { label: 'Esonero 2', grade: 30 },
      ],
    };
    assert.strictEqual(getItemExamGrade(splitExam), 28);

    const singleExam = {
      id: '2',
      title: 'Math Exam',
      courseName: 'Calculus',
      type: 'Exam',
      dueDate: '2026-06-20',
      status: 'completed',
      grade: 30,
    };
    assert.strictEqual(getItemExamGrade(singleExam), 30);

    const failingExam = {
      id: '3',
      title: 'Chemistry Exam',
      courseName: 'Chemistry',
      type: 'Exam',
      dueDate: '2026-06-25',
      status: 'todo',
      grade: 15,
    };
    assert.strictEqual(getItemExamGrade(failingExam), null);

    const unrankedExam = {
      id: '4',
      title: 'Upcoming Exam',
      courseName: 'History',
      type: 'Exam',
      dueDate: '2026-07-01',
      status: 'todo',
    };
    assert.strictEqual(getItemExamGrade(unrankedExam), null);
  });

  it('calculates weighted average, arithmetic average, and laurea base', () => {
    const courses = [
      {
        id: 'c1',
        code: 'MAT01',
        title: 'Calculus 1',
        shortTitle: 'Calc 1',
        email: 'prof@uni.edu',
        cfu: 9,
        year: 1,
        semester: 1,
        status: 'completed',
        progress: 100,
        color: '#6366F1',
      },
      {
        id: 'c2',
        code: 'FIS01',
        title: 'Physics 1',
        shortTitle: 'Phys 1',
        email: 'prof@uni.edu',
        cfu: 6,
        year: 1,
        semester: 2,
        status: 'completed',
        progress: 100,
        color: '#10B981',
      },
    ];

    const assignments = [
      {
        id: 'a1',
        title: 'Calculus 1 Written & Oral',
        courseName: 'Calculus 1',
        type: 'Exam',
        dueDate: '2026-01-20',
        status: 'completed',
        grade: 28,
      },
      {
        id: 'a2',
        title: 'Physics 1 Partial Exams',
        courseName: 'Phys 1',
        type: 'Exam',
        dueDate: '2026-02-15',
        status: 'completed',
        examParts: [
          { label: 'Esonero 1', grade: 22 },
          { label: 'Esonero 2', grade: 26 },
        ],
      },
      {
        id: 'a3',
        title: 'Future Exam',
        courseName: 'Calculus 1',
        type: 'Exam',
        dueDate: '2026-07-15',
        status: 'todo',
      },
    ];

    const summary = calculateMediaGrades(assignments, courses);

    assert.strictEqual(summary.gradedExamsCount, 2);
    assert.strictEqual(summary.totalGradedCFU, 15);
    assert.strictEqual(summary.weightedAverage, 26.4);
    assert.strictEqual(summary.arithmeticAverage, 26);
    assert.strictEqual(summary.laureaBase, 96.8);
  });

  it('handles empty assignments gracefully', () => {
    const summary = calculateMediaGrades([], []);
    assert.strictEqual(summary.gradedExamsCount, 0);
    assert.strictEqual(summary.weightedAverage, null);
    assert.strictEqual(summary.arithmeticAverage, null);
    assert.strictEqual(summary.laureaBase, null);
    assert.strictEqual(summary.totalGradedCFU, 0);
    assert.deepStrictEqual(summary.exams, []);
  });

  it('supports German inverted scale (1.0–5.0, pass <= 4.0) with pass-only average and rejects 28', () => {
    assert.strictEqual(isValidGradeInput('1.4', 'DE'), true);
    assert.strictEqual(isValidGradeInput('1,8', 'DE'), true);
    assert.strictEqual(isValidGradeInput('28', 'DE'), false);
    assert.strictEqual(clampExamGradeValue('1.4', 'DE'), 1.4);

    const dispPass = getAssignmentDisplayGrade({ type: 'Exam', grade: 1.4 }, 'DE');
    assert.strictEqual(dispPass.isPass, true);
    assert.strictEqual(dispPass.isFail, false);
    assert.strictEqual(dispPass.text, '1.4');

    const dispFail = getAssignmentDisplayGrade({ type: 'Exam', grade: 5.0 }, 'DE');
    assert.strictEqual(dispFail.isPass, false);
    assert.strictEqual(dispFail.isFail, true);
    assert.strictEqual(dispFail.text, '5.0');

    const dispUngraded = getAssignmentDisplayGrade({ type: 'Exam' }, 'DE');
    assert.strictEqual(dispUngraded.text, '-');
    assert.strictEqual(dispUngraded.isPending, true);

    const summary = calculateMediaGrades(
      [
        { id: '1', courseName: 'Math', type: 'Exam', grade: 1.4 },
        { id: '2', courseName: 'Physics', type: 'Exam', grade: 2.0 },
        { id: '3', courseName: 'Failed', type: 'Exam', grade: 5.0 },
      ],
      [
        { title: 'Math', cfu: 6 },
        { title: 'Physics', cfu: 6 },
        { title: 'Failed', cfu: 6 },
      ],
      'DE'
    );
    assert.strictEqual(summary.gradedExamsCount, 2);
    assert.strictEqual(summary.weightedAverage, 1.7);
    assert.strictEqual(summary.laureaBase, null);
    assert.strictEqual(summary.secondarySummaryText, 'Gut');
  });

  it('supports US letter/GPA including failing F = 0.0 and split midterms without requiring individual pass', () => {
    assert.strictEqual(isValidGradeInput('A-', 'US'), true);
    assert.strictEqual(isValidGradeInput('f', 'US'), true);
    assert.strictEqual(isValidGradeInput('28', 'US'), false);
    assert.strictEqual(clampExamGradeValue('A-', 'US'), 3.7);

    const split = getAssignmentDisplayGrade(
      {
        type: 'Midterm',
        examParts: [
          { label: 'Esonero 1', grade: 0 }, // F on US
          { label: 'Esonero 2', grade: 4.0 }, // A on US
        ],
      },
      'US'
    );
    assert.strictEqual(split.parts[0].label, 'Midterm 1');
    assert.strictEqual(split.parts[0].status, 'fail');
    assert.strictEqual(split.parts[1].status, 'pass');
    assert.strictEqual(split.averageValue, 2.0);
    assert.strictEqual(split.isPass, true);

    const summary = calculateMediaGrades(
      [
        { id: '1', courseName: 'CS 101', type: 'Exam', grade: 4.0 },
        { id: '2', courseName: 'Math 101', type: 'Exam', grade: 0.0 },
      ],
      [
        { title: 'CS 101', cfu: 3 },
        { title: 'Math 101', cfu: 3 },
      ],
      'US'
    );
    assert.strictEqual(summary.gradedExamsCount, 2);
    assert.strictEqual(summary.weightedAverage, 2.0);
    assert.strictEqual(summary.secondarySummaryText, 'Good Standing');
  });

  it('computes UK honours, Australia per-course 7-pt GPA, and FR/ES/NL/CH/CUSTOM scales', () => {
    const auSummary = calculateMediaGrades(
      [
        { id: '1', courseName: 'A', type: 'Exam', grade: 81 },
        { id: '2', courseName: 'B', type: 'Exam', grade: 79 },
      ],
      [
        { title: 'A', cfu: 6 },
        { title: 'B', cfu: 6 },
      ],
      'AU'
    );
    assert.strictEqual(auSummary.weightedAverage, 80);
    assert.strictEqual(auSummary.primaryAverageText, '80.0%');
    assert.strictEqual(auSummary.secondarySummaryText, 'HD · 6.50 / 7.0 GPA');

    const gbSummary = calculateMediaGrades(
      [{ id: '1', courseName: 'Mod 1', type: 'Exam', grade: 68 }],
      [{ title: 'Mod 1', cfu: 20 }],
      'GB'
    );
    assert.strictEqual(gbSummary.secondarySummaryText, 'Upper Second (2:1)');

    const frSummary = calculateMediaGrades(
      [
        { id: '1', courseName: 'Alg', type: 'Exam', grade: 16 },
        { id: '2', courseName: 'Geo', type: 'Exam', grade: 8 },
      ],
      [],
      'FR'
    );
    assert.strictEqual(frSummary.gradedExamsCount, 2);
    assert.strictEqual(frSummary.weightedAverage, 12);
    assert.strictEqual(frSummary.secondarySummaryText, 'Assez Bien');

    const customSys = {
      country: 'CUSTOM',
      customGrading: {
        countryName: 'Poland',
        direction: 'desc',
        min: 1,
        max: 5,
        passing: 3,
        isPercentage: false,
        creditLabel: 'ECTS',
        midtermLabel: 'Kolokwium',
      },
    };
    const customDisp = getAssignmentDisplayGrade({ type: 'Exam', grade: 2.5 }, customSys);
    assert.strictEqual(customDisp.isPass, true);
    assert.strictEqual(customDisp.text, '2.5');
  });

  it('excludes out-of-scale legacy grades from averages and renders them neutrally without clamping', () => {
    const legacyItalianItem = { id: 'legacy-1', courseName: 'Analisi 1', type: 'Exam', grade: 28 };
    const disp = getAssignmentDisplayGrade(legacyItalianItem, 'DE');
    assert.strictEqual(disp.isOutOfScale, true);
    assert.strictEqual(disp.value, null);
    assert.strictEqual(disp.text, '28 (other scale)');
    assert.strictEqual(disp.parts[0].status, 'ungraded');
    assert.strictEqual(disp.isFail, false);
    assert.strictEqual(disp.isPass, false);

    assert.strictEqual(getItemExamGrade(legacyItalianItem, 'DE'), null);
    const summary = calculateMediaGrades(
      [
        legacyItalianItem,
        { id: 'de-1', courseName: 'Info 1', type: 'Exam', grade: 1.7 },
      ],
      [{ title: 'Info 1', cfu: 6 }],
      'DE'
    );
    assert.strictEqual(summary.gradedExamsCount, 1);
    assert.strictEqual(summary.weightedAverage, 1.7);
  });
});
