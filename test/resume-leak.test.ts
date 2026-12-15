// Issue #281, Q36: only the resume PDF names an employer. No built HTML page,
// the MCP catalog or llms.txt may. The dist/ check needs a build, so it runs
// after `astro build` (see the `build` script) and skips when there is none.
//
// The current employer is not named anywhere in this repository, the PDF
// included (src/data/resume.json describes it neutrally). This test guards
// against the name coming back, by the SHA-256 of the lower-cased word, so the
// guard itself does not spell it out.
// Scope: accidental reintroduction only; deliberate obfuscation is out of scope.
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

// SHA-256 (hex) of each lower-cased distinctive word of the current employer.
const HASHED_WORDS = new Set(['ad287387ceb3f8d64a9536071dde549c5d3572ac892781d3461f9119c35a74d7']);

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// Lower-cased words of the text: runs of letters, split on everything else.
const words = (text: string) => text.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);

function leaks(text: string, hashed: Set<string> = HASHED_WORDS): string[] {
  return [
    ...(words(text).some((w) => hashed.has(sha256(w))) ? ['the current employer'] : []),
    ...TERMS.filter(([, re]) => re.test(text)).map(([name]) => name),
  ];
}

test('leak matching needs no dist/: whole words, hashed ones case-insensitively', () => {
  const acme = new Set([sha256('acme')]);
  assert.deepEqual(leaks('Acme Group', acme), ['the current employer']);
  assert.deepEqual(leaks('ACME_corp', acme), ['the current employer']);
  assert.deepEqual(leaks('Acmeist', acme), []);
  assert.deepEqual(leaks('worked at Magnit.'), ['Magnit']);
  assert.deepEqual(leaks('ITM — the IT company'), ['ITM']);
  assert.deepEqual(leaks('order of Magnitude'), []);
  assert.deepEqual(leaks('SUBMITMENT'), []);
});

// Every string in a parsed JSON value, keys included, after JSON decoding.
function jsonStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(jsonStrings);
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => [k, ...jsonStrings(v)]);
  }
  return [];
}

test('the resume source does not name the current employer', () => {
  const data = JSON.parse(readFileSync(path.join(ROOT, 'src/data/resume.json'), 'utf8'));
  const hits = jsonStrings(data).flatMap((s) => words(s)).filter((w) => HASHED_WORDS.has(sha256(w)));
  assert.equal(hits.length, 0, 'src/data/resume.json names the current employer');
});

test('no employer name appears in any HTML page, the MCP catalog or llms.txt', { skip }, () => {
  const others = ['mcp-catalog.json', 'llms.txt'].map((f) => path.join(DIST, f));
  for (const f of others) assert.ok(existsSync(f), `${path.relative(ROOT, f)} is missing`);
  const files = [...htmlFiles(DIST), ...others];
  assert.ok(files.length > 2);
  for (const file of files) {
    for (const name of leaks(readFileSync(file, 'utf8'))) {
      assert.fail(`${path.relative(ROOT, file)} names ${name}`);
    }
  }
});
