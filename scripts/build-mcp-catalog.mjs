#!/usr/bin/env node
// Generates the one catalog the public MCP Worker (worker/) and the site
// (public/mcp-catalog.json) both serve (issue #231, ADR-0007).
//
//   buildCatalog({ root }) -> { text, digest }
//
// Inputs: src/content/projects/*.{en,ru}.md, src/data/metrics.json,
// src/data/platform.json (validated by scripts/platform-data.mjs),
// src/i18n/ui.ts and package.json `version`. There is no build time in the
// output, so two generations of the same commit are byte-identical. The
// digest is the lowercase hex SHA-256 of `text` and is not inside it.
//
//   buildProtocol() -> { text }
//
// buildProtocol runs the real MCP SDK once, in Node, against the zod schemas
// in scripts/mcp-tool-schemas.mjs and records what it answers to initialize
// and tools/list, so the Worker's request path needs neither (issue #237).
//
//   buildApp({ root, catalog }) -> { html }
//
// buildApp inlines src/mcp-app/view.{html,css,mjs} and the label object built
// from src/i18n/ui.ts into the one HTML file of the MCP App resource (ADR-0008).
//
// CLI: writes public/mcp-catalog.json (exactly `text`),
// worker/generated/catalog.mjs (CATALOG_JSON, CONTENT_DIGEST),
// worker/generated/protocol.mjs (which also carries the MCP App resource strings: one generated module
// fewer on the Worker's cold path, see ADR-0008). All outputs are gitignored. `--public-dir` and `--worker-dir` override the targets.

import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import { parse as parseYaml } from 'yaml';
import { INSTRUCTIONS, SERVER_NAME } from '../worker/tools.mjs';
import { registerToolDefinitions } from './mcp-tool-schemas.mjs';
import { HOME_IDS, homeUrl } from '../src/lib/home-ids.mjs';
import { approachUrl, connectionId, IDS, stepId, validatePlatform } from './platform-data.mjs';
import { resolveMctlCssPath } from './check-contrast.mjs';
import { APP_MIME, APP_URI } from '../worker/result.mjs';

const SITE = 'https://dmitriimashkov.com';
export const APP_MAX_BYTES = 40960;
export const APP_RESOURCE_META = { ui: { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true } };
const APP_LABEL_KEYS = [
  'navWork', 'navLabel', 'breadcrumbLabel', 'workGroupPlatform', 'workGroupProducts', 'workPrivateRepo',
  'detailsNumbersSummary', 'statRepositories', 'statCommits', 'statReleases', 'statServices',
  'statDevloopProposals', 'statCaptionPrefix', 'statAttribution', 'langEn', 'langRu', 'langSwitchToEn',
  'langSwitchToRu', 'mcpAppBack',
];
const APP_METRIC_LABELS = {
  repos: 'statRepositories',
  commits: 'statCommits',
  releases: 'statReleases',
  services: 'statServices',
  devloop_proposals: 'statDevloopProposals',
};
const APP_METRIC_PAGES = {
  repos: `${SITE}/`,
  commits: `${SITE}/`,
  releases: `${SITE}/`,
  services: `${SITE}/`,
  devloop_proposals: `${SITE}/approach/`,
};
const GROUP_ORDER = ['platform', 'product'];
const PROJECT_KEYS = new Set(['slug', 'lang', 'name', 'group', 'order', 'repo', 'private', 'stack', 'summary', 'links']);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonical(value[key]);
    }
    return out;
  }
  return value;
}

export function serialise(catalog) {
  return JSON.stringify(canonical(catalog));
}

function fail(file, message) {
  throw new Error(`build-mcp-catalog: ${file}: ${message}`);
}

