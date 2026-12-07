// R26-R28, R30: deterministic, identical bytes for the site and the Worker.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { callTool, makeHandler, ROOT } from './support/mcp.ts';

function generate() {
  const dir = mkdtempSync(path.join(tmpdir(), 'mcp-catalog-'));
  const r = spawnSync(
    process.execPath,
    [`${ROOT}scripts/build-mcp-catalog.mjs`, '--public-dir', `${dir}/public`, '--worker-dir', `${dir}/worker`],
    { encoding: 'utf8' },
  );
  assert.equal(r.status, 0, r.stderr);
  return dir;
}

test('two generations are byte-identical and the two outputs agree', async () => {
  const a = generate();
  const b = generate();
  const publicA = readFileSync(`${a}/public/mcp-catalog.json`);
  assert.ok(publicA.equals(readFileSync(`${b}/public/mcp-catalog.json`)));
  assert.equal(readFileSync(`${a}/worker/catalog.mjs`, 'utf8'), readFileSync(`${b}/worker/catalog.mjs`, 'utf8'));

  const mod = await import(pathToFileURL(`${a}/worker/catalog.mjs`).href);
  assert.equal(mod.CATALOG_JSON, publicA.toString('utf8'));
  assert.equal(mod.CONTENT_DIGEST, createHash('sha256').update(publicA).digest('hex'));
  assert.match(mod.CONTENT_DIGEST, /^[0-9a-f]{64}$/);
});

test('no timestamp of the current run; overview returns the digest', async () => {
  const { handler, built } = await makeHandler();
  assert.doesNotMatch(built.text, new RegExp(new Date().toISOString().slice(0, 16)));
  const { json } = await callTool(handler, 'portfolio_overview');
  assert.equal(json.result.structuredContent.content_digest, built.digest);
});
