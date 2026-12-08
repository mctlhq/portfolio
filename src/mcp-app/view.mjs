// MCP App view for ui://portfolio/app (ADR-0008). Plain JS, no dependencies,
// inlined into the one HTML file the Worker serves. Every user-facing string
// comes from a tool result or from the label object the generator builds from
// src/i18n/ui.ts; this file holds none. It makes no network request of its
// own: all data comes through the host bridge (postMessage).

const SPEC = '2026-01-26';
const DASH = '—';
const TOOL_OF = {
  overview: 'portfolio_overview',
  list: 'portfolio_list_projects',
  card: 'portfolio_get_project',
  numbers: 'portfolio_metrics',
};
const SCREEN_OF_TOOL = Object.fromEntries(Object.entries(TOOL_OF).map(([k, v]) => [v, k]));
const STYLE_NAME = /^--(color|font)-[a-z0-9-]+$/;

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Only absolute https URLs become links; anything else is shown as text. */
export function safeHref(u) {
  return typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : null;
}

const shown = (u) => String(u).replace(/^https:\/\//, '');

function link(url, text) {
  const href = safeHref(url);
  if (!href) return esc(text ?? url);
  return `<a href="${esc(href)}" target="_blank" rel="noopener" data-open="${esc(href)}">${esc(text ?? shown(href))}</a>`;
}

export function formatValue(value) {
  return value === null || value === undefined ? DASH : String(value);
}

export function formatTime(iso) {
  if (typeof iso !== 'string') return DASH;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})[^Z]*Z$/.exec(iso);
  return m ? `${m[1]} ${m[2]} UTC` : iso;
}

export function renderChrome(state, L) {
  const lang = (code, key, switchKey) =>
    `<button type="button" data-act="lang" data-lang="${code}" aria-pressed="${state.lang === code}" aria-label="${esc(L[switchKey])}">${esc(L[key])}</button>`;
  return (
    `<nav class="row" aria-label="${esc(L.navLabel)}">` +
    `<button type="button" data-act="list">${esc(L.navWork)}</button>` +
    `<button type="button" data-act="numbers">${esc(L.detailsNumbersSummary)}</button>` +
    `<span class="group">${lang('en', 'langEn', 'langSwitchToEn')}${lang('ru', 'langRu', 'langSwitchToRu')}</span>` +
    '</nav>'
  );
}

export function renderOverview(data) {
  return (
    `<h1 tabindex="-1" data-focus>${esc(data.name)}</h1>` +
    `<p>${esc(data.role)}</p><p>${esc(data.thesis)}</p>` +
    `<p>${link(data.site_url)}</p>`
  );
}

function stackList(stack) {
  return `<ul class="stack">${(stack ?? []).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`;
}

export function renderList(data, L) {
  const groups = [
    ['platform', L.workGroupPlatform],
    ['product', L.workGroupProducts],
  ];
  const body = groups
    .map(([group, label]) => {
      const items = (data.projects ?? []).filter((p) => p.group === group);
      if (items.length === 0) return '';
      const rows = items
        .map(
          (p) =>
            `<li class="item"><h3><button type="button" class="link" data-act="card" data-slug="${esc(p.slug)}">${esc(p.name)}</button></h3>` +
            `<p>${esc(p.summary)}</p>${stackList(p.stack)}<p class="muted mono">${link(p.page_url)}</p></li>`,
        )
        .join('');
      return `<h2>${esc(label)}</h2><ul class="plain">${rows}</ul>`;
    })
    .join('');
  return `<h1 tabindex="-1" data-focus>${esc(L.navWork)}</h1>${body}`;
}

export function renderCard(data, L) {
  const head = safeHref(data.page_url) ? link(data.page_url, data.name) : esc(data.name);
  const highlights = (data.highlights ?? []).map((h) => `<li>${esc(h)}</li>`).join('');
  const links = (data.links ?? []).map((l) => `<li>${link(l.url, l.label)}</li>`).join('');
  const repo = data.repo_url ? `<li>${link(data.repo_url)}</li>` : '';
  return (
    `<nav class="row" aria-label="${esc(L.breadcrumbLabel)}"><button type="button" data-act="list">${esc(L.mcpAppBack)}</button></nav>` +
    `<h1 tabindex="-1" data-focus>${head}</h1>` +
    `<p>${esc(data.summary)}</p>${stackList(data.stack)}` +
    (data.private ? `<p class="muted">${esc(L.workPrivateRepo)}</p>` : '') +
    (highlights ? `<ul>${highlights}</ul>` : '') +
    (links || repo ? `<ul class="plain">${links}${repo}</ul>` : '') +
    (safeHref(data.page_url) ? `<p class="muted mono">${link(data.page_url)}</p>` : '')
  );
}