function parseProject(file, raw) {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
  if (!match) fail(file, 'no frontmatter');
  const data = parseYaml(match[1]);
  if (!data || typeof data !== 'object') fail(file, 'frontmatter is not a mapping');
  for (const key of Object.keys(data)) {
    if (!PROJECT_KEYS.has(key)) fail(file, `unknown frontmatter key "${key}"`);
  }
  if (typeof data.slug !== 'string' || !/^[a-z0-9-]+$/.test(data.slug)) fail(file, 'bad slug');
  if (data.lang !== 'en' && data.lang !== 'ru') fail(file, 'bad lang');
  if (typeof data.name !== 'string' || !data.name) fail(file, 'bad name');
  if (!GROUP_ORDER.includes(data.group)) fail(file, 'bad group');
  if (!Number.isInteger(data.order) || data.order < 0) fail(file, 'bad order');
  if (data.repo !== undefined && !(typeof data.repo === 'string' && /^https:\/\/github\.com\/\S+$/.test(data.repo))) {
    fail(file, 'bad repo');
  }
  if (data.private !== undefined && typeof data.private !== 'boolean') fail(file, 'bad private');
  if (!Array.isArray(data.stack) || data.stack.length === 0 || data.stack.some((c) => typeof c !== 'string' || !c)) {
    fail(file, 'bad stack');
  }
  if (typeof data.summary !== 'string' || !data.summary || data.summary.includes('\n')) fail(file, 'bad summary');
  const links = data.links ?? [];
  if (!Array.isArray(links)) fail(file, 'bad links');
  for (const link of links) {
    if (!link || typeof link !== 'object' || Object.keys(link).some((k) => k !== 'label' && k !== 'url')) {
      fail(file, 'bad link entry');
    }
    if (typeof link.label !== 'string' || !link.label) fail(file, 'bad link label');
    if (typeof link.url !== 'string' || !/^https:\/\/\S+$/.test(link.url)) fail(file, 'bad link url');
  }
  const highlights = [];
  for (const line of match[2].split('\n')) {
    if (line.trim() === '') continue;
    if (!line.startsWith('- ')) fail(file, `body line is not a top-level bullet: ${JSON.stringify(line)}`);
    highlights.push(line.slice(2));
  }
  return { ...data, links, highlights };
}

