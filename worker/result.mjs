// Tool result shapes, the same as mctlhq/mctl-academy server/academy/mcp-result.mjs.

export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

/** @param {unknown} payload */
export function ok(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

/**
 * @param {string} code
 * @param {Record<string, unknown>} [extra] keys after `code`, in the order given
 */
export function typedError(code, extra = {}) {
  const payload = { error: { code, ...extra } };
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

// MCP Apps (SEP-1865), specification revision 2026-01-26 (ADR-0008).
export const APP_URI = 'ui://portfolio/app';
export const APP_MIME = 'text/html;profile=mcp-app';
export const MCP_APPS_SPEC = '2026-01-26';
