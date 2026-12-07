// Frozen 0.1.63 reference for parity and cold-start tests. Do not edit.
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

/** @param {string} code */
export function typedError(code) {
  const payload = { error: { code } };
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}
