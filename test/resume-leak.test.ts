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

// label -> SHA-256 (hex) of the lower-cased whole word that must not appear.
// Matching is case-insensitive: every word is lower-cased before hashing.
const HASHED_TERMS: [string, string][] = [
  ['the current employer', 'ad287387ceb3f8d64a9536071dde549c5d3572ac892781d3461f9119c35a74d7'],
];

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function leaks(text: string, hashed: [string, string][] = HASHED_TERMS): string[] {
  const words = new Set((text.match(/\w+/g) ?? []).map((w) => sha256(w.toLowerCase())));
  return [
    ...hashed.filter(([, h]) => words.has(h)).map(([name]) => name),
    ...TERMS.filter(([, re]) => re.test(text)).map(([name]) => name),
  ];
}

test('leak matching is whole-word and needs no dist/', () => {
  assert.deepEqual(leaks('worked at Magnit.'), ['Magnit']);
  const acme: [string, string][] = [['Acme', sha256('acme')]];
  assert.deepEqual(leaks('Acme Group', acme), ['Acme']);
  assert.deepEqual(leaks('Acmeist', acme), []);
  assert.deepEqual(leaks('acme', acme), ['Acme']);
  assert.deepEqual(leaks('ACME corp', acme), ['Acme']);
  assert.equal(HASHED_TERMS.length, 1);
  assert.deepEqual(leaks('ITM \u2014 the IT company'), ['ITM']);
  assert.deepEqual(leaks('order of Magnitude'), []);
  assert.deepEqual(leaks('SUBMITMENT'), []);
  assert.deepEqual(leaks('ITMX'), []);
});

// Every string in a parsed JSON value, keys included, after JSON decoding,
// so an escape such as \u0041 cannot hide a word from the check.
function jsonStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(jsonStrings);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => [k, ...jsonStrings(v)]);
  }
  return [];
}

function hashedLeaksInJson(source: string, hashed: [string, string][] = HASHED_TERMS): string[] {
  const labels = new Set(hashed.map(([label]) => label));
  return jsonStrings(JSON.parse(source)).flatMap((s) => leaks(s, hashed).filter((n) => labels.has(n)));
}

test('the JSON check reads decoded values, so an escaped letter does not hide a word', () => {
  const acme: [string, string][] = [['Acme', sha256('acme')]];
  assert.deepEqual(hashedLeaksInJson('{"employer": "\\u0041cme Group"}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"\\u0041cme": 1}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"rows": [{"employer": "Acme"}]}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"employer": "\\u0061cme Group"}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"employer": "Acmeist"}', acme), []);
});

test('the resume source does not name the current employer', () => {
  const source = readFileSync(path.join(ROOT, 'src/data/resume.json'), 'utf8');
  assert.deepEqual(hashedLeaksInJson(source), []);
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
