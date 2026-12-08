---
id: 9
title:
  en: "The MCP App on the site"
  ru: "MCP App на сайте"
seoTitle: "ADR-0009: The MCP App on the site — Dmitrii Mashkov"
status: accepted
date: '2026-12-08'
visibility: public
---

## <span class="l en">Context</span><span class="l ru">Контекст</span>

<div class="l en">

The public MCP endpoint (ADR-0007) and its MCP App view, `ui://portfolio/app` (ADR-0008), cannot be seen by a person browsing the site: the endpoint is mentioned only in `llms.txt`, and the view appears only inside a host that supports MCP Apps. Issue #254 asks for one page, `/mcp-app/`, that runs the view in the browser and tells a visitor how to connect an assistant. The site serves a strict content security policy with no inline script or style except one hashed head script, no frames and `X-Frame-Options: DENY`.

</div>

<div class="l ru" lang="ru">

Публичный MCP-эндпоинт (ADR-0007) и его вид MCP App, `ui://portfolio/app` (ADR-0008), нельзя увидеть, просто листая сайт: эндпоинт упомянут только в `llms.txt`, а вид показывается лишь в хосте с поддержкой MCP Apps. Issue #254 просит одну страницу, `/mcp-app/`, которая запускает вид в браузере и подсказывает посетителю, как подключить ассистента. Сайт отдаёт строгую политику безопасности содержимого: без встроенных скриптов и стилей, кроме одного скрипта в head с хешем, без фреймов и с `X-Frame-Options: DENY`.

</div>

## <span class="l en">Decision</span><span class="l ru">Решение</span>

<div class="l en">

**Hosting.** The frame document is built into the site from the same build output as the resource: `/mcp-app/view.html` is the text of `resources/read` for `ui://portfolio/app` that `scripts/build-mcp-catalog.mjs` records for the same commit, byte for byte. The rejected alternative reads the resource from the endpoint at run time and shows it in a `srcdoc` or `blob:` frame. Such a frame inherits the page's policy, so running the view's inline script and style would need `unsafe-inline` or per-release hashes on the site-wide policy, and it would spend a rate-limited request on every page view. Its only gain is that the page would show what the Worker serves right now, even while the site and the Worker are briefly on different releases; that gap is no longer than the rollout window the post-deploy digest check already bounds.

**Frame boundary.** The frame is `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer" allow="">`, with no `allow-same-origin`, so it has an opaque origin and no access to cookies, storage or the parent. Its document is served with its own header file, `security-headers-mcp-frame.conf`, for the exact path `/mcp-app/view.html` only: `default-src 'none'`, hashes of the view's own inline script and style computed from `dist/` at image build, `connect-src 'none'`, `frame-ancestors 'self'`, a `sandbox` directive, `X-Frame-Options: SAMEORIGIN` and `X-Robots-Tag: noindex`. Every other path keeps the site-wide headers unchanged, and the page `/mcp-app/` itself too. The host bridge, `/mcp-app/host.js`, ignores a message unless it comes from the frame's window, has the origin `"null"` and is a JSON-RPC 2.0 object; forwards `tools/call` only for the read-only tools bound to the view; answers any method other than `ui/initialize`, `tools/call`, `ui/open-link` and `ping` with `-32601`; sends calls to `/mcp` with `credentials: 'omit'` and no credentials header; hands the frame nothing but JSON-RPC results and the host context; and opens only `https` links, with `noopener,noreferrer`. The Worker is not changed, so the page's calls count against the same per-address rate limit as any client's; an HTTP 429 shows a message, and any other failure leaves the plain link to the work page.

**Exception to ADR-0002.** `/mcp-app/host.js` is the one `.js` file allowed under `dist/`: hand-written, with no framework, no bundle, no imports, at most 8 KiB, on one exact path, enforced by `scripts/check-dist.mjs`. The frame document is exempt from the one-inline-script rule of `scripts/csp-hash.mjs` through one shared constant.

**Rollback.** Remove the page, its footer link, `host.js`, the frame route, the `nginx.conf` location and the frame header file with its Dockerfile step. The Worker, `/mcp` and ADR-0007 and ADR-0008 are unaffected.

</div>

<div class="l ru" lang="ru">

**Размещение.** Документ фрейма встраивается в сайт из того же результата сборки, что и ресурс: `/mcp-app/view.html` — это текст `resources/read` для `ui://portfolio/app`, который `scripts/build-mcp-catalog.mjs` записывает для того же коммита, байт в байт. Отвергнутая альтернатива читает ресурс из эндпоинта во время работы и показывает его во фрейме `srcdoc` или `blob:`. Такой фрейм наследует политику страницы, поэтому для запуска встроенного скрипта и стиля вида потребовались бы `unsafe-inline` или хеши на каждый релиз в общей политике сайта, а каждый просмотр страницы тратил бы запрос из лимита. Единственный выигрыш — страница показывала бы то, что Worker отдаёт прямо сейчас, даже пока сайт и Worker ненадолго на разных релизах; этот разрыв не длиннее окна выкатки, которое уже ограничивает проверка дайджеста после выкладки.

