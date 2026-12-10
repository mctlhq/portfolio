// Structural assertions over .github/workflows/agent-trailer-check.yml -- text
// checks, no YAML parser (same style as test/weekly-refresh-workflow.test.ts).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkTrailerPin } from './support/action-pins.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const workflow = readFileSync(`${ROOT}.github/workflows/agent-trailer-check.yml`, 'utf8');

test('triggers only on the four pull_request types', () => {
  assert.ok(
    workflow.includes(
      'on:\n  pull_request:\n    types: [opened, reopened, synchronize, ready_for_review]\n',
    ),
  );
});

test('top-level permissions are empty and the job grants only issues and pull-requests write', () => {
  assert.equal(workflow.match(/permissions:/g)?.length, 2);
  assert.match(workflow, /^permissions: \{\}$/m);
  assert.ok(
    workflow.includes('    permissions:\n      issues: write\n      pull-requests: write\n'),
  );
});

test('calls the reusable workflow at the pinned 40-hex SHA, exactly once', () => {
  checkTrailerPin(workflow);
});

const SHA = 'a'.repeat(40);
const TRAILER = 'uses: mctlhq/.github/.github/workflows/agent-trailer.yml';

test('trailer pin check accepts one well-formed line', () => {
  assert.equal(checkTrailerPin(`  ${TRAILER}@${SHA}\n`), `${TRAILER}@${SHA}`);
});

test('trailer pin check rejects a tag, a branch, a short SHA and two uses lines', () => {
  for (const ref of ['v1', 'main', SHA.slice(0, 7)]) {
    assert.throws(() => checkTrailerPin(`  ${TRAILER}@${ref}\n`), `${ref} must fail`);
  }
  assert.throws(() => checkTrailerPin(`  ${TRAILER}@${SHA}\n  ${TRAILER}@${SHA}\n`));
});

test('warn-only: no enforce and no with block', () => {
  assert.doesNotMatch(workflow, /enforce/);
  assert.doesNotMatch(workflow, /^\s*with\s*:/m);
});

test('stays a thin pass-through: no steps, runs-on or secrets', () => {
  assert.doesNotMatch(workflow, /^\s*steps\s*:/m);
  assert.doesNotMatch(workflow, /^\s*runs-on\s*:/m);
  assert.doesNotMatch(workflow, /^\s*secrets\s*:/m);
});
