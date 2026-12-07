// Frozen 0.1.63 reference for parity and cold-start tests. Do not edit.
// Request guards for the public MCP Worker. Ported from mctlhq/mctl-academy
// server/academy/mcp.mjs; refusals are {"error": "<code>"}.

export const MAX_BODY_BYTES = 8192;
export const SITE_ORIGIN = 'https://dmitriimashkov.com';
export const SITE_HOST = 'dmitriimashkov.com';

/**
 * @param {number} status
 * @param {string} code
 * @param {Record<string, string>} [headers]
 */
export function reject(status, code, headers = {}) {
  return new Response(JSON.stringify({ error: code }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
}

/**
 * Streams the body and returns its text, or null once more than `max` bytes
 * have been read.
 * @param {Request} request
 * @param {number} max
 * @returns {Promise<string | null>}
 */
export async function readBounded(request, max) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
