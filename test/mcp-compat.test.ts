// Compatibility rule of ADR-0007 (R20-R23): the current tools/list against every
// recorded test/fixtures/mcp-*/tools-list.json, and every result of every
// recorded tool against that fixture's outputSchema, with `additionalProperties`
// ignored (an added output property is allowed) and every other constraint kept.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Validator } from '@cfworker/json-schema';
// @ts-ignore plain .mjs
import { TOOLS_LIST_RESULT } from '../worker/generated/protocol.mjs';
import { EXPECTED_SLUGS } from './support/expected-projects.ts';
import { compatProblems, withoutAdditionalProperties } from './support/mcp-compat.ts';
import { callTool, makeHandler, ROOT } from './support/mcp.ts';

const current = JSON.parse(TOOLS_LIST_RESULT);
const fixtures = readdirSync(`${ROOT}test/fixtures`)
  .filter((d) => /^mcp-/.test(d))
  .map((d) => ({ name: d, list: JSON.parse(readFileSync(`${ROOT}test/fixtures/${d}/tools-list.json`, 'utf8')) }));

test('at least the 0.1.63 fixture and the previous release are recorded', () => {
  assert.ok(fixtures.some((f) => f.name === 'mcp-0.1.63'));
  assert.ok(fixtures.length >= 2);
});

for (const fx of fixtures) {
  test(`the current tools/list is compatible with ${fx.name}`, () => {
    assert.deepEqual(compatProblems(fx.list, current), []);
  });

  test(`every result of every tool ${fx.name} lists validates against its outputSchema`, async () => {
    const { handler } = await makeHandler();
    const calls = (name: string): unknown[] => {
      switch (name) {
        case 'portfolio_metrics':
          return [{}];
        case 'portfolio_list_projects':
          return [{}, ...['en', 'ru'].flatMap((lang) => [{ lang }, { lang, group: 'platform' }, { lang, group: 'product' }])];
        case 'portfolio_get_project':
          return EXPECTED_SLUGS.flatMap((slug: string) => [{ slug }, { slug, lang: 'en' }, { slug, lang: 'ru' }]);
        default:
          return [{}, { lang: 'en' }, { lang: 'ru' }];
      }
    };
    let checked = 0;
    for (const tool of fx.list.tools) {
      const validator = new Validator(withoutAdditionalProperties(tool.outputSchema), '2020-12');
      for (const args of calls(tool.name)) {
        const { json } = await callTool(handler, tool.name, args);
        assert.ok(json.result && !json.result.isError, `${tool.name} ${JSON.stringify(args)}`);
        const verdict = validator.validate(json.result.structuredContent);
        assert.ok(verdict.valid, `${tool.name} ${JSON.stringify(args)}: ${JSON.stringify(verdict.errors?.[0])}`);
        checked += 1;
      }
    }
    assert.ok(checked > fx.list.tools.length);
  });
}

const copy = () => JSON.parse(JSON.stringify(fixtures.find((f) => f.name !== 'mcp-0.1.63')!.list));
const tool = (list: any, name: string) => list.tools.find((t: any) => t.name === name);

test('the checker rejects a removed tool', () => {
  const next = copy();
  next.tools = next.tools.filter((t: any) => t.name !== 'portfolio_metrics');
  assert.match(compatProblems(copy(), next).join('\n'), /portfolio_metrics: tool removed/);
});

test('the checker rejects a removed input property', () => {
  const next = copy();
  delete tool(next, 'portfolio_get_project').inputSchema.properties.lang;
  assert.match(compatProblems(copy(), next).join('\n'), /portfolio_get_project input\.lang: removed/);
});

test('the checker rejects a removed output property, at depth', () => {
  const next = copy();
  delete tool(next, 'portfolio_list_projects').outputSchema.properties.projects.items.properties.slug;
  assert.match(compatProblems(copy(), next).join('\n'), /portfolio_list_projects output\.projects\[\]\.slug: removed/);
});

test('the checker rejects a changed type', () => {
  const next = copy();
  tool(next, 'portfolio_metrics').outputSchema.properties.snapshot_generated_at.type = 'number';
  assert.match(compatProblems(copy(), next).join('\n'), /snapshot_generated_at: type changed/);
});

