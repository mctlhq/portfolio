// Mutation-proof coverage for the content-link contrast checks in
// scripts/check-contrast.mjs (issue #55, Q2'). `contentLinkProblems` is pure
// and takes the stylesheet text as an argument, so this proves the three
// acceptance-criteria mutations in-process, with no subprocess and no temp
// files: the committed src/styles/site.css passes clean, and each of three
// hand-mutated in-memory copies -- the content-link colour reverted to the
// old UA default, :visited reverted to its old UA default, and the `main a`
// rule deleted outright -- reports at least one problem. A fourth mutation
// deletes the print `--accent` override and asserts the resulting 3.64:1
// failure is reported.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import {
  contentLinkProblems,
  contentLinkReport,
  parseContentLinkColours,
  parseSiteTokens,
} from '../scripts/check-contrast.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const siteCssText = readFileSync(path.join(ROOT, 'src/styles/site.css'), 'utf8');

test('contentLinkProblems is empty for the committed src/styles/site.css', () => {
  assert.deepEqual(contentLinkProblems({ siteCssText }), []);
});

// -- C1: report lines, previously computed and discarded --------------------

test('contentLinkReport yields one line per state and surface (three surfaces in dark and light, one in print)', () => {
  const report = contentLinkReport({ siteCssText });
  assert.equal(report.length, 3 * 3 + 3 * 3 + 3);
  for (const line of report) {
    assert.match(line, /\[(dark|light|print)\] .* = \d+\.\d\d:1 \(min 4\.5:1, text\)/);
  }
});

test('parseSiteTokens reads the overrides site.css declares, not the vendored tokens', () => {
  const t = parseSiteTokens(siteCssText);
  assert.equal(t.get('dark:accent'), '#f6f5f2');
  assert.equal(t.get('light:accent'), '#191a1c');
  assert.equal(t.get('dark:surface-bg'), '#111316');
  assert.equal(t.get('light:surface-bg'), '#faf9f6');
  assert.equal(t.get('print:accent'), '#191a1c');
});

test('changing an override in site.css changes what the script measures', () => {
  const mutated = siteCssText.replace('--surface-fg: #f6f5f2;', '--surface-fg: #222428;');
  assert.notEqual(mutated, siteCssText);
  assert.ok(contentLinkProblems({ siteCssText: mutated }).length > 0);
});

test('short hex is read, and a token that is not one plain hex declaration is a problem', () => {
  const declaration = '--surface-fg: #f6f5f2;';
  const swap = (text: string) => siteCssText.replace(declaration, text);
  assert.equal(parseSiteTokens(swap('--surface-fg: #fff;')).get('dark:surface-fg'), '#ffffff');
  const unmeasurable = [
    swap(`${declaration} --surface-fg: #111;`),
    swap(`${declaration} --surface-fg:;`),
    swap(`--surface-fg: #111 !important; ${declaration}`),
    swap('--surface-fg: rgb(17 17 17);'),
    swap(`--note: "; ${declaration}";`),
    swap(`${declaration} --surface-\\66 g: #111316;`),
    swap(`${declaration} body { margin: 0; } --surface-fg: #111316;`),
    swap('--surface-fg: var(--surface-bg);'),
    `${siteCssText}\n:root:not([data-theme='light']) { --surface-fg: #111 }\n`,
  ];
  for (const css of unmeasurable) {
    assert.equal(parseSiteTokens(css).get('dark:surface-fg'), undefined);
    assert.ok(contentLinkProblems({ siteCssText: css }).length > 0);
  }
});

