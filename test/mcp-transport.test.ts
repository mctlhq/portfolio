// R2-R4: JSON responses, 202 for notifications, no session or cookie.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { env, INIT, makeHandler, post } from './support/mcp.ts';

test('transport behaviour', async () => {
  const { handler } = await makeHandler();
  const responses: Response[] = [];
  const send = async (body: unknown) => {
    const res: Response = await handler.fetch(post(body, { 'mcp-protocol-version': '2025-11-25' }), env());
    responses.push(res.clone());
    return res;
  };

  const req = await send(INIT);
  assert.equal(req.status, 200);
  assert.match(req.headers.get('content-type') ?? '', /^application\/json/);

  const note = await send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(note.status, 202);
  assert.equal(await note.text(), '');

  const reply = await send({ jsonrpc: '2.0', id: 9, result: {} });
  assert.equal(reply.status, 202);
  assert.equal(await reply.text(), '');

  for (const res of responses) {
    assert.equal(res.headers.get('mcp-session-id'), null);
    assert.equal(res.headers.get('set-cookie'), null);
    assert.doesNotMatch(res.headers.get('content-type') ?? '', /text\/event-stream/);
  }
});
