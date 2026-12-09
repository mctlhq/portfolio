// R30 (issue #254): the module script the Worker serves is taken out of the
// HTML buildApp() produces, parsed as an ES module by importing it, and
// checked for the exports the tests and the host rely on. This is what the
// regular-expression comment stripping of #263 never had.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-ignore plain .mjs
import { buildApp, slimJs } from '../scripts/build-mcp-catalog.mjs';
import { importBuiltView, moduleScriptOf } from './support/built-view.ts';
import { jsTokens } from './support/js-tokens.ts';
import { ROOT } from './support/mcp.ts';

const fixture = JSON.parse(readFileSync(`${ROOT}test/fixtures/mcp-0.1.68/catalog.json`, 'utf8'));
const catalog = JSON.parse(fixture.text);

test('the built module script parses as an ES module and exports the view functions', async () => {
  const { html } = await buildApp({ root: ROOT, catalog });
  const mod = await importBuiltView(html);
  for (const name of ['createApp', 'fromParent', 'boot', 'esc', 'safeHref']) {
    assert.equal(typeof mod[name], 'function', name);
  }
  assert.equal(mod.safeHref('https://example.com/x'), 'https://example.com/x');
  assert.equal(mod.safeHref('javascript:alert(1)'), null);
  assert.equal(mod.esc('<"&\'>'), '&#60;&#34;&#38;&#39;&#62;');
});

test('only whole comment lines are removed from the script, never text inside a line', async () => {
  const { html } = await buildApp({ root: ROOT, catalog });
  const script = moduleScriptOf(html);
  assert.ok(!/^\s*\/\//m.test(script), 'a whole-line // comment survived');
  assert.ok(!/^\s*\/\*\*/m.test(script), 'a doc-comment opener survived');
  assert.ok(!/^\s*\*\/?(\s|$)/m.test(script), 'a doc-comment continuation line survived');
  // A line that merely contains a comment opener inside a string or a regular
  // expression stays whole: the view's own `https://` regular expression.
  assert.ok(script.includes('/^https:\\/\\/[^\\s"\'<>]+$/'));
});

// Issue #271: slimJs may drop only comments and whitespace between tokens.
test('the slimmed view script has the same tokens as src/mcp-app/view.mjs', async () => {
  const { html } = await buildApp({ root: ROOT, catalog });
  const source = readFileSync(`${ROOT}src/mcp-app/view.mjs`, 'utf8');
  assert.deepEqual(jsTokens(moduleScriptOf(html)), jsTokens(source));
});

test('the token guard catches a multi-line template literal that slimJs would change', () => {
  const hazard = ['const t = `', '  * item', '*/ end', '// not a comment', '  indented', '`;', ''].join('\n');
  assert.notDeepEqual(jsTokens(slimJs(hazard)), jsTokens(hazard));
  const safe = ['// a comment', '/**', ' * doc', ' */', 'function f() {', '    return 1; // tail', '}', ''].join('\n');
  assert.deepEqual(jsTokens(slimJs(safe)), jsTokens(safe));
});
