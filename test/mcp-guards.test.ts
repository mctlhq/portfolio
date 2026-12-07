// R8-R14: guard order and refusals.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { env, INIT, makeHandler, post, URL_MCP } from './support/mcp.ts';

test('guards', async (t) => {
  const { handler } = await makeHandler();
  const run = (req: Request, e = env()) => handler.fetch(req, e) as Promise<Response>;

  await t.test('GET is 405 with Allow: POST', async () => {
    const res = await run(new Request(URL_MCP, { method: 'GET' }));
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
  });
  await t.test('Authorization and Cookie are 400', async () => {
    for (const h of [{ authorization: 'Bearer x' }, { cookie: 'a=b' }]) {
      const res = await run(post(INIT, h));
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: 'credentials_not_accepted' });
    }
  });
  await t.test('foreign and null Origin are 403', async () => {
    for (const origin of ['https://evil.example', 'null']) {
      const res = await run(post(INIT, { origin }));
      assert.equal(res.status, 403);
      assert.deepEqual(await res.json(), { error: 'origin_not_allowed' });
    }
  });
  await t.test('own Origin and no Origin are 200', async () => {
    assert.equal((await run(post(INIT, { origin: 'https://dmitriimashkov.com' }))).status, 200);
    assert.equal((await run(post(INIT))).status, 200);
  });
  await t.test('declared and streamed oversize bodies are 413', async () => {
    const declared = await run(post(INIT, { 'content-length': '9000' }));
    assert.equal(declared.status, 413);
    assert.deepEqual(await declared.json(), { error: 'request_too_large' });
    const big = new Uint8Array(9000).fill(32);
    const stream = new ReadableStream({
      start(c) {
        c.enqueue(big);
        c.close();
      },
    });
    const streamed = await run(
      new Request(URL_MCP, {
        method: 'POST',
        body: stream,
        // @ts-ignore Node requires duplex for stream bodies
        duplex: 'half',
        headers: { 'content-type': 'application/json' },
      }),
    );
    assert.equal(streamed.status, 413);
  });
  await t.test('invalid JSON is 400', async () => {
    const res = await run(post('{not json'));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'invalid_json' });
  });
  await t.test('other hosts and paths are 404 and never reach the origin', async () => {
    const original = globalThis.fetch;
    let called = 0;
    globalThis.fetch = (async () => {
      called++;
      return new Response('origin');
    }) as typeof fetch;
    try {
      for (const url of [
        'https://evil.example/mcp',
        'https://labs-portfolio.mctl.ai/mcp',
        'https://dmitriimashkov.com/mcp-other',
        'https://dmitriimashkov.com/mcp/x',
        'https://dmitriimashkov.com/',
      ]) {
        const res = await run(post(INIT, {}, url));
        assert.equal(res.status, 404, url);
      }
      assert.equal((await run(post(INIT, {}, 'https://dmitriimashkov.com/mcp/'))).status, 200);
    } finally {
      globalThis.fetch = original;
    }
    assert.equal(called, 0);
  });
});
