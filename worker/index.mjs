// Public, read-only, stateless MCP endpoint for dmitriimashkov.com/mcp
// (issue #231, ADR-0007). Guard order: host and path, method, credentials,
// Origin, client address, rate limit, bounded read, JSON parse, then the
// JSON-RPC dispatcher (worker/dispatch.mjs); no SDK on the request path.

import { CATALOG_JSON, CONTENT_DIGEST } from './generated/catalog.mjs';
import { dispatch } from './dispatch.mjs';
import { MAX_BODY_BYTES, SITE_HOST, SITE_ORIGIN, readBounded, reject } from './guards.mjs';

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

      // The Cloudflare edge always sets this header; without it there is no
      // honest rate-limit key, so refuse instead of sharing one bucket.
      const address = request.headers.get('cf-connecting-ip');
      if (!address) return stripState(reject(400, 'client_address_required'));

      const { success } = await env.MCP_RATE_LIMITER.limit({ key: address });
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

      return stripState(
        dispatch(request, parsedBody, () => (catalog ??= JSON.parse(catalogJson)), contentDigest),
      );
    },
  };
}

export default {
  fetch: createHandler({ catalogJson: CATALOG_JSON, contentDigest: CONTENT_DIGEST }).fetch,
};
