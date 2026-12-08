---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/250
proposal_slug: issue-250-q30-the-mcp-answers-who-the-author-is-an
pr: https://github.com/mctlhq/portfolio/pull/260
release: 0.1.68
status: complete
visibility: public
indexing: noindex
title:
  en: "Q30: The MCP answers who the author is and how to reach him"
  ru: "Q30: MCP отвечает, кто автор и как с ним связаться"
seoTitle: "Q30: The MCP answers who the author is — Dmitrii Mashkov"
decided:
  en: "The public MCP endpoint gains an eighth read-only tool, portfolio_get_profile, which returns the Who I am, What I do, How I work and Get in touch sections of the home page verbatim in English or Russian, each block with the URL of the home-page element that renders it; a build-time test compares every block with the built page. The overview description no longer promises contacts it does not return, the server instructions point to the new tool and explain private, error texts name the allowed values, and lang, group and slug carry descriptions. The 0.1.63 byte-identity tests give way to a compatibility rule, stated in ADR-0007: nothing a previous release listed may be removed, retyped or made required. llms.txt gains the role, the contact links and the eighth tool."
  ru: "Публичный MCP-эндпоинт получает восьмой инструмент только для чтения, portfolio_get_profile: он возвращает разделы главной страницы «Кто я», «Что я умею», «Как я работаю» и «Связаться» дословно на английском или русском, и у каждого блока есть URL элемента главной страницы, который его показывает; тест при сборке сравнивает каждый блок с собранной страницей. Описание overview больше не обещает контакты, которых не возвращает, инструкции сервера указывают на новый инструмент и объясняют private, тексты ошибок называют допустимые значения, а у lang, group и slug появились описания. Тесты побайтового совпадения с 0.1.63 заменены правилом совместимости из ADR-0007: ничто из объявленного предыдущим релизом нельзя удалить, сменить ему тип или сделать обязательным. В llms.txt добавлены роль, контактные ссылки и восьмой инструмент."
issue_opened_at: '2026-12-07T17:38:30Z'
merged_at: '2026-12-08T07:12:33Z'
released_at: '2026-12-08T07:17:48Z'
interventions: []
---
