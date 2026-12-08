// HTML helpers shared by the build-time tests that compare MCP text with the
// built pages (test/approach-platform.test.ts, test/home-profile.test.ts).
// Not a test file.
import assert from 'node:assert/strict';

export const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export const strip = (s: string) => decode(s.replace(/<[^>]*>/g, '')).trim();

/** Inner HTML of the element whose opening tag matches `openRe`, by balanced tag counting. */
export function balanced(html: string, openRe: RegExp, what: string): string {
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

export const element = (html: string, id: string) =>
  balanced(html, new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid="${id}"[^>]*>`), `#${id}`);

/** Text of the `.l.<lang>` child of an element's inner HTML. */
export function langText(inner: string, lang: string): string {
  const m = new RegExp(`<(span|ul)\\b[^>]*class="l ${lang}"[^>]*>([\\s\\S]*?)</\\1>`).exec(inner);
  assert.ok(m, `no .l.${lang} in ${inner.slice(0, 80)}`);
  return strip(m[2]);
}
