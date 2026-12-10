---
id: 7
title:
  en: "A public MCP endpoint on a Cloudflare Worker"
  ru: "Публичный MCP-эндпоинт на Cloudflare Worker"
seoTitle: "ADR-0007: Public MCP on a Worker — Dmitrii Mashkov"
status: accepted
date: '2026-12-07'
visibility: public
---

## <span class="l en">Context</span><span class="l ru">Контекст</span>

<div class="l en">

An AI agent that wants to answer a question about this portfolio can only scrape pages. Issue #231 asks for an anonymous, read-only, stateless MCP endpoint at `https://dmitriimashkov.com/mcp`: list the projects shown on `/work/`, fetch one by slug, read the site's numbers with their source, method and collection time, and hand the person a link to the published card where the answer can be checked. The site itself stays static behind nginx (ADR-0002), and nginx routing, the image and the CSP are not to change.

</div>

<div class="l ru" lang="ru">

ИИ-агент, которому нужно ответить на вопрос об этом портфолио, может только разбирать страницы. Issue #231 просит анонимный, доступный только для чтения, не хранящий состояния MCP-эндпоинт `https://dmitriimashkov.com/mcp`: список проектов с `/work/`, один проект по slug, числа сайта с источником, методом и временем сбора и ссылка на опубликованную карточку, где человек может проверить ответ. Сам сайт остаётся статическим за nginx (ADR-0002), а маршрутизация nginx, образ и CSP не меняются.

</div>

## <span class="l en">Decision</span><span class="l ru">Решение</span>

<div class="l en">

The endpoint is a Cloudflare Worker, `portfolio-mcp`, on two exact, owner-managed routes: `dmitriimashkov.com/mcp` and `dmitriimashkov.com/mcp/`. The Worker and the site are built from the same files (`src/content/projects`, `src/data/metrics.json`, `src/i18n/ui.ts`) through one generator, `scripts/build-mcp-catalog.mjs`, and are deployed from the same release tag. After a release, the workflow compares the Worker's `content_digest` with the SHA-256 of the published `/mcp-catalog.json` and fails visibly on a mismatch. nginx is unchanged.

Alternatives considered. A service in the cluster would need a second image, ingress path routing on `dmitriimashkov.com` and an always-on pod for a catalog that changes once a week. An njs handler inside nginx would put executable JavaScript and an MCP implementation into the static image, contradicting the static intent of ADR-0002 and the rule that `nginx.conf` routing does not change; njs also cannot run the official SDK.

Token and route model. The deploy token has the `Editor` role on the specified Worker `portfolio-mcp` only and lives in the protected `cloudflare-production` environment. Routes stay owner-managed. The workflow deploys only with `wrangler versions upload` and `wrangler versions deploy`, never `wrangler deploy` or `wrangler triggers deploy`, so a compromised workflow cannot change routes, DNS or any other Worker. A manual rollback moves only the Worker.

</div>

<div class="l ru" lang="ru">

Эндпоинт — это Cloudflare Worker `portfolio-mcp` на двух точных маршрутах, которыми управляет владелец: `dmitriimashkov.com/mcp` и `dmitriimashkov.com/mcp/`. Worker и сайт собираются из одних и тех же файлов (`src/content/projects`, `src/data/metrics.json`, `src/i18n/ui.ts`) одним генератором, `scripts/build-mcp-catalog.mjs`, и выкатываются с одного тега релиза. После релиза воркфлоу сравнивает `content_digest` Worker'а с SHA-256 опубликованного `/mcp-catalog.json` и явно падает при расхождении. nginx не меняется.

Рассмотренные альтернативы. Сервису в кластере понадобились бы второй образ, маршрутизация по путям в ingress для `dmitriimashkov.com` и постоянно работающий под ради каталога, который меняется раз в неделю. Обработчик njs внутри nginx поместил бы исполняемый JavaScript и реализацию MCP в статический образ, что противоречит статическому замыслу ADR-0002 и правилу о неизменности маршрутизации `nginx.conf`; кроме того, njs не умеет запускать официальный SDK.

