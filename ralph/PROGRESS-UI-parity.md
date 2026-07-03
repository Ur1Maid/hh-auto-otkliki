# PROGRESS — M24 (ralph/ui-parity)

Журнал итераций ветки `ralph/ui-parity` (виды паритета Tasks/Live/History — см. `ROADMAP.md` M24).
Общий `ralph/PROGRESS.md` не трогаем (правило 🔀 SPLIT).

- 2026-07-03 — **M24.3 done.** «История» в `src/ui/src/views/History.jsx`: порт 1:1 из
  `src/ui/app.js:9–84,394–405` — 8 StatCard-агрегатов (отклики/конверсия/ответы/кэши/стоимость/
  ошибки/алерты), карточка алертов (CRIT/WARN-бейджи, пустой случай), 6 графиков
  (byDay/byStatus/byAccount/funnel/scoring/messages) через общий `MetricChart`→`ChartCard`;
  lifecycle без утечки (create-once/update-in-place/destroy-on-unmount, паттерн M24.2);
  «графики только для видимого раздела» — SPA-роутинг (History монтируется только на своём
  маршруте); цвета — из токенов (hex→--info/--ok/--warn/--err/--accent/--muted/--text/--border);
  «Обновить» — разовый `api.metrics()`→сигнал `metrics`, ошибка → toast, старые данные
  сохраняются; `metrics==null` → EmptyState. Прогнано: `ui:build` ок; `npm test` 1361/1361;
  headless-Chromium-acceptance по dist со стабом `window.api` — 28/28 PASS (значения карточек,
  алерты, 6 инстансов / 0 destroy на refresh, уход/возврат 6 destroy/6 новых, без моста не
  падает, 0 console-ошибок). code-reviewer (Opus) APPROVE W/NITS (ниты внесены).
- 2026-07-03 — **M24.2 done.** «Сейчас» в `src/ui/src/views/Live.jsx`: порт 1:1 из
  `src/ui/app.js:230–390` — ресурсы+токены, ряд на (account,task) (StatusDot/фаза/liveness-Badge/
  ProgressBar/возраст/события/счётчики), мини-донат на вендоренном Chart.js 4.5.1 (side-effect
  UMD-импорт, CSP 'self'); lifecycle без утечки (create-once/update-in-place/destroy-on-unmount);
  цвета — токены `--ok/--muted/--info/--err` вместо хардкода; «→ Войти» → `navigate('tasks')` +
  скролл к `accCtlId` (якорь M24.1) + outline `var(--accent)`. Прогнано: `ui:build` ок;
  `npm test` 1361/1361; headless-Chromium-acceptance по dist со стабом `window.api` — 27/27 PASS
  (20 пушей → 0 новых/0 destroy Chart-инстансов, удаление ряда → 1 destroy, уход/возврат,
  EmptyState, без моста не падает, 0 console-ошибок). code-reviewer (Opus) APPROVE W/NITS
  (ниты косметические — оставлен паритет с app.js).
- 2026-07-03 — **M24.1 done.** «Управление» в `src/ui/src/views/Tasks.jsx`: независимый Старт/Стоп
  `apply/messages/resume/login` по аккаунту + поля `text/area/limit` для откликов — перенос 1:1 из
  `src/ui/app.js:86–229` (`startTask`/`stopTask`/`loginDone`, семантика `controlStopped`,
  «нужен вход» при `liveness==='logged_out'`); `alert()`→тосты, перерисовка — сигналами
  `accounts`/`tasks`/`live` (опрос 1 с). Прогнано: `ui:build` ок; `npm test` 1361/1361;
  headless-Chromium-acceptance по собранному dist со стабом `window.api` — 25/25 PASS
  (payload `live:true`+text/area/limit, disabled-состояния, «остановлено», ошибки тостом,
  login-строка, EmptyState, 0 console-ошибок; Chromium вне Electron требует
  `--allow-file-access-from-files` для module-script на `file://`). code-reviewer (Opus) APPROVE.
