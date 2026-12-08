#!/usr/bin/env node
// Records the initialize and tools/list results of the frozen 0.1.63 handler
// (test/support/mcp-baseline-0.1.63/) into test/fixtures/mcp-0.1.63/ as
// JSON.stringify(result) text. Re-running reproduces the files byte for byte.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { buildCatalog, buildProtocol } from './build-mcp-catalog.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

// --current records the tools/list of the tree as it is, as the previous
// release's fixture for the compatibility rule (ADR-0007), into
// test/fixtures/mcp-<package.json version>/. Three files:
//   tools-list.json  the tools/list result as JSON.stringify text
//   catalog.json     { text, digest } from buildCatalog, the frozen catalog
//   tools-call.json  [{ name, arguments, response }]: the exact HTTP body text
//                    the handler answers over the call matrix, against that catalog
if (process.argv.includes('--current')) {
  const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const protocol = await buildProtocol();
  const built = await buildCatalog({ root });
  const { createHandler: createCurrent } = await import('../worker/index.mjs');
  const current = createCurrent({ catalogJson: built.text, contentDigest: built.digest });
  const slugs = [...new Set(JSON.parse(built.text).projects.map((p) => p.slug))];
  const matrix = [];
  for (const lang of [undefined, 'en', 'ru']) {
    const l = lang ? { lang } : {};
    matrix.push(['portfolio_overview', l]);
    for (const group of [undefined, 'platform', 'product']) {
      matrix.push(['portfolio_list_projects', { ...l, ...(group ? { group } : {}) }]);
    }
    for (const slug of slugs) matrix.push(['portfolio_get_project', { slug, ...l }]);
    for (const name of ['portfolio_get_architecture', 'portfolio_get_devloop', 'portfolio_get_principles', 'portfolio_get_profile']) {
      matrix.push([name, l]);
    }
  }
  matrix.push(['portfolio_metrics', {}]);
  matrix.push(['portfolio_get_project', { slug: 'no-such-project' }]);
  matrix.push(['portfolio_overview', { lang: 'de' }]);
  const calls = [];
  for (const [name, args] of matrix) {
    const res = await current.fetch(
      new Request('https://dmitriimashkov.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-11-25',
          'cf-connecting-ip': '192.0.2.1',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      }),
      { MCP_RATE_LIMITER: { limit: async () => ({ success: true }) } },
    );
    calls.push({ name, arguments: args, response: await res.text() });
  }
  const out = path.join(root, `test/fixtures/mcp-${version}`);
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, 'tools-list.json'), JSON.stringify(protocol.list));
  await writeFile(path.join(out, 'catalog.json'), JSON.stringify({ text: built.text, digest: built.digest }));
  await writeFile(path.join(out, 'tools-call.json'), JSON.stringify(calls));
  console.log(`record-mcp-fixtures: wrote test/fixtures/mcp-${version}/{tools-list,catalog,tools-call}.json`);
  process.exit(0);
}

const { createHandler } = await import('../test/support/mcp-baseline-0.1.63/index.mjs');
const built = await buildCatalog({ root });
const handler = createHandler({ catalogJson: built.text, contentDigest: built.digest });
const env = { MCP_RATE_LIMITER: { limit: async () => ({ success: true }) } };

async function call(body) {
  const res = await handler.fetch(
    new Request('https://dmitriimashkov.com/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-11-25',
      },
      body: JSON.stringify(body),
    }),
    env,
  );
  return (await res.json()).result;
}

const init = await call({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
});
const list = await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' });

const dir = path.join(root, 'test/fixtures/mcp-0.1.63');
await mkdir(dir, { recursive: true });
await writeFile(path.join(dir, 'initialize.json'), JSON.stringify(init));
await writeFile(path.join(dir, 'tools-list.json'), JSON.stringify(list));
console.log('record-mcp-fixtures: wrote initialize.json and tools-list.json');
