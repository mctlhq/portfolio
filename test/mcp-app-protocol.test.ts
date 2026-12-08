// R1 to R5: the dispatcher answers resources/* like the MCP SDK recorded at build time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-ignore plain .mjs
import { buildApp, buildCatalog, buildProtocol } from '../scripts/build-mcp-catalog.mjs';
// @ts-ignore plain .mjs
import { APP_MIME, APP_URI } from '../worker/result.mjs';
import { env, INIT, makeHandler, post, ROOT } from './support/mcp.ts';

const HDR = { 'mcp-protocol-version': '2025-11-25' };

async function ask(handler: any, body: unknown, headers: Record<string, string> = HDR) {
  const res: Response = await handler.fetch(post(body, headers), env());
  return { res, json: (await res.json()) as any };
}
const rpcBody = (method: string, params?: unknown, id = 3) => ({
  jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }),
});

async function sdk() {
  const built = await buildCatalog({ root: ROOT });
  const { html } = await buildApp({ root: ROOT, catalog: JSON.parse(built.text) });
  return { html, ...(await buildProtocol({ appHtml: html })) };
}

test('initialize declares resources next to tools, as the SDK does', async () => {
  const { handler } = await makeHandler();
  const { json } = await ask(handler, INIT);
  assert.deepEqual(json.result.capabilities, { tools: { listChanged: true }, resources: { listChanged: true } });
});

test('resources/list answers one resource with no CSP domains', async () => {
  const { handler } = await makeHandler();
  const { resourcesList } = await sdk();
  const { json } = await ask(handler, rpcBody('resources/list'));
  assert.deepEqual(json.result, resourcesList);
  assert.equal(json.result.resources.length, 1);
  const [r] = json.result.resources;
  assert.equal(r.uri, APP_URI);
  assert.equal(r.mimeType, APP_MIME);
  assert.equal(r.mimeType, 'text/html;profile=mcp-app');
  assert.deepEqual(r._meta.ui.csp, { connectDomains: [], resourceDomains: [] });
});

test('resources/templates/list answers an empty list', async () => {
  const { handler } = await makeHandler();
  const { templatesList } = await sdk();
  const { json } = await ask(handler, rpcBody('resources/templates/list'));
  assert.deepEqual(json.result, templatesList);
  assert.deepEqual(json.result, { resourceTemplates: [] });
});

test('resources/read of the app URI returns the built HTML with the same _meta.ui', async () => {
  const { handler } = await makeHandler();
  const { read, html, resourcesList } = await sdk();
  const { json } = await ask(handler, rpcBody('resources/read', { uri: APP_URI }));
  assert.deepEqual(json.result, read);
  assert.equal(json.result.contents.length, 1);
  const [c] = json.result.contents;
  assert.equal(c.uri, APP_URI);
  assert.equal(c.mimeType, APP_MIME);
  assert.equal(c.text, html);
  assert.deepEqual(c._meta.ui, resourcesList.resources[0]._meta.ui);
});

test('resources/read errors carry the SDK code', async () => {
  const { handler } = await makeHandler();
  const { errors } = await sdk();
  const unknown = await ask(handler, rpcBody('resources/read', { uri: 'ui://portfolio/other' }));
  assert.equal(unknown.json.error.code, errors.unknown.code);
  assert.equal(unknown.json.error.message, 'MCP error -32602: Resource ui://portfolio/other not found');
  for (const params of [{}, { uri: 5 }, { uri: null }, { uri: ['ui://portfolio/app'] }]) {
    const { json } = await ask(handler, rpcBody('resources/read', params));
    assert.equal(json.error?.code, errors.invalid.code, JSON.stringify(params));
  }
  const noParams = await ask(handler, rpcBody('resources/read'));
  assert.equal(noParams.json.error.code, errors.invalid.code);
});

test('resources/* work inside a batch and with the protocol-version header', async () => {
  const { handler } = await makeHandler();
  const { json } = await ask(handler, [
    rpcBody('resources/list', undefined, 1),
    rpcBody('resources/read', { uri: APP_URI }, 2),
    rpcBody('ping', undefined, 3),
  ]);
  assert.equal(json.length, 3);
  assert.equal(json[0].result.resources[0].uri, APP_URI);
  assert.equal(json[1].result.contents[0].uri, APP_URI);
  assert.deepEqual(json[2].result, {});
  const bad = await ask(handler, rpcBody('resources/list'), { 'mcp-protocol-version': '1999-01-01' });
  assert.equal(bad.res.status, 400);
});

test('methods the Worker does not serve stay -32601', async () => {
  const { handler } = await makeHandler();
  const { json } = await ask(handler, rpcBody('prompts/list'));
  assert.equal(json.error.code, -32601);
});