export function renderNumbers(data, L, labels) {
  const rows = (data.metrics ?? [])
    .map((m) => {
      const key = labels.metricLabels?.[m.key];
      const when = formatTime(m.collected_at);
      return (
        `<li class="item"><h3>${esc(key ? L[key] : m.key)}</h3>` +
        `<p class="value">${esc(formatValue(m.value))}</p>` +
        `<p class="muted mono">${esc(m.source)}</p><p class="muted">${esc(m.method)}</p>` +
        `<p class="muted"><time datetime="${esc(m.collected_at ?? '')}">${esc(when)}</time></p>` +
        (labels.metricPages?.[m.key] ? `<p class="mono">${link(labels.metricPages[m.key])}</p>` : '') +
        '</li>'
      );
    })
    .join('');
  const snap = String(data.snapshot_generated_at ?? '').slice(0, 10) || DASH;
  return (
    `<h1 tabindex="-1" data-focus>${esc(L.detailsNumbersSummary)}</h1><ul class="plain">${rows}</ul>` +
    `<p class="muted">${esc(L.statCaptionPrefix)} ${esc(snap)}</p><p class="muted">${esc(L.statAttribution)}</p>`
  );
}

/**
 * @param {{ root: any, post: (msg: object) => void, labels: any, env?: any }} options
 * env (all optional): setTheme(theme), setVar(name, value), setDocLang(lang),
 * openWindow(url), prefersDark(), locale().
 */
export function createApp({ root, post, labels, env = {} }) {
  const state = { lang: 'en', screen: null, ctx: {}, hostScreenTool: null };
  const cache = new Map();
  const pending = new Map();
  let nextId = 1;
  let inputArgs = {};
  let resizeSent = false;

  const L = () => labels[state.lang] ?? labels.en;
  const key = (name, args) => `${name}\u0000${JSON.stringify(args)}`;
  const argsFor = (screen, lang, ctx) => {
    if (screen === 'overview') return { lang };
    if (screen === 'list') return { lang, ...(ctx.group ? { group: ctx.group } : {}) };
    if (screen === 'card') return { slug: ctx.slug, lang };
    return {};
  };

  function request(method, params) {
    const id = nextId++;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      post({ jsonrpc: '2.0', id, method, params });
    });
  }
  const notify = (method, params) => post({ jsonrpc: '2.0', method, ...(params ? { params } : {}) });

  function setLang(lang) {
    state.lang = lang;
    env.setDocLang?.(lang);
  }

  function paint(screen, data, focus) {
    const l = L();
    const body =
      screen === 'overview'
        ? renderOverview(data)
        : screen === 'list'
          ? renderList(data, l)
          : screen === 'card'
            ? renderCard(data, l)
            : renderNumbers(data, l, labels);
    root.innerHTML = renderChrome(state, l) + body;
    if (focus) root.querySelector?.('[data-focus]')?.focus?.();
    if (!resizeSent) {
      resizeSent = true;
      env.observeSize?.((size) => notify('ui/notifications/size-changed', size));
    }
  }

  async function callTool(name, args) {
    const k = key(name, args);
    if (cache.has(k)) return cache.get(k);
    const res = await request('tools/call', { name, arguments: args });
    const result = res?.result;
    if (!result || result.isError || !result.structuredContent) return null;
    cache.set(k, result.structuredContent);
    return result.structuredContent;
  }

  /** Shows a screen, calling the tool through the host unless it is cached. */
  async function show(screen, ctx = {}, { focus = false } = {}) {
    const args = argsFor(screen, state.lang, ctx);
    const data = await callTool(TOOL_OF[screen], args);
    if (!data) {
      if (screen === 'list') return;
      return show('list', {}, { focus });
    }
    state.screen = screen;
    state.ctx = ctx;
    paint(screen, data, focus);
  }

  function screenOfResult(result, toolName) {
    if (toolName && SCREEN_OF_TOOL[toolName]) return SCREEN_OF_TOOL[toolName];
    const sc = result?.structuredContent;
    if (!sc || typeof sc !== 'object') return null;
    if (sc.projects) return 'list';
    if (sc.highlights) return 'card';
    if (sc.metrics) return 'numbers';
    if (sc.pages) return 'overview';
    return null;
  }

  function onToolResult(params) {
    const result = params ?? {};
    const screen = screenOfResult(result, state.hostScreenTool);
    if (result.isError || !screen) return show('list', {});
    const sc = result.structuredContent;
    const ctx = { slug: sc?.slug ?? inputArgs.slug, group: inputArgs.group };
    cache.set(key(TOOL_OF[screen], argsFor(screen, inputArgs.lang === 'ru' ? 'ru' : 'en', ctx)), sc);
    return show(screen, ctx);
  }

  function applyContext(ctx) {
    if (!ctx || typeof ctx !== 'object') return;
    if (ctx.theme === 'light' || ctx.theme === 'dark') env.setTheme?.(ctx.theme);
    const vars = ctx.styles?.variables;
    if (vars && typeof vars === 'object') {
      for (const [name, value] of Object.entries(vars)) {
        if (STYLE_NAME.test(name) && typeof value === 'string') env.setVar?.(name, value);
      }
    }
    if (ctx.toolInfo?.tool?.name) state.hostScreenTool = ctx.toolInfo.tool.name;
  }

  async function start() {
    const res = await request('ui/initialize', {
      protocolVersion: SPEC,
      appInfo: { name: 'portfolio', version: String(labels.release ?? '') },
      appCapabilities: {},
    });
    applyContext(res?.result?.hostContext);
    const locale = res?.result?.hostContext?.locale;
    if (typeof locale === 'string' && locale.toLowerCase().startsWith('ru')) setLang('ru');
    notify('ui/notifications/initialized');
  }

  function onMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return Promise.resolve();
    if (msg.method === undefined && msg.id !== undefined && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg.error ? { error: msg.error } : { result: msg.result });
      return Promise.resolve();
    }
    switch (msg.method) {
      case 'ui/notifications/tool-input': {
        const a = msg.params?.arguments;
        inputArgs = a && typeof a === 'object' ? a : {};
        if (inputArgs.lang === 'en' || inputArgs.lang === 'ru') setLang(inputArgs.lang);
        return Promise.resolve();
      }
      case 'ui/notifications/tool-result':
        return onToolResult(msg.params);
      case 'ui/notifications/host-context-changed':
        applyContext(msg.params);
        return Promise.resolve();
      case 'ui/resource-teardown':
      case 'ping':
        if (msg.id !== undefined) post({ jsonrpc: '2.0', id: msg.id, result: {} });
        return Promise.resolve();
      default:
        if (msg.id !== undefined && msg.method) {
          post({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: String(msg.method) } });
        }
        return Promise.resolve();
    }
  }

  /** A click on a control or link; `data` is the element's data-* map. */
  async function act(name, data = {}) {
    if (name === 'list') return show('list', { group: state.ctx.group }, { focus: true });
    if (name === 'numbers') return show('numbers', {}, { focus: true });
    if (name === 'card') return show('card', { slug: data.slug }, { focus: true });
    if (name === 'lang') {
      if (data.lang !== 'en' && data.lang !== 'ru') return;
      setLang(data.lang);
      return show(state.screen ?? 'list', state.ctx, { focus: true });
    }
    if (name === 'open') {
      const res = await request('ui/open-link', { url: data.url });
      if (res?.error) env.openWindow?.(data.url);
    }
  }

  return { onMessage, act, start, state };
}

