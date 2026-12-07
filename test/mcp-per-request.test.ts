// R6: nothing that depends only on the catalog or the tool definitions is
// redone per request.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { callTool, env, INIT, makeHandler, post, ROOT } from './support/mcp.ts';

test('the catalog text is parsed exactly once per handler', async () => {
  const { handler, built } = await makeHandler();
  const realParse = JSON.parse;
  let catalogParses = 0;
  JSON.parse = ((text: string, ...rest: any[]) => {
    if (text === built.text) catalogParses++;
    return realParse(text, ...rest);
  }) as typeof JSON.parse;
  try {
    await handler.fetch(post(INIT), env());
    await handler.fetch(post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), env());
    await callTool(handler, 'portfolio_overview');
    await callTool(handler, 'portfolio_list_projects', { group: 'platform' });
    await callTool(handler, 'portfolio_get_project', { slug: 'mctl-api' });
    await callTool(handler, 'portfolio_metrics');
    for (let i = 0; i < 4; i++) await handler.fetch(post(INIT), env());
  } finally {
    JSON.parse = realParse;
  }
  assert.equal(catalogParses, 1);
});

test('tools/list answers identical bytes twice', async () => {
  const { handler } = await makeHandler();
  const list = async () =>
    (await handler.fetch(post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), env())).text();
  assert.equal(await list(), await list());
});

test('request-path sources do no schema conversion or compilation', () => {
  for (const file of ['index', 'dispatch', 'tools', 'result', 'guards']) {
    const src = readFileSync(`${ROOT}worker/${file}.mjs`, 'utf8');
    for (const banned of [
      'toJSONSchema',
      'toJsonSchemaCompat',
      'new Validator',
      'JSON.parse(TOOLS_LIST_RESULT',
      '@modelcontextprotocol/sdk',
      "from 'zod'",
    ]) {
      assert.ok(!src.includes(banned), `${file}.mjs contains ${banned}`);
    }
  }
});
