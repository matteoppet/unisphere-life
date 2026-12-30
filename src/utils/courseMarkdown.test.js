import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import katex from 'katex';
import {
  BARE_LATEX_SYMBOLS,
  MAX_COURSE_NOTES_LENGTH,
  getMarkdownStats,
  insertMarkdownBlock,
  insertMarkdownSnippet,
  isInsideMathContext,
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

  test('parses multi-level headings (#, ##, ###, ####), consecutive headings, and trailing hashes', () => {
    const md = [
      '# Main Title #',
      '## Section Two ##',
      '### Subsection Three',
      '#### Deep Heading ###',
      'Body text',
    ].join('\n');

    const blocks = parseCourseMarkdown(md);
    assert.equal(blocks.length, 5);
    assert.deepEqual(
      blocks.slice(0, 4).map((b) => ({ type: b.type, level: b.level, text: b.text })),
      [
        { type: 'heading', level: 1, text: 'Main Title' },
        { type: 'heading', level: 2, text: 'Section Two' },
        { type: 'heading', level: 3, text: 'Subsection Three' },
        { type: 'heading', level: 4, text: 'Deep Heading' },
      ]
    );
    assert.equal(blocks[4].type, 'paragraph');
    assert.equal(blocks[4].text, 'Body text');
  });

  test('insertMarkdownBlock supports h1/h2/h3 and math for both cursor and selection', () => {
    const h1Empty = insertMarkdownBlock('', 'h1');
    assert.equal(h1Empty.nextMarkdown, '# Heading 1');

    const h2Wrap = insertMarkdownBlock('Intro\n### Old Title\nBody', 'h2', 6, 19);
    assert.equal(h2Wrap.nextMarkdown, 'Intro\n## Old Title\nBody');

    const h3Wrap = insertMarkdownBlock('Topic', 'h3', 0, 5);
    assert.equal(h3Wrap.nextMarkdown, '### Topic');

    const mathInlineWrap = insertMarkdownBlock('Value x^2 here', 'math', 6, 9);
    assert.equal(mathInlineWrap.nextMarkdown, 'Value $x^2$ here');

    const mathMultiWrap = insertMarkdownBlock('a = 1\nb = 2', 'math', 0, 11);
    assert.equal(mathMultiWrap.nextMarkdown, '$$\na = 1\nb = 2\n$$');

    const mathEmpty = insertMarkdownBlock('Top', 'math');
    assert.ok(mathEmpty.nextMarkdown.includes('$$\n\\sum_{i=1}^{n} x_i = \\frac{n(n+1)}{2}\n$$'));
  });

  test('parses block math ($$...$$ and \\[...\\]) single/multi-line and splits paragraphs before math', () => {
    const md = [
      'Intro paragraph',
      '$$E = mc^2$$',
      'Next paragraph',
      '$$',
      '\\int_0^1 x^2 \\, dx = \\frac{1}{3}',
      '$$',
      '\\[a^2 + b^2 = c^2\\]',
      '\\[',
      'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
      '\\]',
    ].join('\n');

    const blocks = parseCourseMarkdown(md);
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['paragraph', 'math', 'paragraph', 'math', 'math', 'math']
    );
    assert.equal(blocks[0].text, 'Intro paragraph');
    assert.equal(blocks[1].expression, 'E = mc^2');
    assert.equal(blocks[2].text, 'Next paragraph');
    assert.equal(blocks[3].expression, '\\int_0^1 x^2 \\, dx = \\frac{1}{3}');
    assert.equal(blocks[4].expression, 'a^2 + b^2 = c^2');
    assert.equal(blocks[5].expression, 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');
  });

  test('parses inline math delimiters, escaped \\$, and ignores currency amounts', () => {
    const inlineTokens = parseInlineMarkdown(
      'Inline $x^2 + 1$, parens \\(y_1\\), display $$z^3$$, bracket \\[w\\], and cost $a + \\$b$.'
    );
    assert.deepEqual(
      inlineTokens.filter((t) => t.type === 'math'),
      [
        { type: 'math', text: 'x^2 + 1', display: false },
        { type: 'math', text: 'y_1', display: false },
        { type: 'math', text: 'z^3', display: true },
        { type: 'math', text: 'w', display: true },
        { type: 'math', text: 'a + \\$b', display: false },
      ]
    );

    const currencyTokens = parseInlineMarkdown('It costs $5 and $10 or $5+$10 total.');
    assert.equal(currencyTokens.some((t) => t.type === 'math'), false);
    assert.deepEqual(currencyTokens, [
      { type: 'text', text: 'It costs $5 and $10 or $5+$10 total.' },
    ]);
  });

  test('handles literal backslashes, escapes, Windows paths, and bare LaTeX commands', () => {
    assert.deepEqual(parseInlineMarkdown('Use \\\\ for backslash'), [
      { type: 'text', text: 'Use \\ for backslash' },
    ]);
    assert.deepEqual(parseInlineMarkdown('Literal \\*not italic\\* \\#hash \\$dollar \\`code\\` \\|pipe'), [
      { type: 'text', text: 'Literal *not italic* #hash $dollar `code` |pipe' },
    ]);
    assert.deepEqual(parseInlineMarkdown('Set diff A \\ B and path C:\\Users\\pi'), [
      { type: 'text', text: 'Set diff A \\ B and path C:\\Users\\pi' },
    ]);
    assert.deepEqual(parseInlineMarkdown('Double \\\\alpha stays literal'), [
      { type: 'text', text: 'Double \\alpha stays literal' },
    ]);

    const bareTokens = parseInlineMarkdown('Let \\alpha \\le \\infty \\Rightarrow x \\in \\mathbb{R}.');
    assert.deepEqual(
      bareTokens.filter((t) => t.type === 'math').map((t) => t.text),
      ['\\alpha', '\\le', '\\infty', '\\Rightarrow', '\\in', '\\mathbb{R}']
    );
  });

  test('preserves table columns when cells contain math pipes or escaped pipes', () => {
    const md = [
      '| Expr | Meaning | Notes |',
      '| --- | --- | --- |',
      '| $|x| \\le 1$ | Unit ball | $v = \\|u\\|$ |',
      '| A \\| B | Choice | `x|y` |',
    ].join('\n');

    const blocks = parseCourseMarkdown(md);
    assert.equal(blocks.length, 1);
    assert.equal(blocks[0].type, 'table');
    assert.deepEqual(blocks[0].rows, [
      ['$|x| \\le 1$', 'Unit ball', '$v = \\|u\\|$'],
      ['A | B', 'Choice', '`x|y`'],
    ]);
  });

  test('isInsideMathContext and insertMarkdownSnippet respect math, code, and escapes', () => {
    const text = 'Text $a + b$ mid $$c\nd$$ `not $math` \\$5 \\(e\\) \\[f\\]';
    assert.equal(isInsideMathContext(text, text.indexOf('x')), false);
    assert.equal(isInsideMathContext(text, text.indexOf('+')), true); // inside $a + b$
    assert.equal(isInsideMathContext(text, text.indexOf('mid')), false);
    assert.equal(isInsideMathContext(text, text.indexOf('\nd') + 1), true); // inside $$...$$
    assert.equal(isInsideMathContext(text, text.indexOf('math`')), false); // inside backticks
    assert.equal(isInsideMathContext(text, text.indexOf('5')), false); // after escaped \$
    assert.equal(isInsideMathContext(text, text.indexOf('e\\)')), true); // inside \(e\)
    assert.equal(isInsideMathContext(text, text.indexOf('f\\]')), true); // inside \[f\]

    const outside = insertMarkdownSnippet('Area = ', '\\frac{a}{b}', 7, 7, {
      wrapMathIfOutside: true,
    });
    assert.equal(outside.nextMarkdown, 'Area = $\\frac{a}{b}$');
    assert.equal(outside.cursorOffset, outside.nextMarkdown.length);

    const inside = insertMarkdownSnippet('Area = $$', '\\frac{a}{b}', 8, 8, {
      wrapMathIfOutside: true,
    });
    assert.equal(inside.nextMarkdown, 'Area = $\\frac{a}{b}$');
    assert.equal(inside.cursorOffset, 19);
  });

  test('every BARE_LATEX_SYMBOLS entry renders cleanly in KaTeX with throwOnError and trust: false', () => {
    assert.ok(BARE_LATEX_SYMBOLS.size > 50);
    assert.equal(BARE_LATEX_SYMBOLS.has('degree'), false);
    for (const cmd of BARE_LATEX_SYMBOLS) {
      const html = katex.renderToString(`\\${cmd}`, {
        throwOnError: true,
        strict: 'ignore',
        trust: false,
      });
      assert.ok(html.includes('katex'), `Expected KaTeX output for \\${cmd}`);
    }
  });

  test('CourseWorkspacePage removes # prefix from preview headings and wires H1/H2/H3 + MarkdownMath', () => {
    const repoRoot = path.resolve(import.meta.dirname || '.', '../..');
    const pageSrc = fs.readFileSync(
      path.join(repoRoot, 'src/pages/CourseWorkspacePage.tsx'),
      'utf8'
    );
    assert.equal(pageSrc.includes('"#".repeat(block.level)'), false);
    assert.ok(pageSrc.includes('MarkdownMath'));
    assert.ok(pageSrc.includes('data-heading-level={block.level}'));
    assert.ok(pageSrc.includes('# H1') && pageSrc.includes('## H2') && pageSrc.includes('### H3'));
    assert.ok(pageSrc.includes('Symbols'));
  });
});
