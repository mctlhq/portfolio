// R23: every tool result for the real catalog stays at or under 64 KiB.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXPECTED_SLUGS } from './support/expected-projects.ts';
import { callTool, makeHandler } from './support/mcp.ts';

test('every result is at most 65536 bytes', async () => {
  const { handler } = await makeHandler();
  const calls: [string, any][] = [];
  for (const lang of ['en', 'ru']) {
    calls.push(['portfolio_overview', { lang }]);
    for (const t of ['portfolio_get_architecture', 'portfolio_get_devloop', 'portfolio_get_principles', 'portfolio_get_profile']) {
      calls.push([t, { lang }]);
    }
    calls.push(['portfolio_list_projects', { lang }]);
    for (const group of ['platform', 'product']) calls.push(['portfolio_list_projects', { lang, group }]);
    for (const slug of EXPECTED_SLUGS) calls.push(['portfolio_get_project', { slug, lang }]);
  }
  calls.push(['portfolio_metrics', {}]);
  for (const [name, args] of calls) {
    const { res, json } = await callTool(handler, name, args);
    assert.equal(res.status, 200);
    assert.ok(!json.error && !json.result.isError, `${name} ${JSON.stringify(args)}`);
    assert.ok(Buffer.byteLength(JSON.stringify(json)) <= 65536, `${name} ${JSON.stringify(args)}`);
  }
});
