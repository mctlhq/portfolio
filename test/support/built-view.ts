// Plain support module (not a test file): takes the module script out of the
// HTML that buildApp() produces, writes it to a temporary .mjs and imports it,
// so a test drives the script the Worker actually serves and not the source
// file (issue #254, ADR-0009). Parsing is proved by the import itself.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MODULE_SCRIPT_RE = /<script type="module">\n?([\s\S]*?)<\/script>/;

export function moduleScriptOf(html: string): string {
  const m = MODULE_SCRIPT_RE.exec(html);
  if (!m) throw new Error('no <script type="module"> in the built view');
  return m[1];
}

export function labelsOfHtml(html: string): any {
  const m = /<script type="application\/json" id="labels">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('no labels block in the built view');
  return JSON.parse(m[1]);
}

/** Imports the built module script of `html` as an ES module. */
export async function importBuiltView(html: string): Promise<any> {
  const source = moduleScriptOf(html);
  const dir = path.join(tmpdir(), 'portfolio-built-view');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `view-${createHash('sha256').update(source).digest('hex').slice(0, 16)}.mjs`);
  writeFileSync(file, source, 'utf8');
  return import(pathToFileURL(file).href);
}
