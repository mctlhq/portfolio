// Pure helpers for the /mcp-app/ page (issue #254, ADR-0009). No Astro
// imports, so plain `node --test` can run them. The tool list and the
// allowlist of the host bridge both come from the recorded `tools/list`
// result of worker/generated/protocol.mjs, never from a hand-typed name.

export const SITE = 'https://dmitriimashkov.com';
export const MCP_ENDPOINT = `${SITE}/mcp`;
export const APP_RESOURCE_URI = 'ui://portfolio/app';

interface RecordedTool {
  name: string;
  description?: string;
  annotations?: { readOnlyHint?: boolean };
  _meta?: { ui?: { resourceUri?: string } };
}

interface ToolsListResult {
  tools: RecordedTool[];
}

/** The first sentence of a tool description (up to the first full stop followed by space or end). */
export function firstSentence(description: string | undefined): string {
  const text = (description ?? '').trim();
  const m = /^[\s\S]*?\.(?=\s|$)/.exec(text);
  return m ? m[0] : text;
}

/** One row per tool of the recorded list, in list order. */
export function toolRows(result: ToolsListResult): { name: string; line: string }[] {
  return result.tools.map((t) => ({ name: t.name, line: firstSentence(t.description) }));
}

/** The tools the in-page host may forward: read-only and bound to the portfolio App view. */
export function appToolAllowlist(result: ToolsListResult): string[] {
  return result.tools
    .filter((t) => t.annotations?.readOnlyHint === true && t._meta?.ui?.resourceUri === APP_RESOURCE_URI)
    .map((t) => t.name);
}
