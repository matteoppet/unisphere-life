import {
  resolveGradingSystem,
  parseGradeInput,
  isGradeInRange,
  isGradePassing,
  formatGradeValue,
  formatAveragePrimary,
  computeSecondarySummary,
} from './gradingSystems.js';

export function getExamResult(parts, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (
    !parts ||
    parts.length !== 2 ||
    parts.some((part) => typeof part?.grade !== 'number' || !Number.isFinite(part.grade))
  ) {
    return null;
  }
  const grades = parts.map((part) => part.grade);
  if (grades.some((grade) => !isGradeInRange(grade, sys))) return null;
  if (sys.requirePassingParts && grades.some((grade) => !isGradePassing(grade, sys))) {
    return null;
  }
  const avg = Math.round(((grades[0] + grades[1]) / 2) * 100) / 100;
  if (!sys.includeFailingInAverage && !isGradePassing(avg, sys)) return null;
  return avg;
}

const EXAM_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const EXAM_SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseLocalDateOnly(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const d = new Date(year, monthIdx, day);
  if (d.getFullYear() !== year || d.getMonth() !== monthIdx || d.getDate() !== day) {
    return null;
  }
  return d;
}

function parseNormalizedDecimal(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(',', '.');
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Parses a numeric, comma/dot decimal, or letter grade, clamping numeric values to the active scale bounds.
 */
export function clampExamGradeValue(val, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  const parsed = parseGradeInput(val, sys);
  if (parsed.isEmpty) return null;
  if (parsed.valid) return parsed.value;
  const num = parseNormalizedDecimal(val);
  if (num === null) return null;
  return Math.round(Math.min(sys.max, Math.max(sys.min, num)) * 100) / 100;
}

/**
 * Validates user text input for optional grade fields against the active grading system.
 */
export function isValidGradeInput(rawVal, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  return parseGradeInput(rawVal, sys).valid;
}

/**
 * Formats an ISO YYYY-MM-DD date into readable day-month-year form (e.g. "12 November 2026").
 */
export function formatExamDate(dateStr) {
  if (!dateStr) return '-';
  const parsed = parseLocalDateOnly(String(dateStr));
  if (!parsed) return String(dateStr);
  return `${parsed.getDate()} ${EXAM_MONTH_NAMES[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

/**
 * Formats an ISO YYYY-MM-DD date into compact mobile form (e.g. "12 Nov 2026").
 */
export function formatExamDateShort(dateStr) {
  if (!dateStr) return '-';
  const parsed = parseLocalDateOnly(String(dateStr));
  if (!parsed) return String(dateStr);
  return `${parsed.getDate()} ${EXAM_SHORT_MONTH_NAMES[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

/**
 * Normalizes legacy assignment types into the three table types: Exam, Midterm, or Assignment.
 */
export function normalizeAssignmentType(type) {
  if (type === 'Midterm') return 'Midterm';
  if (type === 'Assignment' || type === 'Project' || type === 'Reading') return 'Assignment';
  return 'Exam';
}

function buildGradePart(label, rawVal, sys) {
  const parsed = parseGradeInput(rawVal, sys);
  if (parsed.isEmpty) {
    return {
      label,
      value: null,
      displayText: sys.ungradedText,
      status: 'ungraded',
    };
  }
  if (parsed.valid && parsed.value !== null) {
    const val = parsed.value;
    return {
      label,
      value: val,
      displayText: formatGradeValue(val, sys),
      status: isGradePassing(val, sys) ? 'pass' : 'fail',
    };
  }
  if (parsed.outOfRange) {
    const rawNum = parseNormalizedDecimal(rawVal);
    return {
      label,
      value: null,
      rawOutOfScale: rawNum,
      displayText: `${rawNum} (other scale)`,
      status: 'ungraded',
      isOutOfScale: true,
    };
  }
  return {
    label,
    value: null,
    displayText: sys.ungradedText,
    status: 'ungraded',
  };
}

function resolvePartLabel(rawLabel, idx, sys) {
  const clean = typeof rawLabel === 'string' ? rawLabel.trim() : '';
  if (!clean) return sys.midtermPartLabels[idx];
  if (sys.code !== 'IT' && (clean === 'Esonero 1' || clean === 'Esonero 2')) {
    return sys.midtermPartLabels[idx];
  }
  return clean;
}

/**
 * Computes structured display grade parts, pass/fail/ungraded states, and averages for the active grading system.
 */
export function getAssignmentDisplayGrade(item = {}, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  const normalizedType = normalizeAssignmentType(item?.type);
  const rawParts = Array.isArray(item?.examParts) ? item.examParts : [];
  const isSplit = normalizedType === 'Midterm' || rawParts.length > 0;

  if (isSplit) {
    const part1 = buildGradePart(resolvePartLabel(rawParts[0]?.label, 0, sys), rawParts[0]?.grade, sys);
    const part2 = buildGradePart(resolvePartLabel(rawParts[1]?.label, 1, sys), rawParts[1]?.grade, sys);
    const parts = [part1, part2];
    const p1Short = part1.value !== null ? formatGradeValue(part1.value, sys, { forInput: true }) : '-';
    const p2Short = part2.value !== null ? formatGradeValue(part2.value, sys, { forInput: true }) : '-';
    const partsText = `${sys.midtermPartShortPrefixes[0]}: ${p1Short} · ${sys.midtermPartShortPrefixes[1]}: ${p2Short}`;
    const text = `${part1.displayText} - ${part2.displayText}`;
    const isOutOfScale = Boolean(part1.isOutOfScale || part2.isOutOfScale);

    if (part1.value !== null && part2.value !== null) {
      const avg = Math.round(((part1.value + part2.value) / 2) * 100) / 100;
      const avgStatus = isGradePassing(avg, sys) ? 'pass' : 'fail';
      return {
        isSplit: true,
        value: avg,
        text,
        isPass: avgStatus === 'pass',
        isFail: avgStatus === 'fail',
        isPending: false,
        isOutOfScale: false,
        partsText,
        averageValue: avg,
        averageText: formatGradeValue(avg, sys),
        averageStatus: avgStatus,
        parts,
      };
    }

    return {
      isSplit: true,
      value: null,
      text,
      isPass: false,
      isFail: false,
      isPending: !isOutOfScale,
      isOutOfScale,
      partsText,
      averageValue: null,
      averageText: '-',
      averageStatus: 'ungraded',
      parts,
    };
  }

  const singlePart = buildGradePart('Grade', item?.grade, sys);
  const isOutOfScale = Boolean(singlePart.isOutOfScale);
  return {
    isSplit: false,
    value: singlePart.value,
    text: singlePart.displayText,
    isPass: singlePart.status === 'pass',
    isFail: singlePart.status === 'fail',
    isPending: singlePart.status === 'ungraded' && !isOutOfScale,
    isOutOfScale,
    partsText: '',
    averageValue: singlePart.value,
    averageText: singlePart.value !== null ? singlePart.displayText : '-',
    averageStatus: singlePart.status,
    parts: [singlePart],
  };
}

/**
 * Returns true strictly at the transition row from incomplete items to completed items.
 */
export function shouldRenderCompletedDivider(sortedItems = [], index = 0) {
  if (!Array.isArray(sortedItems) || index <= 0 || index >= sortedItems.length) {
    return false;
  }
  return (
    sortedItems[index]?.status === 'completed' &&
    sortedItems[index - 1]?.status !== 'completed'
  );
}

/**
 * Finds a matching course record by title, shortTitle, or code (case-insensitive).
 */
export function findCourseForName(courses = [], courseName = '') {
  if (!Array.isArray(courses)) return null;
  const normalized = String(courseName || '').trim().toLowerCase();
  if (!normalized) return null;

  return (
    courses.find((c) => {
      const title = (c?.title || '').trim().toLowerCase();
      const shortTitle = (c?.shortTitle || '').trim().toLowerCase();
      const code = (c?.code || '').trim().toLowerCase();
      return (
        (title && title === normalized) ||
        (shortTitle && shortTitle === normalized) ||
        (code && code === normalized)
      );
    }) || null
  );
}

/**
 * Classifies an exam/assignment row's urgency color from normal -> yellow -> red as due date nears,
 * or green when completed.
 */
export function getExamUrgencyState(item = {}, referenceDate = new Date()) {
  if (item?.status === 'completed') {
    return {
      level: 'completed',
      rowClass: 'exam-row-completed',
      daysUntil: null,
      hint: 'Completed',
    };
  }

  const due = parseLocalDateOnly(item?.dueDate);
  if (!due) {
    return {
      level: 'normal',
      rowClass: 'exam-row-normal',
      daysUntil: null,
      hint: '',
    };
  }

  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const daysUntil = Math.round((due.getTime() - todayMidnight.getTime()) / 86400000);

  if (daysUntil <= 3) {
    let hint = `in ${daysUntil}d`;
    if (daysUntil < 0) hint = `Overdue (${Math.abs(daysUntil)}d)`;
    else if (daysUntil === 0) hint = 'Today';
    else if (daysUntil === 1) hint = 'Tomorrow';

    return {
      level: 'red',
      rowClass: 'exam-row-urgent-red',
      daysUntil,
      hint,
    };
  }

  if (daysUntil <= 10) {
    return {
      level: 'yellow',
      rowClass: 'exam-row-urgent-yellow',
      daysUntil,
      hint: `in ${daysUntil}d`,
    };
  }

  return {
    level: 'normal',
    rowClass: 'exam-row-normal',
    daysUntil,
    hint: `in ${daysUntil}d`,
  };
}

/**
 * Sorts items so approaching incomplete items appear at the top (closest date first)
 * and completed items stay at the bottom.
 */
export function sortAssignmentsForTable(items = [], referenceDate = new Date()) {
  if (!Array.isArray(items)) return [];

  return [...items].sort((a, b) => {
    const aDone = a?.status === 'completed';
    const bDone = b?.status === 'completed';
    if (aDone !== bDone) return aDone ? 1 : -1;

    const aUrgency = getExamUrgencyState(a, referenceDate);
    const bUrgency = getExamUrgencyState(b, referenceDate);

    if (!aDone) {
      const aHasDays = typeof aUrgency.daysUntil === 'number';
      const bHasDays = typeof bUrgency.daysUntil === 'number';
      if (aHasDays !== bHasDays) return aHasDays ? -1 : 1;
      if (aHasDays && bHasDays && aUrgency.daysUntil !== bUrgency.daysUntil) {
        return aUrgency.daysUntil - bUrgency.daysUntil;
      }
    } else {
      const aDue = parseLocalDateOnly(a?.dueDate)?.getTime() ?? -Infinity;
      const bDue = parseLocalDateOnly(b?.dueDate)?.getTime() ?? -Infinity;
      if (aDue !== bDue) return bDue - aDue;
      const aCompletedAt = Number(a?.completedAt) || 0;
      const bCompletedAt = Number(b?.completedAt) || 0;
      if (aCompletedAt !== bCompletedAt) return bCompletedAt - aCompletedAt;
    }

    const courseCmp = String(a?.courseName || '').localeCompare(String(b?.courseName || ''));
    if (courseCmp !== 0) return courseCmp;
    const typeCmp = String(a?.type || '').localeCompare(String(b?.type || ''));
    if (typeCmp !== 0) return typeCmp;
    return String(a?.id || '').localeCompare(String(b?.id || ''));
  });
}

export function isExamType(type) {
  return ['Midterm', 'Exam', 'Final', 'Oral'].includes(type);
}

export function getItemExamGrade(item, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (item?.examParts && item.examParts.length === 2) {
    return getExamResult(item.examParts, sys);
  }
  if (typeof item?.grade === 'number' && !Number.isNaN(item.grade) && isGradeInRange(item.grade, sys)) {
    if (!sys.includeFailingInAverage && !isGradePassing(item.grade, sys)) {
      return null;
    }
    return Math.round(item.grade * 100) / 100;
  }
  return null;
}

export function calculateMediaGrades(assignments = [], courses = [], gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  const gradedExams = [];

  for (const item of assignments) {
    const grade = getItemExamGrade(item, sys);
    if (grade === null) continue;

    const course = findCourseForName(courses, item.courseName);

    const cfu = course && course.cfu > 0 ? course.cfu : sys.defaultCourseCredits;
    const isSplit = Boolean(item.examParts && item.examParts.length === 2);

    gradedExams.push({
      item,
      grade,
      cfu,
      isSplit,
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
      exams: [],
    };
  }

  const totalGradedCFU = gradedExams.reduce((sum, e) => sum + e.cfu, 0);
  const weightedSum = gradedExams.reduce((sum, e) => sum + e.grade * e.cfu, 0);
  const arithmeticSum = gradedExams.reduce((sum, e) => sum + e.grade, 0);

  const weightedAverage =
    totalGradedCFU > 0 ? Math.round((weightedSum / totalGradedCFU) * 100) / 100 : null;
  const arithmeticAverage = Math.round((arithmeticSum / gradedExams.length) * 100) / 100;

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
    exams: gradedExams,
  };
}
