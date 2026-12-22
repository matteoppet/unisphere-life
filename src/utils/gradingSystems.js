export const DEFAULT_COUNTRY_CODE = 'IT';

export const US_LETTER_GRADES = [
  { letter: 'A+', gpa: 4.0 },
  { letter: 'A', gpa: 4.0 },
  { letter: 'A-', gpa: 3.7 },
  { letter: 'B+', gpa: 3.3 },
  { letter: 'B', gpa: 3.0 },
  { letter: 'B-', gpa: 2.7 },
  { letter: 'C+', gpa: 2.3 },
  { letter: 'C', gpa: 2.0 },
  { letter: 'C-', gpa: 1.7 },
  { letter: 'D+', gpa: 1.3 },
  { letter: 'D', gpa: 1.0 },
  { letter: 'D-', gpa: 0.7 },
  { letter: 'F', gpa: 0.0 },
];

export const DEFAULT_CUSTOM_GRADING = {
  countryName: '',
  direction: 'asc',
  min: 0,
  max: 100,
  passing: 50,
  isPercentage: true,
  creditLabel: 'Credits',
  midtermLabel: 'Midterm',
};

function sanitizeLabelText(value, maxLength, fallback = '') {
  let str = String(value ?? '');
  str = str.replace(/[\u0000-\u001F\u007F]/g, ' ');
  str = str.replace(/<(script|style|iframe|object|embed|applet)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  str = str.replace(/<\/?[a-zA-Z][^>]*>/g, '');
  str = str.replace(/\s+/g, ' ').trim().slice(0, maxLength);
  return str || fallback;
}

function parseNormalizedNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(',', '.');
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function round2(num) {
  return Math.round(num * 100) / 100;
}

function findLetterForGpa(gpa) {
  if (!Number.isFinite(gpa)) return null;
  // Prefer 'A' over 'A+' for canonical 4.0 display
  const ordered = [
    { letter: 'A', gpa: 4.0 },
    ...US_LETTER_GRADES.filter((g) => g.letter !== 'A' && g.letter !== 'A+'),
  ];
  return ordered.find((item) => Math.abs(item.gpa - gpa) < 0.001) || null;
}

export const COUNTRY_PRESETS = [
  {
    code: 'IT',
    name: 'Italy',
    archetype: 'numeric-asc',
    direction: 'asc',
    min: 0,
    max: 30,
    passing: 18,
    isPercentage: false,
    includeFailingInAverage: false,
    requirePassingParts: true,
    ungradedText: '0/30',
    creditLabel: 'CFU',
    defaultTargetCredits: 180,
    defaultCourseCredits: 6,
    degreeTypes: [
      { value: 'Laurea Triennale', label: 'Laurea Triennale (180 CFU)', credits: 180 },
      { value: 'Laurea Magistrale', label: 'Laurea Magistrale (120 CFU)', credits: 120 },
      { value: 'Ciclo Unico', label: 'Ciclo Unico (300/360 CFU)', credits: 300 },
    ],
    midtermLabel: 'Esonero',
    midtermOptionLabel: 'Midterm (Esonero)',
    midtermPartLabels: ['Esonero 1', 'Esonero 2'],
    midtermPartShortPrefixes: ['E1', 'E2'],
    studentIdLabel: 'Matricola / Student ID',
    primaryAverageLabel: 'Weighted Average',
    secondarySummaryLabel: 'Graduation Base (/110)',
    emptyAverageText: '- / 30',
    placeholders: {
      studentName: 'Mario Rossi',
      studentId: 'e.g. 543210',
      institution: 'e.g. Università Roma Tre',
      degreeName: 'e.g. Ingegneria Informatica',
      courseTitle: 'e.g. Analisi 1',
      gradeSingle: 'Optional (0-30, e.g. 29,60)',
      gradePart: '-',
    },
  },
  {
    code: 'US',
    name: 'United States',
    archetype: 'letter-gpa',
    direction: 'asc',
    min: 0,
    max: 4.0,
    passing: 0.7,
    isPercentage: false,
    includeFailingInAverage: true,
    requirePassingParts: false,
    ungradedText: '-',
    creditLabel: 'Credits',
    defaultTargetCredits: 120,
    defaultCourseCredits: 3,
    degreeTypes: [
      { value: "Bachelor's Degree", label: "Bachelor's Degree (120 Credits)", credits: 120 },
      { value: "Master's Degree", label: "Master's Degree (36 Credits)", credits: 36 },
      { value: 'Associate Degree', label: 'Associate Degree (60 Credits)', credits: 60 },
      { value: 'PhD / Doctorate', label: 'PhD / Doctorate (60 Credits)', credits: 60 },
    ],
    midtermLabel: 'Midterm',
    midtermOptionLabel: 'Midterm',
    midtermPartLabels: ['Midterm 1', 'Midterm 2'],
    midtermPartShortPrefixes: ['M1', 'M2'],
    studentIdLabel: 'Student ID',
    primaryAverageLabel: 'Cumulative GPA',
    secondarySummaryLabel: 'Academic Standing',
    emptyAverageText: '- / 4.0',
    letterGrades: US_LETTER_GRADES,
    placeholders: {
      studentName: 'Alex Morgan',
      studentId: 'e.g. 900123456',
      institution: 'e.g. University of California',
      degreeName: 'e.g. Computer Science',
      courseTitle: 'e.g. Calculus I',
      gradeSingle: 'Optional (A+ to F, or 0.0-4.0)',
      gradePart: 'e.g. A- or 3.7',
    },
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    archetype: 'percentage',
    direction: 'asc',
    min: 0,
    max: 100,
    passing: 40,
    isPercentage: true,
    includeFailingInAverage: true,
    requirePassingParts: false,
    ungradedText: '-',
    creditLabel: 'Credits',
    defaultTargetCredits: 360,
    defaultCourseCredits: 20,
    degreeTypes: [
      { value: "Bachelor's Honours", label: "Bachelor's Honours (360 Credits)", credits: 360 },
      { value: "Master's Degree", label: "Master's Degree (180 Credits)", credits: 180 },
      { value: "Integrated Master's", label: "Integrated Master's (480 Credits)", credits: 480 },
    ],
    midtermLabel: 'Midterm',
    midtermOptionLabel: 'Midterm',
    midtermPartLabels: ['Midterm 1', 'Midterm 2'],
    midtermPartShortPrefixes: ['M1', 'M2'],
    studentIdLabel: 'Student ID',
    primaryAverageLabel: 'Weighted Average',
    secondarySummaryLabel: 'Honours Class',
    emptyAverageText: '- %',
    placeholders: {
      studentName: 'Oliver Bennett',
      studentId: 'e.g. 20145890',
      institution: 'e.g. University of Manchester',
      degreeName: 'e.g. BSc Computer Science',
      courseTitle: 'e.g. Linear Algebra',
      gradeSingle: 'Optional (0-100%, e.g. 72.5)',
      gradePart: '0-100%',
    },
  },
  {
    code: 'DE',
    name: 'Germany',
    archetype: 'numeric-desc',
    direction: 'desc',
    min: 1.0,
    max: 5.0,
    passing: 4.0,
    isPercentage: false,
    includeFailingInAverage: false,
    requirePassingParts: true,
    ungradedText: '-',
    creditLabel: 'ECTS',
    defaultTargetCredits: 180,
    defaultCourseCredits: 6,
    degreeTypes: [
      { value: 'Bachelor', label: 'Bachelor (180 ECTS)', credits: 180 },
      { value: 'Master', label: 'Master (120 ECTS)', credits: 120 },
      { value: 'Staatsexamen / Diplom', label: 'Staatsexamen / Diplom (240 ECTS)', credits: 240 },
    ],
    midtermLabel: 'Teilprüfung',
    midtermOptionLabel: 'Teilprüfung (Midterm)',
    midtermPartLabels: ['Teilprüfung 1', 'Teilprüfung 2'],
    midtermPartShortPrefixes: ['T1', 'T2'],
    studentIdLabel: 'Matrikelnummer / Student ID',
    primaryAverageLabel: 'Grade Average (1.0–5.0)',
    secondarySummaryLabel: 'Classification',
    emptyAverageText: '- (1.0–5.0)',
    placeholders: {
      studentName: 'Lukas Weber',
      studentId: 'e.g. 3849201',
      institution: 'e.g. TU München',
      degreeName: 'e.g. Informatik',
      courseTitle: 'e.g. Lineare Algebra 1',
      gradeSingle: 'Optional (1.0 best – 5.0 fail, e.g. 1.7)',
      gradePart: '1.0–5.0',
    },
  },
  {
    code: 'FR',
    name: 'France',
    archetype: 'numeric-asc',
    direction: 'asc',
    min: 0,
    max: 20,
    passing: 10,
    isPercentage: false,
    includeFailingInAverage: true,
    requirePassingParts: false,
    ungradedText: '-',
    creditLabel: 'ECTS',
    defaultTargetCredits: 180,
    defaultCourseCredits: 6,
    degreeTypes: [
      { value: 'Licence', label: 'Licence (180 ECTS)', credits: 180 },
      { value: 'Master', label: 'Master (120 ECTS)', credits: 120 },
      { value: 'Cycle Ingénieur', label: 'Cycle Ingénieur (300 ECTS)', credits: 300 },
    ],
    midtermLabel: 'Partiel',
    midtermOptionLabel: 'Partiel (Midterm)',
    midtermPartLabels: ['Partiel 1', 'Partiel 2'],
    midtermPartShortPrefixes: ['P1', 'P2'],
    studentIdLabel: 'Numéro Étudiant / Student ID',
    primaryAverageLabel: 'Moyenne (/20)',
    secondarySummaryLabel: 'Mention',
    emptyAverageText: '- / 20',
    placeholders: {
      studentName: 'Camille Laurent',
      studentId: 'e.g. 22104982',
      institution: 'e.g. Sorbonne Université',
      degreeName: 'e.g. Informatique',
      courseTitle: 'e.g. Analyse 1',
      gradeSingle: 'Optional (0-20, e.g. 15.5)',
      gradePart: '0-20',
    },
  },
  {
    code: 'ES',
    name: 'Spain',
    archetype: 'numeric-asc',
    direction: 'asc',
    min: 0,
    max: 10,
    passing: 5,
    isPercentage: false,
    includeFailingInAverage: false,
    requirePassingParts: true,
    ungradedText: '-',
    creditLabel: 'ECTS',
    defaultTargetCredits: 240,
    defaultCourseCredits: 6,
    degreeTypes: [
      { value: 'Grado', label: 'Grado (240 ECTS)', credits: 240 },
      { value: 'Máster Universitario', label: 'Máster Universitario (60 ECTS)', credits: 60 },
      { value: 'Doble Grado', label: 'Doble Grado (300 ECTS)', credits: 300 },
    ],
    midtermLabel: 'Parcial',
    midtermOptionLabel: 'Parcial (Midterm)',
    midtermPartLabels: ['Parcial 1', 'Parcial 2'],
    midtermPartShortPrefixes: ['P1', 'P2'],
    studentIdLabel: 'NIA / Student ID',
    primaryAverageLabel: 'Nota Media (/10)',
    secondarySummaryLabel: 'Calificación',
    emptyAverageText: '- / 10',
    placeholders: {
      studentName: 'Lucía García',
      studentId: 'e.g. 100452819',
      institution: 'e.g. Universidad Politécnica de Madrid',
      degreeName: 'e.g. Ingeniería Informática',
      courseTitle: 'e.g. Cálculo I',
      gradeSingle: 'Optional (0-10, e.g. 8.5)',
      gradePart: '0-10',
    },
  },
  {
    code: 'NL',
    name: 'Netherlands',
    archetype: 'numeric-asc',
    direction: 'asc',
    min: 1,
    max: 10,
    passing: 5.5,
    isPercentage: false,
    includeFailingInAverage: false,
    requirePassingParts: true,
    ungradedText: '-',
    creditLabel: 'ECTS',
    defaultTargetCredits: 180,
    defaultCourseCredits: 6,
    degreeTypes: [
      { value: 'Bachelor WO', label: 'Bachelor WO (180 ECTS)', credits: 180 },
      { value: 'Bachelor HBO', label: 'Bachelor HBO (240 ECTS)', credits: 240 },
      { value: 'Master', label: 'Master (60 ECTS)', credits: 60 },
    ],
    midtermLabel: 'Deeltentamen',
    midtermOptionLabel: 'Deeltentamen (Midterm)',
    midtermPartLabels: ['Deeltentamen 1', 'Deeltentamen 2'],
    midtermPartShortPrefixes: ['D1', 'D2'],
    studentIdLabel: 'Studentnummer / Student ID',
    primaryAverageLabel: 'Weighted Average (/10)',
    secondarySummaryLabel: 'Classification',
    emptyAverageText: '- / 10',
    placeholders: {
      studentName: 'Sanne de Vries',
      studentId: 'e.g. 5129043',
      institution: 'e.g. TU Delft',
      degreeName: 'e.g. Computer Science & Engineering',
      courseTitle: 'e.g. Calculus I',
      gradeSingle: 'Optional (1-10, e.g. 7.8)',
      gradePart: '1-10',
    },
  },
  {
    code: 'CH',
    name: 'Switzerland',
    archetype: 'numeric-asc',
    direction: 'asc',
    min: 1,
    max: 6,
    passing: 4.0,
    isPercentage: false,
    includeFailingInAverage: false,
    requirePassingParts: true,
    ungradedText: '-',
    creditLabel: 'ECTS',
    defaultTargetCredits: 180,
    defaultCourseCredits: 6,
    degreeTypes: [
      { value: 'Bachelor', label: 'Bachelor (180 ECTS)', credits: 180 },
      { value: 'Master', label: 'Master (120 ECTS)', credits: 120 },
      { value: 'Master (90 ECTS)', label: 'Master (90 ECTS)', credits: 90 },
    ],
    midtermLabel: 'Midterm',
    midtermOptionLabel: 'Midterm',
    midtermPartLabels: ['Midterm 1', 'Midterm 2'],
    midtermPartShortPrefixes: ['M1', 'M2'],
    studentIdLabel: 'Legi / Student ID',
    primaryAverageLabel: 'Weighted Average (/6)',
    secondarySummaryLabel: 'Classification',
    emptyAverageText: '- / 6',
    placeholders: {
      studentName: 'Noah Keller',
      studentId: 'e.g. 21-904-112',
      institution: 'e.g. ETH Zürich',
      degreeName: 'e.g. Informatik',
      courseTitle: 'e.g. Analysis I',
      gradeSingle: 'Optional (1-6, e.g. 5.25)',
      gradePart: '1-6',
    },
  },
  {
    code: 'CA',
    name: 'Canada',
    archetype: 'letter-gpa',
    direction: 'asc',
    min: 0,
    max: 4.0,
    passing: 0.7,
    isPercentage: false,
    includeFailingInAverage: true,
    requirePassingParts: false,
    ungradedText: '-',
    creditLabel: 'Credits',
    defaultTargetCredits: 120,
    defaultCourseCredits: 3,
    degreeTypes: [
      { value: "Bachelor's Degree", label: "Bachelor's Degree (120 Credits)", credits: 120 },
      { value: "Honours Bachelor's", label: "Honours Bachelor's (120 Credits)", credits: 120 },
      { value: "Master's Degree", label: "Master's Degree (36 Credits)", credits: 36 },
    ],
    midtermLabel: 'Midterm',
    midtermOptionLabel: 'Midterm',
    midtermPartLabels: ['Midterm 1', 'Midterm 2'],
    midtermPartShortPrefixes: ['M1', 'M2'],
    studentIdLabel: 'Student ID',
    primaryAverageLabel: 'Cumulative GPA',
    secondarySummaryLabel: 'Academic Standing',
    emptyAverageText: '- / 4.0',
    letterGrades: US_LETTER_GRADES,
    placeholders: {
      studentName: 'Liam Tremblay',
      studentId: 'e.g. 100849201',
      institution: 'e.g. University of Toronto',
      degreeName: 'e.g. Computer Science',
      courseTitle: 'e.g. Calculus I',
      gradeSingle: 'Optional (A+ to F, or 0.0-4.0)',
      gradePart: 'e.g. A- or 3.7',
    },
  },
  {
    code: 'AU',
    name: 'Australia',
    archetype: 'percentage',
    direction: 'asc',
    min: 0,
    max: 100,
    passing: 50,
    isPercentage: true,
    includeFailingInAverage: true,
    requirePassingParts: false,
    ungradedText: '-',
    creditLabel: 'CP',
    defaultTargetCredits: 144,
    defaultCourseCredits: 6,
    degreeTypes: [
      { value: "Bachelor's Degree", label: "Bachelor's Degree (144 CP)", credits: 144 },
      { value: 'Honours Degree', label: 'Honours Degree (192 CP)', credits: 192 },
      { value: "Master's Degree", label: "Master's Degree (96 CP)", credits: 96 },
    ],
    midtermLabel: 'Midterm',
    midtermOptionLabel: 'Midterm',
    midtermPartLabels: ['Midterm 1', 'Midterm 2'],
    midtermPartShortPrefixes: ['M1', 'M2'],
    studentIdLabel: 'Student ID',
    primaryAverageLabel: 'WAM (%)',
    secondarySummaryLabel: 'Band & 7-pt GPA',
    emptyAverageText: '- %',
    placeholders: {
      studentName: 'Chloe Nguyen',
      studentId: 'e.g. 48201934',
      institution: 'e.g. University of Sydney',
      degreeName: 'e.g. Bachelor of Engineering',
      courseTitle: 'e.g. Linear Algebra',
      gradeSingle: 'Optional (0-100%, e.g. 78)',
      gradePart: '0-100%',
    },
  },
  {
    code: 'CUSTOM',
    name: 'Other / Custom Scale',
    archetype: 'numeric-asc',
    direction: 'asc',
    min: 0,
    max: 100,
    passing: 50,
    isPercentage: true,
    includeFailingInAverage: true,
    requirePassingParts: false,
    ungradedText: '-',
    creditLabel: 'Credits',
    defaultTargetCredits: 120,
    defaultCourseCredits: 3,
    degreeTypes: [
      { value: "Bachelor's Degree", label: "Bachelor's Degree", credits: 120 },
      { value: "Master's Degree", label: "Master's Degree", credits: 60 },
      { value: 'PhD / Doctorate', label: 'PhD / Doctorate', credits: 60 },
      { value: 'Other', label: 'Other', credits: 120 },
    ],
    midtermLabel: 'Midterm',
    midtermOptionLabel: 'Midterm',
    midtermPartLabels: ['Midterm 1', 'Midterm 2'],
    midtermPartShortPrefixes: ['M1', 'M2'],
    studentIdLabel: 'Student ID',
    primaryAverageLabel: 'Weighted Average',
    secondarySummaryLabel: 'Status',
    emptyAverageText: '-',
    placeholders: {
      studentName: 'Student Name',
      studentId: 'e.g. 123456',
      institution: 'e.g. Your University',
      degreeName: 'e.g. Computer Science',
      courseTitle: 'e.g. Mathematics I',
      gradeSingle: 'Optional (0-100%)',
      gradePart: '0-100%',
    },
  },
];

export const COUNTRY_PRESET_MAP = Object.freeze(
  Object.fromEntries(COUNTRY_PRESETS.map((preset) => [preset.code, preset]))
);

export function sanitizeCustomGrading(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const countryName = sanitizeLabelText(src.countryName, 60, '');
  const direction = src.direction === 'desc' ? 'desc' : 'asc';

  const rawMin = parseNormalizedNumber(src.min);
  const rawMax = parseNormalizedNumber(src.max);
  let min = rawMin !== null ? round2(Math.min(999, Math.max(0, rawMin))) : DEFAULT_CUSTOM_GRADING.min;
  let max = rawMax !== null ? round2(Math.min(1000, Math.max(1, rawMax))) : DEFAULT_CUSTOM_GRADING.max;
  if (max <= min) {
    min = DEFAULT_CUSTOM_GRADING.min;
    max = DEFAULT_CUSTOM_GRADING.max;
  }

  const rawPassing = parseNormalizedNumber(src.passing);
  const defaultPass = round2((min + max) / 2);
  const passing =
    rawPassing !== null
      ? round2(Math.min(max, Math.max(min, rawPassing)))
      : Math.min(max, Math.max(min, defaultPass));

  const isPercentage =
    typeof src.isPercentage === 'boolean' ? src.isPercentage : DEFAULT_CUSTOM_GRADING.isPercentage;
  const creditLabel = sanitizeLabelText(
    src.creditLabel,
    24,
    DEFAULT_CUSTOM_GRADING.creditLabel
  );
  const midtermLabel = sanitizeLabelText(
    src.midtermLabel,
    32,
    DEFAULT_CUSTOM_GRADING.midtermLabel
  );

  return {
    countryName,
    direction,
    min,
    max,
    passing,
    isPercentage,
    creditLabel,
    midtermLabel,
  };
}

export function validateCustomGradingInput(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const min = parseNormalizedNumber(src.min);
  const max = parseNormalizedNumber(src.max);
  const passing = parseNormalizedNumber(src.passing);

  if (min === null || min < 0 || min > 999) {
    return {
      valid: false,
      error: 'Custom scale minimum grade must be between 0 and 999.',
      value: null,
    };
  }
  if (max === null || max < 1 || max > 1000 || max <= min) {
    return {
      valid: false,
      error: 'Custom scale maximum grade must be greater than minimum (up to 1000).',
      value: null,
    };
  }
  if (passing === null || passing < min || passing > max) {
    return {
      valid: false,
      error: `Passing grade must be between ${min} and ${max}.`,
      value: null,
    };
  }

  return {
    valid: true,
    error: '',
    value: sanitizeCustomGrading({
      ...src,
      min,
      max,
      passing,
    }),
  };
}

export function resolveGradingSystem(profileOrCountry, customGradingOverride = null) {
  if (
    profileOrCountry &&
    typeof profileOrCountry === 'object' &&
    profileOrCountry.__isResolvedGradingSystem
  ) {
    return profileOrCountry;
  }

  let countryCode = DEFAULT_COUNTRY_CODE;
  let rawCustom = customGradingOverride;

  if (typeof profileOrCountry === 'string') {
    const upper = profileOrCountry.trim().toUpperCase();
    if (upper in COUNTRY_PRESET_MAP) {
      countryCode = upper;
    }
  } else if (profileOrCountry && typeof profileOrCountry === 'object') {
    const upper = String(profileOrCountry.country || DEFAULT_COUNTRY_CODE)
      .trim()
      .toUpperCase();
    if (upper in COUNTRY_PRESET_MAP) {
      countryCode = upper;
    }
    if (!rawCustom && profileOrCountry.customGrading) {
      rawCustom = profileOrCountry.customGrading;
    }
  }

  const base = COUNTRY_PRESET_MAP[countryCode] || COUNTRY_PRESET_MAP[DEFAULT_COUNTRY_CODE];

  if (countryCode !== 'CUSTOM') {
    return {
      ...base,
      __isResolvedGradingSystem: true,
    };
  }

  const custom = sanitizeCustomGrading(rawCustom);
  const archetype =
    custom.isPercentage && custom.direction === 'asc'
      ? 'percentage'
      : custom.direction === 'desc'
      ? 'numeric-desc'
      : 'numeric-asc';
  const suffix = custom.isPercentage ? '%' : '';
  const midtermShort = custom.midtermLabel.charAt(0).toUpperCase() || 'M';
  const rangeStr = `${custom.min}${suffix}–${custom.max}${suffix}`;

  return {
    ...base,
    __isResolvedGradingSystem: true,
    name: custom.countryName || 'Custom Scale',
    customGrading: custom,
    archetype,
    direction: custom.direction,
    min: custom.min,
    max: custom.max,
    passing: custom.passing,
    isPercentage: custom.isPercentage,
    creditLabel: custom.creditLabel,
    midtermLabel: custom.midtermLabel,
    midtermOptionLabel:
      custom.midtermLabel.toLowerCase() === 'midterm'
        ? 'Midterm'
        : `${custom.midtermLabel} (Midterm)`,
    midtermPartLabels: [`${custom.midtermLabel} 1`, `${custom.midtermLabel} 2`],
    midtermPartShortPrefixes: [`${midtermShort}1`, `${midtermShort}2`],
    emptyAverageText: `- (${rangeStr})`,
    placeholders: {
      ...base.placeholders,
      gradeSingle: `Optional (${rangeStr})`,
      gradePart: rangeStr,
    },
  };
}

export function isGradeInRange(value, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  return value >= sys.min && value <= sys.max;
}

export function parseGradeInput(rawVal, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (rawVal === undefined || rawVal === null) {
    return { valid: true, isEmpty: true, value: null, outOfRange: false };
  }

  const trimmed = String(rawVal).trim();
  if (!trimmed) {
    return { valid: true, isEmpty: true, value: null, outOfRange: false };
  }

  if (sys.archetype === 'letter-gpa') {
    const upper = trimmed.toUpperCase();
    const matchedLetter = US_LETTER_GRADES.find((g) => g.letter === upper);
    if (matchedLetter) {
      return { valid: true, isEmpty: false, value: matchedLetter.gpa, outOfRange: false };
    }
  }

  const cleanedNumeric = sys.archetype === 'percentage' ? trimmed.replace(/%$/, '').trim() : trimmed;
  const num = parseNormalizedNumber(cleanedNumeric);
  if (num === null) {
    return { valid: false, isEmpty: false, value: null, outOfRange: false };
  }

  const rounded = round2(num);
  if (rounded < sys.min || rounded > sys.max) {
    return { valid: false, isEmpty: false, value: null, outOfRange: true };
  }

  return { valid: true, isEmpty: false, value: rounded, outOfRange: false };
}

export function isGradePassing(value, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (!isGradeInRange(value, sys)) return false;
  if (sys.direction === 'desc') {
    return value <= sys.passing;
  }
  return value >= sys.passing;
}

export function formatGradeValue(value, gradingSystem, { forInput = false } = {}) {
  const sys = resolveGradingSystem(gradingSystem);
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return forInput ? '' : sys.ungradedText;
  }

  const rounded = round2(value);

  if (sys.archetype === 'letter-gpa') {
    const matched = findLetterForGpa(rounded);
    if (forInput) {
      return matched ? matched.letter : String(rounded);
    }
    return matched ? `${matched.letter} (${rounded})` : `${rounded}/4.0`;
  }

  if (sys.archetype === 'percentage' || sys.isPercentage) {
    return forInput ? String(rounded) : `${rounded}%`;
  }

  if (sys.direction === 'desc') {
    if (sys.code === 'DE' && Number.isInteger(rounded)) {
      return rounded.toFixed(1);
    }
    return String(rounded);
  }

  if (forInput) {
    return String(rounded);
  }
  return `${rounded}/${sys.max}`;
}

