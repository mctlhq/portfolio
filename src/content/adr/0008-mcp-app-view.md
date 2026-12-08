---
id: 8
title:
  en: "An MCP App view for the public MCP endpoint"
  ru: "Вид MCP App для публичного MCP-эндпоинта"
seoTitle: "ADR-0008: An MCP App view — Dmitrii Mashkov"
status: accepted
date: '2026-12-08'
visibility: public
---

## <span class="l en">Context</span><span class="l ru">Контекст</span>

<div class="l en">

The public MCP endpoint (ADR-0007) returns JSON tool results only. A host that supports MCP Apps (SEP-1865, extension `io.modelcontextprotocol/ui`) can show a tool result as an interactive HTML view in a sandboxed frame. Issue #253 asks for such a view of the projects and the numbers. Release 0.1.68 replaced the byte freeze with a compatibility rule (issue #250), so the change has to be additive: a client without MCP Apps support gets the same answers as before.

</div>

<div class="l ru" lang="ru">

Публичный MCP-эндпоинт (ADR-0007) возвращает только JSON-результаты инструментов. Хост с поддержкой MCP Apps (SEP-1865, расширение `io.modelcontextprotocol/ui`) может показать результат инструмента как интерактивный HTML-вид в изолированном фрейме. Issue #253 просит такой вид для проектов и чисел. Релиз 0.1.68 заменил побайтовую заморозку правилом совместимости (issue #250), поэтому изменение должно быть аддитивным: клиент без поддержки MCP Apps получает те же ответы, что и раньше.

</div>

## <span class="l en">Decision</span><span class="l ru">Решение</span>

<div class="l en">

One resource, `ui://portfolio/app`, is shared by `portfolio_overview`, `portfolio_list_projects`, `portfolio_get_project` and `portfolio_metrics`, each declaring it in `_meta.ui.resourceUri` (and the deprecated flat key `ui/resourceUri`). One view routes between the overview, the list, the card and the numbers itself, so a screen change needs no host remount, one CSP and one size budget apply, and one HTML string sits in the Worker bundle instead of four.

The specification revision is pinned to `2026-01-26`, in one constant, `MCP_APPS_SPEC` in `worker/result.mjs`.

The view is at most 40 KiB uncompressed, one HTML file with inline CSS and JavaScript, built by `scripts/build-mcp-catalog.mjs` from `src/mcp-app/`. It makes no network request and declares no CSP domain.

The view is a second rendering of the site's data, not a second source. Every text in it comes from `src/i18n/ui.ts`, the project files or `src/data/metrics.json`, through the same generator; the fallback colours come from the site's token source.

The stateless Worker does not vary its answers by client capability: `tools/list` carries `_meta` for everyone, and `resources/*` are served to everyone.

</div>

<div class="l ru" lang="ru">

Один ресурс, `ui://portfolio/app`, общий для `portfolio_overview`, `portfolio_list_projects`, `portfolio_get_project` и `portfolio_metrics`; каждый объявляет его в `_meta.ui.resourceUri` (и в устаревшем плоском ключе `ui/resourceUri`). Один вид сам переключается между обзором, списком, карточкой и числами, поэтому смена экрана не требует перемонтирования в хосте, действуют одна CSP и один бюджет размера, а в бандле Worker'а лежит одна HTML-строка вместо четырёх.

Редакция спецификации закреплена как `2026-01-26` в одной константе, `MCP_APPS_SPEC` в `worker/result.mjs`.

Вид весит не больше 40 КиБ без сжатия: один HTML-файл со встроенными CSS и JavaScript, который `scripts/build-mcp-catalog.mjs` собирает из `src/mcp-app/`. Он не делает сетевых запросов и не объявляет доменов в CSP.

Вид — это второе отображение данных сайта, а не второй источник. Каждый текст в нём берётся из `src/i18n/ui.ts`, файлов проектов или `src/data/metrics.json` через тот же генератор; запасные цвета берутся из источника токенов сайта.

