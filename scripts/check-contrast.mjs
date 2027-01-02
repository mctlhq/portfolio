#!/usr/bin/env node
// Mechanical proxy for WCAG 2.2 contrast: reads the colour overrides
// src/styles/site.css itself declares (dark, light and print blocks; ADR-0011),
// checks surface-fg, surface-fg-muted and accent over the surfaces, accent-fg
// over accent and the focus ring at 4.5:1 for text and 3:1 for the ring, and
// the content-link colours (`main a`, its :visited and :hover) in all three.
// Runs without a browser. A pair that genuinely fails is not a script bug --
// see the "exemptions" list below, which names the pair rather than lowering
// a threshold.

import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const SITE_CSS_PATH = path.join(ROOT, 'src/styles/site.css');

/**
 * Resolves the committed, content-hashed path of public/assets/mctl/mctl.css
 * (issue #50, Q6: scripts/vendor-assets.mjs names it `mctl.<hash8>.css`) via
 * src/data/assets.json's `styles` array, whose first entry is mctl.css by
 * construction (see vendor-assets.mjs's vendorMctl()). Exported so
 * test/check-contrast.test.ts resolves the same path without hardcoding it.
 */
export async function resolveMctlCssPath() {
  const manifest = JSON.parse(await readFile(path.join(ROOT, 'src/data/assets.json'), 'utf8'));
  const href = manifest.styles.find((h) => /\/assets\/mctl\/mctl\.[0-9a-f]{8}\.css$/.test(h));
  if (!href) {
    throw new Error('check-contrast: could not find a hashed mctl.css href in src/data/assets.json');
  }
  return path.join(ROOT, 'public', href.replace(/^\/+/, ''));
}

const TEXT_MIN_RATIO = 4.5;
const FOCUS_RING_MIN_RATIO = 3;

// Colours come from the overrides src/styles/site.css itself declares (ADR-0011
// supersedes the vendored terracotta tokens): the dark block
// `:root:not([data-theme='light'])`, the light block `:root[data-theme='light']`
// and the print block `:root:root:root` inside `@media print`. Keys are
// `<theme>:<semantic name>`, e.g. `dark:surface-bg`.
const THEMES = ['dark', 'light', 'print'];
const THEME_PATHS = {
  dark: ":root:not([data-theme='light'])",
  light: ":root[data-theme='light']",
  print: '@media print > :root:root:root',
};
const LIGHT_FALLBACK_PATH = '@media (prefers-color-scheme: light) > :root:not([data-theme])';

// Pairs site.css actually renders. `kind` picks the threshold: 'text' is a
// foreground colour rendering text over a background (4.5:1); 'focus-ring'
// is the non-text --focus-ring outline against a surface it sits on (3:1),
// per WCAG 1.4.11 Non-text Contrast.
const PAIRS = [
  { fg: 'surface-fg', bg: 'surface-bg', kind: 'text' },
  { fg: 'surface-fg', bg: 'surface-elevated', kind: 'text' },
  { fg: 'surface-fg-muted', bg: 'surface-bg', kind: 'text' },
  { fg: 'surface-fg-muted', bg: 'surface-elevated', kind: 'text' },
  { fg: 'accent', bg: 'surface-bg', kind: 'text' },
  { fg: 'accent', bg: 'surface-elevated', kind: 'text' },
  { fg: 'accent-fg', bg: 'accent', kind: 'text' },
  { fg: 'surface-fg-muted', bg: 'surface-card', kind: 'text' },
  { fg: 'surface-fg', bg: 'surface-card', kind: 'text' },
  { fg: 'accent', bg: 'surface-card', kind: 'text' },
  { fg: 'focus-ring', bg: 'surface-bg', kind: 'focus-ring' },
  { fg: 'focus-ring', bg: 'surface-elevated', kind: 'focus-ring' },
  { fg: 'focus-ring', bg: 'surface-card', kind: 'focus-ring' },
];

