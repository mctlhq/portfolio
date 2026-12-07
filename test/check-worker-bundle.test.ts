// R5: scripts/check-worker-bundle.mjs and its build.yml step.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT } from './support/mcp.ts';

const run = (content: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bundle-'));
  writeFileSync(path.join(dir, 'index.js'), content);
  return spawnSync('node', [`${ROOT}scripts/check-worker-bundle.mjs`, dir], { encoding: 'utf8' });
};

test('exactly 153600 bytes passes', () => {
  assert.equal(run('a'.repeat(153600)).status, 0);
});

test('153601 bytes fails', () => {
  assert.equal(run('a'.repeat(153601)).status, 1);
});

test('a bundle that carries zod or the SDK fails', () => {
  assert.equal(run('// node_modules/zod/v4/index.js\n').status, 1);
  assert.equal(run('// node_modules/@modelcontextprotocol/sdk/x.js\n').status, 1);
});

test('build.yml runs the check right after the offline bundle step with the same outdir', () => {
  const yml = readFileSync(`${ROOT}.github/workflows/build.yml`, 'utf8');
  const dry = yml.indexOf('- name: Worker bundles offline');
  const check = yml.indexOf('- name: Worker bundle is at most 150 KiB');
  assert.ok(dry >= 0 && check > dry);
  assert.match(yml.slice(dry, check), /--outdir "\$RUNNER_TEMP\/worker-bundle"/);
  assert.match(yml.slice(check), /node scripts\/check-worker-bundle\.mjs "\$RUNNER_TEMP\/worker-bundle"/);
});
