// R4: a cold request costs at most a third of what the 0.1.63 handler cost,
// measured in fresh processes in the same run on the same machine.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { ROOT } from './support/mcp.ts';

const RUNS = 5;
const NEW = `${ROOT}worker/index.mjs`;
const OLD = `${ROOT}test/support/mcp-baseline-0.1.63/index.mjs`;

function measure(module: string, method: string) {
  const out = { importUs: [] as number[], requestUs: [] as number[] };
  for (let i = 0; i < RUNS; i++) {
    const r = spawnSync('node', [`${ROOT}test/support/mcp-cold.mjs`, module, method], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(r.stdout);
    out.importUs.push(j.importUs);
    out.requestUs.push(j.requestUs);
  }
  return out;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const ms = (us: number) => (us / 1000).toFixed(2);

// R21: 0.1.63 had no resources, so resources/* are measured against its cold
// get_project, the same factor-3 bound.
const REFERENCE: Record<string, string> = { 'resources/read': 'get_project', 'resources/list': 'get_project' };

for (const method of ['initialize', 'tools/list', 'get_project', 'resources/read', 'resources/list']) {
  test(`cold ${method}: new request costs at most a third of 0.1.63`, (t) => {
    const next = measure(NEW, method);
    const old = measure(OLD, REFERENCE[method] ?? method);
    const n = median(next.requestUs);
    const o = median(old.requestUs);
    t.diagnostic(
      `${method}: request median new ${ms(n)} ms, 0.1.63 ${ms(o)} ms; import median new ${ms(median(next.importUs))} ms, 0.1.63 ${ms(median(old.importUs))} ms`,
    );
    assert.ok(n * 3 <= o, `new ${ms(n)} ms * 3 > 0.1.63 ${ms(o)} ms`);
  });
}