// Named exemptions only, never a lowered threshold: { theme, fg, bg, reason }.
const EXEMPTIONS = [];

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const channel = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const [lighter, darker] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (lighter + 0.05) / (darker + 0.05);
}

/** `#abc` or `#aabbcc` as six lower-case digits; `null` for anything else. */
function normalizeHex(value) {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(value)) return `#${[...value.slice(1)].map((c) => c + c).join('')}`.toLowerCase();
  return null;
}

/**
 * Reads the colour overrides out of site.css text into a map keyed
 * `<theme>:<name>` (dark, light, print). A block that is absent simply
 * contributes no keys, so a deleted override surfaces as an unresolved pair.
 */
export function parseSiteTokens(siteCssText) {
  const css = stripComments(siteCssText);
  const tokens = new Map();
  // An escape can spell a token name differently, so nothing is measured.
  if (css.includes('\\')) return tokens;
  const { declarations } = parseCss(css);
  for (const theme of THEMES) {
    // This script does not model the cascade: a token counts only when it is
    // declared exactly once per theme, as a plain hex colour. A duplicate, an
    // empty value, `!important` or any other syntax leaves it unresolved, and
    // an unresolved pair fails the check.
    const values = new Map();
    for (const { path, property, value } of declarations) {
      if (path.join(' > ') !== THEME_PATHS[theme] || !property.startsWith('--')) continue;
      const key = `${theme}:${property.slice(2)}`;
      values.set(key, [...(values.get(key) ?? []), value]);
    }
    for (const [key, found] of values) {
      const hex = found.length === 1 ? normalizeHex(found[0]) : null;
      if (hex) tokens.set(key, hex);
    }
  }
  return tokens;
}

const MEASURED_TOKENS = new Set(PAIRS.flatMap(({ fg, bg }) => [fg, bg]));

// Every text, background and fill colour the stylesheet paints, in source order
// (borders and strokes are not covered). Text colours resolve to
// tokens PAIRS measures on every surface, and backgrounds to those surfaces;
// `.cta-primary` alone paints accent-fg over accent. The list is compared
// whole, so a new, changed, repeated or reordered rule fails until its pairs
// are measured and it is added here.
export const PAINT_INVENTORY = [
  '.site-name | color: var(--surface-fg)',
  '.site-nav a | color: var(--surface-fg)',
  '.site-nav a[aria-current] | color: var(--accent)',
  '.skip-link:focus | background: var(--surface-elevated)',
  '.skip-link:focus | color: var(--surface-fg)',
  '.breadcrumb li + li::before | color: var(--surface-fg-muted)',
  '.icon-toggle | background: var(--surface-card)',
  '.icon-toggle | color: var(--surface-fg-muted)',
  '.icon-toggle:hover | background: var(--surface-elevated)',
  '.site-footer | color: var(--surface-fg-muted)',
  '.site-footer a | color: inherit',
  '.eyebrow | color: var(--surface-fg-muted)',
  '.subline | color: var(--surface-fg-muted)',
  '.stat-label | color: var(--surface-fg-muted)',
  '.stat-caption, .stat-attribution | color: var(--surface-fg-muted)',
  '.cta | color: var(--surface-fg)',
  '.cta:hover | color: var(--accent)',
  '.cta-primary | background-color: var(--accent)',
  '.cta-primary | color: var(--accent-fg)',
  '.platform-block .step-tag | color: var(--surface-fg-muted)',
  '.capability-list p | color: var(--surface-fg-muted)',
  '.project-summary | color: var(--surface-fg-muted)',
  '.chip | color: var(--surface-fg-muted)',
  '.chip | background: var(--surface-elevated)',
  '.project-links a | color: var(--surface-fg)',
  'main a | color: var(--surface-fg)',
  'main a:visited:not(:hover) | color: var(--surface-fg)',
  'main a:hover | color: var(--surface-fg)',
  '.cta:visited:not(:hover) | color: var(--surface-fg)',
  '.cta-primary:hover | color: var(--accent-fg)',
  '.cta-primary:visited:not(:hover) | color: var(--accent-fg)',
  '.project-links a:hover, .project-links a:visited:not(:hover) | color: var(--surface-fg)',
  '.project-metrics | color: var(--surface-fg-muted)',
  '.cycle-svg | color: var(--surface-fg)',
  '.cycle-node rect | fill: var(--surface-elevated)',
  '.cycle-node text | fill: currentColor',
  '.cycle-edges path | fill: none',
  '.cycle-legend | color: var(--surface-fg-muted)',
  '.table-hint | color: var(--surface-fg-muted)',
  '@media (max-width: 599px) > .table-scroll::after | background-image: linear-gradient(to left, var(--surface-bg), transparent)',
  'table.cycles caption, table.adr-index caption | color: var(--surface-fg-muted)',
  'table.cycles th, table.adr-index th | color: var(--surface-fg-muted)',
  '.lead-time-missing | color: var(--surface-fg-muted)',
  '.step-interval | color: var(--surface-fg-muted)',
  '.cycle-totals | color: var(--surface-fg-muted)',
  '.journal-meta dt | color: var(--surface-fg-muted)',
  '.journal-abandoned | color: var(--surface-fg-muted)',
  '.intervention-at | color: var(--surface-fg-muted)',
  '.adr-meta | color: var(--surface-fg-muted)',
];
const PAINT =
  /^(color|background(-[a-z-]+)?|fill|opacity|filter|backdrop-filter|mix-blend-mode|text-shadow|all|-webkit-text-[a-z-]+)$/;

