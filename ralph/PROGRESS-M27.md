# PROGRESS — M27 (ralph/apply-resilience): устойчивость apply-прогона (не падать целиком)

Ветка от свежего `ralph/auto` ПОСЛЕ слияния скорости (M20+M21 влиты — Gate 1 сделан 2026-07-02).
Задачи и правила — в `ralph/ROADMAP.md` (M27). **Владеет:** `src/review.js`, новые
`src/lib/flowFatal.js`, `src/lib/fieldIndex.js` (+ их `test/*.test.mjs`), этот файл. **Не трогать:**
`src/messages.js` (+ его lib), `pacing.js`, `selectors.js`, `deepseek.js`.

## Инвариант
- honesty-гарды и `--dry-run` submit-гард НЕ трогать; анти-бот пейсинг M13 сохранить.
- Поведение УСПЕШНОГО прогона не менять — только устойчивость к сбоям.
- Каждая задача — чистый модуль + тест, `npm test` зелёный.

## Журнал
- 2026-07-02 (M27.1): изоляция аккаунтов в autoApply — per-job `.catch` на каждом
  `processAccount(...)` (review.js:2247-2255, вариант, явно разрешённый задачей вместо
  `allSettled`): падение одного аккаунта больше не отклоняет `Promise.all`, остальные
  аккаунты дорабатывают, `runUsageCounter.formatSummary()` выполняется всегда. Ошибка
  логируется литералом `[<account>] Прогон аккаунта упал: <message>` (конвенция
  review.js:2171). Браузер упавшего аккаунта закрывается ДО `.catch` (try/finally в
  processAccount) — утечек нет. Прямой тест невозможен (review.js исполняется при
  импорте); верификация: `node --check src/review.js` ок, `npm test` 1358/0,
  code-reviewer (Opus) APPROVE без замечаний. Последовательный `--manual`-путь
  намеренно не тронут (вне скоупа M27.1).
- 2026-07-03 (M27.2): новый чистый `src/lib/flowFatal.js` — `isFlowFatal(error)` распознаёт
  «браузер/контекст/страница закрыты» (`Target closed`, `… has been closed`,
  `Navigation failed because page was closed`); never-throws на любом входе. В catch
  цикла вакансий processAccount (review.js:2187-2193) при fatal — одна запись
  `[<account>] Браузер закрыт — прерываю прогон аккаунта: <message>` и `break` вместо
  каскада N одинаковых ошибок; обычная обработка ошибки (summary/appendLog/heartbeat)
  для этой ошибки сохранена, нефатальные ошибки — поведение без изменений.
  Тест `test/flowFatal.test.mjs` (8 кейсов: фатальные варианты, восстановимые → false,
  гарды null/undefined/NaN/объект без message). `node --check` ок, `npm test` 1366/0.
- 2026-07-03 (M27.3): два последних незащищённых DOM-вызова формы —
  `field.fill(textToFill)` (review.js:1309, мёртвый per-field путь fillDeepSeekTextFields)
  и `input.fill(value)` (review.js:1643, живой fillDeepSeekFormBatch) — обёрнуты в
  `.catch(() => {})` по установленному паттерну best-effort вызовов. Отцепившийся input
  больше не роняет вакансию исключением наружу. Детект полей, маркер
  `data-deepseek-attempted` и счётчики `filled` не тронуты. Нового теста нет
  (fill — Playwright-вызов внутри review.js, чистого модуля не появилось;
  smoke `node --check` покрывает). `node --check src/review.js` ок, `npm test` 1366/0.
