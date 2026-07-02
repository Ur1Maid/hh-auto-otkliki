# PROGRESS — M29 (panel-lifecycle)

Ветка: `ralph/panel-lifecycle` (от `ralph/auto` @ 60101e8, после слияния волны 1 UI — M22/M23).
Выполнено **вручную** (оператор + Claude в интерактивной сессии), не циклом Ralph, 2026-07-03.

## Статус: M29 полностью `[x]` — готово к merge в `ralph/auto`

## M29.1 — стоп задач при выходе приложения
- Боль: `before-quit` чистил только `livePushTimer`; `stopAllTasks()` был определён, но не вызывался →
  выход из панели оставлял осиротевшие node-процессы (review/messages/daemon), live-отклики шли дальше.
- Решение (`src/electron-main.js`): первый `before-quit` с живыми задачами (`runner.list().length > 0`)
  делает `event.preventDefault()`, ставит `isQuitting = true` (иначе повторный quit спрятал бы окно в
  трей), best-effort ждёт `stopAllTasks()` и повторяет `app.quit()`. Флаг `tasksStoppedOnQuit`
  пропускает повторный проход насквозь. Без запущенных задач поведение прежнее — мгновенный выход.
- Аудит: `[electron] выход: останавливаю запущенные задачи` + существующие строки stopAllTasks
  (только task/account/status, без ключа/PII).
- Верификация: `node --check` ок; живой Electron-прогон сознательно не гонялся (спавн реальных задач
  на реальных аккаунтах); `stopAllTasks`/`runner.stop` (SIGTERM) покрыты существующими тестами.

## M29.2 — гонка check→spawn в taskRunner
- Боль: `canStart` → `spawn` → `running.set` — слот занимался ПОСЛЕ спавна; двойной `dash:start`
  той же пары мог создать дубль процесса.
- Решение (`src/lib/taskRunner.js`): атомарная (синхронная) проверка-и-вставка — слот
  `(account\0task)` резервируется в `running` ДО `spawnFn` (`running.has(key) || !canStart(...)` → 409);
  `pid`/`child` дозаполняются в ту же entry после спавна; при бросившем spawn слот освобождается
  (`running.delete(key)` → 500, повторная попытка возможна). Cleanup по identity entry не изменился.
- Тесты (`test/taskRunner.test.mjs`, +2):
  - гоночный `start` той же пары «изнутри» spawn → 409, spawn ровно один, в реестре одна запись;
  - после сбоя spawn слот свободен — повторный старт той же пары успешен.

## Проверки
- `npm test`: **1360/1360 зелёных, 0 fail**.
- `node --check src/electron-main.js`, `node --check src/lib/taskRunner.js` — ок.
- Инварианты: `contextIsolation`/`sandbox`/CSP не тронуты; аудит-лог без ключа/PII;
  территория соблюдена (только `src/electron-main.js`, `src/lib/taskRunner.js`, `test/`, этот файл).
