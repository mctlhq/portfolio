---
id: 11
title:
  en: "The site joins the MCTL visual family"
  ru: "Сайт входит в визуальное семейство MCTL"
seoTitle: "ADR-0011: the site joins the MCTL visual family — Dmitrii Mashkov"
status: accepted
date: '2026-12-24'
visibility: public
---

## <span class="l en">Context</span><span class="l ru">Контекст</span>

<div class="l en">

The other public MCTL sites share an ink palette, a full-width header, Space Grotesk headings and a 1160px grid. This site kept the terracotta accent and a 768px column, so it read as a different product. It is still a personal site and must stay one.

</div>

<div class="l ru" lang="ru">

Другие публичные сайты MCTL используют общую чернильную палитру, шапку на всю ширину, заголовки Space Grotesk и сетку в 1160 пикселей. У этого сайта остались терракотовый акцент и колонка в 768 пикселей, поэтому он выглядел как другой продукт. Он по-прежнему личный сайт и должен им остаться.

</div>

## <span class="l en">Decision</span><span class="l ru">Решение</span>

<div class="l en">

Palette and type follow MCTL: the ink accent and the paper and dark surfaces are declared as overrides in `src/styles/site.css` over the vendored `@mctlhq/css` 0.5.0, and headings use Space Grotesk, vendored with its licence, with Onest as the Cyrillic fallback. The site stays personal: the header carries the owner's name as the home link, with no MCTL wordmark and no Apps menu. The shared rules are copied into `site.css` rather than loading the kit's `ecosystem.css`, which ships its own font files and component rules this site does not use. The organisation-wide numbers block leaves the home page.

</div>

<div class="l ru" lang="ru">

Палитра и шрифты следуют MCTL: чернильный акцент и бумажная и тёмная поверхности объявлены переопределениями в `src/styles/site.css` поверх vendored `@mctlhq/css` 0.5.0, а заголовки набраны Space Grotesk, встроенным вместе с лицензией, с Onest в качестве запасного шрифта для кириллицы. Сайт остаётся личным: в шапке имя владельца служит ссылкой на главную, без логотипа MCTL и без меню приложений. Общие правила скопированы в `site.css`, а не подключены через `ecosystem.css` набора, который несёт свои файлы шрифтов и правила компонентов, не нужные этому сайту. Блок общих цифр организации убран с главной страницы.

</div>

## <span class="l en">Consequences</span><span class="l ru">Последствия</span>

<div class="l en">

Contrast is now measured from the overrides in `site.css`, not from the vendored terracotta tokens. A bump of the vendored kit does not change the look, and drift from the other sites is a manual comparison. One more font family is served from this origin.

</div>

<div class="l ru" lang="ru">

Контраст теперь измеряется по переопределениям в `site.css`, а не по vendored терракотовым токенам. Обновление vendored набора не меняет внешний вид, а расхождение с другими сайтами проверяется вручную. С этого же источника отдаётся ещё одно семейство шрифтов.

</div>

## <span class="l en">Drivers</span><span class="l ru">Факторы</span>

<div class="l en">

One recognisable family across the public sites; a personal site that is not a product page; no new third-party requests and no new client-side script.

</div>

<div class="l ru" lang="ru">

Одно узнаваемое семейство на публичных сайтах; личный сайт, а не страница продукта; никаких новых сторонних запросов и новых клиентских скриптов.

</div>

## <span class="l en">Revisit criteria</span><span class="l ru">Критерии пересмотра</span>

<div class="l en">

Revisit if the other MCTL sites change their palette or grid, if the kit publishes a version that can be taken without its font files, or if the owner wants the site to carry the MCTL wordmark.

</div>

<div class="l ru" lang="ru">

Пересмотреть, если другие сайты MCTL изменят палитру или сетку, если набор выпустит версию, которую можно взять без файлов шрифтов, или если владелец захочет разместить на сайте логотип MCTL.

</div>
