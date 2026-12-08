// R8 to R12, R15 to R17, R26: the built view runs in a local fake host that
// speaks the MCP Apps postMessage protocol. Tool results come from the real
// Worker handler over the recorded 0.1.68 catalog. A real host (the
// mcp-app-debug harness, a client) stays a reviewer step (journal).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-ignore plain .mjs
import { buildApp } from '../scripts/build-mcp-catalog.mjs';
// @ts-ignore plain .mjs
import { createHandler } from '../worker/index.mjs';
import { importBuiltView, labelsOfHtml } from './support/built-view.ts';
import { env, post, ROOT } from './support/mcp.ts';

const fixture = JSON.parse(readFileSync(`${ROOT}test/fixtures/mcp-0.1.68/catalog.json`, 'utf8'));
const catalog = JSON.parse(fixture.text);

// The tests drive the module script taken out of the built HTML (R30), not
// src/mcp-app/view.mjs.
let builtPromise: Promise<{ labels: any; mod: any }> | null = null;
function built() {
  builtPromise ??= (async () => {
    const { html } = await buildApp({ root: ROOT, catalog });
    return { labels: labelsOfHtml(html), mod: await importBuiltView(html) };
  })();
  return builtPromise;
}

async function callReal(handler: any, name: string, args: unknown) {
  const res: Response = await handler.fetch(
    post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { 'cf-connecting-ip': '192.0.2.1' }),
    env(),
  );
  return ((await res.json()) as any).result;
}

type Options = { theme?: string; locale?: string; openLinkError?: boolean; catalogJson?: string };

async function setup(options: Options = {}) {
  const { labels, mod } = await built();
  const handler = createHandler({ catalogJson: options.catalogJson ?? fixture.text, contentDigest: fixture.digest });
  const sent: any[] = [];
  const toolCalls: any[] = [];
  const root: any = {
    innerHTML: '',
    focused: null as string | null,
    querySelector(sel: string) {
      if (sel !== '[data-focus]') return null;
      const m = /<(h[12]) tabindex="-1" data-focus>/.exec(this.innerHTML);
      return m ? { focus: () => { root.focused = m[1]; } } : null;
    },
  };
  const envOps = {
    theme: null as string | null,
    lang: 'en',
    vars: {} as Record<string, string>,
    windows: [] as string[],
    setTheme: (t: string) => { envOps.theme = t; },
    setVar: (n: string, v: string) => { envOps.vars[n] = v; },
    setDocLang: (l: string) => { envOps.lang = l; },
    openWindow: (u: string) => { envOps.windows.push(u); },
  };
  let app: any;
  const post = (msg: any) => {
    sent.push(msg);
    if (msg.id === undefined || msg.method === undefined) return;
    (async () => {
      let reply: any;
      if (msg.method === 'ui/initialize') {
        reply = { result: { protocolVersion: msg.params.protocolVersion, hostContext: {
          theme: options.theme, locale: options.locale ?? 'en-US',
          toolInfo: { tool: { name: 'portfolio_list_projects' } },
        } } };
      } else if (msg.method === 'tools/call') {
        toolCalls.push(msg.params);
        reply = { result: await callReal(handler, msg.params.name, msg.params.arguments) };
      } else if (msg.method === 'ui/open-link') {
        reply = options.openLinkError ? { error: { code: -32000, message: 'denied' } } : { result: {} };
      } else {
        reply = { error: { code: -32601, message: 'no' } };
      }
      await app.onMessage({ jsonrpc: '2.0', id: msg.id, ...reply });
    })();
  };
  app = mod.createApp({ root, post, labels, env: envOps });
  return { app, root, sent, toolCalls, labels, envOps, handler };
}

/** Delivers the result of a first tool call, as a host does after the model called the tool. */
async function deliver(s: any, name: string, args: any) {
  await s.app.onMessage({
    jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { toolInfo: { tool: { name } } },
  });
  await s.app.onMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: args } });
  const result = await callReal(s.handler, name, args);
  await s.app.onMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: result });
}

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&#\d+;/g, ' ');

test('the view initializes through the bridge and announces itself', async () => {
  const s = await setup();
  await s.app.start();
  const [init, ready] = s.sent;
  assert.equal(init.method, 'ui/initialize');
  assert.equal(init.params.protocolVersion, '2026-01-26');
  assert.equal(init.params.appInfo.name, 'portfolio');
  assert.equal(ready.method, 'ui/notifications/initialized');
  assert.equal(ready.id, undefined);
});