Worker без состояния не меняет ответы в зависимости от возможностей клиента: `tools/list` содержит `_meta` для всех, а `resources/*` отдаются всем.

</div>

## <span class="l en">Consequences</span><span class="l ru">Последствия</span>

<div class="l en">

The Worker bundle grows by the view's HTML, about 16 KiB at the time of writing and never above 40 KiB, well inside the 150 KiB check of `scripts/check-worker-bundle.mjs`. The resource strings are generated into `worker/generated/protocol.mjs` rather than a module of their own: in the cold-start test, one more module on the request path cost several milliseconds of the budget, and `resources/read` is a string splice measured against the same bound as every other request.

`initialize` gains `capabilities.resources`; `resources/list`, `resources/templates/list` and `resources/read` change from `-32601` to real answers; `tools/list` gains `_meta` on four tools. `tools/call` is byte for byte unchanged, which `test/fixtures/mcp-0.1.68/` (the tool list, the catalog and the recorded call results) and `test/mcp-app-compat.test.ts` hold. The four older tools are pinned by value against the frozen 0.1.63 handler again.

The view is tested against a local fake host that speaks the MCP Apps protocol. No real host is claimed to be supported until it has been checked by hand; the journal entry says which were and which were not.

</div>

<div class="l ru" lang="ru">

Бандл Worker'а растёт на HTML вида, сейчас около 16 КиБ и никогда не больше 40 КиБ, что хорошо укладывается в проверку 150 КиБ в `scripts/check-worker-bundle.mjs`. Строки ресурса генерируются в `worker/generated/protocol.mjs`, а не в отдельный модуль: в тесте холодного старта ещё один модуль на пути запроса стоил несколько миллисекунд бюджета, а `resources/read` — это вставка строки, которую измеряют по той же границе, что и остальные запросы.

`initialize` получает `capabilities.resources`; `resources/list`, `resources/templates/list` и `resources/read` вместо `-32601` отвечают по-настоящему; `tools/list` получает `_meta` у четырёх инструментов. `tools/call` не изменился ни на байт, это держат `test/fixtures/mcp-0.1.68/` (список инструментов, каталог и записанные результаты вызовов) и `test/mcp-app-compat.test.ts`. Четыре старых инструмента снова закреплены по значению относительно замороженного обработчика 0.1.63.

Вид проверяется на локальном поддельном хосте, который говорит по протоколу MCP Apps. Ни один настоящий хост не объявляется поддерживаемым, пока его не проверили вручную; запись в журнале говорит, какие хосты проверены, а какие нет.

</div>

## <span class="l en">Drivers</span><span class="l ru">Движущие факторы</span>

<div class="l en">

A person using a host with MCP Apps should browse the projects and numbers without another model turn; nothing a client without MCP Apps relies on may break; the view must not become a second source of data or a way to reach a third party; the Worker must stay inside the Workers Free budget.

</div>

<div class="l ru" lang="ru">

Человек в хосте с MCP Apps должен смотреть проекты и числа без нового хода модели; ничто, на что полагается клиент без MCP Apps, не должно ломаться; вид не должен становиться вторым источником данных или путём к третьей стороне; Worker должен укладываться в бюджет Workers Free.

</div>

## <span class="l en">Revisit criteria</span><span class="l ru">Критерии пересмотра</span>

<div class="l en">

A new revision of the MCP Apps specification; the Worker bundle nearing 150 KiB or the view nearing 40 KiB; the site embedding the view (the next issue); app-only tools becoming necessary; a hand check showing that a real host rejects the view.

</div>

<div class="l ru" lang="ru">

Новая редакция спецификации MCP Apps; бандл Worker'а около 150 КиБ или вид около 40 КиБ; встраивание вида в сам сайт (следующий issue); необходимость инструментов только для приложения; ручная проверка, показавшая, что настоящий хост отклоняет вид.

</div>