/**
 * The ratios are only true for the shape of site.css this script reads, so
 * anything outside that shape is a problem in itself, wherever it sits in the
 * file: a measured token declared outside the known theme blocks, a second
 * print block, a colour rule that differs from PAINT_INVENTORY, a nested style rule, an at-rule other than @media and
 * @font-face, a CSS escape, or a no-JavaScript light block that differs from
 * the light theme.
 */
export function structureProblems(siteCssText) {
  const css = stripComments(siteCssText);
  const problems = [];
  if (css.includes('\\')) problems.push('check-contrast: src/styles/site.css uses a CSS escape');
  const { blocks, declarations, balanced } = parseCss(css);
  if (!balanced) problems.push('check-contrast: src/styles/site.css has unbalanced brackets or quotes, or a separator inside brackets');
  for (const path of blocks) {
    const where = path.join(' > ');
    const own = path.at(-1);
    if (own.startsWith('@') && !/^@(media |font-face$)/.test(own)) {
      problems.push(`check-contrast: "${where}" is an at-rule this script does not read`);
    }
    if (path.filter((p) => !p.startsWith('@')).length > 1) {
      problems.push(`check-contrast: "${where}" is a nested style rule, which this script does not read`);
    }
  }
  const print = blocks.filter((path) => /^@media\b.*\bprint\b/i.test(path.at(-1)));
  if (print.length !== 1 || print[0].join(' > ') !== '@media print') {
    problems.push('check-contrast: src/styles/site.css must have exactly one print block, a top-level "@media print"');
  }

  const painted = [];
  const themeBlocks = new Map([...Object.values(THEME_PATHS), LIGHT_FALLBACK_PATH].map((where) => [where, []]));
  for (const { path, property, value } of declarations) {
    const where = path.join(' > ');
    if (path.length === 0) {
      problems.push(`check-contrast: "${property}" sits outside any rule`);
    } else if (MEASURED_TOKENS.has(property.replace(/^--/, '')) && property.startsWith('--')) {
      if (themeBlocks.has(where)) themeBlocks.get(where).push(`${property}:${value}`);
      else problems.push(`check-contrast: "${where}" declares ${property} outside the known theme blocks`);
    } else if (PAINT.test(property)) {
      painted.push(`${where} | ${property}: ${value}`);
    }
  }
  const at = [...Array(Math.max(painted.length, PAINT_INVENTORY.length)).keys()].find((i) => painted[i] !== PAINT_INVENTORY[i]);
  if (at !== undefined) {
    problems.push(
      `check-contrast: colour rule ${at + 1} is "${painted[at] ?? 'missing'}", PAINT_INVENTORY expects "${PAINT_INVENTORY[at] ?? 'nothing'}"`,
    );
  }
  // Browsers print on white paper whatever the token says.
  if (parseSiteTokens(siteCssText).get('print:surface-bg') !== '#ffffff') {
    problems.push('check-contrast: the print background token must be white');
  }
  const sorted = (where) => themeBlocks.get(where).sort().join(';');
  if (sorted(THEME_PATHS.light) !== sorted(LIGHT_FALLBACK_PATH)) {
    problems.push('check-contrast: the no-JavaScript light block differs from the light theme');
  }
  return problems;
}

