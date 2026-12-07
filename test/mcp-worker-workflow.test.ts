// Structural assertions over .github/workflows/mcp-worker.yml -- text checks
// and a step splitter, no YAML parser (same style as
// test/weekly-refresh-workflow.test.ts).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const workflow = readFileSync(`${ROOT}.github/workflows/mcp-worker.yml`, 'utf8');
const jobsAt = workflow.indexOf('\njobs:\n');
const deployAt = workflow.indexOf('\n  deploy:\n');
const rollbackAt = workflow.indexOf('\n  rollback:\n');
const deployJob = workflow.slice(deployAt, rollbackAt);
const rollbackJob = workflow.slice(rollbackAt);

const stepsOf = (job: string) =>
  job.slice(job.indexOf('    steps:\n') + '    steps:\n'.length).split(/^(?=      - )/m).filter((s) => s.startsWith('      - '));
const deploySteps = stepsOf(deployJob);

test('triggers are exactly release published and workflow_dispatch with version_id', () => {
  const on = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:'));
  assert.match(on, /\n  release:\n    types: \[published\]\n/);
  assert.match(on, /\n  workflow_dispatch:\n    inputs:\n      version_id:\n/);
  assert.deepEqual(on.match(/^  [a-z_]+:/gm), ['  release:', '  workflow_dispatch:']);
  assert.match(workflow, /\npermissions:\n  contents: read\n/);
  assert.match(
    workflow,
    /concurrency:\s*\n\s*group: mcp-worker-\$\{\{ github\.repository \}\}\s*\n\s*cancel-in-progress: false/,
  );
});

test('every job runs in cloudflare-production', () => {
  assert.ok(jobsAt > 0 && deployAt > jobsAt && rollbackAt > deployAt);
  assert.equal(workflow.match(/^ {4}environment: cloudflare-production$/gm)?.length, 2);
  assert.match(deployJob, /\n    environment: cloudflare-production\n/);
  assert.match(rollbackJob, /\n    environment: cloudflare-production\n/);
});

test('deploy checks out the release tag', () => {
  assert.match(deployJob, /ref: \$\{\{ github\.event\.release\.tag_name \}\}\n\s*persist-credentials: false/);
});

test('step order: upload, deploy, digest check', () => {
  const idx = (re: RegExp) => deploySteps.findIndex((s) => re.test(s));
  const upload = idx(/wrangler versions upload/);
  const deploy = idx(/wrangler versions deploy "\$VERSION_ID@100%"/);
  const verify = idx(/sha256sum/);
  assert.ok(upload >= 0 && deploy > upload && verify > deploy, `${upload} ${deploy} ${verify}`);
  const generate = idx(/node scripts\/build-mcp-catalog\.mjs/);
  const tests = idx(/node --test test\/mcp-\*\.test\.ts/);
  assert.ok(generate >= 0 && tests > generate && upload > tests);
});

test('digest step fetches the published catalog, is bounded and fails on mismatch', () => {
  const s = deploySteps.find((x) => /sha256sum/.test(x))!;
  assert.match(s, /https:\/\/dmitriimashkov\.com\/mcp-catalog\.json/);
  assert.match(s, /seq 1 60/);
  assert.match(s, /sleep 30/);
  assert.match(s, /::error::/);
  assert.match(s, /exit 1\s*$/);
  assert.doesNotMatch(s, /CLOUDFLARE_/);
});

test('rollback validates a UUID and only deploys the given version', () => {
  assert.match(rollbackJob, /\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}/);
  assert.match(rollbackJob, /VERSION_ID: \$\{\{ inputs\.version_id \}\}/);
  assert.match(rollbackJob, /wrangler versions deploy "\$VERSION_ID@100%" --config worker\/wrangler\.json -y/);
  for (const line of rollbackJob.split('\n').filter((l) => l.includes('inputs.version_id'))) {
    assert.match(line, /^ {10}VERSION_ID: /, 'the input is only ever passed through env');
  }
  assert.doesNotMatch(rollbackJob, /gh workflow run|mctl-gitops|release-deploy|versions upload/);
});

test('never runs wrangler deploy or triggers', () => {
  assert.doesNotMatch(workflow, /wrangler deploy/);
  assert.doesNotMatch(workflow, /triggers/);
});

test('Cloudflare credentials appear only in step-level env', () => {
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
    const lines = workflow.split('\n').filter((l) => l.includes(name));
    assert.ok(lines.length > 0);
    for (const l of lines) assert.match(l, /^ {10}[A-Z_]+: /, l);
  }
  const top = workflow.slice(0, jobsAt);
  assert.doesNotMatch(top, /CLOUDFLARE_/);
  for (const job of [deployJob, rollbackJob]) {
    const head = job.slice(0, job.indexOf('    steps:\n'));
    assert.doesNotMatch(head, /CLOUDFLARE_/);
  }
  for (const s of [...deploySteps, ...stepsOf(rollbackJob)]) {
    if (/CLOUDFLARE_/.test(s)) assert.match(s, /wrangler versions (upload|deploy)/);
  }
});

test('release-please.yml does not mention mcp-worker', () => {
  assert.doesNotMatch(readFileSync(`${ROOT}.github/workflows/release-please.yml`, 'utf8'), /mcp-worker/);
});
