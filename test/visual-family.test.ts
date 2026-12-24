// Q42 (issue #317): the site joins the MCTL visual family. Source-level pins
// for the palette, header, fonts and the removed numbers block, plus a check
// of the built tree when dist/ exists.

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
const siteCss = read('src/styles/site.css');
const css = siteCss.replace(/\/\*[\s\S]*?\*\//g, '');
const DIST = path.join(ROOT, 'dist');

// `npm run build` runs this file again after `astro build` with REQUIRE_DIST=1,
// which turns the skip off: a missing or partial dist/ then fails. Without it
// (`npm test` before a build) the checks are reported as skipped, and any error
// other than a missing file throws instead of passing for "no build".
function isMissing(p: string): boolean {
  try {
    statSync(p);
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
    throw error;
  }
}
const skip = !process.env.REQUIRE_DIST && isMissing(DIST) ? 'dist/ is absent: run npm run build first' : false;

function block(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(?:^|[}\\s])${esc}\\s*\\{([^}]*)\\}`, 'm'));
  assert.ok(m, `no rule for ${selector}`);
  return m[1];
}

function decl(body: string, name: string): string | undefined {
  return body.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
}

test('T1: no terracotta literal in site.css or og.svg', () => {
  for (const file of ['src/styles/site.css', 'public/og.svg']) {
    assert.doesNotMatch(read(file).toLowerCase(), /#e25a3c|#b83d28/, file);
  }
});

test('T1: site.css resolves the accent family and surfaces to the ink values in both themes', () => {
  const dark = block(":root:not([data-theme='light'])");
  const light = block(":root[data-theme='light']");
  const expected: Record<string, [string, string]> = {
    '--accent': ['#f6f5f2', '#191a1c'],
    '--accent-highlight': ['#f6f5f2', '#191a1c'],
    '--focus-ring': ['#f6f5f2', '#191a1c'],
    '--accent-fg': ['#111316', '#faf9f6'],
    '--surface-bg': ['#111316', '#faf9f6'],
    '--surface-elevated': ['#25292e', '#efeee9'],
    '--surface-card': ['#1a1d21', '#ffffff'],
    '--surface-line': ['#35393e', '#dfdfda'],
    '--surface-fg': ['#f6f5f2', '#191a1c'],
    '--surface-fg-muted': ['#b8bcc3', '#555962'],
  };
  for (const [name, [d, l]] of Object.entries(expected)) {
    assert.equal(decl(dark, name), d, `dark ${name}`);
    assert.equal(decl(light, name), l, `light ${name}`);
  }
});

test('T1: og.svg uses the ink colours', () => {
  const svg = read('public/og.svg');
  for (const c of ['#111316', '#f6f5f2', '#b8bcc3']) assert.ok(svg.includes(c), c);
});

test('T2: Nav.astro renders the name link first, then Work, Approach, Colophon, and no Home link', () => {
  const nav = read('src/components/Nav.astro');
  const hrefs = [...nav.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, ['/', '/work/', '/approach/', '/colophon/']);
  assert.match(nav, /<a class="site-name" href="\/"[^>]*>\s*<Lang en=\{ui\.heroName\.en\} ru=\{ui\.heroName\.ru\} \/>/);
  const navBlock = nav.match(/<nav\b[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.ok(navBlock.length > 0);
  assert.doesNotMatch(navBlock, /site-name/, 'the name link must be a direct child of <header>, not inside .site-nav');
  assert.ok(nav.indexOf('class="site-name"') < nav.indexOf('<nav'));
  assert.doesNotMatch(nav, /navHome/);
  assert.match(read('src/i18n/ui.ts'), /navHome/);
});

test('T3: a 930px rule moves the links to a second row and nothing hides them', () => {
  assert.match(css, /@media \(max-width: 930px\)\s*\{[^@]*\.site-nav\s*\{[^}]*flex-basis:\s*100%/);
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (/\.site-nav|\.site-name/.test(m[1])) {
      assert.doesNotMatch(m[2], /display:\s*none|visibility:\s*hidden/, m[1]);
    }
  }
});

test('T4: the home page has no stats block', () => {
  assert.doesNotMatch(read('src/pages/index.astro'), /<Stat\b|class="stats"/);
});

test('T4: the built home page has no stats block', { skip }, () => {
  assert.doesNotMatch(readFileSync(path.join(DIST, 'index.html'), 'utf8'), /class="stats"/);
});

test('the hero clears the header and keeps a readable measure', () => {
  assert.match(decl(block('main > .eyebrow:first-child'), 'padding-block-start')!, /^clamp\(2\.5rem,/);
  assert.equal(decl(block('.thesis'), 'max-inline-size'), '36rem');
  assert.equal(decl(block('.subline'), 'max-inline-size'), '40rem');
});

test('page and section titles use the light family weights', () => {
  assert.equal(decl(block('main h1'), 'font-weight'), '300');
  assert.equal(decl(block('main h2'), 'font-weight'), '400');
});

test('T5: Space Grotesk is vendored with its licence and used only for headings', () => {
  assert.ok(existsSync(path.join(ROOT, 'public/assets/fonts/LICENSES/space-grotesk.txt')));
  const files = readdirSync(path.join(ROOT, 'public/assets/fonts')).filter((f) => /^space-grotesk-.*\.woff2$/.test(f));
  assert.equal(files.length, 6);
  assert.equal(decl(block(':root'), '--font-heading'), "'Space Grotesk', Onest, system-ui, sans-serif");
  assert.match(decl(block(':root'), '--font-display')!, /^'Onest',/);
  for (const sel of ['.hero-name', '.site-name', '.stat-value']) {
    assert.match(decl(block(sel), 'font-family')!, /var\(--font-heading\)/, sel);
  }
});

test('T7: no animation or transition', () => {
  assert.doesNotMatch(css, /\b(animation|transition)(-[a-z]+)?\s*:/);
});

test('T7: dist/ has only mcp-app/host.js', { skip }, () => {
  const js: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      assert.ok(e.isDirectory() || e.isFile(), `${path.relative(DIST, p)} must be a regular file or directory`);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) js.push(path.relative(DIST, p));
    }
  };
  walk(DIST);
  assert.deepEqual(js, ['mcp-app/host.js']);
  assert.ok(statSync(path.join(DIST, 'mcp-app/host.js')).size > 0, 'mcp-app/host.js must be a non-empty file');
});

test('T1: built pages carry no terracotta literal', { skip }, () => {
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(d, e.name);
      return e.isDirectory() ? walk(p) : /\.(html|css)$/.test(e.name) ? [p] : [];
    });
  for (const f of walk(DIST)) {
    const text = readFileSync(f, 'utf8').toLowerCase();
    if (f.includes(`${path.sep}assets${path.sep}mctl${path.sep}`)) continue; // vendored kit, unchanged
    assert.doesNotMatch(text, /#e25a3c|#b83d28/, f);
  }
});
