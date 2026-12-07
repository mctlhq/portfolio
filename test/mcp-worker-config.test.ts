// R32, R33: Worker configuration and no outbound requests.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT } from './support/mcp.ts';

const WORKER = `${ROOT}worker`;
const config = JSON.parse(readFileSync(`${WORKER}/wrangler.json`, 'utf8'));

test('wrangler.json', () => {
  assert.equal(config.name, 'portfolio-mcp');
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  for (const key of ['route', 'routes', 'kv_namespaces', 'd1_databases', 'r2_buckets', 'durable_objects', 'vars', 'secrets', 'services']) {
    assert.ok(!(key in config), key);
  }
  assert.equal(config.ratelimits.length, 1);
  assert.deepEqual(config.ratelimits[0].simple, { limit: 60, period: 60 });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'generated' ? [] : sources(full);
    return full.endsWith('.mjs') ? [full] : [];
  });
}

test('no outbound fetch call under worker/', () => {
  const hits: string[] = [];
  for (const file of sources(WORKER)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (/\bfetch\s*\(/.test(line)) hits.push(`${path.basename(file)}: ${line.trim()}`);
    }
  }
  assert.deepEqual(hits, ['index.mjs: async fetch(request, env) {']);
});

test('the request path imports no SDK, zod or JSON Schema library', () => {
  for (const file of sources(WORKER)) {
    const src = readFileSync(file, 'utf8');
    assert.doesNotMatch(
      src,
      /(?:from\s+|import\s*\(?\s*)['"](?:zod|@modelcontextprotocol\/sdk|@cfworker\/json-schema)/,
      path.basename(file),
    );
  }
});
