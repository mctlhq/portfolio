// R26-R29: the catalog agrees with the source files.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { ui } from '../src/i18n/ui.ts';
import { EXPECTED_SLUGS } from './support/expected-projects.ts';
import { ROOT } from './support/mcp.ts';
// @ts-ignore plain .mjs
import { buildCatalog } from '../scripts/build-mcp-catalog.mjs';

const { text } = await buildCatalog({ root: ROOT });
const catalog = JSON.parse(text);
const metrics = JSON.parse(readFileSync(`${ROOT}src/data/metrics.json`, 'utf8'));

function sourceProjects() {
  const dir = `${ROOT}src/content/projects/`;
  return readdirSync(dir)
    .filter((f) => f.endsWith('.en.md'))
    .map((f) => parse(/^---\n([\s\S]*?)\n---/.exec(readFileSync(dir + f, 'utf8'))![1]));
}

test('every source slug appears exactly once, in /work/ order', () => {
  const slugs = catalog.projects.map((p: any) => p.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.deepEqual(slugs, [...EXPECTED_SLUGS]);
  const groupRank = (g: string) => (g === 'platform' ? 0 : 1);
  const recomputed = sourceProjects()
    .sort((a, b) => groupRank(a.group) - groupRank(b.group) || a.order - b.order)
    .map((p) => p.slug);
  assert.deepEqual(slugs, recomputed);
});

test('metrics carry their own source collected_at and method; no per_repo', () => {
  assert.deepEqual(
    catalog.metrics.items.map((i: any) => i.key),
    ['repos', 'commits', 'releases', 'services', 'devloop_proposals'],
  );
  for (const item of catalog.metrics.items) {
    const src = metrics.sources[item.source];
    assert.equal(item.collected_at, src.collected_at);
    assert.equal(item.method, src.method);
    assert.equal(item.value, src[item.key]);
  }
  assert.equal(catalog.metrics.snapshot_generated_at, metrics.generated_at);
  assert.doesNotMatch(text, /per_repo/);
});

test('overview comes from ui.ts and release from package.json', () => {
  const o = catalog.overview;
  assert.deepEqual(o.name, ui.heroName);
  assert.deepEqual(o.role, ui.heroEyebrow);
  assert.deepEqual(o.thesis, ui.heroThesis);
  assert.deepEqual(o.subline, ui.heroSubline);
  assert.equal(catalog.release, JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).version);
});

test('every project has page_url', () => {
  for (const p of catalog.projects) assert.equal(p.page_url, `https://dmitriimashkov.com/work/#${p.slug}`);
});

test('Q31: colophon page title carries the gloss; mctl-portal has four highlights per language', () => {
  const colophon = catalog.overview.pages[3];
  assert.deepEqual(colophon.title, { en: 'Colophon: work journal and ADRs', ru: 'Колофон: журнал работы и ADR' });
  const portal = catalog.projects.find((p: any) => p.slug === 'mctl-portal');
  assert.ok(portal);
  const hl = JSON.stringify(portal);
  for (const h of ['multi-tenancy', 'OIDC federation', 'Vault-delivered secrets', 'live Kubernetes resource views', 'мультитенантность', 'федерация OIDC']) {
    assert.ok(hl.includes(h), h);
  }
});

test('Q40: the generated catalog does not name the decommissioned object store', () => {
  assert.ok(!/minio/i.test(text));
});
