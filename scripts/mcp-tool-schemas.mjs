// Build-only: the zod schemas of the four tools, moved verbatim out of
// worker/tools.mjs (issue #237). scripts/build-mcp-catalog.mjs registers them
// on a real McpServer once, at build time, and records what the SDK answers.
// Never imported from worker/.

import * as z from 'zod';
import { DESCRIPTIONS } from '../worker/tools.mjs';
import { READ_ONLY } from '../worker/result.mjs';

// The recorded protocol never runs a handler.
const placeholder = async () => ({ content: [] });

const lang = z.enum(['en', 'ru']).optional();
const group = z.enum(['platform', 'product']);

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
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_list_projects',
    {
      description: DESCRIPTIONS.portfolio_list_projects,
      inputSchema: z.object({ lang, group: group.optional() }).strict(),
      outputSchema: z.object({ projects: z.array(z.object(listItem)) }),
      annotations: READ_ONLY,
    },
    placeholder,
  );

  server.registerTool(
    'portfolio_get_project',
    {
      description: DESCRIPTIONS.portfolio_get_project,
      inputSchema: z
        .object({ slug: z.string().max(64).regex(/^[a-z0-9-]+$/), lang })
        .strict(),
      outputSchema: z.object({
        ...listItem,
        highlights: z.array(z.string()),
        repo_url: z.string().optional(),
        links: z.array(link),
        private: z.boolean(),
      }),
      annotations: READ_ONLY,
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
    },
    placeholder,
  );
}
