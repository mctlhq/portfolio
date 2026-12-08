// R8, R17, R18: what the MCP tools return is what the built /approach/ page
// shows, and every URL they return points at an element that exists. Needs
// dist/, so it runs after `astro build` (see the `build` script) and skips
// when there is none.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ui } from '../src/i18n/ui.ts';
import { balanced, element, langText, strip } from './support/html.ts';
import { callTool, makeHandler, ROOT } from './support/mcp.ts';

const DIST = path.join(ROOT, 'dist');
const approachFile = path.join(DIST, 'approach/index.html');
const workFile = path.join(DIST, 'work/index.html');
const built = existsSync(approachFile) && existsSync(workFile);
const skip = built ? false : 'dist/ is absent: run npm run build first';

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

test('the built site ships no .js file but the MCP App host script, and /approach/ no extra script', { skip }, () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = path.join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  // ADR-0009: dist/mcp-app/host.js is the one allowed exception, bounded by scripts/check-dist.mjs.
  const allowed = path.join(DIST, 'mcp-app', 'host.js');
  assert.deepEqual(walk(DIST).filter((f) => f.endsWith('.js') && f !== allowed), []);
  const scripts = readFileSync(approachFile, 'utf8').match(/<script\b/g) ?? [];
  assert.ok(scripts.length <= 1, `found ${scripts.length} <script tags`);
});
