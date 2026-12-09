// Host bridge for the MCP App on /mcp-app/ (ADR-0009). Plain JS, no imports,
// served as /mcp-app/host.js (scripts/check-dist.mjs caps it at 8192 bytes).
// It runs the portfolio view in a sandboxed frame and answers its JSON-RPC
// messages by calling the public endpoint. It passes the frame nothing but
// JSON-RPC results and the host context (theme, locale, toolInfo, displayMode).

const LINK = /^https:\/\/[^\s"'<>]+$/;
const LIST = 'portfolio_list_projects';
const noop = () => {};

export function createHost({
  frame, fetchImpl, endpoint = '/mcp', allow = [], protocolVersion = '', release = '',
  context = () => ({}), onReady = noop, onRateLimited = noop, onUnavailable = noop,
  onAnswered = noop,
  openWindow = noop, setHeight = noop,
}) {
  let seq = 0;
  const send = (msg) => frame.contentWindow?.postMessage(msg, '*');
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
  const lang = () => (context().lang === 'ru' ? 'ru' : 'en');
  const hostContext = () => ({
    theme: context().theme === 'light' ? 'light' : 'dark',
    locale: lang() === 'ru' ? 'ru-RU' : 'en-US',
    displayMode: 'inline',
    toolInfo: { tool: { name: LIST } },
  });

  /** Calls one tool through the endpoint; resolves to { result } or { error }. */
  async function call(name, args) {
    const unavailable = () => {
      onUnavailable();
      return { error: { code: -32000, message: 'unavailable' } };
    };
    let res;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': protocolVersion,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name, arguments: args } }),
      });
    } catch {
      return unavailable();
    }
    if (res.status === 429) {
      onRateLimited();
      return { error: { code: -32000, message: 'rate_limited' } };
    }
    if (res.status !== 200) return unavailable();
    let json;
    try {
      json = await res.json();
    } catch {
      return unavailable();
    }
    if (!(json && json.result)) return unavailable();
    onAnswered();
    return { result: json.result };
  }

  async function onMessage(event) {
    const msg = event.data;
    if (event.source !== frame.contentWindow || event.origin !== 'null') return;
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return;
    const { id, method, params } = msg;
    const request = id !== undefined;
    switch (method) {
      case 'ui/initialize':
        if (!request) return;
        reply(id, { protocolVersion: params?.protocolVersion ?? protocolVersion, hostInfo: { name: 'dmitriimashkov.com', version: release }, hostCapabilities: { openLinks: {}, serverTools: {} }, hostContext: hostContext() });
        onReady();
        return;
      case 'ui/notifications/initialized': {
        const args = { lang: lang() };
        const out = await call(LIST, args);
        if (!out.result) return;
        send({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: args } });
        send({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: out.result });
        return;
      }
      case 'tools/call': {
        if (!request) return;
        const name = params?.name;
        if (typeof name !== 'string' || !allow.includes(name)) return fail(id, -32602, 'tool_not_allowed');
        const a = params.arguments;
        const out = await call(name, a && typeof a === 'object' ? a : {});
        return out.result ? reply(id, out.result) : fail(id, out.error.code, out.error.message);
      }
      case 'ui/open-link': {
        if (!request) return;
        const url = params?.url;
        if (typeof url !== 'string' || !LINK.test(url)) return fail(id, -32602, 'link_not_allowed');
        openWindow(url, '_blank', 'noopener,noreferrer');
        return reply(id, {});
      }
      case 'ping':
        if (request) reply(id, {});
        return;
      case 'ui/notifications/size-changed':
        if (typeof params?.height === 'number') setHeight(Math.min(4000, Math.max(240, Math.ceil(params.height))));
        return;
      default:
        if (request) fail(id, -32601, method);
    }
  }

  const sendContext = (ctx) => send({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: ctx });
  return { onMessage, sendContext };
}

export function bootHost(win) {
  const doc = win.document;
  const box = doc.getElementById('mcp-app');
  if (!box) return null;
  const root = doc.documentElement;
  const fallback = box.querySelector('.mcp-app-fallback');
  const status = box.querySelector('.mcp-app-status');
  const frame = doc.createElement('iframe');
  const title = (lang) => box.getAttribute(`data-title-${lang === 'ru' ? 'ru' : 'en'}`) ?? '';
  frame.setAttribute('src', '/mcp-app/view.html');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.setAttribute('allow', '');
  frame.setAttribute('title', title(root.dataset.lang));
  const host = createHost({
    frame,
    fetchImpl: (url, init) => win.fetch(url, init),
    allow: JSON.parse(box.getAttribute('data-tools') ?? '[]'),
    protocolVersion: box.getAttribute('data-protocol') ?? '',
    release: box.getAttribute('data-release') ?? '',
    context: () => ({ theme: root.dataset.theme, lang: root.dataset.lang }),
    onReady: () => { if (fallback) fallback.hidden = true; },
    onUnavailable: () => { if (fallback) fallback.hidden = false; },
    onAnswered: () => { if (status) status.replaceChildren(); },
    onRateLimited: () => {
      const tpl = doc.getElementById('mcp-rate-limited');
      if (status && tpl) status.replaceChildren(tpl.content.cloneNode(true));
    },
    openWindow: (url, target, features) => win.open(url, target, features),
    setHeight: (h) => { frame.style.height = `${h}px`; },
  });
  win.addEventListener('message', (event) => host.onMessage(event));
  win.addEventListener('click', (event) => {
    const el = event.target.closest?.('[data-set-lang],[data-set-theme]');
    if (!el) return;
    if (el.dataset.setLang) frame.setAttribute('title', title(el.dataset.setLang));
    if (el.dataset.setTheme) host.sendContext({ theme: el.dataset.setTheme === 'light' ? 'light' : 'dark' });
  });
  box.appendChild(frame);
  return host;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') bootHost(window);
