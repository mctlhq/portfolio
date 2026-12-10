// R26: public/llms.txt is the verbatim copy, and what it states about the author comes from ui.ts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ui } from '../src/i18n/ui.ts';
// @ts-ignore plain .mjs
import { TOOL_NAMES } from '../worker/generated/protocol.mjs';
import { ROOT } from './support/mcp.ts';

const EXPECTED = `# Dmitrii Mashkov

> Platform engineering with AI on proven open source. This site is a portfolio
> and a public work journal; every number on it comes from a dated snapshot.

Senior platform engineer · AI-native delivery

## Pages

- [Home](https://dmitriimashkov.com/)
- [Work](https://dmitriimashkov.com/work/): the projects, one card each
- [Approach](https://dmitriimashkov.com/approach/)
- [Colophon](https://dmitriimashkov.com/colophon/): work journal and ADRs
- [MCP](https://dmitriimashkov.com/mcp-app/): try the MCP App here or connect an assistant

## Get in touch

Email is the fastest way through.

- [Email](mailto:hello@dmitriimashkov.com): hello@dmitriimashkov.com
- [LinkedIn](https://www.linkedin.com/in/dmitriimashkov): linkedin.com/in/dmitriimashkov
- [GitHub](https://github.com/mctlhq): github.com/mctlhq
- [Telegram](https://t.me/MashkovD): Dmitrii Mashkov on Telegram — @MashkovD
- [Download résumé (PDF)](https://dmitriimashkov.com/dmitrii-mashkov-resume.pdf): One page, in English.

## MCP

A public, read-only MCP server is at https://dmitriimashkov.com/mcp
(Streamable HTTP, no key, no login). Tools: portfolio_overview,
portfolio_list_projects, portfolio_get_project, portfolio_metrics,
portfolio_get_architecture, portfolio_get_devloop,
portfolio_get_principles, portfolio_get_profile.
`;

test('public/llms.txt equals the copy plus one trailing newline', () => {
  assert.equal(readFileSync(`${ROOT}public/llms.txt`, 'utf8'), EXPECTED);
});

const lines = EXPECTED.split('\n');

test('the role line equals ui.heroEyebrow.en', () => {
  assert.equal(lines[5], ui.heroEyebrow.en);
});

test('the contact section is built from ui.contactItems.en, in order', () => {
  assert.ok(ui.contactIntro.en.endsWith('Email is the fastest way through.'));
  const start = lines.indexOf(`## ${ui.contactHeading.en}`);
  assert.ok(start > 0, 'heading equals ui.contactHeading.en');
  assert.equal(lines[start + 2], 'Email is the fastest way through.');
  const rows = lines.slice(start + 4, start + 4 + ui.contactItems.en.length);
  assert.deepEqual(
    rows,
    ui.contactItems.en.map((c) => `- [${c.label}](${c.href}): ${c.text}`),
  );
});

test('the resume line is built from ui and the generator path, after Telegram', () => {
  const name = /const OUT = path\.join\(DIST_DIR, '([^']+\.pdf)'\)/.exec(
    readFileSync(`${ROOT}scripts/render-resume.mjs`, 'utf8'),
  )?.[1];
  assert.ok(name);
  const i = lines.findIndex((l) => l.startsWith('- [Telegram]'));
  assert.equal(
    lines[i + 1],
    `- [${ui.resumeLinkLabel.en}](https://dmitriimashkov.com/${name}): ${ui.resumeLinkNote.en}`,
  );
});

test('the listed tool names equal TOOL_NAMES', () => {
  const m = /Tools: ([\s\S]*?)\.\n$/.exec(EXPECTED);
  assert.ok(m);
  assert.deepEqual(m[1].split(/,\s+/), TOOL_NAMES);
});

test('Q40: public/llms.txt does not name the decommissioned object store', () => {
  assert.ok(!/minio/i.test(readFileSync(`${ROOT}public/llms.txt`, 'utf8')));
});
