// Issue #281, Q36: only the resume PDF names an employer. No built HTML page,
// the MCP catalog or llms.txt may. Needs dist/, so it runs after `astro build`
// (see the `build` script) and skips when there is none.
//
// The current employer is not named anywhere in this repository, the PDF
// included (src/data/resume.json describes it neutrally). This test still
// guards against it coming back, by the SHA-256 of the lower-cased word, so the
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

// [label, length, SHA-256 (hex)] of a lower-cased word that must not appear
// anywhere. The text is folded first (fold() below): compatibility forms and
// accents are decomposed, common Cyrillic and Greek look-alikes map to their
// Latin letter, and everything that is then not an ASCII letter or digit is
// dropped -- spaces, punctuation, underscores, invisible characters and
// fillers alike (the guarded word is ASCII, so nothing else can be part of
// it). Each window of `length` characters of what remains is hashed, so
// case, separators, glued words and zero-width characters do not hide it.
const HASHED_TERMS: [string, number, string][] = [
  ['the current employer', 8, 'ad287387ceb3f8d64a9536071dde549c5d3572ac892781d3461f9119c35a74d7'],
];

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const LOOKALIKES: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x',
  і: 'i', ї: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ӏ: 'l',
  α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x',
};

function fold(text: string): string {
  const decomposed = text.normalize('NFKD').toLowerCase();
  let out = '';
  for (const ch of decomposed) {
    const mapped = LOOKALIKES[ch] ?? ch;
    if (/^[a-z0-9]$/.test(mapped)) out += mapped;
  }
  return out;
}

// Bidirectional controls (U+202E and friends) reorder what is displayed, so
// a word can be stored in any order and still render. Folding cannot undo
// that, so any such character is a finding in its own right; the reversed
// search below is kept as a second net for a fully reversed word.
const BIDI = 'a bidirectional control character';
const BIDI_RE = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

function hashedHits(text: string, hashed: [string, number, string][]): string[] {
  const folded = fold(text);
  const reversed = [...folded].reverse().join('');
  const found = (s: string, len: number, h: string) => {
    for (let i = 0; i + len <= s.length; i += 1) if (sha256(s.slice(i, i + len)) === h) return true;
    return false;
  };
  return [
    ...(BIDI_RE.test(text) ? [BIDI] : []),
    ...hashed.filter(([, len, h]) => found(folded, len, h) || found(reversed, len, h)).map(([name]) => name),
  ];
}

function leaks(text: string, hashed: [string, number, string][] = HASHED_TERMS): string[] {
  return [
    ...hashedHits(text, hashed),
    ...TERMS.filter(([, re]) => re.test(text)).map(([name]) => name),
  ];
}

