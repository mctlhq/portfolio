// Child process for test/mcp-cold-start.test.ts. Not a test file.
//   node mcp-cold.mjs <module path> <initialize|tools/list|get_project|resources/read|resources/list>
// Prints {"importUs":n,"requestUs":n} (user + system CPU microseconds).
// Request and Response are built before the window opens: in workerd they are
// runtime built-ins, and Node's lazy undici load must not be charged to
// either handler.

import { pathToFileURL } from 'node:url';

const [modulePath, method] = process.argv.slice(2);
const bodies = {
  initialize: {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'cold', version: '0' } },
  },
  'tools/list': { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  get_project: {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'portfolio_get_project', arguments: { slug: 'mctl-api' } },
  },
  'resources/read': {
    jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: 'ui://portfolio/app' },
  },
  'resources/list': { jsonrpc: '2.0', id: 1, method: 'resources/list' },
};
const request = new Request('https://dmitriimashkov.com/mcp', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'mcp-protocol-version': '2025-11-25',
    'cf-connecting-ip': '192.0.2.1',
  },
  body: JSON.stringify(bodies[method]),
});
new Response('warm');
const env = { MCP_RATE_LIMITER: { limit: async () => ({ success: true }) } };

const total = (u) => u.user + u.system;
const c0 = process.cpuUsage();
const mod = await import(pathToFileURL(modulePath).href);
const c1 = process.cpuUsage();
const res = await mod.default.fetch(request, env);
const text = await res.text();
const c2 = process.cpuUsage();
if (res.status !== 200 || !text.includes('"result"')) {
  console.error(`unexpected answer ${res.status}: ${text.slice(0, 200)}`);
  process.exit(1);
}
console.log(JSON.stringify({ importUs: total(c1) - total(c0), requestUs: total(c2) - total(c1) }));
