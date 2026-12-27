import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownMessage } from '../../src/components/MarkdownMessage';
import {
  extractCodeLanguage,
  normalizeStreamingMarkdown,
  sanitizeMarkdownHref,
} from '../../src/utils/markdown';

test('sanitizeMarkdownHref allows safe schemes and blocks executable URIs', () => {
  assert.equal(sanitizeMarkdownHref('https://neuroavi67.github.io/QENTAVO-ORGANISATION-/'), 'https://neuroavi67.github.io/QENTAVO-ORGANISATION-/');
  assert.equal(sanitizeMarkdownHref('http://localhost:3000'), 'http://localhost:3000');
  assert.equal(sanitizeMarkdownHref('mailto:team@qentavo.org'), 'mailto:team@qentavo.org');
  assert.equal(sanitizeMarkdownHref('#summary'), '#summary');

  assert.equal(sanitizeMarkdownHref('javascript:alert(1)'), null);
  assert.equal(sanitizeMarkdownHref('  JaVaScRiPt:alert(1)'), null);
  assert.equal(sanitizeMarkdownHref('java\tscript:alert(1)'), null);
  assert.equal(sanitizeMarkdownHref('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeMarkdownHref('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeMarkdownHref('//evil.example.com'), null);
});

test('normalizeStreamingMarkdown closes incomplete code fences, math blocks, and trailing inline code only while streaming', () => {
  const partialFence = 'Here is a sample:\n```ts\nconst status = "active";';
  assert.equal(normalizeStreamingMarkdown(partialFence, false), partialFence);
  assert.equal(
    normalizeStreamingMarkdown(partialFence, true),
    'Here is a sample:\n```ts\nconst status = "active";\n```'
  );

  const partialInline = 'Run `npm run build';
  assert.equal(normalizeStreamingMarkdown(partialInline, true), 'Run `npm run build`');

  const partialMath = 'Total effort:\n$$\n\\sum_{i=1}^5 h_i';
  assert.equal(
    normalizeStreamingMarkdown(partialMath, true),
    'Total effort:\n$$\n\\sum_{i=1}^5 h_i\n$$'
  );

  assert.equal(extractCodeLanguage('hljs language-typescript'), 'typescript');
  assert.equal(extractCodeLanguage(undefined), null);
});

test('MarkdownMessage renders headings, bold, italic, nested lists, checklists, tables, code blocks, math, quotes, rules, and safe links cleanly', () => {
  const sampleMarkdown = [
    '# Weekly Executive Brief',
    '',
    '## Key Highlights',
    '',
    'This summary contains **Important** milestones and *Italic text* notes with `inline_code`.',
    '',
    '> Operational focus remains grounded in verified member updates.',
    '',
    '---',
    '',
    '- Primary deliverables',
    '  - Nested specification review',
    '  - Database verification',
    '1. First milestone',
    '2. Second milestone',
    '',
    '- [x] Completed RLS review',
    '- [ ] Pending final sign-off',
    '',
    '| Member | Tasks | Hours |',
    '| --- | ---: | ---: |',
    '| Atharv | 4 | 12.5 |',
    '| Salom | 3 | 9.0 |',
    '',
    '```typescript',
    'const summary = { active: true, totalHours: 21.5 };',
    '```',
    '',
    'Inline formula: $E = mc^2$',
    '',
    '$$',
    '\\sum_{i=1}^{n} x_i',
    '$$',
    '',
    'Read more at [QENTAVO Docs](https://neuroavi67.github.io/QENTAVO-ORGANISATION-/) or [Blocked](javascript:alert(1)).',
    '',
    '<script>alert("xss")</script>',
  ].join('\n');

  const html = renderToStaticMarkup(
    React.createElement(MarkdownMessage, { content: sampleMarkdown })
  );

  // Headings, emphasis, inline code, blockquote, divider
  assert.match(html, /<h1[^>]*>Weekly Executive Brief<\/h1>/);
  assert.match(html, /<h2[^>]*>Key Highlights<\/h2>/);
  assert.match(html, /<strong[^>]*>Important<\/strong>/);
  assert.match(html, /<em[^>]*>Italic text<\/em>/);
  assert.match(html, /<code[^>]*>inline_code<\/code>/);
  assert.match(html, /<blockquote[^>]*>/);
  assert.match(html, /<hr[^>]*\/>/);

  // Lists, nested lists, checklists
  assert.match(html, /<ul[^>]*>/);
  assert.match(html, /<ol[^>]*>/);
  assert.match(html, /Nested specification review/);
  assert.match(html, /type="checkbox"/);

  // Table with mobile overflow wrapper
  assert.match(html, /overflow-x-auto/);
  assert.match(html, /<table[^>]*>/);
  assert.match(html, /<th[^>]*>Member<\/th>/);
  assert.match(html, /<td[^>]*>Atharv<\/td>/);

  // Syntax-highlighted code block
  assert.match(html, /<pre[^>]*>/);
  assert.match(html, /language-typescript/);
  assert.match(html, /hljs-keyword/);

  // KaTeX math rendering
  assert.match(html, /class="katex"/);

  // Safe links vs neutralized XSS & raw HTML
  assert.match(html, /href="https:\/\/neuroavi67\.github\.io\/QENTAVO-ORGANISATION-\/"/);
  assert.equal(html.includes('javascript:alert(1)'), false);
  assert.equal(html.includes('<script>'), false);

  // Literal markdown syntax tokens should not leak as raw text around formatted words
  assert.equal(html.includes('**Important**'), false);
  assert.equal(html.includes('*Italic text*'), false);
  assert.equal(html.includes('# Weekly Executive Brief'), false);
});

test('MarkdownMessage handles long responses and incomplete streaming snippets without throwing', () => {
  const longSection = Array.from({ length: 25 }, (_, i) => `- Deliverable ${i + 1}: **Verified** status.`).join('\n');
  const streamingMarkdown = `# Live Stream\n\n${longSection}\n\n\`\`\`sql\nSELECT id, title FROM tasks WHERE status = 'active'`;

  const html = renderToStaticMarkup(
    React.createElement(MarkdownMessage, { content: streamingMarkdown, streaming: true })
  );

  assert.match(html, /<h1[^>]*>Live Stream<\/h1>/);
  assert.match(html, /Deliverable 25/);
  assert.match(html, /<pre[^>]*>/);
  assert.match(html, /language-sql/);
});
