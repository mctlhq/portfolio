// R5-R7: protocol version negotiation.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import { env, INIT, makeHandler, post } from './support/mcp.ts';

const init = (protocolVersion: string) => ({ ...INIT, params: { ...INIT.params, protocolVersion } });

test('supported and unknown versions negotiate to a supported one', async () => {
  const { handler } = await makeHandler();
  for (const v of ['2025-03-26', '2025-06-18', '2025-11-25', '9999-01-01', '2026-07-28']) {
    const res: Response = await handler.fetch(post(init(v)), env());
    assert.equal(res.status, 200, v);
    const json: any = await res.json();
    assert.ok(!json.error, v);
    assert.ok(SUPPORTED_PROTOCOL_VERSIONS.includes(json.result.protocolVersion), v);
  }
});

test('2026-07-28 era request without handshake is a JSON-RPC error below 500', async () => {
  const { handler } = await makeHandler();
  const res: Response = await handler.fetch(
    post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { 'mcp-protocol-version': '2026-07-28' }),
    env(),
  );
  assert.ok(res.status < 500, String(res.status));
  const json: any = await res.json();
  assert.ok(json.error, JSON.stringify(json));
});
