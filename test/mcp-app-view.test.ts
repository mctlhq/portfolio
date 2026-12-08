// R13, R14, R18, R19, R20: static checks of the built MCP App view.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { test } from 'node:test';
// @ts-ignore plain .mjs
import { appColours, buildApp, buildCatalog } from '../scripts/build-mcp-catalog.mjs';
import { ui } from '../src/i18n/ui.ts';
import { ROOT } from './support/mcp.ts';

async function built() {
  const catalog = await buildCatalog({ root: ROOT });
  return buildApp({ root: ROOT, catalog: JSON.parse(catalog.text) });
}
const read = (f: string) => readFileSync(`${ROOT}src/mcp-app/${f}`, 'utf8');

test('the view is one HTML file of at most 40960 bytes, built deterministically', async () => {
  const a = await built();
  const b = await built();
  assert.equal(a.html, b.html);
  assert.ok(Buffer.byteLength(a.html) <= 40960, `${Buffer.byteLength(a.html)} bytes`);
  assert.ok(a.html.startsWith('<!doctype html>'));
  assert.ok(!a.html.includes('{{') && !a.html.includes('/*CSS*/') && !a.html.includes('/*JS*/') && !a.html.includes('/*LABELS*/'));
});

test('the view makes no network request and loads nothing', async () => {
  const { html } = await built();
  const banned: [string, RegExp][] = [
    ['fetch', /\bfetch\b/],
    ['XMLHttpRequest', /XMLHttpRequest/],
    ['WebSocket', /WebSocket/],
    ['EventSource', /EventSource/],
    ['sendBeacon', /sendBeacon/],
    ['dynamic import', /\bimport\s*\(/],
    ['script src', /<script[^>]*\ssrc=/i],
    ['link element', /<link\b/i],
    ['img element', /<img\b/i],
    ['css import', /@import/],
    ['font-face', /@font-face/],
    ['css url()', /\burl\s*\(/i],
    ['src attribute', /\ssrc\s*=/i],
  ];
  for (const [name, re] of banned) assert.ok(!re.test(html), name);
  assert.ok(html.includes("connect-src 'none'"));
  assert.ok(html.includes("default-src 'none'"));
});

test('the skeleton has no text and the labels come from src/i18n/ui.ts', async () => {
  const skeleton = read('view.html')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]*>/g, '')
    .trim();
  assert.equal(skeleton, '');
  const { html } = await built();
  const labels = JSON.parse(/id="labels">([\s\S]*?)<\/script>/.exec(html)![1]);
  const keys = Object.keys(labels.en);
  assert.ok(keys.length > 10);
  assert.deepEqual(Object.keys(labels.ru), keys);
  for (const key of keys) {
    assert.ok(key in ui, key);
    assert.equal(labels.en[key], (ui as any)[key].en, key);
    assert.equal(labels.ru[key], (ui as any)[key].ru, key);
  }
  for (const key of Object.values<string>(labels.metricLabels)) assert.ok(keys.includes(key), key);
  const catalog = JSON.parse((await buildCatalog({ root: ROOT })).text);
  const metricKeys = catalog.metrics.items.map((i: any) => i.key).sort();
  assert.deepEqual(Object.keys(labels.metricLabels).sort(), metricKeys);
  assert.deepEqual(Object.keys(labels.metricPages).sort(), metricKeys);
  assert.equal(labels.metricPages.devloop_proposals, 'https://dmitriimashkov.com/approach/');
  assert.equal(labels.metricPages.repos, 'https://dmitriimashkov.com/');
  assert.equal(labels.release, catalog.release);
  // No label text may sit in the source of the script itself.
  const source = read('view.mjs');
  for (const key of keys) {
    for (const lang of ['en', 'ru']) {
      const value = labels[lang][key];
      for (const quoted of [`'${value}'`, `"${value}"`, `\`${value}\``, `>${value}<`]) {
        assert.ok(!source.includes(quoted), `${key} is typed in view.mjs`);
      }
    }
  }
});

test('the CSS declares no width above 375px and wraps long strings', () => {
  const css = read('view.css');
  for (const m of css.matchAll(/(?:^|[;{\s])(?:min-|max-)?width\s*:\s*([^;}]+)/g)) {
    const px = /([\d.]+)px/.exec(m[1]);
    if (px) assert.ok(Number(px[1]) <= 375, m[0]);
  }
  assert.ok(/overflow-wrap:\s*anywhere/.test(css));
  assert.ok(/max-width:\s*100%/.test(css));
  assert.ok(/:focus-visible/.test(css));
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('the fallback colours, taken from the site tokens, reach 4.5:1 in both themes', async () => {
  const colours = await appColours();
  const { html } = await built();
  for (const theme of ['light', 'dark']) {
    assert.ok(html.includes(colours[`${theme}-bg`]), `${theme} background is in the view`);
    assert.ok(ratio(colours[`${theme}-fg`], colours[`${theme}-bg`]) >= 4.5, `${theme} text`);
    assert.ok(ratio(colours[`${theme}-fg-muted`], colours[`${theme}-bg`]) >= 4.5, `${theme} muted text`);
  }
});

test('the Worker sources stay far below the 150 KiB bundle limit and import no SDK or UI framework', () => {
  const dirs = [`${ROOT}worker`, `${ROOT}worker/generated`];
  let total = 0;
  for (const dir of dirs) {
    for (const f of readdirSync(dir)) {
      const p = `${dir}/${f}`;
      if (!f.endsWith('.mjs') || !statSync(p).isFile()) continue;
      total += statSync(p).size;
      const code = readFileSync(p, 'utf8');
      if (dir.endsWith('generated')) continue;
      assert.ok(!/@modelcontextprotocol|from 'zod'|from "zod"/.test(code), f);
    }
  }
  assert.ok(total < 140 * 1024, `${total} bytes of Worker sources`);
});
