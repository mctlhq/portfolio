---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/254
proposal_slug: issue-254-q33-the-site-shows-its-own-mcp-app-and-h
pr: https://github.com/mctlhq/portfolio/pull/267
release: 0.1.70
status: complete
visibility: public
indexing: noindex
title:
  en: "Q33: The site shows its own MCP App and how to connect an assistant"
  ru: "Q33: Сайт показывает собственное MCP App и способ подключить ассистента"
seoTitle: "Q33: The site shows its own MCP App — Dmitrii Mashkov"
decided:
  en: "A new page, /mcp-app/, linked from the footer, shows two paths side by side. The first runs the portfolio's MCP App view, the very document the MCP endpoint serves as ui://portfolio/app, in a sandboxed frame behind a small host bridge that calls the public endpoint, with no model, account or key. The second gives the endpoint URL. The page also lists the tools of the endpoint, generated from the same recorded tools/list the Worker answers. The frame document is embedded at build time from the same build output as the resource, not read at run time, so the site's content security policy does not need unsafe-inline; it is served with its own header set, and every other path keeps the site-wide headers unchanged. The bridge forwards only the four read-only tools of the view, ignores any message that does not come from the frame, and sends no credentials. The Worker is not changed, so the page counts against the same per-address rate limit as any client. The cycle also closes two review findings of the previous one: the view no longer moves focus on its first render, and the built script of the view is now parsed and imported by a test. Checked by an automated test against the real Worker handler and the built view. Checked by hand: no assistant host. Not checked by hand: every real host, and the page in a browser at 375 px and with the keyboard only; none of them is claimed to be supported."
  ru: "Новая страница /mcp-app/ со ссылкой в подвале показывает два пути рядом. Первый запускает вид MCP App портфолио, тот самый документ, который MCP-эндпоинт отдаёт как ui://portfolio/app, в изолированном фрейме за небольшим мостом хоста, который обращается к публичному эндпоинту, без модели, учётной записи и ключа. Второй даёт адрес эндпоинта. Страница также перечисляет инструменты эндпоинта, сгенерированные из того же записанного tools/list, который отдаёт Worker. Документ фрейма встраивается при сборке из того же результата сборки, что и ресурс, а не читается во время работы, поэтому политике безопасности содержимого сайта не нужен unsafe-inline; он отдаётся со своим набором заголовков, а все остальные пути сохраняют общие заголовки сайта без изменений. Мост пропускает только четыре инструмента вида, доступные для чтения, игнорирует любое сообщение не от фрейма и не передаёт учётных данных. Worker не менялся, поэтому страница тратит тот же лимит запросов на адрес, что и любой клиент. Цикл также закрывает два замечания ревью предыдущего: вид больше не переносит фокус при первой отрисовке, а собранный скрипт вида теперь разбирается и импортируется тестом. Проверено автоматическим тестом на настоящем обработчике Worker'а и собранном виде. Проверено вручную: ни один хост ассистента. Не проверено вручную: все настоящие хосты, а также страница в браузере при ширине 375 px и только с клавиатуры; ни про один из них не утверждается, что он поддерживается."
issue_opened_at: '2026-12-07T20:51:37Z'
merged_at: '2026-12-08T23:00:06Z'
released_at: '2026-12-08T23:05:04Z'
interventions: []
---
