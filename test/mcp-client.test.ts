// R1: the official SDK client completes the flow against the Worker handler.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Validator } from '@cfworker/json-schema';
import { env, makeHandler, URL_MCP } from './support/mcp.ts';

test('SDK client: initialize, tools/list, list_projects, get_project', async () => {
  const { handler } = await makeHandler();
  const seen: Headers[] = [];
  const transport = new StreamableHTTPClientTransport(new URL(URL_MCP), {
    fetch: async (input: any, init: any) => {
      const req = new Request(input, init);
      seen.push(req.headers);
      return handler.fetch(req, env());
    },
  });
  const client = new Client({ name: 'portfolio-test', version: '0.0.0' });
  await client.connect(transport);

  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'portfolio_get_architecture',
    'portfolio_get_devloop',
    'portfolio_get_principles',
    'portfolio_get_profile',
    'portfolio_get_project',
    'portfolio_list_projects',
    'portfolio_metrics',
    'portfolio_overview',
  ]);
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, true, t.name);
    assert.equal(t.annotations?.destructiveHint, false, t.name);
    assert.equal(t.annotations?.idempotentHint, true, t.name);
    assert.equal(t.annotations?.openWorldHint, false, t.name);
    assert.ok(t.outputSchema, `${t.name} has an outputSchema`);
  }

  const list: any = await client.callTool({ name: 'portfolio_list_projects', arguments: {} });
  const slug = list.structuredContent.projects[0].slug;
  const got: any = await client.callTool({ name: 'portfolio_get_project', arguments: { slug } });
  const schema = tools.find((t) => t.name === 'portfolio_get_project')!.outputSchema as any;
  const result = new Validator(schema, '2020-12').validate(got.structuredContent);
  assert.ok(result.valid, JSON.stringify(result.errors));
  assert.equal(got.structuredContent.page_url, `https://dmitriimashkov.com/work/#${slug}`);

  for (const h of seen) {
    assert.equal(h.get('origin'), null);
    assert.equal(h.get('authorization'), null);
    assert.equal(h.get('cookie'), null);
  }
  await client.close();
});
