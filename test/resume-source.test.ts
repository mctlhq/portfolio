// Issue #281, Q36: source-level guards for the resume PDF. The pdfkit pin and
// its dependency closure (no native or platform-gated package), and the rule
// that only scripts/render-resume.mjs reads the resume data file.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const lock = JSON.parse(readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

test('pdfkit is pinned to the exact version 0.21.0', () => {
  assert.equal(pkg.devDependencies.pdfkit, '0.21.0');
  assert.equal(lock.packages['node_modules/pdfkit'].version, '0.21.0');
});

test('nothing in the dependency closure of pdfkit is native or platform-gated', () => {
  const packages = lock.packages as Record<string, any>;
  const resolve = (from: string, name: string): string | undefined => {
    let base = from;
    for (;;) {
      const candidate = `${base}/node_modules/${name}`;
      if (packages[candidate]) return candidate;
      const idx = base.lastIndexOf('/node_modules/');
      if (idx < 0) break;
      base = base.slice(0, idx);
    }
    return packages[`node_modules/${name}`] ? `node_modules/${name}` : undefined;
  };
  const seen = new Set<string>();
  const queue = ['node_modules/pdfkit'];
  while (queue.length > 0) {
    const key = queue.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = packages[key];
    for (const name of Object.keys({ ...entry.dependencies, ...entry.peerDependencies })) {
      const next = resolve(key, name);
      assert.ok(next, `${key} depends on ${name}, which the lockfile does not resolve`);
      queue.push(next);
    }
  }
  assert.ok(seen.size > 1);
  for (const key of seen) {
    const entry = packages[key];
    assert.equal(entry.os, undefined, `${key} declares os`);
    assert.equal(entry.cpu, undefined, `${key} declares cpu`);
    assert.deepEqual(Object.keys(entry.optionalDependencies ?? {}), [], `${key} declares optionalDependencies`);
  }
});

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'generated') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...files(full));
    else if (/\.(m?[jt]s|astro|json|md|mdx|ya?ml|css|html)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('only scripts/render-resume.mjs references the resume data file', () => {
  const readers: string[] = [];
  for (const dir of ['src', 'scripts', 'worker']) {
    for (const file of files(path.join(ROOT, dir))) {
      if (readFileSync(file, 'utf8').includes('resume.json')) readers.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(readers, ['scripts/render-resume.mjs']);
});