/**
 * Splits comment-free CSS into its blocks and declarations, each with the full
 * path of enclosing preludes, so nesting and media queries are visible to the
 * checks above. Quoted strings are opaque.
 */
function parseCss(css) {
  const squash = (text) => text.trim().replace(/\s+/g, ' ');
  const blocks = [];
  const declarations = [];
  const path = [];
  let text = '';
  let balanced = true;
  let depth = 0;
  const flush = () => {
    const statement = squash(text);
    text = '';
    if (!statement) return;
    const colon = statement.indexOf(':');
    const name = colon === -1 ? statement : statement.slice(0, colon).trim();
    declarations.push({
      path: [...path],
      // Property names are case-insensitive, custom properties are not.
      property: name.startsWith('--') ? name : name.toLowerCase(),
      value: colon === -1 ? '' : statement.slice(colon + 1).trim(),
    });
  };
  for (const [token] of css.matchAll(/"[^"\n]*"|'[^'\n]*'|[\s\S]/g)) {
    if ('(['.includes(token)) depth += 1;
    else if (')]'.includes(token)) depth -= 1;
    // A separator inside brackets belongs to a value, which is not read here.
    else if ('{};'.includes(token) && depth !== 0) balanced = false;
    if (token === '{') {
      path.push(squash(text));
      blocks.push([...path]);
      text = '';
    } else if (token === '}') {
      flush();
      if (path.length === 0) balanced = false;
      path.pop();
    } else if (token === ';') {
      flush();
    } else {
      if (token === '"' || token === "'") balanced = false;
      text += token;
    }
  }
  flush();
  return { blocks, declarations, balanced: balanced && path.length === 0 };
}

