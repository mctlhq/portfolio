---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/231
proposal_slug: issue-231-q26-public-read-only-mcp-endpoint-at-dmi
pr: https://github.com/mctlhq/portfolio/pull/234
release: 0.1.63
status: complete
visibility: public
indexing: noindex
title:
  en: "Q26: A public read-only MCP endpoint"
  ru: "Q26: публичный MCP-эндпоинт только для чтения"
decided:
  en: "The site gains a public, anonymous, read-only MCP endpoint at dmitriimashkov.com/mcp so an AI agent can list the projects, read one by slug, read the site's numbers with their source, method and collection time, and hand its human a link to the published card. It runs as a Cloudflare Worker on two exact routes, built from the same files as the site through one generator and deployed from the same release tag; a post-deploy digest comparison fails visibly if the two disagree. nginx is unchanged. The decision is recorded in ADR-0007."
  ru: "У сайта появляется публичный анонимный MCP-эндпоинт только для чтения по адресу dmitriimashkov.com/mcp: ИИ-агент может получить список проектов, прочитать один по slug, прочитать числа сайта с источником, методом и временем сбора и передать человеку ссылку на опубликованную карточку. Он работает как Cloudflare Worker на двух точных маршрутах, собирается из тех же файлов, что и сайт, одним генератором и выкатывается с того же тега релиза; сравнение дайджестов после выкатки явно падает при расхождении. nginx не меняется. Решение записано в ADR-0007."
issue_opened_at: '2026-12-06T23:11:18Z'
merged_at: '2026-12-07T06:33:49Z'
released_at: '2026-12-07T06:38:28Z'
interventions: []
---
