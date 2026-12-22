import {
  resolveGradingSystem,
  isGradeInRange,
  isGradePassing,
  formatGradeValue,
  formatAveragePrimary,
  computeSecondarySummary,
} from './gradingSystems.js';
import { getExamResult, getItemExamGrade } from './grades.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(val) {
  return typeof val === 'string' && ISO_DATE_RE.test(val.trim());
}

export function isItalianGradingSystem(gradingSystemOrProfile) {
  return resolveGradingSystem(gradingSystemOrProfile).code === 'IT';
}

export function isSplitEsoneroExam(exam) {
  return Boolean(Array.isArray(exam?.examParts) && exam.examParts.length === 2);
}

function getPartGradeStatus(grade, sys) {
  if (typeof grade !== 'number' || !Number.isFinite(grade) || !isGradeInRange(grade, sys)) {
    return { numeric: null, status: 'ungraded' };
  }
  const rounded = Math.round(grade * 100) / 100;
  return {
    numeric: rounded,
    status: isGradePassing(rounded, sys) ? 'pass' : 'fail',
  };
}

export function computeEsoneroMedia(parts, gradingSystem = 'IT') {
  const sys = resolveGradingSystem(gradingSystem);
  const p1 = Array.isArray(parts) ? parts[0] : null;
  const p2 = Array.isArray(parts) ? parts[1] : null;

  const { numeric: part1Grade, status: part1Status } = getPartGradeStatus(p1?.grade, sys);
  const { numeric: part2Grade, status: part2Status } = getPartGradeStatus(p2?.grade, sys);

  if (part1Grade === null || part2Grade === null) {
    return {
      part1Grade,
      part2Grade,
      part1Status,
      part2Status,
      rawAverage: null,
      finalGrade: null,
      status: 'pending',
      failReason: null,
      mediaText: '-',
    };
  }

  const rawAverage = Math.round(((part1Grade + part2Grade) / 2) * 100) / 100;
  const finalGrade = getExamResult(
    [{ grade: part1Grade }, { grade: part2Grade }],
    sys
  );
  const passed = finalGrade !== null && isGradePassing(finalGrade, sys);

  let failReason = null;
  if (!passed) {
    const p1Pass = part1Status === 'pass';
    const p2Pass = part2Status === 'pass';
    const passLabel = `${sys.passing}/${sys.max}`;
    if (sys.requirePassingParts && !p1Pass && !p2Pass) {
      failReason = `Both esoneri must be at least ${passLabel} to pass`;
    } else if (sys.requirePassingParts && !p1Pass) {
      failReason = `Esonero 1 must be at least ${passLabel} to pass`;
    } else if (sys.requirePassingParts && !p2Pass) {
      failReason = `Esonero 2 must be at least ${passLabel} to pass`;
    } else {
      failReason = 'Average is below passing grade';
    }
  }

  return {
    part1Grade,
    part2Grade,
    part1Status,
    part2Status,
    rawAverage,
    finalGrade,
    status: passed ? 'pass' : 'fail',
    failReason,
    mediaText: formatGradeValue(rawAverage, sys),
  };
}

export function resolveNextExamSchedule(exam) {
  if (!exam || !isSplitEsoneroExam(exam)) {
    return {
      date: exam?.date || '',
      time: exam?.time || '09:00',
      room: exam?.room || 'TBA',
      activePartLabel: null,
    };
  }

  const parts = exam.examParts;
  const incompleteParts = parts.filter((part) => !part?.completed);
  const incompleteDated = incompleteParts.filter((part) =>
    isValidIsoDate(part?.date)
  );

  let chosen = null;
  let date = '';

  if (!exam.completed && incompleteParts.length > 0) {
    if (incompleteDated.length > 0) {
      chosen = incompleteDated.reduce((earliest, current) =>
        current.date.trim() < earliest.date.trim() ? current : earliest
      );
      date = chosen.date.trim();
    } else {
      chosen = incompleteParts[0];
      date = '';
    }
  } else {
    const dated = parts.filter((part) => isValidIsoDate(part?.date));
    if (dated.length > 0) {
      chosen = dated.reduce((latest, current) =>
        current.date.trim() >= latest.date.trim() ? current : latest
      );
      date = chosen.date.trim();
    } else {
      chosen = parts[parts.length - 1] || parts[0];
      date = exam.date || '';
    }
  }

  return {
    date,
    time: chosen?.time || exam.time || '09:00',
    room: chosen?.room || 'TBA',
    activePartLabel: chosen?.label || null,
  };
}