function isExempt(theme, fg, bg) {
  return EXEMPTIONS.some((e) => e.theme === theme && e.fg === fg && e.bg === bg);
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Classifies a raw CSS colour value (the right-hand side of a `color:` or
 * custom-property declaration, already trimmed of its trailing `;`) as
 * either a `var(--token)` reference or a literal hex colour. Returns `null`
 * for a shape neither parser recognises, e.g. a keyword or `rgb(...)` --
 * this file never emits either, and a mutation into one is exactly the kind
 * of drift this check exists to catch.
 */
function classifyColorValue(raw) {
  const value = raw.trim();
  const varMatch = value.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (varMatch) {
    return { kind: 'var', name: varMatch[1] };
  }
  const hexMatch = value.match(/^#[0-9a-fA-F]{3,8}$/);
  if (hexMatch) {
    return { kind: 'hex', value };
  }
  return null;
}

/**
 * Parses the content-link colours out of the raw `src/styles/site.css` text:
 * the `color` declared by the top-level rules `main a`,
 * `main a:visited:not(:hover)` and `main a:hover`. Each of `normal`, `visited`
 * and `hover` is `{ kind: 'var', name }`, `{ kind: 'hex', value }`, or `null`
 * when the declaration is absent, repeated or unreadable.
 */
export function parseContentLinkColours(siteCssText) {
  const { declarations } = parseCss(stripComments(siteCssText));
  const ruleColour = (selector) => {
    const found = declarations.filter(({ path, property }) => path.join(' > ') === selector && property === 'color');
    return found.length === 1 ? classifyColorValue(found[0].value) : null;
  };
  const normal = ruleColour('main a');
  const visited = ruleColour('main a:visited:not(:hover)');
  const hover = ruleColour('main a:hover');

  return { normal, visited, hover };
}

/**
 * Resolves a parsed content-link colour ({ kind, ... } or null) to a hex
 * string for one theme, using `tokens` (the raw --mctl-* map read from
 * mctl.css). A `var(--accent)` / `var(--accent-highlight)` reference goes
 * through CONTENT_LINK_SEMANTIC_TOKENS for that theme; a hex is returned
 * literally, since a literal hex renders the same regardless of theme --
 * which is exactly why reverting to one is a regression. Returns `null`
 * when the colour itself is `null` or resolves to an unknown token.
 */
function resolveHex(colour, theme, tokens) {
  if (!colour) return null;
  if (colour.kind === 'hex') return normalizeHex(colour.value);
  return tokens.get(`${theme}:${colour.name.replace(/^--/, '')}`) ?? null;
}

/**
 * C1: the single code path behind both `contentLinkProblems()` and
 * `contentLinkReport()` below. Checks the content-link colours parsed out
 * of `siteCssText` against the three surfaces in both themes
 * (normal, visited and hover, each at the 4.5:1 text minimum), and the
 * print colour -- the print override if present, otherwise the dark-theme
 * --accent, which is exactly what an unpatched browser would render --
 * against a forced white background, also at 4.5:1. Returns
 * `{ problems, report }`: `problems` are the failures (empty when every
 * check clears its minimum, the same shape `contentLinkProblems()` always
 * returned); `report` is one line per ratio actually measured, on a passing
 * run as well as a failing one, so the numbers
 * `docs/accessibility-checklist.md` quotes are traceable to a run rather
 * than to prose. `tokens` is the raw --mctl-* map parsed from mctl.css by
 * `parseTokens`.
 */
export function contentLinkChecks({ siteCssText }) {
  const problems = structureProblems(siteCssText);
  const report = [];
  const tokens = parseSiteTokens(siteCssText);
  const parsed = parseContentLinkColours(siteCssText);

  const STATES = [
    { key: 'normal', label: 'main a (normal)' },
    { key: 'visited', label: 'main a:visited:not(:hover)' },
    { key: 'hover', label: 'main a:hover' },
  ];

  for (const theme of THEMES) {
    // Print paints on a forced white page; the other themes on all three.
    const backgrounds = theme === 'print' ? ['surface-bg'] : ['surface-bg', 'surface-elevated', 'surface-card'];
    for (const { key, label } of STATES) {
      const colour = parsed[key];
      if (!colour) {
        problems.push(`check-contrast: content link rule "${label}" is missing or unparseable in src/styles/site.css`);
        continue;
      }
      const fgHex = resolveHex(colour, theme, tokens);
      if (!fgHex) {
        problems.push(`check-contrast: could not resolve content link colour for "${label}" in theme ${theme}`);
        continue;
      }
      for (const bg of backgrounds) {
        const bgHex = tokens.get(`${theme}:${bg}`);
        if (!bgHex) {
          problems.push(`check-contrast: could not resolve ${theme}/${bg} from src/styles/site.css`);
          continue;
        }
        const ratio = contrastRatio(fgHex, bgHex);
        report.push(
          `check-contrast: [${theme}] content link "${label}" (${fgHex}) over ${bg} (${bgHex}) = ${ratio.toFixed(2)}:1 (min ${TEXT_MIN_RATIO}:1, text)`,
        );
        if (ratio < TEXT_MIN_RATIO) {
          problems.push(
            `check-contrast: [${theme}] content link "${label}" (${fgHex}) over ${bg} (${bgHex}) is ${ratio.toFixed(2)}:1, below the ${TEXT_MIN_RATIO}:1 minimum`,
          );
        }
      }
    }
  }

  return { problems, report };
}

/**
 * Unchanged signature and return shape from before this cycle -- a thin
 * wrapper over `contentLinkChecks()` so every assertion in
 * test/check-contrast.test.ts stands untouched.
 */
export function contentLinkProblems({ siteCssText }) {
  return contentLinkChecks({ siteCssText }).problems;
}

/**
 * C1: the content-link report lines (one per state, background and theme)
 * computed by the same code path as `contentLinkProblems()` -- previously discarded, so a passing run printed
 * only a bare count and the specific figures
 * `docs/accessibility-checklist.md` quotes were
 * traceable only to prose, never to a CI log.
 */
export function contentLinkReport({ siteCssText }) {
  return contentLinkChecks({ siteCssText }).report;
}

async function main() {
  const siteCss = await readFile(SITE_CSS_PATH, 'utf8');
  const tokens = parseSiteTokens(siteCss);

  const problems = [];
  const report = [];

  for (const theme of THEMES) {
    for (const { fg, bg, kind } of PAIRS) {
      const fgHex = tokens.get(`${theme}:${fg}`);
      const bgHex = tokens.get(`${theme}:${bg}`);
      if (!fgHex || !bgHex) {
        // Print only overrides the tokens it needs; the card and elevated
        // surfaces do not exist on paper.
        if (theme === 'print' && !['surface-elevated', 'surface-card'].includes(bg)) {
          problems.push(`check-contrast: could not resolve ${theme}/${fg} or ${theme}/${bg} from src/styles/site.css`);
        } else if (theme !== 'print') {
          problems.push(`check-contrast: could not resolve ${theme}/${fg} or ${theme}/${bg} from src/styles/site.css`);
        }
        continue;
      }
      const ratio = contrastRatio(fgHex, bgHex);
      const min = kind === 'text' ? TEXT_MIN_RATIO : FOCUS_RING_MIN_RATIO;
      report.push(`check-contrast: [${theme}] ${fg} (${fgHex}) over ${bg} (${bgHex}) = ${ratio.toFixed(2)}:1 (min ${min}:1, ${kind})`);
      if (ratio < min && !isExempt(theme, fg, bg)) {
        problems.push(
          `check-contrast: [${theme}] ${fg} over ${bg} is ${ratio.toFixed(2)}:1, below the ${min}:1 minimum for a ${kind} pair`,
        );
      }
    }
  }

  for (const line of report) {
    console.log(line);
  }

  const contentChecks = contentLinkChecks({ siteCssText: siteCss });
  problems.push(...contentChecks.problems);
  for (const line of contentChecks.report) {
    console.log(line);
  }
  report.push(...contentChecks.report);

  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(problem);
    }
    process.exitCode = 1;
    return;
  }
  console.log(`check-contrast: OK -- ${report.length} pairs checked, all at or above their minimum`);
}

/**
 * True when this module is being run directly (as a CLI entry point)
 * rather than imported, e.g. by a test. Prefers `import.meta.main`, which
 * is symlink-safe and has no false-negative on a symlinked checkout (Node
 * >= 22.18/24.2; CI runs Node 24). Where that is not exposed, falls back
 * to comparing realpaths of `process.argv[1]` and this module's URL --
 * realpath, not a raw string compare, so a symlinked checkout does not
 * make the guard silently evaluate false and skip the check with exit 0
 * and no error.
 */
function isEntryPoint() {
  if (typeof import.meta.main !== 'undefined') {
    return import.meta.main;
  }
  if (!process.argv[1]) {
    return false;
  }
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  await main();
}