test('the checker rejects an optional input made required', () => {
  const next = copy();
  tool(next, 'portfolio_overview').inputSchema.required = ['lang'];
  assert.match(compatProblems(copy(), next).join('\n'), /portfolio_overview input\.lang: is required now/);
});

test('the checker rejects a new required input', () => {
  const next = copy();
  const t = tool(next, 'portfolio_metrics');
  t.inputSchema.properties.extra = { type: 'string' };
  t.inputSchema.required = ['extra'];
  assert.match(compatProblems(copy(), next).join('\n'), /portfolio_metrics input\.extra: is required now/);
});

test('the checker rejects a lost input enum value', () => {
  const next = copy();
  tool(next, 'portfolio_overview').inputSchema.properties.lang.enum = ['en'];
  assert.match(compatProblems(copy(), next).join('\n'), /enum lost "ru"/);
});

test('the checker accepts added tools, properties and descriptions', () => {
  const next = copy();
  next.tools.push({ name: 'portfolio_new', inputSchema: { type: 'object' }, outputSchema: { type: 'object' } });
  tool(next, 'portfolio_overview').inputSchema.properties.lang.description = 'changed';
  tool(next, 'portfolio_overview').description = 'changed';
  tool(next, 'portfolio_metrics').outputSchema.properties.added = { type: 'string' };
  assert.deepEqual(compatProblems(copy(), next), []);
});

// Relaxed validation of results against a recorded output schema.
const recorded = (name: string) => tool(copy(), name).outputSchema;
const relaxed = (name: string) => new Validator(withoutAdditionalProperties(recorded(name)), '2020-12');
const strict = (name: string) => new Validator(recorded(name), '2020-12');
const result = async (name: string, args: unknown) => {
  const { handler } = await makeHandler();
  return (await callTool(handler, name, args)).json.result.structuredContent;
};

test('an added top-level and nested output property validates once additionalProperties is ignored', async () => {
  const sc = await result('portfolio_list_projects', {});
  assert.ok(relaxed('portfolio_list_projects').validate(sc).valid);
  const added = JSON.parse(JSON.stringify(sc));
  added.extra_top = 'x';
  added.projects[0].extra_nested = 1;
  assert.ok(relaxed('portfolio_list_projects').validate(added).valid);
  assert.equal(strict('portfolio_list_projects').validate(added).valid, false);
});

test('a result missing a required property fails the relaxed schema', async () => {
  const sc = JSON.parse(JSON.stringify(await result('portfolio_metrics', {})));
  const key = Object.keys(sc)[0];
  delete sc[key];
  assert.equal(relaxed('portfolio_metrics').validate(sc).valid, false);
});

test('a result whose property has another type fails the relaxed schema', async () => {
  const sc = JSON.parse(JSON.stringify(await result('portfolio_metrics', {})));
  sc.snapshot_generated_at = 5;
  assert.equal(relaxed('portfolio_metrics').validate(sc).valid, false);
});

test('compatProblems still reports a removed output property and a changed output type', () => {
  const removed = copy();
  delete tool(removed, 'portfolio_metrics').outputSchema.properties.snapshot_generated_at;
  assert.match(compatProblems(copy(), removed).join('\n'), /portfolio_metrics output\.snapshot_generated_at: removed/);
  const retyped = copy();
  tool(retyped, 'portfolio_metrics').outputSchema.properties.snapshot_generated_at.type = 'number';
  assert.match(compatProblems(copy(), retyped).join('\n'), /type changed/);
});

test('withoutAdditionalProperties keeps every other keyword and does not mutate its input', () => {
  const original = recorded('portfolio_list_projects');
  const before = JSON.stringify(original);
  const out = withoutAdditionalProperties(original);
  assert.equal(JSON.stringify(original), before);
  assert.ok(!JSON.stringify(out).includes('additionalProperties'));
  assert.deepEqual(out.required, original.required);
  assert.equal(out.type, original.type);
  assert.deepEqual(out.properties.projects.items.required, original.properties.projects.items.required);
  assert.equal(out.properties.projects.type, original.properties.projects.type);
  const named = withoutAdditionalProperties({ type: 'object', additionalProperties: false, properties: { additionalProperties: { type: 'string' } } });
  assert.deepEqual(named, { type: 'object', properties: { additionalProperties: { type: 'string' } } });
});
