// R8, R17, R18: what the MCP tools return is what the built /approach/ page
// shows, and every URL they return points at an element that exists. Needs
// dist/, so it runs after `astro build` (see the `build` script) and skips
// when there is none.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ui } from '../src/i18n/ui.ts';
import { callTool, makeHandler, ROOT } from './support/mcp.ts';

const DIST = path.join(ROOT, 'dist');
const approachFile = path.join(DIST, 'approach/index.html');
const workFile = path.join(DIST, 'work/index.html');
const built = existsSync(approachFile) && existsSync(workFile);
const skip = built ? false : 'dist/ is absent: run npm run build first';

const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const strip = (s: string) => decode(s.replace(/<[^>]*>/g, '')).trim();

/** Inner HTML of the element whose opening tag matches `openRe`, by balanced tag counting. */
function balanced(html: string, openRe: RegExp, what: string): string {
  const open = openRe.exec(html);
  assert.ok(open, `no element ${what}`);
  const tag = open[1];
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
  re.lastIndex = open.index + open[0].length;
  let depth = 1;
  for (let m; (m = re.exec(html)); ) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(open.index + open[0].length, m.index);
  }
  throw new Error(`unclosed element ${what}`);
}

const element = (html: string, id: string) =>
  balanced(html, new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid="${id}"[^>]*>`), `#${id}`);

/** Text of the `.l.<lang>` child of an element's inner HTML. */
function langText(inner: string, lang: string): string {
  const m = new RegExp(`<(span|ul)\\b[^>]*class="l ${lang}"[^>]*>([\\s\\S]*?)</\\1>`).exec(inner);
  assert.ok(m, `no .l.${lang} in ${inner.slice(0, 80)}`);
  return strip(m[2]);
}

const field = (inner: string, name: string) =>
  balanced(inner, new RegExp(`<(span|code)\\b[^>]*data-field="${name}"[^>]*>`), `[data-field=${name}]`);

const idsIn = (html: string) => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const fragment = (url: string) => url.split('#')[1];

test('every returned URL resolves and every text equals the page text', { skip }, async () => {
  const approach = readFileSync(approachFile, 'utf8');
  const work = readFileSync(workFile, 'utf8');
  const approachIds = idsIn(approach);
  const workIds = idsIn(work);
  const { handler } = await makeHandler();
  const call = async (name: string, lang: string) => (await callTool(handler, name, { lang })).json.result.structuredContent;
  const actorLabel: Record<string, any> = { human: ui.actorHuman, agent: ui.actorAgent, automation: ui.actorAutomation };

  for (const lang of ['en', 'ru'] as const) {
    const dev = await call('portfolio_get_devloop', lang);
    const arch = await call('portfolio_get_architecture', lang);
    const pr = await call('portfolio_get_principles', lang);

    assert.ok(approachIds.has(fragment(dev.intro.source_url)));
    assert.equal(langText(element(approach, 'approach-intro'), lang), dev.intro.text, `${lang} intro`);

    for (const s of dev.steps) {
      const id = fragment(s.source_url);
      assert.ok(approachIds.has(id), `${lang} ${id}`);
      const li = element(approach, id);
      assert.equal(langText(field(li, 'name'), lang), s.name, `${lang} ${id} name`);
      assert.equal(langText(field(li, 'actor'), lang), actorLabel[s.actor][lang], `${lang} ${id} actor`);
      if (s.actor_name) assert.equal(strip(field(li, 'actor_name')), s.actor_name, `${lang} ${id} actor_name`);
      else assert.doesNotMatch(li, /data-field="actor_name"/);
      assert.equal(langText(field(li, 'record'), lang), s.record, `${lang} ${id} record`);
      assert.equal(/data-field="gate"/.test(li), s.gate, `${lang} ${id} gate`);
    }

    for (const c of arch.components) {
      assert.ok(workIds.has(fragment(c.page_url)), `${lang} ${c.page_url}`);
    }
    for (const c of arch.connections) {
      const id = fragment(c.source_url);
      assert.ok(approachIds.has(id), `${lang} ${id}`);
      assert.equal(langText(field(element(approach, id), 'text'), lang), c.text, `${lang} ${id} text`);
    }

    for (const [key, id] of [['gates', 'gates'], ['stack', 'stack']] as const) {
      const section = element(approach, id);
      const list = new RegExp(`<ul\\b[^>]*class="l ${lang}"[^>]*>([\\s\\S]*?)</ul>`).exec(section);
      assert.ok(list, `${lang} ${id} list`);
      const items = [...list[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => strip(m[1]));
      assert.deepEqual(items, pr[key].map((x: any) => x.text), `${lang} ${key}`);
      for (const x of pr[key]) assert.ok(approachIds.has(fragment(x.source_url)));
    }
  }
});

test('the diagram draws is-gate on the indices the devloop tool reports', { skip }, async () => {
  const approach = readFileSync(approachFile, 'utf8');
  const { handler } = await makeHandler();
  const { json } = await callTool(handler, 'portfolio_get_devloop', {});
  const expected = json.result.structuredContent.steps.flatMap((s: any, i: number) => (s.gate ? [i] : []));
  // The wide variant is drawn first; take its ten nodes.
  const nodes = [...approach.matchAll(/<g class="cycle-node( is-gate)?"/g)].slice(0, 10);
  assert.deepEqual(nodes.flatMap((m, i) => (m[1] ? [i] : [])), expected);
});

test('the built site ships no .js file and /approach/ no extra script', { skip }, () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = path.join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  assert.deepEqual(walk(DIST).filter((f) => f.endsWith('.js')), []);
  const scripts = readFileSync(approachFile, 'utf8').match(/<script\b/g) ?? [];
  assert.ok(scripts.length <= 1, `found ${scripts.length} <script tags`);
});