Модель токена и маршрутов. У токена деплоя роль `Editor` только на указанный Worker `portfolio-mcp`, и он хранится в защищённом окружении `cloudflare-production`. Маршрутами управляет владелец. Воркфлоу выкатывает только через `wrangler versions upload` и `wrangler versions deploy`, никогда через `wrangler deploy` или `wrangler triggers deploy`, поэтому скомпрометированный воркфлоу не может изменить маршруты, DNS или другой Worker. Ручной откат затрагивает только Worker.

</div>

## <span class="l en">Consequences</span><span class="l ru">Последствия</span>

<div class="l en">

The site gains `/llms.txt` and `/mcp-catalog.json` as static files, and `/mcp` answers from the Worker. Every release, including the weekly snapshot release, redeploys the Worker; redeploying identical content is harmless. There is a short window after a release in which the Worker and the site can disagree, which the bounded digest check absorbs.

The Workers Rate Limiting binding is approximate and is counted per Cloudflare location. It is an abuse brake, not a strict global quota.

The design relies on the Workers Free limits: 100,000 requests per day and 10 ms of CPU per invocation.

Measured on 2026-12-07 for release 0.1.63 (Worker version `8724efa5`, 91 requests, no errors), CPU time per invocation was P50 2.9 ms, P75 3.4 ms, P90 10.6 ms and P99 19.8 ms: about one request in ten was over the limit. A warm request cost 0.5 to 0.75 ms; the first request in a fresh process cost 31 to 35 ms whatever the method, because the handler built the MCP SDK server, a JSON Schema validator, a transport and four zod-described tools on every request and converted the schemas to JSON Schema for `tools/list`. The bundle was 942.87 KiB.

Issue #237 moved that work to build time. The SDK, run once by `scripts/build-mcp-catalog.mjs`, records the `initialize` and `tools/list` results, and a small dispatcher answers requests without the SDK or zod. The bundle is now 39.19 KiB. In the cold-start test, one request in a fresh process costs 5.3 to 7.7 ms against 40.3 to 43.4 ms for the 0.1.63 handler (medians of five processes per method), measured in the same run on an 8-core Linux x64 sandbox.

The rule that follows: the Worker's request path carries no dependency whose cold cost has not been measured. Adding one needs a cold-start measurement in `test/mcp-cold-start.test.ts` first.