test('a colour rule the script does not measure is a problem wherever it sits', () => {
  assert.deepEqual(contentLinkProblems({ siteCssText }), []);
  for (const extra of [
    ':root:not([data-theme=light]) { --surface-fg: #111316; }',
    'main a { --accent: #111316; }',
    '@media print { main a { color: #fff; } }',
    '@media screen, print { main a { color: #fff; } }',
    'main a { background-color: #111111; }',
    'main { background: var(--accent) }',
    'main p { opacity: 0.4; }',
    'main { p { margin: 0; } }',
    '@layer x { main { margin: 0; } }',
    '@supports (color: red) { :root { --accent: #111316; } }',
    '@media (min-width: 1px) { .chip { background: #111316; } }',
    'main a { margin: 0; } }',
    '@import "x.css";',
    'main a { COLOR: inherit; }',
    'main { BACKGROUND: #111316; }',
    'main { --note: fn(; --x: 1; ); }',
    'main { --note: [; --x: 1; ]; }',
    'main p { color: var(--accent-fg); }',
    '.cta-primary:active { color: var(--surface-fg); }',
    'main a.cta-primary:hover { color: var(--surface-fg); }',
    'main .block a:hover { color: var(--surface-fg); }',
    '.chip { color: var(--surface-fg-muted); }',
  ]) {
    assert.ok(contentLinkProblems({ siteCssText: `${siteCssText}\n${extra}\n` }).length > 0, extra);
  }
  for (const rule of [
    'main a { color: #fff; }',
    'main a { background-color: #111111; }',
    'main a { background-color: #111111; &:hover { text-decoration: underline; } }',
  ]) {
    const inPrint = siteCssText.replace('@media print {', `@media print { ${rule}`);
    assert.ok(contentLinkProblems({ siteCssText: inPrint }).length > 0, rule);
  }
  const darkPaper = siteCssText.replace('--surface-bg: #ffffff;', '--surface-bg: #111111;').replace('--surface-fg: #111111;', '--surface-fg: #ffffff;');
  assert.notEqual(darkPaper, siteCssText);
  assert.ok(contentLinkProblems({ siteCssText: darkPaper }).some((p) => p.includes('must be white')));
  const wrongScheme = siteCssText.replace('@media (prefers-color-scheme: light)', '@media (prefers-color-scheme: dark)');
  assert.notEqual(wrongScheme, siteCssText);
  assert.ok(contentLinkProblems({ siteCssText: wrongScheme }).length > 0);
});

test('parseContentLinkColours resolves the committed normal/visited/hover colours', () => {
  const parsed = parseContentLinkColours(siteCssText);
  assert.deepEqual(parsed.normal, { kind: 'var', name: '--surface-fg' });
  assert.deepEqual(parsed.visited, { kind: 'var', name: '--surface-fg' });
  assert.deepEqual(parsed.hover, { kind: 'var', name: '--surface-fg' });
});

test('reverting the content-link colour to #0000EE reports a problem', () => {
  const mutated = siteCssText.replace(/main a \{\n  color: var\(--surface-fg\);/, 'main a {\n  color: #0000EE;');
  assert.notEqual(mutated, siteCssText, 'mutation did not apply -- selector text drifted from the fixture');
  const problems = contentLinkProblems({ siteCssText: mutated });
  assert.ok(problems.length > 0);
});

test('reverting the :visited colour to #551A8B reports a problem', () => {
  const mutated = siteCssText.replace(
    'main a:visited:not(:hover) {\n  color: var(--surface-fg);\n}',
    'main a:visited:not(:hover) {\n  color: #551A8B;\n}',
  );
  assert.notEqual(mutated, siteCssText, 'mutation did not apply -- selector text drifted from the fixture');
  const problems = contentLinkProblems({ siteCssText: mutated });
  assert.ok(problems.length > 0);
});

test('deleting the `main a` rule outright reports a problem', () => {
  const mutated = siteCssText.replace(/main a \{\n  color: var\(--surface-fg\);\n[^}]*\}\n/, '');
  assert.notEqual(mutated, siteCssText, 'mutation did not apply -- selector text drifted from the fixture');
  const problems = contentLinkProblems({ siteCssText: mutated });
  assert.ok(problems.length > 0);
});

test('deleting the print override block reports problems', () => {
  const mutated = siteCssText.replace(/\n\s*\/\* :root:root:root[\s\S]*?:root:root:root \{[\s\S]*?\n  \}\n/, '\n');
  assert.notEqual(mutated, siteCssText, 'mutation did not apply -- print block text drifted from the fixture');
  const problems = contentLinkProblems({ siteCssText: mutated });
  assert.ok(problems.some((p) => p.includes('print')), `expected a print problem, got: ${problems.join('\n')}`);
});