**Граница фрейма.** Фрейм — это `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer" allow="">` без `allow-same-origin`, поэтому у него непрозрачный origin и нет доступа к cookie, хранилищу и родителю. Его документ отдаётся со своим файлом заголовков, `security-headers-mcp-frame.conf`, только для точного пути `/mcp-app/view.html`: `default-src 'none'`, хеши встроенного скрипта и стиля самого вида, вычисленные из `dist/` при сборке образа, `connect-src 'none'`, `frame-ancestors 'self'`, директива `sandbox`, `X-Frame-Options: SAMEORIGIN` и `X-Robots-Tag: noindex`. Все остальные пути сохраняют общие заголовки сайта без изменений, как и сама страница `/mcp-app/`. Мост хоста, `/mcp-app/host.js`, игнорирует сообщение, если оно не из окна фрейма, его origin не `"null"` или оно не объект JSON-RPC 2.0; пропускает `tools/call` только для инструментов, доступных для чтения и привязанных к виду; на любой метод, кроме `ui/initialize`, `tools/call`, `ui/open-link` и `ping`, отвечает `-32601`; отправляет вызовы в `/mcp` с `credentials: 'omit'` и без заголовков с учётными данными; передаёт фрейму только результаты JSON-RPC и контекст хоста; открывает только ссылки `https`, с `noopener,noreferrer`. Worker не менялся, поэтому вызовы страницы тратят тот же лимит на адрес, что и вызовы любого клиента; HTTP 429 показывает сообщение, а любой другой сбой оставляет обычную ссылку на страницу работ.

**Исключение из ADR-0002.** `/mcp-app/host.js` — единственный файл `.js`, разрешённый в `dist/`: написан вручную, без фреймворка, без сборщика, без импортов, не больше 8 КиБ, по одному точному пути; это проверяет `scripts/check-dist.mjs`. Документ фрейма исключён из правила одного встроенного скрипта в `scripts/csp-hash.mjs` через одну общую константу.

**Откат.** Удалить страницу, ссылку в подвале, `host.js`, маршрут фрейма, блок `location` в `nginx.conf` и файл заголовков фрейма вместе с его шагом в Dockerfile. Worker, `/mcp` и ADR-0007 с ADR-0008 не затрагиваются.

</div>

## <span class="l en">Consequences</span><span class="l ru">Последствия</span>

<div class="l en">

Rollout of the site and the Worker is not atomic, so for a short time the page can show a view one release older or newer than the endpoint answers; the digest check bounds it. On the mirror host `labs-portfolio.mctl.ai` the Worker route does not exist, so the view falls back to the plain link to the work page. The view stays at most 40 KiB, now also in `dist/`. No assistant host is named, claimed as supported or given steps on the page; per-host steps wait for a hand check of a real host. The tool descriptions on the page exist only in English, as in `tools/list`, and are marked with `lang="en"` inside the Russian half. The open frame does not follow the site's language toggle live; the frame's own buttons switch its language, and the frame's `title` follows the toggle.

</div>

<div class="l ru" lang="ru">

Выкатка сайта и Worker'а не атомарна, поэтому ненадолго страница может показать вид на один релиз старше или новее ответов эндпоинта; это ограничивает проверка дайджеста. На зеркале `labs-portfolio.mctl.ai` маршрута Worker'а нет, поэтому вид переходит на обычную ссылку на страницу работ. Вид по-прежнему не больше 40 КиБ, теперь и в `dist/`. Ни один хост ассистента на странице не назван, не объявлен поддерживаемым и не снабжён шагами; шаги для хостов ждут ручной проверки настоящего хоста. Описания инструментов на странице есть только на английском, как в `tools/list`, и помечены `lang="en"` внутри русской половины. Открытый фрейм не следует за переключателем языка сайта в реальном времени; языком фрейма управляют его собственные кнопки, а `title` фрейма следует за переключателем.

</div>

## <span class="l en">Drivers</span><span class="l ru">Движущие факторы</span>

<div class="l en">

A visitor should be able to try the MCP App and learn how to connect an assistant without an account, a key or a model; the site-wide content security policy must not weaken; the tool list and the view on the page must not drift from what the endpoint serves; the endpoint's rate limit must apply to the page like to any client.

</div>

<div class="l ru" lang="ru">

Посетитель должен мочь попробовать MCP App и узнать, как подключить ассистента, без учётной записи, ключа и модели; общая политика безопасности содержимого сайта не должна ослабнуть; список инструментов и вид на странице не должны расходиться с тем, что отдаёт эндпоинт; лимит запросов эндпоинта должен действовать на страницу как на любого клиента.

</div>

## <span class="l en">Revisit criteria</span><span class="l ru">Критерии пересмотра</span>

<div class="l en">

A new revision of the MCP Apps specification; a request for the open frame to follow the site's language live; a real assistant host checked by hand, which would allow per-host steps; the host script nearing its 8 KiB cap; a need for a tool that writes, which this design excludes.

</div>

<div class="l ru" lang="ru">

Новая редакция спецификации MCP Apps; просьба, чтобы открытый фрейм следовал за языком сайта в реальном времени; настоящий хост ассистента, проверенный вручную, что позволит добавить шаги для хостов; приближение скрипта хоста к пределу 8 КиБ; потребность в инструменте, который пишет, чего этот дизайн не допускает.

</div>
