// R12: the rate limit runs after the cheap guards, keyed by CF-Connecting-IP.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { env, INIT, makeHandler, post } from './support/mcp.ts';

test('success: false is 429 rate_limited', async () => {
  const { handler } = await makeHandler();
  const res = await handler.fetch(post(INIT), env(false));
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: 'rate_limited' });
});

test('earlier guards never reach limit(); a valid request does, keyed by IP', async () => {
  const { handler } = await makeHandler();
  const e = env();
  await handler.fetch(post(INIT, { authorization: 'x' }), e);
  await handler.fetch(post(INIT, { origin: 'https://evil.example' }), e);
  await handler.fetch(new Request('https://dmitriimashkov.com/mcp', { method: 'GET' }), e);
  assert.equal(e.calls.length, 0);
  const res = await handler.fetch(post(INIT, { 'cf-connecting-ip': '203.0.113.9' }), e);
  assert.equal(res.status, 200);
  assert.deepEqual(e.calls, [{ key: '203.0.113.9' }]);
});