export async function buildCatalog({ root }) {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const metrics = JSON.parse(await readFile(path.join(root, 'src/data/metrics.json'), 'utf8'));
  const uiModule = await import(pathToFileURL(path.join(root, 'src/i18n/ui.ts')).href);
  const { ui, chipRu } = uiModule;

  const dir = path.join(root, 'src/content/projects');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
  const bySlug = new Map();
  for (const f of files) {
    const p = parseProject(f, await readFile(path.join(dir, f), 'utf8'));
    const entry = bySlug.get(p.slug) ?? {};
    if (entry[p.lang]) fail(f, `duplicate ${p.lang} entry for slug "${p.slug}"`);
    entry[p.lang] = p;
    bySlug.set(p.slug, entry);
  }
  const projects = [];
  for (const [slug, { en, ru }] of bySlug) {
    if (!en || !ru) fail(slug, 'expected exactly one en and one ru file');
    const project = {
      slug,
      group: en.group,
      order: en.order,
      private: en.private === true,
      name: { en: en.name, ru: ru.name },
      summary: { en: en.summary, ru: ru.summary },
      stack: { en: [...en.stack], ru: en.stack.map((chip) => chipRu(chip)) },
      highlights: { en: en.highlights, ru: ru.highlights },
      links: en.links.map((link, i) => ({
        label: { en: link.label, ru: ru.links[i]?.label ?? link.label },
        url: link.url,
      })),
      page_url: `${SITE}/work/#${slug}`,
    };
    if (en.repo) project.repo_url = en.repo;
    projects.push(project);
  }
  projects.sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || a.order - b.order);
  for (const p of projects) delete p.order;

  const platform = JSON.parse(await readFile(path.join(root, 'src/data/platform.json'), 'utf8'));
  validatePlatform(platform, { cycleNodes: ui.cycleNodes, projects });
  const zip = (key, url) => {
    const { en, ru } = ui[key];
    if (en.length !== ru.length) fail('src/i18n/ui.ts', `${key}: en and ru differ in length`);
    return en.map((t, i) => ({ text: { en: t, ru: ru[i] }, source_url: url }));
  };

  const pair = (key) => ({ en: ui[key].en, ru: ui[key].ru });
  const pairList = (key) => {
    const { en, ru } = ui[key];
    if (en.length !== ru.length) fail('src/i18n/ui.ts', `${key}: en and ru differ in length`);
    return { en, ru };
  };
  const contacts = ui.contactItems.en.map((c, i) => {
    const r = ui.contactItems.ru[i];
    if (!r || r.href !== c.href) fail('src/i18n/ui.ts', `contactItems: en and ru differ in href at index ${i}`);
    return {
      url: c.href,
      label: { en: c.label, ru: r.label },
      text: { en: c.text, ru: r.text },
    };
  });
  if (ui.contactItems.ru.length !== ui.contactItems.en.length) {
    fail('src/i18n/ui.ts', 'contactItems: en and ru differ in length');
  }
  const generator = await readFile(path.join(root, 'scripts/render-resume.mjs'), 'utf8');
  const resumeFile = /const OUT = path\.join\(DIST_DIR, '([^']+\.pdf)'\)/.exec(generator);
  if (!resumeFile) fail('scripts/render-resume.mjs', 'output file name not found');
  const profile = {
    about: { paragraphs: pairList('aboutParagraphs'), source_url: homeUrl(HOME_IDS.about) },
    capabilities: { items: pairList('capabilityItems'), source_url: homeUrl(HOME_IDS.capabilities) },
    how_i_work: { items: pairList('detailsWorkItems'), source_url: homeUrl(HOME_IDS.howIWork) },
    contacts: { items: contacts, source_url: homeUrl(HOME_IDS.contact) },
    contact_note: { text: pair('contactIntro'), source_url: homeUrl(HOME_IDS.contact) },
    resume_url: `${SITE}/${resumeFile[1]}`,
  };
  const { github, mctl } = metrics.sources;
  const item = (key, source, src, extra = {}) => ({
    key,
    value: typeof src[key] === 'number' ? src[key] : null,
    source,
    method: src.method,
    collected_at: src.collected_at ?? null,
    ...extra,
  });
  const mctlExtra = typeof mctl.stale === 'boolean' ? { stale: mctl.stale } : {};
  const githubExtra = typeof github.stale === 'boolean' ? { stale: github.stale } : {};

  const catalog = {
    release: pkg.version,
    overview: {
      name: pair('heroName'),
      role: pair('heroEyebrow'),
      thesis: pair('heroThesis'),
      subline: pair('heroSubline'),
      site_url: `${SITE}/`,
      pages: [
        { title: pair('navHome'), url: `${SITE}/` },
        { title: pair('navWork'), url: `${SITE}/work/` },
        { title: pair('navApproach'), url: `${SITE}/approach/` },
        {
          title: {
            en: `${ui.navColophon.en}: ${ui.colophonGloss.en}`,
            ru: `${ui.navColophon.ru}: ${ui.colophonGloss.ru}`,
          },
          url: `${SITE}/colophon/`,
        },
      ],
      mcp_url: `${SITE}/mcp`,
      llms_txt_url: `${SITE}/llms.txt`,
    },
    projects,
    metrics: {
      snapshot_generated_at: metrics.generated_at,
      items: [
        item('repos', 'github', github, githubExtra),
        item('commits', 'github', github, githubExtra),
        item('releases', 'github', github, githubExtra),
        item('services', 'mctl', mctl, mctlExtra),
        item('devloop_proposals', 'mctl', mctl, mctlExtra),
      ],
    },
    profile,
    approach: {
      intro: { text: pair('approachIntro'), source_url: approachUrl(IDS.intro) },
      steps: platform.devloop.steps.map((s, i) => ({
        name: { en: ui.cycleNodes.en[i], ru: ui.cycleNodes.ru[i] },
        gate: s.gate,
        actor: s.actor,
        actor_name: s.actor_name,
        record: s.record,
        source_url: approachUrl(stepId(s.key)),
      })),
      gates: zip('detailsGatesItems', approachUrl(IDS.gates)),
      stack: zip('detailsStackItems', approachUrl(IDS.stack)),
    },
    platform: {
      components: platform.architecture.components.map((slug) => {
        const p = projects.find((x) => x.slug === slug);
        return { slug, role: p.summary, page_url: p.page_url };
      }),
      connections: platform.architecture.connections.map((c) => ({
        from: c.from,
        to: c.to,
        text: c.text,
        source_url: approachUrl(connectionId(c)),
      })),
    },
  };
  const text = serialise(catalog);
  const digest = createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
  return { text, digest };
}

