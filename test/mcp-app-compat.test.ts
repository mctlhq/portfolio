// R23, R24: the MCP App change is additive. tools/list differs from the 0.1.68
// fixture only by `_meta` on four tools and by `resume_url` in the output
// schema of portfolio_get_profile; tools/call is byte for byte the same,
// whether or not the client announced the MCP Apps extension.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-ignore plain .mjs
import { TOOLS_LIST_RESULT } from '../worker/generated/protocol.mjs';
// @ts-ignore plain .mjs
import { createHandler } from '../worker/index.mjs';
// @ts-ignore plain .mjs
import { APP_URI } from '../worker/result.mjs';
// @ts-ignore plain .mjs
import { APP_TOOL_META } from '../scripts/mcp-tool-schemas.mjs';
import { env, INIT, post, ROOT } from './support/mcp.ts';

const dir = `${ROOT}test/fixtures/mcp-0.1.68`;
const read = (name: string) => readFileSync(`${dir}/${name}`, 'utf8');
const WITH_APP = ['portfolio_overview', 'portfolio_list_projects', 'portfolio_get_project', 'portfolio_metrics'];

test('tools/list without _meta equals the 0.1.68 fixture byte for byte', () => {
  const list = JSON.parse(TOOLS_LIST_RESULT);
  for (const tool of list.tools) {
    if (WITH_APP.includes(tool.name)) {
      assert.deepEqual(tool._meta, APP_TOOL_META, tool.name);
      assert.equal(tool._meta.ui.resourceUri, APP_URI, tool.name);
      assert.equal(tool._meta['ui/resourceUri'], APP_URI, tool.name);
    } else {
      assert.equal(tool._meta, undefined, `${tool.name} has no _meta`);
    }
    delete tool._meta;
  }
  // `resume_url` was added to portfolio_get_profile after 0.1.68 (ADR-0007: an
  // added output property is allowed); it is checked, then removed, so the rest
  // is still compared byte for byte.
  const out = list.tools.find((t: any) => t.name === 'portfolio_get_profile').outputSchema;
  assert.deepEqual(out.properties.resume_url, { type: 'string' });
  assert.ok(out.required.includes('resume_url'));
  delete out.properties.resume_url;
  out.required = out.required.filter((k: string) => k !== 'resume_url');
  assert.equal(JSON.stringify(list), read('tools-list.json'));
});

async function replay(extensions?: unknown) {
  const catalog = JSON.parse(read('catalog.json'));
  const handler = createHandler({ catalogJson: catalog.text, contentDigest: catalog.digest });
  const e = env();
  const capabilities = extensions ? { extensions } : {};
  const init = await handler.fetch(
    post({ ...INIT, params: { ...INIT.params, capabilities } }, { 'cf-connecting-ip': '192.0.2.1' }),
    e,
  );
  assert.equal(init.status, 200);
  const calls = JSON.parse(read('tools-call.json'));
  assert.ok(calls.length > 40, 'the recorded matrix is not trivially small');
  for (const c of calls) {
    const res: Response = await handler.fetch(
      post(
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: c.name, arguments: c.arguments } },
        { 'cf-connecting-ip': '192.0.2.1', 'mcp-protocol-version': '2025-11-25' },
      ),
      e,
    );
    assert.equal(await res.text(), c.response, `${c.name} ${JSON.stringify(c.arguments)}`);
  }
}

test('tools/call answers as recorded for a client without the MCP Apps extension', async () => {
  await replay();
});

test('tools/call answers the same bytes for a client that announced the MCP Apps extension', async () => {
  await replay({ 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } });
});
