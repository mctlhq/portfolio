---
id: 10
title:
  en: "pdfkit writes the résumé PDF at build time"
  ru: "PDF-резюме пишет pdfkit при сборке"
seoTitle: "ADR-0010: pdfkit writes the résumé PDF — Dmitrii Mashkov"
status: accepted
date: '2026-12-09'
visibility: public
---

## <span class="l en">Context</span><span class="l ru">Контекст</span>

<div class="l en">

The site gains a one-page résumé, `/dmitrii-mashkov-resume.pdf`, written by the build from data in the repository so it cannot drift from the pages. The file is read by applicant tracking systems, so its text must extract correctly in software this repository does not own. The build runs on the pinned Node.js Alpine image with no system fonts and no browser, and the lockfile must install on every platform, which rules out packages that ship native bindings as optional dependencies.

</div>

<div class="l ru" lang="ru">

На сайте появляется резюме на одну страницу, `/dmitrii-mashkov-resume.pdf`. Его пишет сборка из данных в репозитории, поэтому оно не может разойтись со страницами. Файл читают системы отбора кандидатов, и текст из него должен правильно извлекаться программами, которые этот репозиторий не контролирует. Сборка идёт на закреплённом образе Node.js на Alpine без системных шрифтов и без браузера, а lock-файл должен устанавливаться на любой платформе. Это исключает пакеты, которые поставляют нативные модули как необязательные зависимости.

</div>

## <span class="l en">Decision</span><span class="l ru">Решение</span>

<div class="l en">

The PDF is written by `pdfkit`, pinned to an exact version in `devDependencies`. Text is set only in subsets of the Onest TTFs the build already vendors, embedded with a ToUnicode map, and the default standard font is never loaded. A hand-written PDF writer was rejected: text extraction in third-party systems must not depend on code this repository owns. A headless browser was rejected because it needs a browser binary and system fonts on the builder image. A test asserts that no package in the dependency closure of `pdfkit` declares optional dependencies or an operating system or CPU restriction, and the post-build tests read the file back with an extractor that does not use `pdfkit`.

</div>

<div class="l ru" lang="ru">

PDF пишет `pdfkit`, закреплённый на точной версии в `devDependencies`. Текст набирается только подмножествами TTF-файлов Onest, которые сборка уже встраивает, вместе с картой ToUnicode, а стандартный шрифт по умолчанию не загружается. Самописный генератор PDF отклонён: извлечение текста в чужих системах не должно зависеть от кода этого репозитория. Браузер без интерфейса отклонён, потому что ему нужны исполняемый файл браузера и системные шрифты в образе сборки. Тест проверяет, что ни один пакет в замыкании зависимостей `pdfkit` не объявляет необязательных зависимостей и ограничений по операционной системе или процессору. Тесты после сборки читают файл обратно извлекателем, который не использует `pdfkit`.

</div>

## <span class="l en">Consequences</span><span class="l ru">Последствия</span>

<div class="l en">

The build gains one dev dependency tree of plain JavaScript and one generated file under 200 KiB. Nothing new is shipped to the browser, and the site's pages, content security policy and headers are unchanged. If the content outgrows one A4 page the build fails rather than producing a second page, so a copy change that does not fit has to be decided by a person.

</div>

<div class="l ru" lang="ru">

Сборка получает одно дерево зависимостей для разработки на чистом JavaScript и один сгенерированный файл меньше 200 КиБ. В браузер не отправляется ничего нового, страницы сайта, политика безопасности содержимого и заголовки не меняются. Если содержимое перестаёт помещаться на одну страницу A4, сборка падает, а не создаёт вторую страницу, поэтому изменение текста, которое не помещается, решает человек.

</div>

## <span class="l en">Drivers</span><span class="l ru">Движущие факторы</span>

<div class="l en">

Reliable text extraction by third-party parsers; a build that runs offline on the pinned image; a lockfile that installs on every platform; one source of truth for the copy.

</div>

<div class="l ru" lang="ru">

Надёжное извлечение текста сторонними парсерами; сборка, которая работает без сети на закреплённом образе; lock-файл, который устанавливается на любой платформе; один источник правды для текста.

</div>

## <span class="l en">Revisit criteria</span><span class="l ru">Критерии пересмотра</span>

<div class="l en">

Revisit if a `pdfkit` release adds a native or platform-gated dependency, if it stops embedding a ToUnicode map for TrueType subsets, or if the résumé needs a layout that `pdfkit` cannot produce on one page.

</div>

<div class="l ru" lang="ru">

Пересмотреть, если в новой версии `pdfkit` появится нативная или платформенно-зависимая зависимость, если она перестанет встраивать карту ToUnicode для подмножеств TrueType или если резюме понадобится вёрстка, которую `pdfkit` не может уложить на одну страницу.

</div>