export function workerModule({ text, digest }) {
  return `export const CATALOG_JSON = ${JSON.stringify(text)};\nexport const CONTENT_DIGEST = ${JSON.stringify(digest)};\n`;
}

/** Light and dark fallback colours for view.css, read from the site's token source. */
export async function appColours() {
  const css = await readFile(await resolveMctlCssPath(), 'utf8');
  const token = (name) => {
    const m = new RegExp(`--mctl-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css);
    if (!m) fail('mctl.css', `token ${name} not found`);
    return m[1].toLowerCase();
  };
  const out = {};
  for (const theme of ['light', 'dark']) {
    out[`${theme}-bg`] = token(`surface-${theme}-bg`);
    out[`${theme}-fg`] = token(`surface-${theme}-fg`);
    out[`${theme}-fg-muted`] = token(`surface-${theme}-fg-muted`);
    out[`${theme}-line`] = token(`surface-${theme}-line`);
  }
  return out;
}

const trimLines = (text) =>
  text
    .split('\n')
    .map((l) => l.replace(/^\s+/, '').replace(/\s+$/, ''))
    .filter(Boolean);
const slimCss = (text) => trimLines(text.replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
export const slimJs = (text) =>
  trimLines(text)
    .filter((l) => !/^(\/\/|\/\*\*|\*\/|\*(\s|$))/.test(l))
    .join('\n');

export async function buildApp({ root, catalog }) {
  const dir = path.join(root, 'src/mcp-app');
  const [html, css, js] = await Promise.all(
    ['view.html', 'view.css', 'view.mjs'].map((f) => readFile(path.join(dir, f), 'utf8')),
  );
  const { ui } = await import(pathToFileURL(path.join(root, 'src/i18n/ui.ts')).href);
  const keys = catalog.metrics.items.map((i) => i.key);
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  if (!same(Object.keys(APP_METRIC_LABELS), keys) || !same(Object.keys(APP_METRIC_PAGES), keys)) {
    fail('mcp-app', `metric keys ${keys.join(',')} differ from the view's label and page maps`);
  }
  const labels = { en: {}, ru: {} };
  for (const key of APP_LABEL_KEYS) {
    if (!ui[key]) fail('src/i18n/ui.ts', `missing key ${key}`);
    labels.en[key] = ui[key].en;
    labels.ru[key] = ui[key].ru;
  }
  labels.metricLabels = APP_METRIC_LABELS;
  labels.metricPages = APP_METRIC_PAGES;
  labels.release = catalog.release;
  const colours = await appColours();
  const paint = css.replace(/\{\{([a-z-]+)\}\}/g, (_, name) => colours[name] ?? fail('view.css', `unknown placeholder ${name}`));
  // Collapse indentation and comment-only lines; no minifier dependency. CSS
  // keeps the block-comment regex (it holds no strings with a comment opener).
  // JS is never stripped by a whole-text regex, which would also cut a string
  // or a regular expression that contains a comment opener: only whole lines
  // that start with a comment marker are dropped.
  const labelJson = JSON.stringify(labels).replace(/</g, '\\u003c');
  const out = html
    .replace('/*CSS*/', () => slimCss(paint))
    .replace('/*LABELS*/', () => labelJson)
    .replace('/*JS*/', () => slimJs(js));
  const bytes = Buffer.byteLength(out, 'utf8');
  if (bytes > APP_MAX_BYTES) fail('mcp-app', `view is ${bytes} bytes, over ${APP_MAX_BYTES}`);
  return { html: out };
}

async function sdkResponse(server, id, method, params) {
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(
      new Request('https://build.invalid/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': LATEST_PROTOCOL_VERSION,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }),
      }),
    );
    return await res.json();
  } finally {
    await transport.close();
  }
}

async function sdkResult(server, id, method, params) {
  const json = await sdkResponse(server, id, method, params);
  if (!json.result) fail('protocol', `${method} answered ${JSON.stringify(json)}`);
  return json.result;
}

