// Q37 (#282): the home page links the generated résumé PDF, and the link path
// is tied to the file name scripts/render-resume.mjs writes. Page tests need
// dist/ and skip without it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ui } from '../src/i18n/ui.ts';
import { element } from './support/html.ts';
import { ROOT } from './support/mcp.ts';

const generator = readFileSync(path.join(ROOT, 'scripts/render-resume.mjs'), 'utf8');
const name = /const OUT = path\.join\(DIST_DIR, '([^']+\.pdf)'\)/.exec(generator)?.[1];
assert.ok(name, 'generator output file name');
const RESUME_PATH = `/${name}`;

const indexFile = path.join(ROOT, 'dist/index.html');
const skip = existsSync(indexFile) ? false : 'dist/ is absent: run npm run build first';

const anchors = (html: string) => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
const hrefOf = (attrs: string) => /\bhref="([^"]*)"/.exec(attrs)?.[1];

test('the copy equals the issue table', () => {
  assert.deepEqual(ui.resumeLinkLabel, { en: 'Download résumé (PDF)', ru: 'Скачать резюме (PDF)' });
  assert.deepEqual(ui.resumeLinkNote, { en: 'One page, in English.', ru: 'Одна страница, на английском.' });
});

test('index.astro has one download link to the generator path', () => {
  const src = readFileSync(path.join(ROOT, 'src/pages/index.astro'), 'utf8');
  const hits = [...src.matchAll(/<a\b[^>]*href="([^"]*pdf[^"]*)"[^>]*>/g)];
  assert.equal(hits.length, 1);
  assert.equal(hits[0][1], RESUME_PATH);
  assert.match(hits[0][0], /\sdownload\b/);
});

test('public/llms.txt lists the generator path', () => {
  const txt = readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
  assert.ok(
    txt.includes(
      `- [${ui.resumeLinkLabel.en}](https://dmitriimashkov.com${RESUME_PATH}): ${ui.resumeLinkNote.en}\n`,
    ),
  );
});

test('built #contact holds one download link with EN/RU label and note', { skip }, () => {
  const html = readFileSync(indexFile, 'utf8');
  const contact = element(html, 'contact');
  const links = anchors(contact).filter((m) => hrefOf(m[1]) === RESUME_PATH);
  assert.equal(links.length, 1);
  assert.equal(anchors(html).filter((m) => hrefOf(m[1]) === RESUME_PATH).length, 1);
  const [whole, attrs, inner] = links[0];
  assert.match(attrs, /\sdownload\b/);
  assert.doesNotMatch(attrs, /\bon[a-z]+=/i);
  assert.doesNotMatch(attrs, /javascript:/i);
  assert.equal(
    inner,
    `<span class="l en">${ui.resumeLinkLabel.en}</span><span class="l ru" lang="ru">${ui.resumeLinkLabel.ru}</span>`,
  );
  const after = contact.slice(contact.indexOf(whole) + whole.length);
  assert.ok(
    after.includes(
      `<span class="l en">${ui.resumeLinkNote.en}</span><span class="l ru" lang="ru">${ui.resumeLinkNote.ru}</span>`,
    ),
  );
  assert.ok(contact.indexOf(whole) > contact.indexOf('</ul>'), 'link sits after the contact list');
});

test('the home page keeps its two existing scripts and stays under the weight budget', { skip }, () => {
  const html = readFileSync(indexFile, 'utf8');
  assert.deepEqual(
    [...html.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1].trim()),
    ['', 'type="application/ld+json"'],
  );
  assert.ok(statSync(indexFile).size < 40960);
});
