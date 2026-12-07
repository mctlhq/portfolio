// Shared fixtures for the test/mcp-*.test.ts files. Not a test file.
import { fileURLToPath } from 'node:url';
// @ts-ignore plain .mjs
import { buildCatalog } from '../../scripts/build-mcp-catalog.mjs';
// @ts-ignore plain .mjs
import { createHandler } from '../../worker/index.mjs';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const URL_MCP = 'https://dmitriimashkov.com/mcp';

export async function makeHandler(root: string = ROOT) {
  const built = await buildCatalog({ root });
  const rawHandler = createHandler({ catalogJson: built.text, contentDigest: built.digest });
  // The Cloudflare edge always sets CF-Connecting-IP; mirror it unless the
  // test names its own address.
  const handler = {
    fetch(req: Request, e: unknown) {
      if (req.headers.get('cf-connecting-ip')) return rawHandler.fetch(req, e);
      const headers = new Headers(req.headers);
      headers.set('cf-connecting-ip', '192.0.2.1');
      return rawHandler.fetch(new Request(req, { headers, duplex: 'half' } as RequestInit), e);
    },
  };
  return { handler, rawHandler, built };
}

export function env(success = true) {
  const calls: { key: string }[] = [];
  return {
    calls,
    MCP_RATE_LIMITER: {
      limit: async (arg: { key: string }) => {
        calls.push(arg);
        return { success };
      },
    },
  };
}

export const INIT = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'test', version: '0' },
  },
};

export function post(body: unknown, headers: Record<string, string> = {}, url = URL_MCP): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** Calls a tool through the handler and returns the JSON-RPC response body. */
export async function rpc(handler: any, body: unknown, headers: Record<string, string> = {}) {
  const res: Response = await handler.fetch(post(body, { 'mcp-protocol-version': '2025-11-25', ...headers }), env());
  return { res, json: res.status === 202 ? null : await res.json() };
}

export function callTool(handler: any, name: string, args: unknown = {}) {
  return rpc(handler, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } });
}