export async function buildProtocol({ appHtml = '' } = {}) {
  const server = () => {
    const s = new McpServer({ name: SERVER_NAME, version: '0.0.0' }, { instructions: INSTRUCTIONS });
    registerToolDefinitions(s);
    s.registerResource('portfolio_app', APP_URI, { mimeType: APP_MIME, _meta: APP_RESOURCE_META }, () => ({
      contents: [{ uri: APP_URI, mimeType: APP_MIME, text: appHtml, _meta: APP_RESOURCE_META }],
    }));
    return s;
  };
  const list = await sdkResult(server(), 2, 'tools/list');
  const init = await sdkResult(server(), 1, 'initialize', {
    protocolVersion: LATEST_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'build', version: '0' },
  });
  const resourcesList = await sdkResult(server(), 3, 'resources/list');
  const templatesList = await sdkResult(server(), 4, 'resources/templates/list');
  const read = await sdkResult(server(), 5, 'resources/read', { uri: APP_URI });
  const errorOf = async (params) => {
    const json = await sdkResponse(server(), 6, 'resources/read', params);
    if (!json.error) fail('protocol', `resources/read ${JSON.stringify(params)} answered ${JSON.stringify(json)}`);
    return { code: json.error.code, message: json.error.message };
  };
  // The SDK names the requested URI in its not-found message, so record the
  // message around a probe URI; the Worker puts the requested URI back in.
  const PROBE = 'ui://probe/none';
  const unknown = await errorOf({ uri: PROBE });
  const parts = unknown.message.split(PROBE);
  if (parts.length !== 2) fail('protocol', `unexpected not-found message ${JSON.stringify(unknown.message)}`);
  const errors = {
    unknown: { code: unknown.code, before: parts[0], after: parts[1] },
    invalid: await errorOf({}),
  };
  const text = [
    `export const TOOLS_LIST_RESULT = ${JSON.stringify(JSON.stringify(list))};`,
    `export const INIT_CAPABILITIES = ${JSON.stringify(JSON.stringify(init.capabilities))};`,
    `export const SERVER_NAME = ${JSON.stringify(init.serverInfo.name)};`,
    `export const INSTRUCTIONS = ${JSON.stringify(init.instructions)};`,
    `export const TOOL_NAMES = ${JSON.stringify(list.tools.map((t) => t.name))};`,
    `export const SUPPORTED_PROTOCOL_VERSIONS = ${JSON.stringify(SUPPORTED_PROTOCOL_VERSIONS)};`,
    `export const LATEST_PROTOCOL_VERSION = ${JSON.stringify(LATEST_PROTOCOL_VERSION)};`,
    `export const APP_URI = ${JSON.stringify(APP_URI)};`,
    `export const RESOURCES_LIST_RESULT = ${JSON.stringify(JSON.stringify(resourcesList))};`,
    `export const RESOURCE_TEMPLATES_LIST_RESULT = ${JSON.stringify(JSON.stringify(templatesList))};`,
    `export const RESOURCE_READ_RESULT = ${JSON.stringify(JSON.stringify(read))};`,
    `export const RESOURCE_READ_ERRORS = ${JSON.stringify(errors)};`,
    '',
  ].join('\n');
  return { text, list, resourcesList, templatesList, read, errors };
}

async function main() {
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : fallback;
  };
  const publicDir = opt('--public-dir', path.join(root, 'public'));
  const workerDir = opt('--worker-dir', path.join(root, 'worker/generated'));
  const built = await buildCatalog({ root });
  await mkdir(publicDir, { recursive: true });
  await mkdir(workerDir, { recursive: true });
  await writeFile(path.join(publicDir, 'mcp-catalog.json'), built.text, 'utf8');
  await writeFile(path.join(workerDir, 'catalog.mjs'), workerModule(built), 'utf8');
  const { html } = await buildApp({ root, catalog: JSON.parse(built.text) });
  const protocol = await buildProtocol({ appHtml: html });
  await writeFile(path.join(workerDir, 'protocol.mjs'), protocol.text, 'utf8');
  console.log(`build-mcp-catalog: ${built.text.length} chars, sha256 ${built.digest}`);
}

/**
 * True only when this file is run directly, not imported by a test. Prefers
 * `import.meta.main`; falls back to comparing realpaths.
 */
function isEntryPoint() {
  if (typeof import.meta.main !== 'undefined') {
    return import.meta.main;
  }
  if (!process.argv[1]) {
    return false;
  }
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  await main();
}
