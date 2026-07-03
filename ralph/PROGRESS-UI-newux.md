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

- 2026-07-03 — **M25.2** «Аккаунты» (Accounts.jsx): карточка на аккаунт — union config-аккаунтов
  и live-снимка (live может обогнать опрос), StatusDot(liveness)+фаза+бейдж
  «разлогин»(danger)/«в сети»(success, только при live-записи)/«нет данных»(neutral),
  KPI `responses.byAccount` (applied/total/errors), бейджи запущенных задач, быстрые действия:
  Старт (`apply`, live:true — live-by-default панели), Стоп (все задачи аккаунта, без `task`),
  Войти (`login`), «Готово (сохранить вход)» → `loginDone` только при идущем login;
  alert()→тосты (`reason` у start/stop vs `error` у loginDone). Never-throw на любых снимках.
  Прогнано: `npm test` 1361 зелёных, `ui:build` ок, headless-Chromium-харнесс по dist со стабом
  `window.api` 37/37 PASS (rich / фейл-тосты / union / пусто / null→скелетон / без моста /
  live-пуш; payload'ы start/stop/loginDone записаны стабом и сверены с контрактом, 0 console-ошибок).
  code-reviewer (Opus) APPROVE: контракты reason/error/stop-all/byAccount/live-гейты сверены по
  dashboardActions/taskRunner/taskControl/metrics; 2 нита необязательного хардненинга приняты без правок.

- 2026-07-03 — **M25.3** «Настройки» (Settings.jsx): тумблер темы (сигнал theme.js, client-only,
  дублирует топбар); «Стоп всех задач» — `stop({account})` без task по уникальным аккаунтам из
  сигнала tasks (без task taskRunner стопит все задачи аккаунта; простаивающие пропускаем — иначе
  404-шум), тосты успех/фейл-список/«нет задач», disabled без задач; автозапуск — READ-ONLY
  («управляется из трея» + «нужен новый IPC»): app.setLoginItemSettings в main-процессе
  (electron-main.js:186), канала в preload нет, IPC-контракт M22–M26 заморожен, electron-main/
  preload — чужая территория (M22/M29) → осознанное отклонение от буквы acceptance, честно
  раскрыто в UI и в тексте задачи; рабочие часы/пороги — read-only дефолты из кода (9–18 МСК,
  «завис» 120 с, алерты >3/>5/>15) с пометкой «нужен новый IPC». Прогнано: `npm test` 1361 зелёных,
  `ui:build` ок, headless-Chromium-харнесс по dist со стабом `window.api` 30/30 PASS (тема +
  localStorage + переживает reload, stop-payload'ы записаны и сверены, частичный фейл → error-тост,
  пусто → disabled, битые снимки задач фильтруются, без моста не падает, 0 console-ошибок).
  code-reviewer (Opus) APPROVE W/NITS — дефолты/контракты/территория сверены по источникам;
  нит доккомментария ReadOnlyRow внесён, 2 косметических (счётчик задач vs аккаунтов, дубль
  «(read-only)» в заголовке) приняты без правок.
