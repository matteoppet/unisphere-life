import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_COUNTRY_CODE,
  COUNTRY_PRESETS,
  COUNTRY_PRESET_MAP,
  US_LETTER_GRADES,
  DEFAULT_CUSTOM_GRADING,
  sanitizeCustomGrading,
  validateCustomGradingInput,
  resolveGradingSystem,
  parseGradeInput,
  isGradeInRange,
  isGradePassing,
  formatGradeValue,
  formatAveragePrimary,
  computeSecondarySummary,
  formatDashboardGradeSummary,
  getGradeValidationError,
  formatScaleSummary,
} from './gradingSystems.js';

describe('Grading Systems Engine & Country Presets', () => {
  it('exposes 10 country presets plus CUSTOM and defaults unknown profiles to Italy (IT)', () => {
    assert.equal(DEFAULT_COUNTRY_CODE, 'IT');
    assert.equal(COUNTRY_PRESETS.length, 11);
    for (const code of ['IT', 'US', 'GB', 'DE', 'FR', 'ES', 'NL', 'CH', 'CA', 'AU', 'CUSTOM']) {
      assert.ok(COUNTRY_PRESET_MAP[code], `Preset ${code} must exist`);
    }
    assert.equal(resolveGradingSystem().code, 'IT');
    assert.equal(resolveGradingSystem(null).code, 'IT');
    assert.equal(resolveGradingSystem({ country: 'UNKNOWN' }).code, 'IT');
    assert.equal(resolveGradingSystem('DE').code, 'DE');
    const resolved = resolveGradingSystem('US');
    assert.equal(resolveGradingSystem(resolved), resolved);
  });

  it('validates and interprets inverted German grading scale (DE 1.0–5.0, pass <= 4.0)', () => {
    const de = resolveGradingSystem('DE');
    assert.equal(de.direction, 'desc');
    assert.equal(de.creditLabel, 'ECTS');
    assert.equal(de.midtermLabel, 'Teilprüfung');
    assert.equal(de.studentIdLabel, 'Matrikelnummer / Student ID');

    // Rejected inputs (e.g., typing Italian 28 or out of bounds)
    assert.equal(parseGradeInput('28', de).valid, false);
    assert.equal(parseGradeInput('28', de).outOfRange, true);
    assert.equal(parseGradeInput('0.5', de).valid, false);
    assert.equal(parseGradeInput('5.1', de).valid, false);
    assert.equal(parseGradeInput('-1', de).valid, false);
    assert.equal(parseGradeInput('abc', de).valid, false);

    // Accepted inputs (dot or comma decimals)
    const p14 = parseGradeInput('1.4', de);
    assert.equal(p14.valid, true);
    assert.equal(p14.value, 1.4);
    const p18 = parseGradeInput('1,8', de);
    assert.equal(p18.valid, true);
    assert.equal(p18.value, 1.8);

    // Pass/fail boundary (lower is better, <= 4.0 passes)
    assert.equal(isGradePassing(1.4, de), true);
    assert.equal(isGradePassing(4.0, de), true);
    assert.equal(isGradePassing(4.1, de), false);
    assert.equal(isGradePassing(5.0, de), false);
    assert.equal(isGradeInRange(28, de), false);

    // Display formatting
    assert.equal(formatGradeValue(1, de), '1.0');
    assert.equal(formatGradeValue(1.4, de), '1.4');
    assert.equal(formatAveragePrimary(1.4, de), '1.40');

    // Classification bands
    assert.equal(computeSecondarySummary([], 1.4, de).text, 'Sehr gut');
    assert.equal(computeSecondarySummary([], 2.2, de).text, 'Gut');
    assert.equal(computeSecondarySummary([], 3.1, de).text, 'Befriedigend');
    assert.equal(computeSecondarySummary([], 4.0, de).text, 'Ausreichend');
    assert.equal(computeSecondarySummary([], 4.5, de).text, 'Nicht ausreichend');
  });

  it('parses US and Canadian letter grades (case-insensitive) and numeric GPA values', () => {
    const us = resolveGradingSystem('US');
    const ca = resolveGradingSystem('CA');
    assert.equal(us.archetype, 'letter-gpa');
    assert.equal(US_LETTER_GRADES[0].letter, 'A+');
    assert.equal(US_LETTER_GRADES[US_LETTER_GRADES.length - 1].letter, 'F');

    assert.deepEqual(parseGradeInput('a-', us), {
      valid: true,
      isEmpty: false,
      value: 3.7,
      outOfRange: false,
    });
    assert.deepEqual(parseGradeInput('B+', us), {
      valid: true,
      isEmpty: false,
      value: 3.3,
      outOfRange: false,
    });
    assert.deepEqual(parseGradeInput('f', us), {
      valid: true,
      isEmpty: false,
      value: 0,
      outOfRange: false,
    });
    assert.deepEqual(parseGradeInput('3,7', us), {
      valid: true,
      isEmpty: false,
      value: 3.7,
      outOfRange: false,
    });
    assert.deepEqual(parseGradeInput('4.0', us), {
      valid: true,
      isEmpty: false,
      value: 4,
      outOfRange: false,
    });
    assert.deepEqual(parseGradeInput('0', us), {
      valid: true,
      isEmpty: false,
      value: 0,
      outOfRange: false,
    });

    assert.equal(parseGradeInput('4.1', us).valid, false);
    assert.equal(parseGradeInput('E', us).valid, false);
    assert.equal(parseGradeInput('28', us).valid, false);

    assert.equal(isGradePassing(0.7, us), true); // D- passes
    assert.equal(isGradePassing(0, us), false); // F fails

    assert.equal(formatGradeValue(3.7, us), 'A- (3.7)');
    assert.equal(formatGradeValue(3.7, us, { forInput: true }), 'A-');
    assert.equal(formatGradeValue(3.45, us), '3.45/4.0');
    assert.equal(formatGradeValue(3.45, us, { forInput: true }), '3.45');

    assert.equal(computeSecondarySummary([], 3.92, us).text, 'Summa Cum Laude');
    assert.equal(computeSecondarySummary([], 3.75, ca).text, "Dean's List");
    assert.equal(computeSecondarySummary([], 1.8, ca).text, 'Academic Probation');
  });

  it('computes UK honours bands and Australian per-course 7-point GPA separately from WAM', () => {
    const gb = resolveGradingSystem('GB');
    assert.equal(gb.creditLabel, 'Credits');
    assert.equal(gb.defaultTargetCredits, 360);
    assert.equal(gb.defaultCourseCredits, 20);
    assert.equal(formatGradeValue(72.5, gb), '72.5%');
    assert.equal(isGradePassing(40, gb), true);
    assert.equal(isGradePassing(39.9, gb), false);
    assert.equal(computeSecondarySummary([], 72.5, gb).text, 'First-Class (1st)');
    assert.equal(computeSecondarySummary([], 64, gb).text, 'Upper Second (2:1)');

    const au = resolveGradingSystem('AU');
    assert.equal(au.creditLabel, 'CP');
    // Equal-credit 81% (HD=7) and 79% (D=6): WAM = 80%, per-course 7-pt GPA = 6.50 / 7.0 (not 7.0)
    const secEqual = computeSecondarySummary(
      [
        { grade: 81, cfu: 6 },
        { grade: 79, cfu: 6 },
      ],
      80,
      au
    );
    assert.equal(secEqual.value, 6.5);
    assert.equal(secEqual.text, 'HD · 6.50 / 7.0 GPA');

    // Failing 40% (0 pts) lowers both WAM and 7-pt GPA
    const secWithFail = computeSecondarySummary(
      [
        { grade: 80, cfu: 6 },
        { grade: 40, cfu: 6 },
      ],
      60,
      au
    );
    assert.equal(secWithFail.value, 3.5);
    assert.equal(secWithFail.text, 'C · 3.50 / 7.0 GPA');
  });

  it('covers FR, ES, NL, CH presets accurately', () => {
    const fr = resolveGradingSystem('FR');
    assert.equal(fr.midtermLabel, 'Partiel');
    assert.equal(isGradePassing(10, fr), true);
    assert.equal(isGradePassing(9.9, fr), false);
    assert.equal(computeSecondarySummary([], 16.2, fr).text, 'Très Bien');

    const es = resolveGradingSystem('ES');
    assert.equal(es.midtermLabel, 'Parcial');
    assert.equal(es.defaultTargetCredits, 240);
    assert.equal(isGradePassing(5, es), true);
    assert.equal(computeSecondarySummary([], 9.2, es).text, 'Sobresaliente');

    const nl = resolveGradingSystem('NL');
    assert.equal(nl.midtermLabel, 'Deeltentamen');
    assert.equal(isGradeInRange(0.5, nl), false);
    assert.equal(isGradePassing(5.5, nl), true);
    assert.equal(computeSecondarySummary([], 8.1, nl).text, 'Cum Laude');

    const ch = resolveGradingSystem('CH');
    assert.equal(ch.studentIdLabel, 'Legi / Student ID');
    assert.equal(isGradePassing(4.0, ch), true);
    assert.equal(isGradePassing(3.9, ch), false);
    assert.equal(computeSecondarySummary([], 5.6, ch).text, 'Excellent');
  });

  it('validates custom scales, strips XSS markup, and supports custom ascending/descending scales', () => {
    const badBounds = validateCustomGradingInput({
      min: 10,
      max: 5,
      passing: 6,
      direction: 'asc',
    });
    assert.equal(badBounds.valid, false);

    const badPass = validateCustomGradingInput({
      min: 1,
      max: 5,
      passing: 6,
      direction: 'desc',
    });
    assert.equal(badPass.valid, false);

    const sanitized = sanitizeCustomGrading({
      countryName: '<script>alert(1)</script>Poland',
      direction: 'desc',
      min: 1,
      max: 5,
      passing: 3,
      isPercentage: false,
      creditLabel: '<b>ECTS</b>',
      midtermLabel: '<img src=x onerror=alert(1)>Colloquium',
    });
    assert.equal(sanitized.countryName, 'Poland');
    assert.equal(sanitized.creditLabel, 'ECTS');
    assert.equal(sanitized.midtermLabel, 'Colloquium');

    const customInv = resolveGradingSystem({ country: 'CUSTOM', customGrading: sanitized });
    assert.equal(customInv.direction, 'desc');
    assert.equal(isGradePassing(2.5, customInv), true);
    assert.equal(isGradePassing(3.0, customInv), true);
    assert.equal(isGradePassing(3.5, customInv), false);
    assert.equal(parseGradeInput('28', customInv).valid, false);

    const customPct = resolveGradingSystem({
      country: 'CUSTOM',
      customGrading: {
        ...DEFAULT_CUSTOM_GRADING,
        countryName: 'Brazil',
        direction: 'asc',
        min: 0,
        max: 100,
        passing: 60,
        isPercentage: true,
        creditLabel: 'Créditos',
        midtermLabel: 'Prova',
      },
    });
    assert.equal(customPct.archetype, 'percentage');
    assert.equal(formatGradeValue(75, customPct), '75%');
    assert.equal(isGradePassing(59, customPct), false);
    assert.equal(isGradePassing(60, customPct), true);
    assert.ok(getGradeValidationError(customPct).includes('0'));
    assert.ok(formatScaleSummary(customPct).includes('Brazil'));
    assert.equal(
      formatDashboardGradeSummary({ weightedAverage: 75, secondarySummaryText: 'Pass' }, customPct),
      '75.0% (Pass)'
    );
  });

  it('wires global country selectors, custom scale panels, dynamic labels, and firestore rules across HTML & app.js', () => {
    const repoRoot = path.resolve(import.meta.dirname || '.', '../..');
    const loginHtml = fs.readFileSync(path.join(repoRoot, 'pages/login.html'), 'utf8');
    const settingsHtml = fs.readFileSync(path.join(repoRoot, 'pages/settings-general.html'), 'utf8');
    const dashboardHtml = fs.readFileSync(path.join(repoRoot, 'pages/dashboard.html'), 'utf8');
    const coursesHtml = fs.readFileSync(path.join(repoRoot, 'pages/courses.html'), 'utf8');
    const assignmentsHtml = fs.readFileSync(path.join(repoRoot, 'pages/assignments.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(repoRoot, 'src/app.js'), 'utf8');
    const rules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');

    assert.ok(loginHtml.includes('id="auth-reg-country"'));
    assert.ok(loginHtml.includes('id="auth-reg-custom-grading"'));
    assert.ok(settingsHtml.includes('id="set-country"'));
    assert.ok(settingsHtml.includes('id="set-grading-summary"'));
    assert.ok(settingsHtml.includes('id="set-custom-grading"'));
    assert.ok(dashboardHtml.includes('id="summary-cfu-label"'));
    assert.ok(dashboardHtml.includes('id="summary-grade-label"'));
    assert.ok(coursesHtml.includes('id="courses-th-secondary-metric"'));
    assert.ok(assignmentsHtml.includes('id="grade-suggestions"'));
    assert.ok(dashboardHtml.includes('id="grade-suggestions"'));

    for (const fn of [
      'resolveGradingSystem',
      'applyGradingSystemToSharedModals',
      'syncRegisterCountryFields',
      'syncSettingsCountryUI',
      'formatDashboardGradeSummary',
      'validateCustomGradingInput',
    ]) {
      assert.ok(appJs.includes(fn), `src/app.js must wire ${fn}`);
    }

    assert.ok(rules.includes('isValidCustomGrading'));
  });
});
