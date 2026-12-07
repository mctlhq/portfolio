// R36: public/llms.txt is the verbatim copy.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ROOT } from './support/mcp.ts';

const EXPECTED = `# Dmitrii Mashkov

> Platform engineering with AI on proven open source. This site is a portfolio
> and a public work journal; every number on it comes from a dated snapshot.

## Pages

- [Home](https://dmitriimashkov.com/)
- [Work](https://dmitriimashkov.com/work/): the projects, one card each
- [Approach](https://dmitriimashkov.com/approach/)
- [Colophon](https://dmitriimashkov.com/colophon/): work journal and ADRs

## MCP

A public, read-only MCP server is at https://dmitriimashkov.com/mcp
(Streamable HTTP, no key, no login). Tools: portfolio_overview,
portfolio_list_projects, portfolio_get_project, portfolio_metrics,
portfolio_get_architecture, portfolio_get_devloop,
portfolio_get_principles.
`;

test('public/llms.txt equals the copy plus one trailing newline', () => {
  assert.equal(readFileSync(`${ROOT}public/llms.txt`, 'utf8'), EXPECTED);
});