test('a list result renders every project and both group labels', async () => {
  const s = await setup();
  await s.app.start();
  await deliver(s, 'portfolio_list_projects', {});
  const en = s.labels.en;
  assert.ok(s.root.innerHTML.includes(en.workGroupPlatform));
  assert.ok(s.root.innerHTML.includes(en.workGroupProducts));
  for (const p of catalog.projects) {
    assert.ok(s.root.innerHTML.includes(p.name.en), p.slug);
    assert.ok(s.root.innerHTML.includes(`data-slug="${p.slug}"`), p.slug);
  }
  assert.equal(s.toolCalls.length, 0, 'the delivered result needs no further call');
  assert.equal(s.root.focused, null, 'the first render does not move focus');
});

test('opening a project calls portfolio_get_project and renders the card', async () => {
  const s = await setup();
  await s.app.start();
  await deliver(s, 'portfolio_list_projects', {});
  const p = catalog.projects[0];
  await s.app.act('card', { slug: p.slug });
  assert.deepEqual(s.toolCalls, [{ name: 'portfolio_get_project', arguments: { slug: p.slug, lang: 'en' } }]);
  const html = s.root.innerHTML;
  for (const h of p.highlights.en) assert.ok(html.includes(h.replace(/&/g, '&#38;')) || html.includes(h), h);
  for (const l of p.links) assert.ok(html.includes(l.url), l.url);
  assert.ok(html.includes(p.page_url));
  assert.ok(html.includes(s.labels.en.breadcrumbLabel));
  assert.equal(s.root.focused, 'h1');
  const back = new RegExp(`<nav class="row" aria-label="${s.labels.en.breadcrumbLabel}"><button type="button" data-act="list">([^<]*)</button>`).exec(html);
  assert.equal(back?.[1], s.labels.en.mcpAppBack);
  assert.equal(s.labels.en.mcpAppBack, 'Back');
  assert.equal(s.labels.ru.mcpAppBack, 'Назад');
});

test('back renders the list again without a new tool call', async () => {
  const s = await setup();
  await s.app.start();
  await deliver(s, 'portfolio_list_projects', {});
  await s.app.act('card', { slug: catalog.projects[0].slug });
  const before = s.toolCalls.length;
  s.root.focused = null;
  await s.app.act('list');
  assert.equal(s.toolCalls.length, before);
  assert.ok(s.root.innerHTML.includes(s.labels.en.workGroupPlatform));
  assert.equal(s.root.focused, 'h1', 'a triggered render moves focus to the new heading');
});

test('switching to RU calls the tool with lang ru and renders Russian text, aria-pressed and root lang', async () => {
  const s = await setup();
  await s.app.start();
  await deliver(s, 'portfolio_list_projects', {});
  await s.app.act('lang', { lang: 'ru' });
  assert.deepEqual(s.toolCalls.at(-1), { name: 'portfolio_list_projects', arguments: { lang: 'ru' } });
  const html = s.root.innerHTML;
  assert.equal(s.root.focused, 'h1');
  assert.ok(html.includes(s.labels.ru.workGroupPlatform));
  assert.ok(html.includes(catalog.projects[0].name.ru));
  assert.ok(html.includes('data-lang="ru" aria-pressed="true"'));
  assert.ok(html.includes('data-lang="en" aria-pressed="false"'));
  assert.equal(s.envOps.lang, 'ru');
  await s.app.act('card', { slug: catalog.projects[0].slug });
  assert.deepEqual(s.toolCalls.at(-1), {
    name: 'portfolio_get_project', arguments: { slug: catalog.projects[0].slug, lang: 'ru' },
  });
  await s.app.act('lang', { lang: 'en' });
  assert.deepEqual(s.toolCalls.at(-1).arguments, { slug: catalog.projects[0].slug, lang: 'en' });
  assert.equal(s.envOps.lang, 'en');
});

