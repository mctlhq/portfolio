// Frozen 0.1.63 reference for parity and cold-start tests. Do not edit.
// Public, read-only, stateless MCP endpoint for dmitriimashkov.com/mcp
// (issue #231, ADR-0007). Guard order: host and path, method, credentials,
// Origin, rate limit, bounded read, JSON parse, then the SDK transport.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker';
import { CATALOG_JSON, CONTENT_DIGEST } from '../../../worker/generated/catalog.mjs';
import { MAX_BODY_BYTES, SITE_HOST, SITE_ORIGIN, readBounded, reject } from './guards.mjs';
import { INSTRUCTIONS, SERVER_NAME, registerPortfolioTools } from './tools.mjs';

/** Drops anything that could make a response stateful. */
function stripState(response) {
  const headers = new Headers(response.headers);
  headers.delete('set-cookie');
  headers.delete('mcp-session-id');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * @param {{ catalogJson: string, contentDigest: string }} options
 */
export function createHandler({ catalogJson, contentDigest }) {
  let catalog = null;
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.hostname !== SITE_HOST || (url.pathname !== '/mcp' && url.pathname !== '/mcp/')) {
        return stripState(reject(404, 'not_found'));
      }
      if (request.method !== 'POST') return stripState(reject(405, 'method_not_allowed', { allow: 'POST' }));
      if (request.headers.has('authorization') || request.headers.has('cookie')) {
        return stripState(reject(400, 'credentials_not_accepted'));
      }
      const origin = request.headers.get('origin');
      if (origin !== null && origin !== SITE_ORIGIN) return stripState(reject(403, 'origin_not_allowed'));

      const { success } = await env.MCP_RATE_LIMITER.limit({
        key: request.headers.get('cf-connecting-ip') ?? 'unknown',
      });
      if (!success) return stripState(reject(429, 'rate_limited'));

      const declared = Number(request.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
        return stripState(reject(413, 'request_too_large'));
      }
      const text = await readBounded(request, MAX_BODY_BYTES);
      if (text === null) return stripState(reject(413, 'request_too_large'));
      let parsedBody;
      try {
        parsedBody = JSON.parse(text);
      } catch {
        return stripState(reject(400, 'invalid_json'));
      }

      catalog ??= JSON.parse(catalogJson);
      const server = new McpServer(
        { name: SERVER_NAME, version: catalog.release },
        { instructions: INSTRUCTIONS, jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
      );
      registerPortfolioTools(server, catalog, contentDigest);
      const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
      try {
        await server.connect(transport);
        return stripState(await transport.handleRequest(request, { parsedBody }));
      } finally {
        await transport.close();
      }
    },
  };
}

export default {
  fetch: createHandler({ catalogJson: CATALOG_JSON, contentDigest: CONTENT_DIGEST }).fetch,
};
