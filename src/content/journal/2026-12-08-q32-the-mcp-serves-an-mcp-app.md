---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/253
proposal_slug: issue-253-q32-the-mcp-serves-an-mcp-app-projects-a
pr: https://github.com/mctlhq/portfolio/pull/263
release: 0.1.69
status: complete
visibility: public
indexing: noindex
title:
  en: "Q32: The MCP serves an MCP App: projects and numbers as an interactive view"
  ru: "Q32: MCP отдаёт MCP App: проекты и числа в интерактивном виде"
seoTitle: "Q32: The MCP serves an MCP App — Dmitrii Mashkov"
decided:
  en: "The public MCP endpoint serves one MCP App resource, ui://portfolio/app (MCP Apps specification revision 2026-01-26), shared by portfolio_overview, portfolio_list_projects, portfolio_get_project and portfolio_metrics through an additive _meta field. The view shows the project list, one project card and the numbers with their source, method and collection time, and switches between English and Russian through the host bridge, with no further model turn. It is built from the same files as the site, makes no network request and is at most 40 KiB. tools/list differs from release 0.1.68 only by that _meta, and tools/call answers are byte for byte unchanged, checked against a recorded 0.1.68 fixture; the 0.1.63 results of the four older tools are pinned by value again. Checked by an automated test against a local fake host that speaks the MCP Apps protocol. Checked by hand: no host, because no real host could be run at implementation time. Not checked by hand: every real host, for example Claude, ChatGPT, VS Code and Goose; none of them is claimed to be supported. The reviewer or the owner updates this list after a manual check with the mcp-app-debug harness or a real host."
  ru: "Публичный MCP-эндпоинт отдаёт один ресурс MCP App, ui://portfolio/app (редакция спецификации MCP Apps 2026-01-26), общий для portfolio_overview, portfolio_list_projects, portfolio_get_project и portfolio_metrics через дополнительное поле _meta. Вид показывает список проектов, одну карточку проекта и числа с источником, методом и временем сбора и переключается между английским и русским через мост хоста без нового хода модели. Он собирается из тех же файлов, что и сайт, не делает сетевых запросов и весит не больше 40 КиБ. tools/list отличается от релиза 0.1.68 только этим _meta, а ответы tools/call не изменились ни на байт, что проверяется по записанной фикстуре 0.1.68; результаты четырёх старых инструментов из 0.1.63 снова закреплены по значению. Проверено автоматическим тестом на локальном поддельном хосте, который говорит по протоколу MCP Apps. Проверено вручную: ни один хост, потому что на этапе реализации нельзя было запустить настоящий хост. Не проверено вручную: все настоящие хосты, например Claude, ChatGPT, VS Code и Goose; ни про один из них не утверждается, что он поддерживается. Ревьюер или владелец обновит этот список после ручной проверки в стенде mcp-app-debug или в настоящем хосте."
issue_opened_at: '2026-12-07T20:51:36Z'
merged_at: '2026-12-08T21:17:52Z'
released_at: '2026-12-08T21:24:01Z'
interventions: []
---
