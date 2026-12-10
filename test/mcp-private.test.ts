// R21: a private project exposes only what its card renders.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { callTool, makeHandler, ROOT } from './support/mcp.ts';

const ALLOWED = new Set(['slug', 'name', 'group', 'summary', 'stack', 'page_url', 'highlights', 'links', 'private']);

function fixture(withRepo: boolean) {
  const dir = mkdtempSync(path.join(tmpdir(), 'mcp-private-'));
  cpSync(`${ROOT}src`, `${dir}/src`, { recursive: true });
  cpSync(`${ROOT}package.json`, `${dir}/package.json`);
  mkdirSync(`${dir}/scripts`);
  cpSync(`${ROOT}scripts/render-resume.mjs`, `${dir}/scripts/render-resume.mjs`);
  for (const lang of ['en', 'ru']) {
    const file = `${dir}/src/content/projects/mctl-loyalty.${lang}.md`;
    let raw = readFileSync(file, 'utf8');
    raw = raw.replace(/^repo: .*\n/m, withRepo ? (m) => m : '');
    raw = raw.replace(/^order: (\d+)\n/m, (m) => `${m}private: true\n`);
    writeFileSync(file, raw);
  }
  return dir;
}

test('private project without repo has no repo_url', async () => {
  const { handler } = await makeHandler(fixture(false));
  const p = (await callTool(handler, 'portfolio_get_project', { slug: 'mctl-loyalty' })).json.result.structuredContent;
  assert.equal(p.private, true);
  assert.ok(!('repo_url' in p));
  for (const k of Object.keys(p)) assert.ok(ALLOWED.has(k), k);
});

test('private project with repo adds repo_url and nothing else', async () => {
  const { handler } = await makeHandler(fixture(true));
  const p = (await callTool(handler, 'portfolio_get_project', { slug: 'mctl-loyalty' })).json.result.structuredContent;
  assert.equal(p.private, true);
  assert.equal(p.repo_url, 'https://github.com/mctlhq/mctl-loyalty');
  for (const k of Object.keys(p)) assert.ok(new Set([...ALLOWED, 'repo_url']).has(k), k);
});
