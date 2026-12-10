// R4, R5: what portfolio_get_profile returns is what the built home page
// shows, and every source_url points at an element that exists. Needs dist/,
// so it runs after `astro build` (see the `build` script) and skips when
// there is none.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { balanced, element, langText, strip } from './support/html.ts';
import { callTool, makeHandler, ROOT } from './support/mcp.ts';

const indexFile = path.join(ROOT, 'dist/index.html');
const skip = existsSync(indexFile) ? false : 'dist/ is absent: run npm run build first';

const idsIn = (html: string) => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const fragment = (url: string) => url.split('#')[1];
const children = (inner: string, tag: string) =>
  [...inner.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);

test('every source_url resolves and every block equals the page text', { skip }, async () => {
  const html = readFileSync(indexFile, 'utf8');
  const ids = idsIn(html);
  const { handler } = await makeHandler();

  for (const lang of ['en', 'ru'] as const) {
    const p = (await callTool(handler, 'portfolio_get_profile', { lang })).json.result.structuredContent;
    for (const block of [p.about, p.capabilities, p.how_i_work, p.contacts, p.contact_note]) {
      assert.ok(block.source_url.startsWith('https://dmitriimashkov.com/#'), block.source_url);
      assert.ok(ids.has(fragment(block.source_url)), `${lang} ${block.source_url}`);
    }

    const about = element(html, fragment(p.about.source_url));
    assert.deepEqual(children(about, 'p').map((x) => langText(x, lang)), p.about.paragraphs, `${lang} about`);

    const caps = element(html, fragment(p.capabilities.source_url));
    const terms = children(caps, 'h3').map((x) => langText(x, lang));
    const bodies = children(caps, 'p').map((x) => langText(x, lang));
    assert.deepEqual(
      terms.map((term, i) => ({ term, body: bodies[i] })),
      p.capabilities.items,
      `${lang} capabilities`,
    );

    const work = element(html, fragment(p.how_i_work.source_url));
    const list = new RegExp(`<ul\\b[^>]*class="l ${lang}"[^>]*>([\\s\\S]*?)</ul>`).exec(work);
    assert.ok(list, `${lang} how-i-work list`);
    assert.deepEqual(children(list[1], 'li').map(strip), p.how_i_work.items, `${lang} how-i-work`);

    assert.equal(p.contacts.source_url, p.contact_note.source_url);
    const contact = element(html, fragment(p.contact_note.source_url));
    assert.equal(langText(children(contact, 'p')[0], lang), p.contact_note.text, `${lang} contact note`);
    const ul = balanced(contact, /<(ul)\b[^>]*class="contact-list"[^>]*>/, '.contact-list');
    const rows = children(ul, 'li');
    assert.equal(rows.length, p.contacts.items.length, `${lang} contact count`);
    rows.forEach((row, i) => {
      const item = p.contacts.items[i];
      const href = /<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(row);
      assert.ok(href, `${lang} contact ${i} link`);
      assert.equal(strip(href[1]), item.url, `${lang} contact ${i} url`);
      assert.equal(langText(href[2], lang), item.text, `${lang} contact ${i} text`);
      assert.equal(langText(row.slice(0, href.index), lang), item.label, `${lang} contact ${i} label`);
    });
  }
});
