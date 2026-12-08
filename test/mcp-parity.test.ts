// R2, R8, R9: the dispatcher answers what the frozen 0.1.63 handler answered, structurally
// for transport and error shape (byte identity was dropped in #250; see mcp-compat.test.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Validator } from '@cfworker/json-schema';
// @ts-ignore plain .mjs
import { createHandler as createBaseline } from './support/mcp-baseline-0.1.63/index.mjs';
import { EXPECTED_SLUGS } from './support/expected-projects.ts';
import { env, INIT, makeHandler, post } from './support/mcp.ts';

const HDR = { 'cf-connecting-ip': '192.0.2.1', 'mcp-protocol-version': '2025-11-25' };
const call = (name: string, args?: unknown, id = 2) => ({
  jsonrpc: '2.0', id, method: 'tools/call', params: { name, ...(args === undefined ? {} : { arguments: args }) },
});
const init = (protocolVersion: string) => ({ ...INIT, params: { ...INIT.params, protocolVersion } });

async function both() {
  const { handler, built } = await makeHandler();
  const baseline = createBaseline({ catalogJson: built.text, contentDigest: built.digest });
  return { handler, baseline };
}

type Case = { name: string; body: unknown; headers?: Record<string, string>; raw?: boolean };
const cases: Case[] = [
  ...EXPECTED_SLUGS.flatMap((slug) =>
    ['en', 'ru'].map((lang) => ({ name: `get ${slug} ${lang}`, body: call('portfolio_get_project', { slug, lang }) })),
  ),
  ...['en', 'ru'].flatMap((lang) => [
    { name: `overview ${lang}`, body: call('portfolio_overview', { lang }) },
    ...[undefined, 'platform', 'product'].map((group) => ({
      name: `list ${lang} ${group}`,
      body: call('portfolio_list_projects', { lang, ...(group ? { group } : {}) }),
    })),
  ]),
  { name: 'overview no args', body: call('portfolio_overview') },
  { name: 'overview empty args', body: call('portfolio_overview', {}) },
  { name: 'metrics', body: call('portfolio_metrics', {}) },
  { name: 'metrics no args', body: call('portfolio_metrics') },
  { name: 'ping', body: { jsonrpc: '2.0', id: 3, method: 'ping' } },
  { name: 'initialized notification', body: { jsonrpc: '2.0', method: 'notifications/initialized' } },
  { name: 'response message', body: { jsonrpc: '2.0', id: 4, result: {} } },
  ...['2025-03-26', '2025-06-18', '2025-11-25', '9999-01-01', '2026-07-28'].map((v) => ({
    name: `initialize ${v}`, body: init(v),
  })),
  { name: 'initialize without params', body: { jsonrpc: '2.0', id: 1, method: 'initialize' } },
  { name: 'initialize bad params', body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1 } } },
  { name: 'tools/list', body: { jsonrpc: '2.0', id: 5, method: 'tools/list' } },
  { name: 'tools/list future header', body: { jsonrpc: '2.0', id: 5, method: 'tools/list' }, headers: { 'mcp-protocol-version': '2026-07-28' } },
  { name: 'unknown method', body: { jsonrpc: '2.0', id: 6, method: 'resources/list' } },
  { name: 'unknown tool', body: call('nope', {}) },
  { name: 'bad lang', body: call('portfolio_overview', { lang: 'de' }) },
  { name: 'extra property', body: call('portfolio_metrics', { x: 1 }) },
  { name: 'extra constructor key', body: call('portfolio_metrics', { constructor: 1 }) },
  { name: 'extra __proto__ key', body: call('portfolio_metrics', JSON.parse('{"__proto__":1}')) },
  { name: 'slug 65 chars', body: call('portfolio_get_project', { slug: 'a'.repeat(65) }) },
  { name: 'slug uppercase', body: call('portfolio_get_project', { slug: 'Mctl-Api' }) },
  { name: 'slug missing', body: call('portfolio_get_project', {}) },
  { name: 'get without arguments', body: call('portfolio_get_project') },
  { name: 'non-object arguments', body: call('portfolio_overview', 'x') },
  { name: 'missing params.name', body: { jsonrpc: '2.0', id: 7, method: 'tools/call', params: {} } },
  { name: 'batch of two', body: [{ jsonrpc: '2.0', id: 8, method: 'ping' }, call('portfolio_metrics', {}, 9)] },
  { name: 'batch with initialize', body: [INIT, { jsonrpc: '2.0', id: 8, method: 'ping' }] },
  { name: 'batch of 101', body: Array.from({ length: 101 }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' })) },
  { name: 'batch of notifications', body: [{ jsonrpc: '2.0', method: 'a' }, { jsonrpc: '2.0', method: 'b' }] },
  { name: 'not json-rpc', body: { hello: 'world' } },
  { name: 'array in batch invalid', body: [1] },
  { name: 'missing accept', body: { jsonrpc: '2.0', id: 1, method: 'ping' }, headers: { accept: 'application/json' } },
  { name: 'text/plain', body: { jsonrpc: '2.0', id: 1, method: 'ping' }, headers: { 'content-type': 'text/plain' } },
];

test('the __proto__ case carries an own __proto__ key', () => {
  const c = cases.find((x) => x.name === 'extra __proto__ key')!;
  assert.ok(JSON.stringify(c.body).includes('"__proto__"'));
});

// Eight tools since #250 (and a longer `instructions` text, blanked below):
// tools/list is covered by test/mcp-fixtures.test.ts instead.
//
// `extra __proto__ key` is a documented deviation since #248: the 0.1.63
// handler (zod `.strict()`) let an own `__proto__` key through, the
// dispatcher refuses it like any other unknown key. It is asserted on its
// own below instead of being compared with the baseline.
const EXEMPT = new Set(['tools/list', 'tools/list future header', 'extra __proto__ key']);
const isExempt = (c: Case) => EXEMPT.has(c.name);
const blankInstructions = (r: any) =>
  r?.result?.instructions === undefined ? r : { ...r, result: { ...r.result, instructions: '' } };

async function ask(h: any, c: Case) {
  const res: Response = await h.fetch(post(c.body, { ...HDR, ...(c.headers ?? {}) }), env());
  const text = await res.text();
  return { res, text, json: text ? JSON.parse(text) : null };
}

test('the dispatcher answers like the 0.1.63 handler', async () => {
  const { handler, baseline } = await both();
  for (const c of cases.filter((x) => !isExempt(x))) {
    const a = await ask(baseline, c);
    const b = await ask(handler, c);
    assert.equal(b.res.status, a.res.status, `${c.name}: status`);
    const calls = (x: any) => (Array.isArray(x.json) ? x.json : x.json ? [x.json] : []);
    const ja = calls(a);
    const jb = calls(b);
    assert.equal(jb.length, ja.length, `${c.name}: reply count`);
    ja.forEach((ra: any, i: number) => {
      const rb = jb[i];
      assert.equal(rb.id, ra.id, `${c.name}: id`);
      if (ra.error || rb.error) {
        assert.equal(rb.error?.code, ra.error?.code, `${c.name}: error.code`);
      } else if (ra.result?.isError || rb.result?.isError) {
        assert.equal(rb.result.isError, ra.result.isError, `${c.name}: isError`);
        if (ra.result.content[0].text.startsWith('MCP error -32602: ')) {
          assert.ok(rb.result.content[0].text.startsWith('MCP error -32602: '), `${c.name}: prefix`);
        } else {
          assert.deepEqual(rb.result, ra.result, `${c.name}: tool error`);
        }
      } else {
        assert.equal(JSON.stringify(blankInstructions(rb)), JSON.stringify(blankInstructions(ra)), `${c.name}: body`);
      }
    });
  }
});

test('an own __proto__ key is refused, unlike in the 0.1.63 handler', async () => {
  const { handler, baseline } = await both();
  const c = cases.find((x) => x.name === 'extra __proto__ key')!;
  const a = await ask(baseline, c);
  const b = await ask(handler, c);
  assert.equal(a.json.result.isError, undefined, 'the baseline accepts it');
  assert.equal(b.res.status, 200);
  assert.equal(b.json.result.isError, true);
  assert.ok(b.json.result.content[0].text.startsWith('MCP error -32602: '));
  // The same refusal as for any other unknown key.
  const other = await ask(handler, cases.find((x) => x.name === 'extra property')!);
  assert.equal(other.json.result.isError, true);
  assert.ok(other.json.result.content[0].text.startsWith('MCP error -32602: '));
});

test('portfolio_overview results are unchanged from the 0.1.63 handler', async () => {
  const { handler, baseline } = await both();
  for (const args of [{ lang: 'en' }, { lang: 'ru' }, {}, undefined]) {
    const c = { name: `overview ${JSON.stringify(args)}`, body: call('portfolio_overview', args) };
    const a = await ask(baseline, c);
    const b = await ask(handler, c);
    assert.deepEqual(b.json.result, a.json.result, c.name);
  }
});

test('every tool result validates against the declared outputSchema', async () => {
  const { handler } = await both();
  const list = await ask(handler, { name: 'list', body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  const schemas = Object.fromEntries(list.json.result.tools.map((t: any) => [t.name, t.outputSchema]));
  let checked = 0;
  for (const c of cases.filter((x) => (x.body as any).method === 'tools/call')) {
    const { json } = await ask(handler, c);
    const result = json?.result;
    if (!result || result.isError) continue;
    const name = (c.body as any).params.name;
    const verdict = new Validator(schemas[name], '2020-12').validate(result.structuredContent);
    assert.ok(verdict.valid, `${c.name}: ${JSON.stringify(verdict.errors?.[0])}`);
    checked++;
  }
  assert.ok(checked > EXPECTED_SLUGS.length);
});