test('numbers render every metric with label, value, source, method, time and the snapshot', async () => {
  const s = await setup();
  await s.app.start();
  await deliver(s, 'portfolio_list_projects', {});
  await s.app.act('numbers');
  assert.equal(s.toolCalls.at(-1).name, 'portfolio_metrics');
  assert.equal(s.root.focused, 'h1');
  const html = s.root.innerHTML;
  const en = s.labels.en;
  for (const key of ['statRepositories', 'statCommits', 'statReleases', 'statServices', 'statDevloopProposals']) {
    assert.ok(html.includes(en[key]), key);
  }
  for (const item of catalog.metrics.items) {
    assert.ok(html.includes(`>${item.value ?? '—'}<`), item.key);
    assert.ok(html.includes(`datetime="${item.collected_at}"`), item.key);
    assert.ok(html.includes(item.source), item.key);
    assert.ok(html.includes(item.method), item.key);
  }
  assert.ok(html.includes(`${en.statCaptionPrefix} ${catalog.metrics.snapshot_generated_at.slice(0, 10)}`));
  assert.ok(html.includes(en.statAttribution));
  assert.ok(html.includes('href="https://dmitriimashkov.com/approach/"'));
  assert.ok(html.includes('href="https://dmitriimashkov.com/"'));
  const calls = s.toolCalls.length;
  await s.app.act('numbers');
  assert.equal(s.toolCalls.length, calls, 'a held result is not requested again');
});

test('a metric with no value renders an em dash', async () => {
  const modified = JSON.parse(fixture.text);
  modified.metrics.items[0].value = null;
  modified.metrics.items[0].collected_at = null;
  const s = await setup({ catalogJson: JSON.stringify(modified) });
  await s.app.start();
  await s.app.act('numbers');
  assert.ok(s.root.innerHTML.includes('>—<'));
});

test('the numbers result as first screen, and the overview, render from their results', async () => {
  const a = await setup();
  await a.app.start();
  await deliver(a, 'portfolio_metrics', {});
  assert.ok(a.root.innerHTML.includes(a.labels.en.detailsNumbersSummary));
  const b = await setup();
  await b.app.start();
  await deliver(b, 'portfolio_overview', {});
  assert.ok(b.root.innerHTML.includes(catalog.overview.name.en));
  assert.ok(b.root.innerHTML.includes(catalog.overview.site_url));
});

test('a first project result renders the card', async () => {
  const s = await setup();
  await s.app.start();
  await deliver(s, 'portfolio_get_project', { slug: catalog.projects[1].slug });
  assert.ok(s.root.innerHTML.includes(catalog.projects[1].name.en));
  assert.equal(s.toolCalls.length, 0);
});

test('an error result falls back to the list through a tool call, with no error prose', async () => {
  const s = await setup();
  await s.app.start();
  await s.app.onMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: { slug: 'nope' } } });
  await s.app.onMessage({
    jsonrpc: '2.0', method: 'ui/notifications/tool-result',
    params: { isError: true, content: [{ type: 'text', text: 'boom' }] },
  });
  assert.deepEqual(s.toolCalls, [{ name: 'portfolio_list_projects', arguments: { lang: 'en' } }]);
  assert.ok(!s.root.innerHTML.includes('boom'));
  assert.equal(s.root.focused, null, 'a fallback the view chose on its own does not move focus');
});

test('the host locale and tool input choose the first language', async () => {
  const ru = await setup({ locale: 'ru-RU' });
  await ru.app.start();
  await deliver(ru, 'portfolio_list_projects', {});
  assert.ok(ru.root.innerHTML.includes(ru.labels.ru.workGroupPlatform));
  assert.equal(ru.toolCalls.at(-1).arguments.lang, 'ru', 'the English result is requested again in Russian');
  const input = await setup({ locale: 'en-US' });
  await input.app.start();
  await deliver(input, 'portfolio_list_projects', { lang: 'ru' });
  assert.ok(input.root.innerHTML.includes(input.labels.ru.workGroupPlatform));
  assert.equal(input.toolCalls.length, 0, 'a result delivered in the chosen language is used as is');
});

test('the theme and documented style variables come from the host context', async () => {
  const s = await setup({ theme: 'dark' });
  await s.app.start();
  assert.equal(s.envOps.theme, 'dark');
  await s.app.onMessage({
    jsonrpc: '2.0', method: 'ui/notifications/host-context-changed',
    params: { theme: 'light', styles: { variables: { '--color-text-primary': '#111', '--evil': 'x', '--font-sans': 'serif' } } },
  });
  assert.equal(s.envOps.theme, 'light');
  assert.deepEqual(s.envOps.vars, { '--color-text-primary': '#111', '--font-sans': 'serif' });
});

