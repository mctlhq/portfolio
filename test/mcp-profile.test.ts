// R1-R4, R6: portfolio_get_profile returns exactly the home page's own strings.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ui } from '../src/i18n/ui.ts';
// @ts-ignore plain .mjs
import { HOME_IDS, homeUrl } from '../src/lib/home-ids.mjs';
import { callTool, makeHandler, rpc, ROOT } from './support/mcp.ts';

const { handler } = await makeHandler();
const profile = async (args?: object) => (await callTool(handler, 'portfolio_get_profile', args)).json.result.structuredContent;
const keys = (o: object) => Object.keys(o).sort();

for (const lang of ['en', 'ru'] as const) {
  test(`portfolio_get_profile ${lang} equals ui.ts`, async () => {
    const p = await profile({ lang });
    assert.deepEqual(keys(p), ['about', 'capabilities', 'contact_note', 'contacts', 'how_i_work', 'resume_url']);
    assert.deepEqual(keys(p.about), ['paragraphs', 'source_url']);
    assert.deepEqual(p.about.paragraphs, ui.aboutParagraphs[lang]);
    assert.deepEqual(keys(p.capabilities), ['items', 'source_url']);
    assert.deepEqual(p.capabilities.items, ui.capabilityItems[lang]);
    for (const item of p.capabilities.items) assert.deepEqual(keys(item), ['body', 'term']);
    assert.deepEqual(keys(p.how_i_work), ['items', 'source_url']);
    assert.deepEqual(p.how_i_work.items, ui.detailsWorkItems[lang]);
    assert.deepEqual(keys(p.contacts), ['items', 'source_url']);
    assert.deepEqual(
      p.contacts.items,
      ui.contactItems[lang].map((c) => ({ label: c.label, url: c.href, text: c.text })),
    );
    for (const item of p.contacts.items) assert.deepEqual(keys(item), ['label', 'text', 'url']);
    assert.deepEqual(keys(p.contact_note), ['source_url', 'text']);
    assert.equal(typeof p.contact_note.text, 'string');
    assert.equal(p.contact_note.text, ui.contactIntro[lang]);
    assert.deepEqual(
      [p.about, p.capabilities, p.how_i_work, p.contacts, p.contact_note].map((b) => b.source_url),
      [HOME_IDS.about, HOME_IDS.capabilities, HOME_IDS.howIWork, HOME_IDS.contact, HOME_IDS.contact].map(homeUrl),
    );
  });
}

test('the default language is English and the URLs are the documented ones', async () => {
  assert.deepEqual(await profile(), await profile({ lang: 'en' }));
  assert.deepEqual(await profile({}), await profile({ lang: 'en' }));
  const p = await profile();
  assert.deepEqual(
    [p.about, p.capabilities, p.how_i_work, p.contacts, p.contact_note].map((b: any) => b.source_url),
    [
      'https://dmitriimashkov.com/#about',
      'https://dmitriimashkov.com/#capabilities',
      'https://dmitriimashkov.com/#how-i-work',
      'https://dmitriimashkov.com/#contact',
      'https://dmitriimashkov.com/#contact',
    ],
  );
});

test('portfolio_get_profile is read-only and strict', async () => {
  const list = await rpc(handler, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tool = list.json.result.tools.at(-1);
  assert.equal(tool.name, 'portfolio_get_profile');
  assert.deepEqual(tool.annotations, {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  });
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.deepEqual(Object.keys(tool.inputSchema.properties), ['lang']);
  assert.ok(tool.outputSchema);
  assert.deepEqual(tool.outputSchema.properties.resume_url, { type: 'string' });
  assert.ok(tool.outputSchema.required.includes('resume_url'));
  assert.equal(tool.outputSchema.required.at(-1), 'resume_url');
  for (const args of [{ lang: 'de' }, { x: 1 }]) {
    const { json } = await callTool(handler, 'portfolio_get_profile', args);
    assert.equal(json.result.isError, true);
    assert.ok(json.result.content[0].text.startsWith('MCP error -32602: '));
  }
});

test('the home-page ids in index.astro are the ones HOME_IDS names', () => {
  const page = readFileSync(`${ROOT}src/pages/index.astro`, 'utf8');
  for (const id of Object.values<string>(HOME_IDS)) {
    assert.ok(new RegExp(`\\bid="${id}"`).test(page), `index.astro carries id="${id}"`);
  }
});

const RESUME_URL = 'https://dmitriimashkov.com/dmitrii-mashkov-resume.pdf';

test('resume_url is the same absolute URL for every lang', async () => {
  for (const args of [undefined, {}, { lang: 'en' }, { lang: 'ru' }]) {
    assert.equal((await profile(args)).resume_url, RESUME_URL);
  }
});

test('the catalog profile carries exactly the five blocks and resume_url', () => {
  const catalog = JSON.parse(readFileSync(`${ROOT}public/mcp-catalog.json`, 'utf8'));
  assert.deepEqual(keys(catalog.profile), ['about', 'capabilities', 'contact_note', 'contacts', 'how_i_work', 'resume_url']);
  assert.equal(catalog.profile.resume_url, RESUME_URL);
});

test('the file name of resume_url is the one render-resume.mjs writes', async () => {
  const generator = readFileSync(`${ROOT}scripts/render-resume.mjs`, 'utf8');
  const name = /const OUT = path\.join\(DIST_DIR, '([^']+\.pdf)'\)/.exec(generator)?.[1];
  assert.ok(name);
  assert.equal((await profile()).resume_url, `https://dmitriimashkov.com/${name}`);
});
