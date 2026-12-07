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

</div>

<div class="l ru" lang="ru">

Сайт получает `/llms.txt` и `/mcp-catalog.json` как статические файлы, а `/mcp` отвечает из Worker'а. Каждый релиз, включая еженедельный релиз со снимком, перевыкатывает Worker; повторная выкатка того же содержимого безвредна. После релиза есть короткое окно, когда Worker и сайт могут расходиться, его покрывает ограниченная по времени проверка дайджеста.

Привязка Workers Rate Limiting приблизительна и считается отдельно по каждой локации Cloudflare. Это тормоз от злоупотреблений, а не строгая глобальная квота.

Проект опирается на лимиты Workers Free: 100 000 запросов в сутки и 10 мс процессорного времени на вызов.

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
