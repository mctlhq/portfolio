---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/283
proposal_slug: issue-283-q38-resume-url-in-portfolio-get-profile
pr: https://github.com/mctlhq/portfolio/pull/290
release: 0.1.75
status: complete
visibility: public
indexing: noindex
title:
  en: "Q38: resume_url in portfolio_get_profile"
  ru: "Q38: resume_url в portfolio_get_profile"
seoTitle: "Q38: resume_url in portfolio_get_profile — Dmitrii Mashkov"
decided:
  en: "The MCP tool portfolio_get_profile now returns one more field, resume_url, the absolute address of the one-page résumé. The catalog takes only the file name from the résumé generator and carries no résumé content. The compatibility test now validates results against recorded output schemas with additionalProperties ignored and every other constraint kept, so an added output property is allowed, as ADR-0007 says, while a removed, retyped or missing one still fails."
  ru: "MCP-инструмент portfolio_get_profile теперь возвращает ещё одно поле, resume_url, — абсолютный адрес резюме на одну страницу. Каталог берёт у генератора резюме только имя файла и не содержит содержимого резюме. Тест совместимости теперь проверяет результаты по записанным выходным схемам без учёта additionalProperties и с сохранением всех остальных ограничений, поэтому добавленное выходное свойство допустимо, как сказано в ADR-0007, а удалённое, изменённое по типу или отсутствующее по-прежнему приводит к ошибке."
issue_opened_at: '2026-12-09T22:11:06Z'
merged_at: '2026-12-10T09:08:58Z'
released_at: '2026-12-10T09:16:54Z'
interventions: []
---
