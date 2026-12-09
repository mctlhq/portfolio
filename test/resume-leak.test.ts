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

test('no employer name appears in any HTML page, the MCP catalog or llms.txt', { skip }, () => {
  const others = ['mcp-catalog.json', 'llms.txt'].map((f) => path.join(DIST, f));
  for (const f of others) assert.ok(existsSync(f), `${path.relative(ROOT, f)} is missing`);
  const files = [...htmlFiles(DIST), ...others];
  assert.ok(files.length > 2);
  const terms: [string, RegExp][] = [
    ['Libertex', /Libertex/],
    ['Magnit', /Magnit/],
    ['ITM', /\bITM\b/],
  ];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const [name, re] of terms) {
      assert.ok(!re.test(text), `${path.relative(ROOT, file)} names ${name}`);
    }
  }
});
