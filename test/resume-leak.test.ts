// Issue #281, Q36: only the resume PDF names an employer. No built HTML page,
// the MCP catalog or llms.txt may. Needs dist/, so it runs after `astro build`
// (see the `build` script) and skips when there is none.
import assert from 'node:assert/strict';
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
  ['Libertex', /\bLibertex\b/],
  ['Magnit', /\bMagnit\b/],
  ['ITM', /\bITM\b/],
];

function leaks(text: string): string[] {
  return TERMS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

test('leak matching is whole-word and needs no dist/', () => {
  assert.deepEqual(leaks('worked at Magnit.'), ['Magnit']);
  assert.deepEqual(leaks('Libertex Group'), ['Libertex']);
  assert.deepEqual(leaks('ITM \u2014 the IT company'), ['ITM']);
  assert.deepEqual(leaks('order of Magnitude'), []);
  assert.deepEqual(leaks('SUBMITMENT'), []);
  assert.deepEqual(leaks('ITMX'), []);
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
