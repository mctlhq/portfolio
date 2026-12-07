---
service: portfolio
issue: https://github.com/mctlhq/portfolio/issues/237
proposal_slug: issue-237-q27-the-mcp-worker-fits-the-10-ms-cpu-bu
pr: https://github.com/mctlhq/portfolio/pull/243
release: 0.1.64
status: complete
visibility: public
indexing: noindex
title:
  en: "Q27: The MCP Worker fits the 10 ms CPU budget"
  ru: "Q27: MCP Worker укладывается в 10 мс процессорного времени"
decided:
  en: "The public MCP endpoint stops building the MCP SDK server and its zod schemas on every request. The SDK now runs once at build time to record the initialize and tools/list results, and a small dispatcher answers requests with the same tools, results, guards and status codes. A cold request costs a fraction of what it did and the Worker bundle shrinks below 150 KiB, so the endpoint stays inside the Workers Free limit of 10 ms of CPU per invocation. A request without a client address is now refused before the rate limiter. The numbers and the rule that no dependency enters the request path unmeasured are recorded in ADR-0007."
  ru: "Публичный MCP-эндпоинт больше не создаёт сервер MCP SDK и его схемы zod на каждый запрос. SDK теперь один раз запускается при сборке и записывает результаты initialize и tools/list, а запросы обслуживает небольшой диспетчер с теми же инструментами, результатами, проверками и кодами ответа. Холодный запрос стоит в разы меньше, чем раньше, а бандл Worker'а меньше 150 КиБ, поэтому эндпоинт укладывается в лимит Workers Free — 10 мс процессорного времени на вызов. Запрос без адреса клиента теперь отклоняется до ограничителя частоты. Цифры и правило, что ни одна зависимость не попадает на путь запроса без измерения, записаны в ADR-0007."
issue_opened_at: '2026-12-07T07:48:57Z'
merged_at: '2026-12-07T14:09:15Z'
released_at: '2026-12-07T14:30:25Z'
interventions: []
---
