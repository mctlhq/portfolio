// Issue #281, Q36: only the resume PDF names an employer. No built HTML page,
// the MCP catalog or llms.txt may. Needs dist/, so it runs after `astro build`
// (see the `build` script) and skips when there is none.
//
// The current employer is not named anywhere in this repository, the PDF
// included (src/data/resume.json describes it neutrally). This test still
// guards against it coming back, by the SHA-256 of the whole word, so the
// guard itself does not spell it out.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const skip = existsSync(path.join(DIST, 'index.html')) ? false : 'dist/ is absent: run npm run build first';

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...htmlFiles(full));
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const TERMS: [string, RegExp][] = [
  ['Magnit', /\bMagnit\b/],
  ['ITM', /\bITM\b/],
];

// label -> SHA-256 (hex) of the exact whole word that must not appear.
const HASHED_TERMS: [string, string][] = [
  ['the current employer', '848a491ee10f0e4b5f1fb33e580fa68050b07df97c5945c61ccecde1cd4a967f'],
];

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function leaks(text: string, hashed: [string, string][] = HASHED_TERMS): string[] {
  const words = new Set((text.match(/\w+/g) ?? []).map(sha256));
  return [
    ...hashed.filter(([, h]) => words.has(h)).map(([name]) => name),
    ...TERMS.filter(([, re]) => re.test(text)).map(([name]) => name),
  ];
}

test('leak matching is whole-word and needs no dist/', () => {
  assert.deepEqual(leaks('worked at Magnit.'), ['Magnit']);
  const acme: [string, string][] = [['Acme', sha256('Acme')]];
  assert.deepEqual(leaks('Acme Group', acme), ['Acme']);
  assert.deepEqual(leaks('Acmeist', acme), []);
  assert.deepEqual(leaks('acme', acme), []);
  assert.equal(HASHED_TERMS.length, 1);
  assert.deepEqual(leaks('ITM \u2014 the IT company'), ['ITM']);
  assert.deepEqual(leaks('order of Magnitude'), []);
  assert.deepEqual(leaks('SUBMITMENT'), []);
  assert.deepEqual(leaks('ITMX'), []);
});

test('the resume source does not name the current employer', () => {
  const text = readFileSync(path.join(ROOT, 'src/data/resume.json'), 'utf8');
  assert.deepEqual(leaks(text).filter((n) => HASHED_TERMS.some(([label]) => label === n)), []);
});

test('no employer name appears in any HTML page, the MCP catalog or llms.txt', { skip }, () => {
  const others = ['mcp-catalog.json', 'llms.txt'].map((f) => path.join(DIST, f));
  for (const f of others) assert.ok(existsSync(f), `${path.relative(ROOT, f)} is missing`);
  const files = [...htmlFiles(DIST), ...others];
  assert.ok(files.length > 2);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const name of leaks(text)) {
      assert.fail(`${path.relative(ROOT, file)} names ${name}`);
    }
  }
});