export function formatAveragePrimary(avg, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (avg === null || avg === undefined || !Number.isFinite(avg)) {
    return sys.emptyAverageText;
  }
  const rounded = round2(avg);

  if (sys.archetype === 'letter-gpa') {
    return `${rounded.toFixed(2)} / 4.0`;
  }
  if (sys.archetype === 'percentage' || sys.isPercentage) {
    return `${rounded.toFixed(1)}%`;
  }
  if (sys.direction === 'desc') {
    return sys.code === 'DE' ? rounded.toFixed(2) : String(rounded);
  }
  return `${rounded} / ${sys.max}`;
}

function getAustralianPointAndBand(percentage) {
  if (percentage >= 80) return { points: 7, band: 'HD' };
  if (percentage >= 70) return { points: 6, band: 'D' };
  if (percentage >= 60) return { points: 5, band: 'C' };
  if (percentage >= 50) return { points: 4, band: 'P' };
  return { points: 0, band: 'F' };
}

export function computeSecondarySummary(gradedExams = [], weightedAverage = null, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (weightedAverage === null || weightedAverage === undefined || !Number.isFinite(weightedAverage)) {
    return { value: null, text: '-', shortText: '-' };
  }

  switch (sys.code) {
    case 'IT': {
      const val = round2((weightedAverage * 110) / 30);
      return { value: val, text: `${val} / 110`, shortText: `${val} / 110` };
    }
    case 'US': {
      const text =
        weightedAverage >= 3.9
          ? 'Summa Cum Laude'
          : weightedAverage >= 3.7
          ? 'Magna Cum Laude'
          : weightedAverage >= 3.5
          ? 'Cum Laude'
          : weightedAverage >= 2.0
          ? 'Good Standing'
          : 'Academic Probation';
      return { value: null, text, shortText: text };
    }
    case 'CA': {
      const text =
        weightedAverage >= 3.7
          ? "Dean's List"
          : weightedAverage >= 3.3
          ? 'Honours Standing'
          : weightedAverage >= 2.0
          ? 'Good Standing'
          : 'Academic Probation';
      return { value: null, text, shortText: text };
    }
    case 'GB': {
      const text =
        weightedAverage >= 70
          ? 'First-Class (1st)'
          : weightedAverage >= 60
          ? 'Upper Second (2:1)'
          : weightedAverage >= 50
          ? 'Lower Second (2:2)'
          : weightedAverage >= 40
          ? 'Third-Class (3rd)'
          : 'Fail';
      return { value: null, text, shortText: text };
    }
    case 'DE': {
      const text =
        weightedAverage <= 1.5
          ? 'Sehr gut'
          : weightedAverage <= 2.5
          ? 'Gut'
          : weightedAverage <= 3.5
          ? 'Befriedigend'
          : weightedAverage <= 4.0
          ? 'Ausreichend'
          : 'Nicht ausreichend';
      return { value: null, text, shortText: text };
    }
    case 'FR': {
      const text =
        weightedAverage >= 16
          ? 'Très Bien'
          : weightedAverage >= 14
          ? 'Bien'
          : weightedAverage >= 12
          ? 'Assez Bien'
          : weightedAverage >= 10
          ? 'Passable'
          : 'Ajourné';
      return { value: null, text, shortText: text };
    }
    case 'ES': {
      const text =
        weightedAverage >= 9.0
          ? 'Sobresaliente'
          : weightedAverage >= 7.0
          ? 'Notable'
          : weightedAverage >= 5.0
          ? 'Aprobado'
          : 'Suspenso';
      return { value: null, text, shortText: text };
    }
    case 'NL': {
      const text =
        weightedAverage >= 8.0
          ? 'Cum Laude'
          : weightedAverage >= 7.5
          ? 'Goed'
          : weightedAverage >= 6.5
          ? 'Ruim Voldoende'
          : weightedAverage >= 5.5
          ? 'Voldoende'
          : 'Onvoldoende';
      return { value: null, text, shortText: text };
    }
    case 'CH': {
      const text =
        weightedAverage >= 5.5
          ? 'Excellent'
          : weightedAverage >= 5.0
          ? 'Very Good'
          : weightedAverage >= 4.5
          ? 'Good'
          : weightedAverage >= 4.0
          ? 'Pass'
          : 'Fail';
      return { value: null, text, shortText: text };
    }
    case 'AU': {
      const { band } = getAustralianPointAndBand(weightedAverage);
      let gpa7 = null;
      if (Array.isArray(gradedExams) && gradedExams.length > 0) {
        let totalWeight = 0;
        let weightedPoints = 0;
        for (const ex of gradedExams) {
          if (typeof ex?.grade !== 'number' || !Number.isFinite(ex.grade)) continue;
          const weight = ex.cfu > 0 ? ex.cfu : sys.defaultCourseCredits;
          const { points } = getAustralianPointAndBand(ex.grade);
          totalWeight += weight;
          weightedPoints += points * weight;
        }
        if (totalWeight > 0) {
          gpa7 = round2(weightedPoints / totalWeight);
        }
      } else {
        gpa7 = round2(getAustralianPointAndBand(weightedAverage).points);
      }
      const text = gpa7 !== null ? `${band} · ${gpa7.toFixed(2)} / 7.0 GPA` : band;
      return { value: gpa7, text, shortText: text };
    }
    default: {
      const text = isGradePassing(weightedAverage, sys) ? 'Pass' : 'Fail';
      return { value: null, text, shortText: text };
    }
  }
}

