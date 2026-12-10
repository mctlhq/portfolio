---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/293
proposal_slug: issue-293-q39-r-sum-build-guards-and-pin-tests-tha
pr: https://github.com/mctlhq/portfolio/pull/295
release: 0.1.76
status: complete
visibility: public
indexing: noindex
title:
  en: "Q39: résumé build guards and pin tests that survive a Dependabot bump"
  ru: "Q39: проверки сборки резюме и тесты пинов, которые переживают обновление Dependabot"
seoTitle: "Q39: résumé build guards and pin tests — Dmitrii Mashkov"
decided:
  en: "The résumé build now fails, naming the text, when a line drawn without wrapping would run past the right margin or into the text after it, instead of printing it clipped. The employer-name leak test matches whole words only, so a word such as Magnitude no longer counts as a leak, and synthetic cases prove both directions without a build. The workflow tests no longer hard-code a pinned action SHA: they check that every pin is a full commit SHA with a version comment and that the workflows share one pin, so a Dependabot pin bump is judged in its own pull request instead of turning the test job red."
  ru: "Сборка резюме теперь падает и называет текст, если строка, которая рисуется без переноса, выходит за правое поле или налезает на следующий текст, вместо того чтобы печатать её обрезанной. Тест на утечку названий работодателей сравнивает только целые слова, поэтому слово вроде Magnitude больше не считается утечкой, а синтетические случаи доказывают оба направления без сборки. Тесты воркфлоу больше не содержат зашитый SHA закреплённого action: они проверяют, что каждый пин — полный SHA коммита с комментарием версии и что у воркфлоу один общий пин, поэтому обновление пина от Dependabot оценивается в его собственном pull request, а не делает job test красной."
issue_opened_at: '2026-12-10T20:04:50Z'
merged_at: '2026-12-10T20:49:28Z'
released_at: '2026-12-10T20:56:06Z'
interventions: []
---
