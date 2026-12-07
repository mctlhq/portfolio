// R3: initialize and tools/list are byte-identical to release 0.1.63.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-ignore plain .mjs
import { TOOLS_LIST_RESULT } from '../worker/generated/protocol.mjs';
import { env, INIT, makeHandler, post, ROOT } from './support/mcp.ts';

const fixture = (name: string) => readFileSync(`${ROOT}test/fixtures/mcp-0.1.63/${name}`, 'utf8');
const PLACEHOLDER = '<version>';
const neutral = (result: any) => JSON.stringify({ ...result, serverInfo: { ...result.serverInfo, version: PLACEHOLDER } });

test('initialize result equals the 0.1.63 fixture apart from serverInfo.version', async () => {
  const { handler } = await makeHandler();
  const res: Response = await handler.fetch(post(INIT), env());
  const { result } = (await res.json()) as any;
  assert.equal(neutral(result), neutral(JSON.parse(fixture('initialize.json'))));
});

test('tools/list result equals the 0.1.63 fixture byte for byte', async () => {
  const { handler } = await makeHandler();
  const res: Response = await handler.fetch(
    post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'mcp-protocol-version': '2025-11-25' }),
    env(),
  );
  const text = await res.text();
  assert.ok(text.includes(fixture('tools-list.json')));
  assert.equal(TOOLS_LIST_RESULT, fixture('tools-list.json'));
});