test('link activation goes through ui/open-link, with window.open as the fallback', async () => {
  const s = await setup();
  await s.app.start();
  await s.app.act('open', { url: 'https://example.com/x' });
  const open = s.sent.find((m: any) => m.method === 'ui/open-link');
  assert.deepEqual(open.params, { url: 'https://example.com/x' });
  assert.deepEqual(s.envOps.windows, []);
  const denied = await setup({ openLinkError: true });
  await denied.app.start();
  await denied.app.act('open', { url: 'https://example.com/y' });
  assert.deepEqual(denied.envOps.windows, ['https://example.com/y']);
});

test('ping and resource teardown are answered', async () => {
  const s = await setup();
  await s.app.onMessage({ jsonrpc: '2.0', id: 'p1', method: 'ping' });
  await s.app.onMessage({ jsonrpc: '2.0', id: 'p2', method: 'ui/resource-teardown', params: {} });
  assert.deepEqual(s.sent, [
    { jsonrpc: '2.0', id: 'p1', result: {} },
    { jsonrpc: '2.0', id: 'p2', result: {} },
  ]);
});

test('a hostile project name is escaped and a non-https link is shown as text', async () => {
  const hostile = JSON.parse(fixture.text);
  hostile.projects[0].name.en = '<img src=x onerror=alert(1)>"\'&';
  hostile.projects[0].page_url = 'javascript:alert(1)';
  hostile.projects[0].links[0] = { label: { en: '<b>x</b>', ru: 'x' }, url: 'javascript:alert(2)' };
  const s = await setup({ catalogJson: JSON.stringify(hostile) });
  await s.app.start();
  await deliver(s, 'portfolio_list_projects', {});
  assert.ok(!s.root.innerHTML.includes('<img'));
  assert.ok(s.root.innerHTML.includes('&#60;img src=x onerror=alert(1)&#62;&#34;&#39;&#38;'));
  assert.ok(!s.root.innerHTML.includes('href="javascript:'));
  await s.app.act('card', { slug: hostile.projects[0].slug });
  assert.ok(!s.root.innerHTML.includes('<b>'));
  assert.ok(!s.root.innerHTML.includes('href="javascript:'));
});

test('messages from a source other than the parent window are ignored', async () => {
  const { fromParent } = (await built()).mod;
  const parent = {};
  const win = { parent };
  assert.equal(fromParent(win, { source: parent }), true);
  assert.equal(fromParent(win, { source: {} }), false);
  assert.equal(fromParent(win, { source: null }), false);
});

test('rendered text is only label text, tool-result text, digits and the dash', async () => {
  const { labels, mod } = await built();
  const sentinelLabels = {
    ...labels,
    en: Object.fromEntries(Object.keys(labels.en).map((k) => [k, `[${k}]`])),
  };
  const handler = createHandler({ catalogJson: fixture.text, contentDigest: fixture.digest });
  const root: any = { innerHTML: '' };
  const sent: any[] = [];
  const app: any = mod.createApp({
    root, labels: sentinelLabels,
    post: (m: any) => {
      sent.push(m);
      if (m.method !== 'tools/call') return;
      callReal(handler, m.params.name, m.params.arguments).then((result) => app.onMessage({ jsonrpc: '2.0', id: m.id, result }));
    },
  });
  await app.act('list');
  await app.act('card', { slug: catalog.projects[0].slug });
  await app.act('numbers');
  const words = text(root.innerHTML);
  // Everything left once label sentinels, digits and punctuation are removed must occur in the tool results.
  const rest = words.replace(/\[[A-Za-z]+\]/g, ' ').replace(/[^A-Za-z]+/g, ' ').trim().split(/\s+/);
  const allowed = new Set<string>(fixture.text.split(/[^A-Za-z]+/));
  allowed.add('UTC');
  for (const w of rest) assert.ok(allowed.has(w) || w === '', `unexpected literal text: ${w}`);
});

test('without toolInfo the screen is chosen from the result shape', async () => {
  for (const [name, args, expect] of [
    ['portfolio_overview', {}, catalog.overview.name.en],
    ['portfolio_list_projects', {}, catalog.projects[0].name.en],
    ['portfolio_get_project', { slug: catalog.projects[2].slug }, catalog.projects[2].summary.en],
    ['portfolio_metrics', {}, catalog.metrics.items[0].method],
  ] as [string, any, string][]) {
    const s = await setup();
    await s.app.onMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: args } });
    await s.app.onMessage({
      jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: await callReal(s.handler, name, args),
    });
    assert.ok(s.root.innerHTML.includes(expect), name);
    assert.equal(s.toolCalls.length, 0, name);
  }
});
