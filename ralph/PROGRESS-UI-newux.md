# PROGRESS — ветка ralph/ui-newux (M25: новые разделы UX)

> Журнал итераций Ralph на SPLIT-ветке `ralph/ui-newux` (волна 2, параллельно M24).
> Общий `ralph/PROGRESS.md` не трогаем — сольётся без конфликтов.

- 2026-07-03 — **M25.1** «Обзор» (Dashboard.jsx): hero-KPI (сегодня из `responses.daily[day==todayUTC]`,
  всего, конверсия `funnel.conversionPct`, ответы из stage `replied`, ≈стоимость `estCostUsd` + токены),
  лента живой активности (разворот `accounts[].recentEvents`, сортировка по `at` desc, события без `at` —
  в конец, канон статусов review.js → бейджи), здоровье аккаунтов (StatusDot по `liveness`, фаза,
  KPI из `responses.byAccount`, бейдж «разлогин»). Все чтения снимков never-throw (`num()`-кламп,
  Array.isArray-гарды), только числа/статусы — PII нет. Прогнано: `npm test` 1361 зелёных,
  `ui:build` ок, headless-Chromium-харнесс по dist со стабом `window.api` (контракт preload.cjs)
  28/28 PASS: rich-KPI/лента/здоровье, пустые снимки → EmptyState, null-снимки → скелетон,
  без моста не падает, live-пуш перерисовывает, 0 console-ошибок во всех сценариях.
  Урок M22.4 подтверждён: Electron GUI из-под ралфа не стартует; в plain-Chromium module-script
  под `file://` требует `--allow-file-access-from-files` (Electron разрешает сам).
