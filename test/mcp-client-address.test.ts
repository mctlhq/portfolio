// R7: a request without CF-Connecting-IP is refused before the rate limiter.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { env, INIT, makeHandler, post } from './support/mcp.ts';

test('missing or empty CF-Connecting-IP is 400 client_address_required, limiter untouched', async () => {
  const { rawHandler } = await makeHandler();
  for (const headers of [{}, { 'cf-connecting-ip': '' }]) {
    const e = env();
    const res: Response = await rawHandler.fetch(post(INIT, headers), e);
    assert.equal(res.status, 400);
    assert.equal(await res.text(), '{"error":"client_address_required"}');
    assert.equal(res.headers.get('content-type'), 'application/json');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(e.calls.length, 0);
  }
});

test('earlier guards keep precedence over the address check', async () => {
  const { rawHandler } = await makeHandler();
  const get: Response = await rawHandler.fetch(new Request('https://dmitriimashkov.com/mcp'), env());
  assert.equal(get.status, 405);
  const foreign: Response = await rawHandler.fetch(post(INIT, { origin: 'https://evil.example' }), env());
  assert.equal(foreign.status, 403);
});

test('with the header the request reaches the limiter keyed by it', async () => {
  const { rawHandler } = await makeHandler();
  const e = env();
  const res: Response = await rawHandler.fetch(post(INIT, { 'cf-connecting-ip': '198.51.100.7' }), e);
  assert.equal(res.status, 200);
  assert.deepEqual(e.calls, [{ key: '198.51.100.7' }]);
});