export function toggleSplitExamCompletion(exam) {
  const nextCompleted = !exam.completed;
  if (!isSplitEsoneroExam(exam)) {
    return { ...exam, completed: nextCompleted };
  }
  const updatedParts = [
    { ...exam.examParts[0], completed: nextCompleted },
    { ...exam.examParts[1], completed: nextCompleted },
  ];
  const nextSchedule = resolveNextExamSchedule({
    ...exam,
    completed: nextCompleted,
    examParts: updatedParts,
  });
  return {
    ...exam,
    completed: nextCompleted,
    date: nextSchedule.date || exam.date,
    time: nextSchedule.time,
    room: nextSchedule.room,
    examParts: updatedParts,
  };
}

export function toggleSplitExamPartCompletion(exam, partIndex) {
  if (!isSplitEsoneroExam(exam) || (partIndex !== 0 && partIndex !== 1)) {
    return exam;
  }
  const updatedParts = [
    partIndex === 0
      ? { ...exam.examParts[0], completed: !exam.examParts[0].completed }
      : { ...exam.examParts[0] },
    partIndex === 1
      ? { ...exam.examParts[1], completed: !exam.examParts[1].completed }
      : { ...exam.examParts[1] },
  ];
  const nextCompleted = Boolean(
    updatedParts[0].completed && updatedParts[1].completed
  );
  const nextSchedule = resolveNextExamSchedule({
    ...exam,
    completed: nextCompleted,
    examParts: updatedParts,
  });
  return {
    ...exam,
    completed: nextCompleted,
    date: nextSchedule.date || exam.date,
    time: nextSchedule.time,
    room: nextSchedule.room,
    examParts: updatedParts,
  };
}

