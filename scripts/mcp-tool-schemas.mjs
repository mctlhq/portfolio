// Build-only: the zod schemas of the four tools, moved verbatim out of
// worker/tools.mjs (issue #237). scripts/build-mcp-catalog.mjs registers them
// on a real McpServer once, at build time, and records what the SDK answers.
// Never imported from worker/.

import * as z from 'zod';
import { DESCRIPTIONS } from '../worker/tools.mjs';
import { APP_URI, READ_ONLY } from '../worker/result.mjs';

// MCP Apps linkage (SEP-1865, revision 2026-01-26): the nested key and the
// deprecated flat key older hosts still read. Only the four tools the view shows.
export const APP_TOOL_META = { ui: { resourceUri: APP_URI }, 'ui/resourceUri': APP_URI };

// The recorded protocol never runs a handler.
const placeholder = async () => ({ content: [] });

const lang = z.enum(['en', 'ru']).optional().describe('Language of the returned text: en or ru. Default: en.');
const group = z.enum(['platform', 'product']);
const groupInput = group
  .optional()
  .describe(
    'Which section of the Work page to list: platform is the Platform section, product is the Products section. Omit for both.',
  );
const slug = z
  .string()
  .max(64)
  .regex(/^[a-z0-9-]+$/)
  .describe('Project slug from portfolio_list_projects: lowercase letters, digits and hyphens, at most 64 characters.');

const listItem = {
  slug: z.string(),
  name: z.string(),
  group,
  summary: z.string(),
  stack: z.array(z.string()),
  page_url: z.string(),
};
const link = z.object({ label: z.string(), url: z.string() });

export function registerToolDefinitions(server) {
  server.registerTool(
    'portfolio_overview',
    {
      description: DESCRIPTIONS.portfolio_overview,
      inputSchema: z.object({ lang }).strict(),
      outputSchema: z.object({
        name: z.string(),
        role: z.string(),
        thesis: z.string(),
        subline: z.string(),
        site_url: z.string(),
        pages: z.array(z.object({ title: z.string(), url: z.string() })),
        mcp_url: z.string(),
        llms_txt_url: z.string(),
        release: z.string(),
        content_digest: z.string(),
      }),
      annotations: READ_ONLY,
      _meta: APP_TOOL_META,
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_list_projects',
    {
      description: DESCRIPTIONS.portfolio_list_projects,
      inputSchema: z.object({ lang, group: groupInput }).strict(),
      outputSchema: z.object({ projects: z.array(z.object(listItem)) }),
      annotations: READ_ONLY,
      _meta: APP_TOOL_META,
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_get_project',
    {
      description: DESCRIPTIONS.portfolio_get_project,
      inputSchema: z.object({ slug, lang }).strict(),
      outputSchema: z.object({
        ...listItem,
        highlights: z.array(z.string()),
        repo_url: z.string().optional(),
        links: z.array(link),
        private: z.boolean(),
      }),
      annotations: READ_ONLY,
      _meta: APP_TOOL_META,
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_metrics',
    {
      description: DESCRIPTIONS.portfolio_metrics,
      inputSchema: z.object({}).strict(),
      outputSchema: z.object({
        metrics: z.array(
          z.object({
            key: z.string(),
            value: z.number().nullable(),
            source: z.string(),
            method: z.string(),
            collected_at: z.string().nullable(),
            stale: z.boolean().optional(),
          }),
        ),
        snapshot_generated_at: z.string(),
      }),
      annotations: READ_ONLY,
      _meta: APP_TOOL_META,
    },
    placeholder,
  );
  const sourced = z.object({ text: z.string(), source_url: z.string() });

  server.registerTool(
    'portfolio_get_architecture',
    {
      description: DESCRIPTIONS.portfolio_get_architecture,
      inputSchema: z.object({ lang }).strict(),
      outputSchema: z.object({
        components: z.array(z.object({ slug: z.string(), role: z.string(), page_url: z.string() })),
        connections: z.array(
          z.object({ from: z.string(), to: z.string(), text: z.string(), source_url: z.string() }),
        ),
      }),
      annotations: READ_ONLY,
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_get_devloop',
    {
      description: DESCRIPTIONS.portfolio_get_devloop,
      inputSchema: z.object({ lang }).strict(),
      outputSchema: z.object({
        intro: sourced,
        steps: z.array(
          z.object({
            name: z.string(),
            gate: z.boolean(),
            actor: z.enum(['human', 'agent', 'automation']),
            actor_name: z.string().optional(),
            record: z.string(),
            source_url: z.string(),
          }),
        ),
      }),
      annotations: READ_ONLY,
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_get_principles',
    {
      description: DESCRIPTIONS.portfolio_get_principles,
      inputSchema: z.object({ lang }).strict(),
      outputSchema: z.object({ gates: z.array(sourced), stack: z.array(sourced) }),
      annotations: READ_ONLY,
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_get_profile',
    {
      description: DESCRIPTIONS.portfolio_get_profile,
      inputSchema: z.object({ lang }).strict(),
      outputSchema: z.object({
        about: z.object({ paragraphs: z.array(z.string()), source_url: z.string() }),
        capabilities: z.object({
          items: z.array(z.object({ term: z.string(), body: z.string() })),
          source_url: z.string(),
        }),
        how_i_work: z.object({ items: z.array(z.string()), source_url: z.string() }),
        contacts: z.object({
          items: z.array(z.object({ label: z.string(), url: z.string(), text: z.string() })),
          source_url: z.string(),
        }),
        contact_note: z.object({ text: z.string(), source_url: z.string() }),
        resume_url: z.string(),
      }),
      annotations: READ_ONLY,
    },
    placeholder,
  );
}