/** True only for a message sent by the window that embeds the view. */
export function fromParent(win, event) {
  return event.source === win.parent;
}

export function boot(win) {
  const doc = win.document;
  const labels = JSON.parse(doc.getElementById('labels').textContent);
  const root = doc.getElementById('app');
  const html = doc.documentElement;
  const env = {
    setTheme: (t) => html.setAttribute('data-theme', t),
    setVar: (n, v) => html.style.setProperty(n, v),
    setDocLang: (l) => html.setAttribute('lang', l),
    openWindow: (u) => win.open(u, '_blank', 'noopener'),
    observeSize: (cb) => {
      if (typeof win.ResizeObserver !== 'function') return;
      new win.ResizeObserver(() => cb({ width: Math.ceil(html.scrollWidth), height: Math.ceil(html.scrollHeight) })).observe(html);
    },
  };
  html.setAttribute('lang', 'en');
  const app = createApp({ root, post: (m) => win.parent.postMessage(m, '*'), labels, env });
  win.addEventListener('message', (event) => {
    if (fromParent(win, event)) app.onMessage(event.data);
  });
  root.addEventListener('click', (event) => {
    const open = event.target.closest?.('a[data-open]');
    if (open) {
      event.preventDefault();
      app.act('open', { url: open.getAttribute('data-open') });
      return;
    }
    const el = event.target.closest?.('[data-act]');
    if (el) app.act(el.getAttribute('data-act'), { slug: el.getAttribute('data-slug'), lang: el.getAttribute('data-lang') });
  });
  app.start();
  return app;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot(window);
