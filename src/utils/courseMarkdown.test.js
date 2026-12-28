import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_COURSE_NOTES_LENGTH,
  getMarkdownStats,
  insertMarkdownBlock,
  parseCourseMarkdown,
  parseInlineMarkdown,
  sanitizeCourseNotesMarkdown,
  toggleMarkdownChecklistLine,
} from './courseMarkdown.js';

describe('courseMarkdown helpers', () => {
  test('sanitizeCourseNotesMarkdown preserves markdown syntax, removes scripts & controls, and caps length', () => {
    assert.equal(sanitizeCourseNotesMarkdown(null), '');
    assert.equal(sanitizeCourseNotesMarkdown(undefined), '');

    const dirty = '## Title\r\n> Quote with a < b\u0000\u0007\n<script>alert(1)</script><iframe src="x"></iframe>\nOK';
    const clean = sanitizeCourseNotesMarkdown(dirty);
    assert.equal(clean, '## Title\n> Quote with a < b\n\nOK');

    const huge = 'a'.repeat(MAX_COURSE_NOTES_LENGTH + 500);
    assert.equal(sanitizeCourseNotesMarkdown(huge).length, MAX_COURSE_NOTES_LENGTH);
  });

  test('parseCourseMarkdown parses headings, paragraphs, callouts, checklists, tables, code, lists, and dividers', () => {
    const sample = [
      '## Simplex Method',
      'First line',
      'second line.',
      '',
      '> **Strong Duality Theorem**',
      '> `c^T x* = b^T y*`',
      '',
      '### Checklist',
      '- [x] Review Ch 1',
      '* [ ] Practice past paper',
      '',
      '| Algorithm | Complexity | Focus |',
      '| --- | --- | --- |',
      '| Simplex | Poly avg | High |',
      '| Dijkstra | O((V+E) log V) | Low |',
      '',
      '```python',
      'print("hi")',
      '```',
      '',
      '- item one',
      '- item two',
      '',
      '1. step one',
      '2. step two',
      '',
      '---',
    ].join('\n');

    const blocks = parseCourseMarkdown(sample);
    assert.equal(blocks[0].type, 'heading');
    assert.equal(blocks[0].level, 2);
    assert.equal(blocks[0].text, 'Simplex Method');

    assert.equal(blocks[1].type, 'paragraph');
    assert.equal(blocks[1].text, 'First line second line.');

    assert.equal(blocks[2].type, 'callout');
    assert.equal(blocks[2].title, 'Strong Duality Theorem');
    assert.deepEqual(blocks[2].lines, ['`c^T x* = b^T y*`']);

    assert.equal(blocks[3].type, 'heading');
    assert.equal(blocks[3].level, 3);

    assert.equal(blocks[4].type, 'checklist');
    assert.deepEqual(blocks[4].items, [
      { checked: true, text: 'Review Ch 1', lineIndex: 8 },
      { checked: false, text: 'Practice past paper', lineIndex: 9 },
    ]);

    assert.equal(blocks[5].type, 'table');
    assert.deepEqual(blocks[5].headers, ['Algorithm', 'Complexity', 'Focus']);
    assert.equal(blocks[5].rows.length, 2);
    assert.deepEqual(blocks[5].rows[0], ['Simplex', 'Poly avg', 'High']);

    assert.equal(blocks[6].type, 'code');
    assert.equal(blocks[6].language, 'python');
    assert.equal(blocks[6].code, 'print("hi")');

    assert.equal(blocks[7].type, 'list');
    assert.equal(blocks[7].ordered, false);
    assert.deepEqual(blocks[7].items, ['item one', 'item two']);

    assert.equal(blocks[8].type, 'list');
    assert.equal(blocks[8].ordered, true);
    assert.deepEqual(blocks[8].items, ['step one', 'step two']);

    assert.equal(blocks[9].type, 'divider');
  });

  test('parseInlineMarkdown formats inline tokens and neutralizes unsafe URLs', () => {
    const tokens = parseInlineMarkdown(
      'See **bold**, *italic*, ~~old~~, `x=1`, [Docs](https://example.org), and [Bad](javascript:alert(1)).'
    );
    assert.ok(tokens.some((t) => t.type === 'bold' && t.text === 'bold'));
    assert.ok(tokens.some((t) => t.type === 'italic' && t.text === 'italic'));
    assert.ok(tokens.some((t) => t.type === 'strike' && t.text === 'old'));
    assert.ok(tokens.some((t) => t.type === 'code' && t.text === 'x=1'));
    assert.ok(tokens.some((t) => t.type === 'link' && t.text === 'Docs' && t.href === 'https://example.org/'));
    assert.ok(tokens.some((t) => t.type === 'text' && t.text === 'Bad'));
    assert.ok(!tokens.some((t) => t.type === 'link' && String(t.href || '').startsWith('javascript:')));
  });

  test('toggleMarkdownChecklistLine flips only the targeted checklist line', () => {
    const md = '### Tasks\n- [ ] One\n- [x] Two\n* [X] Three\nPlain line';
    const step1 = toggleMarkdownChecklistLine(md, 1);
    assert.equal(step1, '### Tasks\n- [x] One\n- [x] Two\n* [X] Three\nPlain line');
    const step2 = toggleMarkdownChecklistLine(step1, 2);
    assert.equal(step2, '### Tasks\n- [x] One\n- [ ] Two\n* [X] Three\nPlain line');
    const step3 = toggleMarkdownChecklistLine(step2, 3);
    assert.equal(step3, '### Tasks\n- [x] One\n- [ ] Two\n* [ ] Three\nPlain line');
    // Non-checklist line stays untouched
    assert.equal(toggleMarkdownChecklistLine(step3, 4), step3);
    // Out-of-bounds stays untouched
    assert.equal(toggleMarkdownChecklistLine(step3, 99), step3);
  });

  test('getMarkdownStats returns accurate counts for sections, tasks, lines, and UTF-8 bytes', () => {
    assert.deepEqual(getMarkdownStats(''), {
      sectionCount: 0,
      totalTasks: 0,
      completedTasks: 0,
      lineCount: 0,
      byteCount: 0,
    });
    const md = '## Intro\nHello\n### Todo\n- [x] Done\n- [ ] Open\n';
    const stats = getMarkdownStats(md);
    assert.equal(stats.sectionCount, 2);
    assert.equal(stats.totalTasks, 2);
    assert.equal(stats.completedTasks, 1);
    assert.equal(stats.lineCount, 6);
    assert.equal(stats.byteCount, Buffer.byteLength(md, 'utf8'));
  });

  test('insertMarkdownBlock appends cleanly and inserts at cursor position', () => {
    const fromEmpty = insertMarkdownBlock('', 'table');
    assert.ok(fromEmpty.nextMarkdown.includes('| Topic | Details | Notes |'));
    assert.equal(fromEmpty.cursorOffset, fromEmpty.nextMarkdown.length);

    const appended = insertMarkdownBlock('## Top', 'callout');
    assert.ok(appended.nextMarkdown.startsWith('## Top\n\n> **Key Note**'));

    const inserted = insertMarkdownBlock('Line A\nLine B', 'checklist', 6, 6);
    assert.ok(inserted.nextMarkdown.includes('Line A\n\n### Checklist\n- [ ] First task\n- [ ] Second task\n\nLine B'));
  });
});
