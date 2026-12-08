// Element ids of the home-page sections the MCP tool portfolio_get_profile
// points at. The catalog (scripts/build-mcp-catalog.mjs) takes its source_url
// from here; test/mcp-profile.test.ts ties the literals in src/pages/index.astro
// to these and test/home-profile.test.ts ties them to the built page. Plain JS,
// no imports: the page build copies only src/.

export const SITE = 'https://dmitriimashkov.com';
export const HOME_IDS = {
  about: 'about',
  capabilities: 'capabilities',
  howIWork: 'how-i-work',
  contact: 'contact',
};

export const homeUrl = (id) => `${SITE}/#${id}`;
