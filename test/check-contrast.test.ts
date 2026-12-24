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

test('a later override wins, in short hex too, and a value the script cannot measure is a problem', () => {
  const after = (value: string) =>
    siteCssText.replace('--surface-fg: #f6f5f2;', `--surface-fg: #f6f5f2;\n  --surface-fg: ${value};`);
  assert.equal(parseSiteTokens(after('#111')).get('dark:surface-fg'), '#111111');
  for (const value of ['#111', 'rgb(17 17 17)', 'var(--surface-bg)']) {
    assert.ok(contentLinkProblems({ siteCssText: after(value) }).length > 0, value);
  }
  const important = siteCssText.replace('--surface-fg: #f6f5f2;', '--surface-fg: #111 !important;\n  --surface-fg: #f6f5f2;');
  assert.ok(contentLinkProblems({ siteCssText: important }).length > 0);
  const laterBlock = `${siteCssText}\n:root:not([data-theme='light']) { --surface-fg: #111 }\n`;
  assert.ok(contentLinkProblems({ siteCssText: laterBlock }).length > 0);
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
