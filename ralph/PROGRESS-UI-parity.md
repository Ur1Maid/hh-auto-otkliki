# PROGRESS — M24 (ralph/ui-parity)

Журнал итераций ветки `ralph/ui-parity` (виды паритета Tasks/Live/History — см. `ROADMAP.md` M24).
Общий `ralph/PROGRESS.md` не трогаем (правило 🔀 SPLIT).

- 2026-07-03 — **M24.1 done.** «Управление» в `src/ui/src/views/Tasks.jsx`: независимый Старт/Стоп
  `apply/messages/resume/login` по аккаунту + поля `text/area/limit` для откликов — перенос 1:1 из
  `src/ui/app.js:86–229` (`startTask`/`stopTask`/`loginDone`, семантика `controlStopped`,
  «нужен вход» при `liveness==='logged_out'`); `alert()`→тосты, перерисовка — сигналами
  `accounts`/`tasks`/`live` (опрос 1 с). Прогнано: `ui:build` ок; `npm test` 1361/1361;
  headless-Chromium-acceptance по собранному dist со стабом `window.api` — 25/25 PASS
  (payload `live:true`+text/area/limit, disabled-состояния, «остановлено», ошибки тостом,
  login-строка, EmptyState, 0 console-ошибок; Chromium вне Electron требует
  `--allow-file-access-from-files` для module-script на `file://`). code-reviewer (Opus) APPROVE.