export function formatDashboardGradeSummary(mediaSummary, gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  const avg = mediaSummary?.weightedAverage;
  if (avg === null || avg === undefined || !Number.isFinite(avg)) {
    return sys.emptyAverageText;
  }
  const primary = formatAveragePrimary(avg, sys);
  const secondary = mediaSummary?.secondarySummaryText;
  if (!secondary || secondary === '-') {
    return primary;
  }
  return `${primary} (${secondary})`;
}

export function getGradeValidationError(gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  if (sys.archetype === 'letter-gpa') {
    return 'Enter a valid letter grade (A+ to F) or GPA between 0.0 and 4.0 (e.g. A- or 3.7).';
  }
  if (sys.archetype === 'percentage' || sys.isPercentage) {
    return `Enter a valid percentage between ${sys.min}% and ${sys.max}% (pass: >= ${sys.passing}%).`;
  }
  if (sys.direction === 'desc') {
    return `Enter a valid grade between ${sys.min} (best) and ${sys.max} (fail), e.g. 1.7.`;
  }
  return `Enter a valid grade between ${sys.min} and ${sys.max} (decimals allowed).`;
}

export function formatScaleSummary(gradingSystem) {
  const sys = resolveGradingSystem(gradingSystem);
  const label = sys.code === 'CUSTOM' ? sys.name : `${sys.name} (${sys.code})`;
  if (sys.archetype === 'letter-gpa') {
    return `${label} · Letter A+–F / 0.0–4.0 GPA · ${sys.creditLabel} · ${sys.midtermLabel}`;
  }
  const suffix = sys.isPercentage ? '%' : '';
  const passOp = sys.direction === 'desc' ? '≤' : '≥';
  const dirText = sys.direction === 'desc' ? ' (lower is better)' : '';
  return `${label} · ${sys.min}${suffix}–${sys.max}${suffix}${dirText}, pass ${passOp} ${sys.passing}${suffix} · ${sys.creditLabel} · ${sys.midtermLabel}`;
}