export function computeWorkspaceMediaSummary(exams = [], courses = [], gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  const courseById = new Map(
    (Array.isArray(courses) ? courses : []).map((c) => [c.id, c])
  );
  const gradedExams = [];

  for (const exam of Array.isArray(exams) ? exams : []) {
    const grade = getItemExamGrade(
      {
        grade: exam?.grade,
        examParts: exam?.examParts,
      },
      sys
    );
    if (grade === null) continue;

    const course = courseById.get(exam?.courseId);
    const cfu =
      course && typeof course.credits === 'number' && course.credits > 0
        ? course.credits
        : sys.defaultCourseCredits;

    gradedExams.push({
      exam,
      grade,
      cfu,
      isSplit: isSplitEsoneroExam(exam),
    });
  }

  if (gradedExams.length === 0) {
    return {
      weightedAverage: null,
      arithmeticAverage: null,
      laureaBase: null,
      secondarySummary: { value: null, text: '-', shortText: '-' },
      primaryAverageText: sys.emptyAverageText,
      secondarySummaryText: '-',
      gradedExamsCount: 0,
      totalGradedCFU: 0,
    };
  }

  const totalGradedCFU = gradedExams.reduce((sum, e) => sum + e.cfu, 0);
  const weightedSum = gradedExams.reduce((sum, e) => sum + e.grade * e.cfu, 0);
  const arithmeticSum = gradedExams.reduce((sum, e) => sum + e.grade, 0);

  const weightedAverage =
    totalGradedCFU > 0
      ? Math.round((weightedSum / totalGradedCFU) * 100) / 100
      : null;
  const arithmeticAverage =
    Math.round((arithmeticSum / gradedExams.length) * 100) / 100;

  const secondarySummary = computeSecondarySummary(gradedExams, weightedAverage, sys);
  const laureaBase = sys.code === 'IT' ? secondarySummary.value : null;

  return {
    weightedAverage,
    arithmeticAverage,
    laureaBase,
    secondarySummary,
    primaryAverageText: formatAveragePrimary(weightedAverage, sys),
    secondarySummaryText: secondarySummary.text,
    gradedExamsCount: gradedExams.length,
    totalGradedCFU,
  };
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

export function computeItalianExamCfuImpact({
  cfu,
  grade,
  examId = null,
  otherExams = [],
  courses = [],
  totalTargetCFU = 180,
} = {}) {
  const safeCfu =
    typeof cfu === 'number' && Number.isFinite(cfu) && cfu > 0 ? cfu : 6;
  const safeTarget =
    typeof totalTargetCFU === 'number' &&
    Number.isFinite(totalTargetCFU) &&
    totalTargetCFU > 0
      ? totalTargetCFU
      : 180;

  const degreeWeightPercent = round2((safeCfu / safeTarget) * 100);
  const maxLaureaPoints = round2((safeCfu / safeTarget) * 110);
  const pointsPerGradeOn110 = round2((safeCfu / safeTarget) * (110 / 30));

  const isPassingGrade =
    typeof grade === 'number' &&
    Number.isFinite(grade) &&
    grade >= 18 &&
    grade <= 30;

  if (!isPassingGrade) {
    return {
      cfu: safeCfu,
      targetCfu: safeTarget,
      degreeWeightPercent,
      maxLaureaPoints,
      pointsPerGradeOn110,
      currentMediaSharePercent: null,
      earnedLaureaPoints: null,
      lostFrom30On110: null,
      mediaDelta: null,
      laureaDelta: null,
      projectedWeightedAverage: null,
      projectedLaureaBase: null,
    };
  }

  const earnedLaureaPoints = round2(((grade * safeCfu) / safeTarget) * (110 / 30));
  const lostFrom30On110 = round2((((30 - grade) * safeCfu) / safeTarget) * (110 / 30));

  const courseById = new Map(
    (Array.isArray(courses) ? courses : []).map((c) => [c.id, c])
  );

  let otherWeightedSum = 0;
  let otherCfuSum = 0;

  for (const ex of Array.isArray(otherExams) ? otherExams : []) {
    if (!ex || (examId && ex.id === examId)) continue;
    const exGrade = getItemExamGrade(
      { grade: ex.grade, examParts: ex.examParts },
      'IT'
    );
    if (exGrade === null) continue;
    const exCourse = courseById.get(ex.courseId);
    const exCfu =
      exCourse && typeof exCourse.credits === 'number' && exCourse.credits > 0
        ? exCourse.credits
        : 6;
    otherWeightedSum += exGrade * exCfu;
    otherCfuSum += exCfu;
  }

  const totalCfuWithThis = otherCfuSum + safeCfu;
  const currentMediaSharePercent = round2((safeCfu / totalCfuWithThis) * 100);
  const mediaWithRaw = (otherWeightedSum + grade * safeCfu) / totalCfuWithThis;
  const projectedWeightedAverage = round2(mediaWithRaw);
  const projectedLaureaBase = round2((mediaWithRaw * 110) / 30);

  let mediaDelta = null;
  let laureaDelta = null;
  if (otherCfuSum > 0) {
    const mediaWithoutRaw = otherWeightedSum / otherCfuSum;
    mediaDelta = round2(mediaWithRaw - mediaWithoutRaw);
    laureaDelta = round2(
      (mediaWithRaw * 110) / 30 - (mediaWithoutRaw * 110) / 30
    );
  }

  return {
    cfu: safeCfu,
    targetCfu: safeTarget,
    degreeWeightPercent,
    maxLaureaPoints,
    pointsPerGradeOn110,
    currentMediaSharePercent,
    earnedLaureaPoints,
    lostFrom30On110,
    mediaDelta,
    laureaDelta,
    projectedWeightedAverage,
    projectedLaureaBase,
  };
}

export function isExamPassed(exam, gradingSystem) {
  if (!exam || typeof exam !== 'object') return false;
  if (isSplitEsoneroExam(exam)) {
    const media = computeEsoneroMedia(exam.examParts, gradingSystem);
    if (media.status === 'pass') return true;
    if (media.status === 'fail') return false;
    return (
      Boolean(exam.completed) &&
      media.part1Status !== 'fail' &&
      media.part2Status !== 'fail'
    );
  }
  if (typeof exam.grade === 'number' && Number.isFinite(exam.grade)) {
    return isGradePassing(exam.grade, gradingSystem);
  }
  return Boolean(exam.completed);
}

export function resolvePassedExamCoursePrompt({
  prevExam = null,
  nextExam,
  courses = [],
  gradingSystem,
} = {}) {
  if (!nextExam || typeof nextExam !== 'object') return null;
  if (isExamPassed(prevExam, gradingSystem) || !isExamPassed(nextExam, gradingSystem)) {
    return null;
  }
  const course = (Array.isArray(courses) ? courses : []).find(
    (c) => c && c.id === nextExam.courseId
  );
  if (!course || course.status === 'completed' || course.status === 'archived') {
    return null;
  }
  const hasSyncedLectures = Boolean(
    Array.isArray(course.scheduleSlots) &&
      course.scheduleSlots.length > 0 &&
      course.syncToCalendar !== false
  );
  return {
    course,
    examTitle: nextExam.title || course.name,
    hasSyncedLectures,
  };
}
