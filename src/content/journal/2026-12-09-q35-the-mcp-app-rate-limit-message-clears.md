---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/271
proposal_slug: issue-271-q35-the-mcp-app-rate-limit-message-never
pr: https://github.com/mctlhq/portfolio/pull/275
release: 0.1.72
status: complete
visibility: public
indexing: noindex
title:
  en: "Q35: The MCP App rate-limit message clears, and the view build is checked to drop only comments"
  ru: "Q35: Сообщение о лимите запросов в MCP App исчезает, а сборка вида проверяет, что убирает только комментарии"
seoTitle: "Q35: The MCP App rate-limit message clears — Dmitrii Mashkov"
decided:
  en: "On /mcp-app/, the message about too many requests now disappears as soon as a later request from the view succeeds, and it comes back if the limit is hit again. Before, it stayed under a working view until the page was reloaded. The script of the view is still shortened at build time by dropping comment lines, but a test now parses the original and the shortened script and fails the build if they differ in anything except comments and spacing, including text inside multi-line strings. The view the endpoint serves did not change by a single byte. Checked by automated tests. Not checked by hand in a browser."
  ru: "На странице /mcp-app/ сообщение о слишком большом числе запросов теперь исчезает, как только следующий запрос вида проходит успешно, и появляется снова, если лимит исчерпан ещё раз. Раньше оно оставалось под работающим видом до перезагрузки страницы. Скрипт вида по-прежнему сокращается при сборке за счёт удаления строк с комментариями, но теперь тест разбирает исходный и сокращённый скрипт и останавливает сборку, если они различаются чем-либо, кроме комментариев и пробелов, включая текст внутри многострочных строк. Вид, который отдаёт эндпоинт, не изменился ни на байт. Проверено автоматическими тестами. Вручную в браузере не проверялось."
issue_opened_at: '2026-12-09T10:00:00Z'
merged_at: '2026-12-09T12:00:00Z'
released_at: '2026-12-09T12:05:00Z'
interventions: []
---
