// Zero-import helper module: only `node:crypto`, no `astro:content`, no
// `astro/loaders`, no `zod`. This keeps the module importable by plain
// `node --test`, with no build step, so `test/csp.test.ts` can exercise the
// real logic and both `scripts/csp-hash.mjs` (the generator) and
// `scripts/check-headers.mjs` (the runtime checker) can import the same
// inline-script regex and the same quoting function -- "the same regex
// scripts/csp-hash.mjs uses" and "the token a browser accepts" are then
// enforced by identity, not by two hand-kept copies.

import { createHash } from 'node:crypto';

/**
 * Matches every inline, executable `<script>` element -- one without a
 * `src=` attribute and not `type="application/ld+json"` -- capturing its
 * text content. The `ld+json` exclusion (issue #88, Q13) exists because a
 * `<script type="application/ld+json">` is a data block a browser never
 * executes: no `script-src` source applies to it, and without this
 * exclusion csp-hash.mjs would see it as a second distinct inline body and
 * fail. Moved verbatim out of the generator's former local copy; do not
 * retype it.
 */
export const INLINE_SCRIPT_RE =
  /<script(?![^>]*\bsrc=)(?![^>]*\btype="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g;

/** Extracts the text content of every inline `<script>` element in `html`. */
export function extractInlineScripts(html: string): string[] {
  const bodies: string[] = [];
  const re = new RegExp(INLINE_SCRIPT_RE.source, INLINE_SCRIPT_RE.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    bodies.push(m[1]);
  }
  return bodies;
}

/**
 * The one built HTML file that is exempt from the site's one-inline-script
 * rule: the MCP App frame document (ADR-0009), which is served with its own
 * header file. Path relative to dist/, with forward slashes. One shared
 * constant for scripts/csp-hash.mjs, scripts/check-dist.mjs and
 * scripts/check-headers.mjs.
 */
export const MCP_FRAME_PATH = 'mcp-app/view.html';

/** Matches every inline `<style>` element, capturing its text content. */
export const INLINE_STYLE_RE = /<style(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/style>/g;

/** Extracts the text content of every inline `<style>` element in `html`. */
export function extractInlineStyles(html: string): string[] {
  const bodies: string[] = [];
  const re = new RegExp(INLINE_STYLE_RE.source, INLINE_STYLE_RE.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    bodies.push(m[1]);
  }
  return bodies;
}

/** SHA-256 of `body`, base64-encoded -- the digest a CSP hash source names. */
export function sha256Base64(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('base64');
}

/**
 * Renders a digest as a quoted CSP hash source, e.g. `'sha256-<base64>'`.
 * This is the only place a quote character is written -- the generator and
 * the checker both call this, so neither can drift from the other on
 * whether or how the token is quoted.
 */
export function hashToken(hash: string, algo = 'sha256'): string {
  return `'${algo}-${hash}'`;
}

/**
 * Splits a Content-Security-Policy header on `;`, finds the directive whose
 * first whitespace-delimited word is `script-src`, and returns its
 * remaining tokens. Returns `null` when the header has no `script-src`
 * directive at all.
 */
export function scriptSrcTokens(csp: string): string[] | null {
  const directives = csp.split(';').map((d) => d.trim()).filter((d) => d.length > 0);
  for (const directive of directives) {
    const words = directive.split(/\s+/).filter((w) => w.length > 0);
    if (words[0] === 'script-src') {
      return words.slice(1);
    }
  }
  return null;
}

/** Matches a token that names a hash algorithm anywhere within it. */
export const HASH_TOKEN_RE = /sha(256|384|512)-/;

/** Matches a token that is exactly a validly quoted hash source expression. */
export const QUOTED_HASH_RE = /^'sha(256|384|512)-[A-Za-z0-9+/]+={0,2}'$/;

/**
 * Reports every `script-src` hash-source problem in `csp`: a missing
 * `script-src` directive, a directive with no hash-shaped token at all, and
 * any hash-shaped token that is not a full match of `QUOTED_HASH_RE` (e.g.
 * unquoted, quoted on only one side, or quoted alongside a stray unquoted
 * token). Each message carries the offending token verbatim and is prefixed
 * with `label` so multiple checks can be told apart.
 */
export function scriptSrcHashProblems(csp: string, label: string): string[] {
  const problems: string[] = [];
  const tokens = scriptSrcTokens(csp);
  if (tokens === null) {
    problems.push(`${label}: CSP has no script-src directive`);
    return problems;
  }
  const hashLike = tokens.filter((t) => HASH_TOKEN_RE.test(t));
  if (hashLike.length === 0) {
    problems.push(`${label}: CSP script-src has no hash source (expected '<algo>-<base64>')`);
    return problems;
  }
  for (const token of hashLike) {
    if (!QUOTED_HASH_RE.test(token)) {
      problems.push(
        `${label}: CSP script-src hash source is not a valid quoted source expression: ${token} (expected '<algo>-<base64>')`,
      );
    }
  }
  return problems;
}

/**
 * Extracts the inline `<script>` bodies from `html`, hashes each with
 * SHA-256, and requires `scriptSrcTokens(csp)` to contain `hashToken(hash)`
 * for every one of them. Reports a problem naming both the expected token
 * and the tokens actually found when a hash is missing from `script-src` --
 * this is the end-to-end check that a correctly quoted hash still matches
 * the bytes actually served, not just the shape of a hash.
 */
export function staleHashProblems(csp: string, html: string, label: string): string[] {
  const problems: string[] = [];
  const bodies = extractInlineScripts(html);
  if (bodies.length === 0) {
    problems.push(`${label}: CSP hash was not compared -- no inline <script> body found in the response`);
    return problems;
  }
  const tokens = scriptSrcTokens(csp) ?? [];
  for (const body of bodies) {
    const expected = hashToken(sha256Base64(body));
    if (!tokens.includes(expected)) {
      problems.push(
        `${label}: CSP script-src hash is stale -- expected ${expected}, found: ${tokens.join(' ') || '(none)'}`,
      );
    }
  }
  return problems;
}

/** The tokens of the CSP directive named `name`, or `null` when it is absent. */
export function directiveTokens(csp: string, name: string): string[] | null {
  for (const directive of csp.split(';').map((d) => d.trim()).filter((d) => d.length > 0)) {
    const words = directive.split(/\s+/).filter((w) => w.length > 0);
    if (words[0] === name) return words.slice(1);
  }
  return null;
}

/**
 * Requires `style-src` to name `hashToken(sha256Base64(body))` for every
 * inline `<style>` body of `html`, the style counterpart of
 * `staleHashProblems`, used for the MCP App frame document (ADR-0009).
 */
export function staleStyleHashProblems(csp: string, html: string, label: string): string[] {
  const bodies = extractInlineStyles(html);
  if (bodies.length === 0) {
    return [`${label}: CSP style hash was not compared -- no inline <style> body found in the response`];
  }
  const tokens = directiveTokens(csp, 'style-src') ?? [];
  const problems: string[] = [];
  for (const body of bodies) {
    const expected = hashToken(sha256Base64(body));
    if (!tokens.includes(expected)) {
      problems.push(
        `${label}: CSP style-src hash is stale -- expected ${expected}, found: ${tokens.join(' ') || '(none)'}`,
      );
    }
  }
  return problems;
}
