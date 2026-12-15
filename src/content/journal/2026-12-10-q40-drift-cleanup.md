---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/294
proposal_slug: issue-294-q40-drift-cleanup-minio-is-gone-ignore-l
pr: https://github.com/mctlhq/portfolio/pull/299
release: 0.1.77
status: complete
visibility: public
indexing: noindex
title:
  en: "Q40: drift cleanup: the object store is gone, ignore lists catch up"
  ru: "Q40: уборка дрейфа: объектного хранилища больше нет, списки исключений догоняют"
seoTitle: "Q40: drift cleanup — Dmitrii Mashkov"
decided:
  en: "The in-cluster object store was decommissioned on 2026-10-11, so the stack item now reads CloudNativePG and Valkey, and its evidence names the CloudNativePG backup plugin instead. Eight platform components that appeared since the last cleanup are assigned to the stack items they belong to or explicitly ignored, the drift script ignores three more repositories that are a sandbox or private, and a renamed one is corrected. The weekly drift report now lists only the four repositories that are waiting for their own project cards."
  ru: "Объектное хранилище в кластере выведено из эксплуатации 2026-10-11, поэтому пункт стека теперь звучит как CloudNativePG и Valkey, а в доказательствах вместо него указан плагин резервного копирования CloudNativePG. Восемь компонентов платформы, появившихся с прошлой уборки, отнесены к своим пунктам стека или явно исключены, скрипт дрейфа исключает ещё три репозитория — песочницу и приватные, — а переименованный исправлен. Еженедельный отчёт о дрейфе теперь показывает только четыре репозитория, которые ждут своих карточек проектов."
issue_opened_at: '2026-12-10T20:23:58Z'
merged_at: '2026-12-10T22:02:30Z'
released_at: '2026-12-15T22:13:40Z'
interventions: []
---
