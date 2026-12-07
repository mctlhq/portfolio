// Element ids of the /approach/ sections rendered from src/data/platform.json.
// The page (src/components/PlatformBlocks.astro) and the MCP catalog
// (scripts/build-mcp-catalog.mjs, source_url) both take them from here, so a
// URL the MCP returns cannot miss its target. Plain JS, no imports: the page
// build copies only src/.

export const SITE = 'https://dmitriimashkov.com';
export const IDS = {
  intro: 'approach-intro',
  gates: 'gates',
  stack: 'stack',
  devloop: 'devloop-steps',
  architecture: 'architecture',
};

export const stepId = (key) => `devloop-${key}`;
export const connectionId = (c) => `connection-${c.from}-${c.to}`;
export const approachUrl = (id) => `${SITE}/approach/#${id}`;
