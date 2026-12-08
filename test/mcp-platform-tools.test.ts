// R2-R7, R11: the three platform tools through the official SDK client.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Validator } from '@cfworker/json-schema';
import { ui } from '../src/i18n/ui.ts';
import { readFileSync } from 'node:fs';
import { callTool, env, makeHandler, rpc, URL_MCP } from './support/mcp.ts';

const SLUGS = ['mctl-api', 'mctl-gitops', 'mctl-agents', 'mctl-portal', 'mctl-design'];
const NEW_TOOLS = ['portfolio_get_architecture', 'portfolio_get_devloop', 'portfolio_get_principles'];

async function connect() {
  const { handler } = await makeHandler();
  const transport = new StreamableHTTPClientTransport(new URL(URL_MCP), {
    fetch: async (input: any, init: any) => handler.fetch(new Request(input, init), env()),
  });
  const client = new Client({ name: 'portfolio-test', version: '0.0.0' });
  await client.connect(transport);
  return { client, handler };
}

test('new tools: schemas, annotations and results in en, ru and default', async () => {
  const { client } = await connect();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.slice(4, 7).map((t) => t.name), NEW_TOOLS);
  const projects: any = await client.callTool({ name: 'portfolio_list_projects', arguments: { group: 'platform' } });
  const listed = projects.structuredContent.projects;

  for (const name of NEW_TOOLS) {
    const tool = tools.find((t) => t.name === name)!;
    assert.deepEqual(Object.keys((tool.inputSchema as any).properties), ['lang']);
    assert.equal((tool.inputSchema as any).additionalProperties, false);
    assert.deepEqual(tool.annotations, {
      readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false,
    });
    for (const lang of ['en', 'ru', undefined] as const) {
      const l = lang ?? 'en';
      const res: any = await client.callTool({ name, arguments: lang ? { lang } : {} });
      const sc = res.structuredContent;
      const verdict = new Validator(tool.outputSchema as any, '2020-12').validate(sc);
      assert.ok(verdict.valid, `${name} ${lang}: ${JSON.stringify(verdict.errors?.[0])}`);

      if (name === 'portfolio_get_devloop') {
        assert.equal(sc.steps.length, 10);
        assert.deepEqual(sc.steps.map((s: any) => s.name), ui.cycleNodes[l]);
        assert.deepEqual(sc.steps.flatMap((s: any, i: number) => (s.gate ? [i] : [])), [3, 5]);
        for (const s of sc.steps) {
          assert.equal('actor_name' in s, s.actor === 'agent', s.name);
          assert.match(s.source_url, /^https:\/\/dmitriimashkov\.com\/approach\/#devloop-[a-z0-9-]+$/);
        }
        assert.equal(sc.intro.text, ui.approachIntro[l]);
        assert.equal(sc.intro.source_url, 'https://dmitriimashkov.com/approach/#approach-intro');
      }
      if (name === 'portfolio_get_principles') {
        assert.deepEqual(sc.gates.map((x: any) => x.text), ui.detailsGatesItems[l]);
        assert.deepEqual(sc.stack.map((x: any) => x.text), ui.detailsStackItems[l]);
        assert.equal(sc.gates.length, 4);
        assert.equal(sc.stack.length, 13);
        assert.ok(sc.gates.every((x: any) => x.source_url === 'https://dmitriimashkov.com/approach/#gates'));
        assert.ok(sc.stack.every((x: any) => x.source_url === 'https://dmitriimashkov.com/approach/#stack'));
      }
      if (name === 'portfolio_get_architecture') {
        assert.deepEqual(sc.components.map((c: any) => c.slug), SLUGS);
        assert.deepEqual(sc.components.map((c: any) => c.slug), listed.map((p: any) => p.slug));
        const summaries = await Promise.all(
          SLUGS.map(async (slug) => {
            const r: any = await client.callTool({ name: 'portfolio_get_project', arguments: { slug, lang: l } });
            return r.structuredContent;
          }),
        );
        sc.components.forEach((c: any, i: number) => {
          assert.equal(c.role, summaries[i].summary);
          assert.equal(c.page_url, summaries[i].page_url);
        });
        assert.equal(sc.connections.length, 6);
        for (const c of sc.connections) {
          for (const end of [c.from, c.to]) assert.ok([...SLUGS, 'cluster', 'site'].includes(end), end);
        }
      }
    }
  }
  await client.close();
});

test('new tools refuse a bad lang and an extra key', async () => {
  const { handler } = await makeHandler();
  for (const name of NEW_TOOLS) {
    for (const args of [{ lang: 'de' }, { x: 1 }]) {
      const { json } = await callTool(handler, name, args);
      assert.ok(json.error || json.result?.isError, `${name} ${JSON.stringify(args)}`);
    }
  }
});

const ALL_TOOLS = [
  'portfolio_overview', 'portfolio_list_projects', 'portfolio_get_project', 'portfolio_metrics',
  'portfolio_get_architecture', 'portfolio_get_devloop', 'portfolio_get_principles',
];

test('every tool refuses an undeclared key named after an Object.prototype member', async () => {
  const { handler } = await makeHandler();
  for (const name of ALL_TOOLS) {
    for (const key of ['constructor', 'toString', '__proto__']) {
      const base = name === 'portfolio_get_project' ? { slug: 'mctl-api' } : {};
      const args = JSON.parse(JSON.stringify(base).replace(/}$/, `${Object.keys(base).length ? ',' : ''}"${key}":1}`));
      assert.ok(Object.hasOwn(args, key), `${name} ${key} is an own key`);
      const { json } = await callTool(handler, name, args);
      assert.equal(json.result?.isError, true, `${name} ${key}`);
      assert.ok(json.result.content[0].text.startsWith('MCP error -32602: '), `${name} ${key}`);
    }
  }
});

test('the architecture description count matches platform.json', async () => {
  const platform = JSON.parse(readFileSync(new URL('../src/data/platform.json', import.meta.url), 'utf8'));
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const word = words[platform.architecture.components.length];
  assert.ok(word, 'component count has a number word');
  const { handler } = await makeHandler();
  const { json } = await rpc(handler, { jsonrpc: '2.0', id: 5, method: 'tools/list' });
  const tool = json.result.tools.find((t: any) => t.name === 'portfolio_get_architecture');
  assert.ok(tool.description.includes(`the ${word} platform projects`), tool.description);
});
