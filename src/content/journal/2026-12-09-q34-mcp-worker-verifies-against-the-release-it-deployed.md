---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/272
proposal_slug: issue-272-q34-mcp-worker-verifies-against-a-stale
pr: https://github.com/mctlhq/portfolio/pull/274
release: 0.1.71
status: complete
visibility: public
indexing: noindex
title:
  en: "Q34: The MCP Worker release check reads the Worker again on every attempt"
  ru: "Q34: Проверка выпуска MCP Worker'а заново читает Worker на каждой попытке"
seoTitle: "Q34: The MCP Worker release check reads the Worker again — Dmitrii Mashkov"
decided:
  en: "The mcp-worker workflow now fails a release only when the Worker and the site really disagree. Its last step used to read the Worker's content digest once and then wait for the site to match it; on release 0.1.69 that one read came from an edge still serving the previous version, and a healthy release was reported as failed after 30 minutes. The step now reads the Worker and the site again on every attempt, compares the digests only when the Worker reports the release being deployed, and stops at 30 minutes with a message that names the tag, the Worker's release, both digests and the time waited. The upload of the Worker version is retried up to three times, because the Cloudflare API once answered that the Worker did not exist and the unchanged re-run worked; the version deployed is always the one uploaded in the same run. Checked by structural tests of the workflow. Not checked: a real release run, which the next release provides."
  ru: "Workflow mcp-worker теперь отмечает выпуск как неудачный только тогда, когда Worker и сайт действительно расходятся. Его последний шаг раньше читал дайджест содержимого Worker'а один раз и затем ждал, пока с ним совпадёт сайт; на выпуске 0.1.69 это единственное чтение пришлось на узел, который ещё отдавал предыдущую версию, и исправный выпуск через 30 минут был отмечен как неудачный. Теперь шаг на каждой попытке заново читает и Worker, и сайт, сравнивает дайджесты только тогда, когда Worker сообщает о развёртываемом выпуске, и останавливается через 30 минут с сообщением, в котором названы тег, выпуск Worker'а, оба дайджеста и время ожидания. Загрузка версии Worker'а повторяется до трёх раз, потому что API Cloudflare однажды ответил, что Worker не существует, а неизменённый повторный запуск прошёл; развёртывается всегда та версия, которая загружена в том же запуске. Проверено структурными тестами workflow. Не проверено: настоящий запуск выпуска, его даст следующий выпуск."
issue_opened_at: '2026-12-09T09:10:32Z'
merged_at: '2026-12-09T09:54:39Z'
released_at: '2026-12-09T09:58:33Z'
interventions: []
---