test('leak matching needs no dist/: whole-word for TERMS, folded text at any position for hashed terms', () => {
  assert.deepEqual(leaks('worked at Magnit.'), ['Magnit']);
  const acme: [string, number, string][] = [['Acme', 4, sha256('acme')]];
  assert.deepEqual(leaks('Acme Group', acme), ['Acme']);
  assert.deepEqual(leaks('Acmeist', acme), ['Acme']);
  assert.deepEqual(leaks('Acme_Group', acme), ['Acme']);
  assert.deepEqual(leaks('theACMEgroup', acme), ['Acme']);
  assert.deepEqual(leaks('Ac me', acme), ['Acme']);
  assert.deepEqual(leaks('Ac\u200bme', acme), ['Acme']);
  assert.deepEqual(leaks('A-c.m_e', acme), ['Acme']);
  assert.deepEqual(leaks('\u0410\u0441m\u0435', acme), ['Acme']);
  assert.deepEqual(leaks('\uff21\uff43\uff4d\uff45', acme), ['Acme']);
  assert.deepEqual(leaks('Ac\u0301me', acme), ['Acme']);
  assert.deepEqual(leaks('Ac\u3164me', acme), ['Acme']);
  assert.deepEqual(leaks('Ac\u1160me', acme), ['Acme']);
  assert.deepEqual(leaks('Ac\u4e00\u0627me', acme), ['Acme']);
  assert.deepEqual(leaks('\u202eemcA\u202c Group', acme), [BIDI, 'Acme']);
  assert.deepEqual(leaks('Ac\u202eem\u202c Group', acme), [BIDI]);
  assert.deepEqual(leaks('Acme \u2067x\u2069', []), [BIDI]);
  assert.deepEqual(leaks('Acne', acme), []);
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

function hashedLeaksInJson(source: string, hashed: [string, number, string][] = HASHED_TERMS): string[] {
  const labels = new Set([BIDI, ...hashed.map(([label]) => label)]);
  return jsonStrings(JSON.parse(source)).flatMap((s) => leaks(s, hashed).filter((n) => labels.has(n)));
}

test('the JSON check reads decoded values, so an escaped letter does not hide a word', () => {
  const acme: [string, number, string][] = [['Acme', 4, sha256('acme')]];
  assert.deepEqual(hashedLeaksInJson('{"employer": "\\u0041cme Group"}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"\\u0041cme": 1}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"rows": [{"employer": "Acme"}]}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"employer": "\\u0061cme Group"}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"employer": "Acme_Group"}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"employer": "Ac\\u200bme Group"}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"employer": "Ac\\u3164me Group"}', acme), ['Acme']);
  assert.deepEqual(hashedLeaksInJson('{"employer": "Ac\\u202eem\\u202c Group"}', acme), [BIDI]);
  assert.deepEqual(hashedLeaksInJson('{"employer": "Other Group"}', acme), []);
});

test('the resume source does not name the current employer', () => {
  const source = readFileSync(path.join(ROOT, 'src/data/resume.json'), 'utf8');
  assert.deepEqual(hashedLeaksInJson(source), []);
});

// What a browser shows of an HTML page: tags removed (so markup inside a
// word does not split it) and character references decoded (so &#98; is a
// letter again). Named references other than the basic ones are dropped:
// most render as nothing or as punctuation, which fold() drops anyway.
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeRefs(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z][a-z0-9]*);/gi, (_, n) => NAMED[n.toLowerCase()] ?? '');
}
// A tag ends at the first `>` outside a quoted attribute value.
const TAG_RE = /<(?:[^>"']|"[^"]*"|'[^']*')*>/g;
function htmlText(html: string): string {
  return decodeRefs(html.replace(/<!--[\s\S]*?-->/g, '').replace(TAG_RE, ''));
}

// Every form a built file is checked in: the raw bytes, plus the displayed
// text of an HTML page or the decoded strings of a JSON file.
function viewsOf(file: string, raw: string): string[] {
  // The decoded raw page keeps attribute values (title, aria-label, alt),
  // which are exposed even though they are not body text.
  if (file.endsWith('.html')) return [raw, decodeRefs(raw), htmlText(raw)];
  if (file.endsWith('.json')) return [raw, ...jsonStrings(JSON.parse(raw))];
  return [raw];
}

test('a built HTML page is checked as displayed: markup and character references do not split a word', () => {
  const acme: [string, number, string][] = [['Acme', 4, sha256('acme')]];
  const seen = (html: string) => viewsOf('x.html', html).flatMap((v) => leaks(v, acme));
  assert.ok(seen('<p>Ac<span>me</span> Group</p>').includes('Acme'));
  assert.ok(seen('<p>A<!-- x -->cme</p>').includes('Acme'));
  assert.ok(seen('<p>Ac&#109;e and A&#x63;me</p>').includes('Acme'));
  assert.ok(seen('<p>Ac&shy;me</p>').includes('Acme'));
  assert.ok(seen('<p>Ac<span title="a>b">me</span></p>').includes('Acme'));
  assert.ok(seen('<p aria-label="A&#99;me Group">x</p>').includes('Acme'));
  assert.deepEqual(seen('<p>Other Group</p>'), []);
  assert.ok(viewsOf('x.json', '{"a": "Ac\\u006de"}').flatMap((v) => leaks(v, acme)).includes('Acme'));
});

test('no employer name appears in any HTML page, the MCP catalog or llms.txt', { skip }, () => {
  const others = ['mcp-catalog.json', 'llms.txt'].map((f) => path.join(DIST, f));
  for (const f of others) assert.ok(existsSync(f), `${path.relative(ROOT, f)} is missing`);
  const files = [...htmlFiles(DIST), ...others];
  assert.ok(files.length > 2);
  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    for (const name of new Set(viewsOf(file, raw).flatMap((v) => leaks(v)))) {
      assert.fail(`${path.relative(ROOT, file)} names ${name}`);
    }
  }
});
