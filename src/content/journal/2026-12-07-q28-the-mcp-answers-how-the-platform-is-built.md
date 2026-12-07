---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/238
proposal_slug: issue-238-q28-the-mcp-answers-how-the-platform-is
pr: https://github.com/mctlhq/portfolio/pull/246
release: 0.1.65
status: complete
visibility: public
indexing: noindex
title:
  en: "Q28: The MCP answers how the platform is built"
  ru: "Q28: MCP отвечает, как устроена платформа"
decided:
  en: "The public MCP endpoint gains three read-only tools, portfolio_get_architecture, portfolio_get_devloop and portfolio_get_principles, and the Approach page gains two sections, How a change travels and How the parts connect. Both read one new source file, src/data/platform.json, so the page and the tools cannot disagree, and every statement a tool returns carries the URL of the page section that states it. Two lines of the issue's copy were corrected after checking them against the repositories: the Deploy step now says the release dispatches mctl-gitops release-deploy rather than mctl-api starting it, and the mctl-gitops to cluster connection no longer claims a 60-second sync. ADR-0007's decision is unchanged: platform.json is one more input to the same generator."
  ru: "Публичный MCP-эндпоинт получает три инструмента только для чтения: portfolio_get_architecture, portfolio_get_devloop и portfolio_get_principles, а страница Approach получает два раздела: «Как проходит изменение» и «Как связаны части». Оба читают один новый файл src/data/platform.json, поэтому страница и инструменты не могут разойтись, а каждое утверждение, которое возвращает инструмент, сопровождается адресом раздела страницы, где оно сказано. Две строки текста из issue исправлены после сверки с репозиториями: шаг Деплой теперь говорит, что релиз запускает release-deploy в mctl-gitops, а не mctl-api, а связь mctl-gitops с кластером больше не утверждает синхронизацию раз в 60 секунд. Решение ADR-0007 не меняется: platform.json — ещё один вход того же генератора."
issue_opened_at: '2026-12-07T07:51:50Z'
merged_at: '2026-12-07T16:56:41Z'
released_at: '2026-12-07T17:01:04Z'
interventions: []
---
