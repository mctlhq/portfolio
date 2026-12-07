// R9, R10: validatePlatform accepts the real file and throws on each violation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-ignore plain .mjs
import { validatePlatform } from '../scripts/platform-data.mjs';
import { ui } from '../src/i18n/ui.ts';
import { ROOT } from './support/mcp.ts';

const real = () => JSON.parse(readFileSync(`${ROOT}src/data/platform.json`, 'utf8'));
const projects = () => [
  ...['mctl-api', 'mctl-gitops', 'mctl-agents', 'mctl-portal', 'mctl-design'].map((slug) => ({ slug, group: 'platform', private: false })),
  { slug: 'mctl-academy', group: 'product', private: false },
];
const ctx = (p = projects()) => ({ cycleNodes: ui.cycleNodes, projects: p });

test('the real platform.json passes', () => {
  validatePlatform(real(), ctx());
});

const mutations: [string, (d: any) => void, ((p: any[]) => void)?][] = [
  ['blank ru', (d) => { d.devloop.steps[0].record.ru = ''; }],
  ['missing en', (d) => { delete d.architecture.connections[0].text.en; }],
  ['whitespace-only text', (d) => { d.devloop.steps[2].record.en = '   \n'; }],
  ['non-string text', (d) => { d.devloop.steps[2].record.en = 7; }],
  ['nine steps', (d) => { d.devloop.steps.pop(); }],
  ['eleven steps', (d) => { d.devloop.steps.push({ ...d.devloop.steps[0], key: 'extra' }); }],
  ['unknown actor', (d) => { d.devloop.steps[0].actor = 'robot'; }],
  ['actor_name on a human step', (d) => { d.devloop.steps[0].actor_name = 'someone'; }],
  ['agent step without actor_name', (d) => { delete d.devloop.steps[1].actor_name; }],
  ['non-boolean gate', (d) => { d.devloop.steps[0].gate = 'no'; }],
  ['duplicate step key', (d) => { d.devloop.steps[1].key = d.devloop.steps[0].key; }],
  ['unknown from', (d) => { d.architecture.connections[0].from = 'nope'; }],
  ['unknown to', (d) => { d.architecture.connections[0].to = 'nope'; }],
  ['same from and to', (d) => { d.architecture.connections[0].to = d.architecture.connections[0].from; }],
  ['duplicate pair', (d) => { d.architecture.connections.push({ ...d.architecture.connections[0] }); }],
  ['non-platform component', (d) => { d.architecture.components.push('mctl-academy'); }],
  ['unknown component', (d) => { d.architecture.components.push('nope'); }],
  ['unknown key', (d) => { d.extra = 1; }],
  ['unknown nested key', (d) => { d.devloop.steps[0].colour = 'red'; }],
  ['private component', () => {}, (p) => { p[0].private = true; }],
];

for (const [name, mutate, mutateProjects] of mutations) {
  test(`validatePlatform throws: ${name}`, () => {
    const d = real();
    const p = projects();
    mutate(d);
    mutateProjects?.(p);
    assert.throws(() => validatePlatform(d, ctx(p)), /build-platform-data:/);
  });
}

test('only approve and review-gate are gates', () => {
  const gates = real().devloop.steps.filter((s: any) => s.gate).map((s: any) => s.key);
  assert.deepEqual(gates, ['approve', 'review-gate']);
});