Compatibility rule (issue #250). A release may add tools, input properties and output properties, and may change descriptions, instructions and error texts. Against the `tools/list` recorded from the previous release in `test/fixtures/`, no tool, no input property and no output property may be removed or change type, no optional input may become required, no new input may be required, and the results of every tool that release listed must still validate against that release's output schemas. `test/mcp-compat.test.ts` enforces it. A cycle that changes `tools/list` first records the current release's `tools/list` next to the existing fixtures. The cold-start comparison still runs against the frozen 0.1.63 handler. An output property added since a recorded release is checked as allowed: results are validated against the recorded output schemas with `additionalProperties` ignored and every other constraint kept, so a client that cached an older `tools/list` and rejects unknown properties has to list the tools again.

</div>

<div class="l ru" lang="ru">

Сайт получает `/llms.txt` и `/mcp-catalog.json` как статические файлы, а `/mcp` отвечает из Worker'а. Каждый релиз, включая еженедельный релиз со снимком, перевыкатывает Worker; повторная выкатка того же содержимого безвредна. После релиза есть короткое окно, когда Worker и сайт могут расходиться, его покрывает ограниченная по времени проверка дайджеста.

Привязка Workers Rate Limiting приблизительна и считается отдельно по каждой локации Cloudflare. Это тормоз от злоупотреблений, а не строгая глобальная квота.

Проект опирается на лимиты Workers Free: 100 000 запросов в сутки и 10 мс процессорного времени на вызов.

7 декабря 2026 года для релиза 0.1.63 (версия Worker'а `8724efa5`, 91 запрос, без ошибок) процессорное время на вызов составило P50 2,9 мс, P75 3,4 мс, P90 10,6 мс и P99 19,8 мс: примерно каждый десятый запрос выходил за лимит. Тёплый запрос стоил от 0,5 до 0,75 мс; первый запрос в новом процессе — от 31 до 35 мс при любом методе, потому что обработчик на каждый запрос создавал сервер MCP SDK, валидатор JSON Schema, транспорт и четыре инструмента со схемами zod и переводил эти схемы в JSON Schema для `tools/list`. Бандл весил 942,87 КиБ.

Issue #237 перенёс эту работу на этап сборки. SDK один раз запускается в `scripts/build-mcp-catalog.mjs` и записывает результаты `initialize` и `tools/list`, а запросы обслуживает небольшой диспетчер без SDK и zod. Бандл теперь весит 39,19 КиБ. В тесте холодного старта один запрос в новом процессе стоит от 5,3 до 7,7 мс против 40,3–43,4 мс у обработчика 0.1.63 (медианы по пяти процессам на метод), измерено в одном прогоне на 8-ядерной Linux x64 песочнице.

Правило, которое из этого следует: на пути запроса Worker'а нет зависимостей, чья стоимость холодного старта не измерена. Чтобы добавить такую зависимость, сначала нужно измерение холодного старта в `test/mcp-cold-start.test.ts`.

Правило совместимости (issue #250). Релиз может добавлять инструменты, входные и выходные свойства и менять описания, инструкции и тексты ошибок. По сравнению с `tools/list` предыдущего релиза, записанным в `test/fixtures/`, ни один инструмент, ни одно входное и ни одно выходное свойство не удаляется и не меняет тип, ни один необязательный вход не становится обязательным, ни один новый вход не обязателен, а результаты каждого инструмента, объявленного в том релизе, по-прежнему проходят проверку по его выходным схемам. Это проверяет `test/mcp-compat.test.ts`. Цикл, который меняет `tools/list`, сначала записывает `tools/list` текущего релиза рядом с существующими фикстурами. Сравнение холодного старта по-прежнему идёт с замороженным обработчиком 0.1.63. Выходное свойство, добавленное после записанного релиза, проверяется как допустимое: результаты сверяются с записанными выходными схемами без учёта `additionalProperties`, а все остальные ограничения сохраняются, поэтому клиент, который закешировал более старый `tools/list` и отвергает неизвестные свойства, должен запросить список инструментов заново.

</div>

## <span class="l en">Drivers</span><span class="l ru">Движущие факторы</span>

<div class="l en">

Agents should get first-party, checkable answers without scraping; the site must stay static; the deploy credential must be able to do as little as possible; the site and the endpoint must not be able to disagree silently.

</div>

<div class="l ru" lang="ru">

Агенты должны получать собственные, проверяемые ответы без разбора страниц; сайт должен оставаться статическим; у учётных данных деплоя должно быть как можно меньше возможностей; сайт и эндпоинт не должны расходиться молча.

</div>

## <span class="l en">Revisit criteria</span><span class="l ru">Критерии пересмотра</span>

<div class="l en">

CPU time above 10 ms per invocation in the Cloudflare dashboard; sustained daily requests near 100,000; adoption of the 2026-07-28 protocol era; any tool that would write or accept input beyond a query; a need for a feature that is not on the Free plan.

</div>

<div class="l ru" lang="ru">

Процессорное время выше 10 мс на вызов в панели Cloudflare; устойчивое число запросов в сутки около 100 000; переход на эпоху протокола 2026-07-28; любой инструмент, который что-то пишет или принимает данные кроме запроса; потребность в возможности, которой нет на тарифе Free.

</div>
