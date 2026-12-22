import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SLOT_END,
  DEFAULT_SLOT_START,
  formatCourseTerm,
  formatProgramLength,
  formatScheduleSlots,
  getDefaultProgramYears,
  parseProgramLengthYears,
  parseScheduleStringToSlots,
  resolveAvailableCourseYears,
  sanitizeScheduleSlots,
  validateScheduleSlots,
} from './courseMetadata.js';

describe('Program length & course term metadata', () => {
  it('returns sensible default program lengths by country code', () => {
    assert.equal(getDefaultProgramYears('IT'), 3);
    assert.equal(getDefaultProgramYears('US'), 4);
    assert.equal(getDefaultProgramYears('ca'), 4);
    assert.equal(getDefaultProgramYears('ES'), 4);
    assert.equal(getDefaultProgramYears('UNKNOWN'), 3);
  });

  it('formats program length strings cleanly', () => {
    assert.equal(formatProgramLength(1), '1 year');
    assert.equal(formatProgramLength(3), '3 years');
    assert.equal(formatProgramLength(6), '6 years');
    assert.equal(formatProgramLength(99), '6 years');
    assert.equal(formatProgramLength(0), '1 year');
  });

  it('parses program length years from user profile metadata and raw values', () => {
    assert.equal(parseProgramLengthYears({ degreeLevel: '3 years' }), 3);
    assert.equal(parseProgramLengthYears({ degreeLevel: '1 year' }), 1);
    assert.equal(parseProgramLengthYears({ degreeLevel: '4' }), 4);
    assert.equal(parseProgramLengthYears({ programYears: 5 }), 5);
    assert.equal(parseProgramLengthYears({ degreeLevel: 'Bachelor' }), null);
    assert.equal(parseProgramLengthYears({}), null);
    assert.equal(parseProgramLengthYears(null), null);
    assert.equal(parseProgramLengthYears('7 years'), null);
  });

  it('resolves available course years from program length and existing course year', () => {
    assert.deepEqual(resolveAvailableCourseYears(3), [1, 2, 3]);
    assert.deepEqual(resolveAvailableCourseYears(4), [1, 2, 3, 4]);
    assert.deepEqual(resolveAvailableCourseYears(null), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(resolveAvailableCourseYears(3, 5), [1, 2, 3, 4, 5]);
  });

  it('formats course term label cleanly', () => {
    assert.equal(formatCourseTerm(2, 1), 'Year 2 · Sem 1');
    assert.equal(formatCourseTerm(4, 2), 'Year 4 · Sem 2');
    assert.equal(formatCourseTerm(undefined, undefined), 'Year 1 · Sem 1');
  });
});

describe('Weekly schedule slots sanitization, validation, formatting, and parsing', () => {
  it('sanitizes, deduplicates, and sorts schedule slots Monday through Sunday', () => {
    const cleaned = sanitizeScheduleSlots([
      { day: 'Friday', startTime: '14:00', endTime: '16:00' },
      { day: 'mon', startTime: '09:00', endTime: '11:00' },
      { day: 'mon', startTime: '10:00', endTime: '12:00' },
      { day: 'invalid', startTime: '08:00', endTime: '10:00' },
      { day: 'wed', startTime: 'bad', endTime: 'bad' },
    ]);

    assert.deepEqual(cleaned, [
      { day: 'mon', startTime: '10:00', endTime: '12:00' },
      { day: 'wed', startTime: DEFAULT_SLOT_START, endTime: DEFAULT_SLOT_END },
      { day: 'fri', startTime: '14:00', endTime: '16:00' },
    ]);
  });

  it('validates start and end times for each selected day', () => {
    assert.deepEqual(
      validateScheduleSlots([
        { day: 'mon', startTime: '09:00', endTime: '11:00' },
        { day: 'thu', startTime: '14:30', endTime: '16:00' },
      ]),
      { valid: true, error: '' }
    );

    const reversed = validateScheduleSlots([
      { day: 'tue', startTime: '14:00', endTime: '12:00' },
    ]);
    assert.equal(reversed.valid, false);
    assert.match(reversed.error, /Tuesday/);

    const equal = validateScheduleSlots([
      { day: 'wed', startTime: '10:00', endTime: '10:00' },
    ]);
    assert.equal(equal.valid, false);
    assert.match(equal.error, /Wednesday/);

    const malformed = validateScheduleSlots([
      { day: 'fri', startTime: '25:00', endTime: '12:00' },
    ]);
    assert.equal(malformed.valid, false);
    assert.match(malformed.error, /Friday/);
  });

  it('formats schedule slots and falls back when empty', () => {
    assert.equal(formatScheduleSlots([]), 'Schedule TBA');
    assert.equal(
      formatScheduleSlots([
        { day: 'wed', startTime: '14:00', endTime: '16:00' },
        { day: 'mon', startTime: '09:00', endTime: '11:00' },
      ]),
      'Mon 09:00–11:00, Wed 14:00–16:00'
    );
  });

  it('parses formatted strings and legacy schedule strings into structured slots', () => {
    const formatted = 'Mon 09:00–11:00, Wed 14:00–16:00';
    const parsed = parseScheduleStringToSlots(formatted);
    assert.deepEqual(parsed, [
      { day: 'mon', startTime: '09:00', endTime: '11:00' },
      { day: 'wed', startTime: '14:00', endTime: '16:00' },
    ]);
    assert.equal(formatScheduleSlots(parsed), formatted);

    assert.deepEqual(parseScheduleStringToSlots('Tue, Thu 11:00'), [
      { day: 'tue', startTime: '11:00', endTime: '13:00' },
      { day: 'thu', startTime: '11:00', endTime: '13:00' },
    ]);

    assert.deepEqual(parseScheduleStringToSlots('Schedule TBA'), []);
    assert.deepEqual(parseScheduleStringToSlots(''), []);
  });
});
