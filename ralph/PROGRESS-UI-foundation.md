# PROGRESS — M22 (ralph/ui-foundation): build-тулинг + каркас приложения «Cloud UI»

Ветка волны 1 (параллельно `ralph/ui-design`). Задачи и правила — в `ralph/ROADMAP.md` (M22) и
`ralph/BRANCHES.md`. Дизайн-план: `C:\Users\nikita\.claude\plans\cloud-design-precious-puppy.md`.

Правит ТОЛЬКО файлы каркаса/тулинга (см. «Владеет» в BRANCHES.md); `src/ui/src/design/*.css` —
территория M23, НЕ трогать. Приложение самодостаточно: собирается и запускается со своим
`skeleton.css`, без импорта design-CSS (интеграция — в M26 на `ralph/auto`).

## Инварианты
- Новые пакеты — только `devDependencies`; рантайм-`dependencies` остаётся один Playwright.
- IPC/`preload.cjs` по смыслу не меняются; CSP в проде строгий (`script-src 'self'`, офлайн `loadFile`);
  `contextIsolation/sandbox` сохранены; приватность метрик не ослабляется.
- `npm test` (~860) зелёный на каждой задаче.

## Журнал
- 2026-07-02 (M22.1) Build-тулинг заведён: `vite ^8.1.3`, `preact ^10.29.3`, `@preact/signals ^2.9.2`
  строго в `devDependencies` (runtime deps не изменились — только Playwright; lock целиком
  registry.npmjs.org). `vite.config.js`: `root: 'src/ui'`, `base: './'` (file://-совместимо для
  offline `loadFile`), `outDir: 'dist'` → `src/ui/dist/` (+ в `.gitignore`), `target: 'chrome140'`
  (консервативный floor для Chromium Electron 43), JSX через esbuild `automatic` +
  `jsxImportSource: 'preact'` (без preset-плагина — ровно 3 одобренных пакета), dev-server
  только `127.0.0.1`. Скрипты `ui:dev`/`ui:build` в package.json. Прогнано: `npm.cmd install` ок
  (0 vulnerabilities), `npm test` 1321/1321 зелёных, `node --check vite.config.js` ок, конфиг
  импортируется. code-reviewer (Opus) APPROVE WITH NITS — единственный нит информационный:
  Vite 8 требует Node ^20.19||>=22.12 для шага сборки; `engines` оставлен `>=20` намеренно
  (рантайм-CLI честно работает на >=20, машина на v24).
- 2026-07-02 (M22.2) Каркас приложения: `src/ui/index.html` переписан в тонкий host (`<div id="app">`
  + `<script type="module" src="./src/main.jsx">`), CSP-мета сохранена byte-в-byte (строгий
  `default-src 'none'; script-src 'self'`); новый `src/ui/src/main.jsx` (Preact `render` пустого
  экрана в `#app`, импорт skeleton.css) + `src/ui/src/skeleton.css` (минимум, палитра старой панели;
  НЕ design-CSS — тот придёт из M23 в M26). `src/ui/app.js`/`vendor/` не тронуты (эталон паритета
  M24, удаление в M26.3), ссылки на них из host убраны. Прогнано: `npm run ui:build` ок —
  `src/ui/dist/` создаётся, ассеты относительные `./assets/*` (file://-совместимо), CSP в
  dist/index.html сохранён Vite верно; `npm test` 1321/1321 зелёных. code-reviewer (Opus) APPROVE
  WITH NITS — нity форвардные для M22.3: Vite ставит `crossorigin` на module/link — при репоинте
  Electron на dist проверить, что скрипт реально исполняется под `file://` + этим CSP (сборка ≠
  загрузка). Electron до M22.3 транзиентно показывает host-заглушку (задумано роадмапом:
  electron-main.js:69 всё ещё loadFile('src/ui/index.html')).
- 2026-07-02 (M22.3) Electron репоинтнут на собранный UI: прод — `loadFile(src/ui/dist/index.html)`
  офлайн с existsSync-гардом (понятная ошибка «соберите ui:build»); dev — `HH_UI_DEV=1` →
  `loadURL('http://127.0.0.1:5173/')` (Vite dev-server, поднимается отдельно `ui:dev`; при
  недоступности — понятная подсказка вместо сырого ERR_CONNECTION_REFUSED). `will-navigate`:
  в проде блокирует всё (byte-эквивалент старого block-all), в dev разрешает только префикс
  loopback-URL c trailing-slash (userinfo/`5173.evil`-байпасы закрыты). `contextIsolation:true /
  sandbox:true / nodeIntegration:false` не тронуты. Найдено и закрыто в ходе acceptance: строгий
  CSP (`default-src 'none'` без connect-src) блокировал HMR-websocket Vite → dev-only inline-плагин
  `hh-dev-csp-connect` (apply:'serve') добавляет `connect-src ws://127.0.0.1:5173
  http://127.0.0.1:5173` ТОЛЬКО в dev-выдачу; прод `dist/index.html` byte-идентичен (rebuild+diff).
  Прогнано: `node --check` оба файла ок; `npm test` 1321/1321; живой CDP-acceptance обоих режимов
  (Electron + remote-debugging, пассивный attach — Page.reload в момент старта абортирует loadFile,
  урок): прод — страница file://…/dist/index.html, Preact-`h1` отрендерен (module-script с
  `crossorigin` исполняется под file:// — форвард-нит M22.2 ЗАКРЫТ), `window.api` мост жив,
  0 console-ошибок, ресурсы только file://; dev — всё только 127.0.0.1:5173, 0 console-ошибок.
  code-reviewer (Opus) APPROVE WITH NITS (нит dev-подсказки внесён; «dev-нав шире комментария» —
  принято без действия), security-reviewer (Opus) PASS — 0 crit/high/med, 2 LOW dev-only
  accepted-risk (preload-мост на http-loopback в dev; HH_UI_DEV — env-переключатель, fail-closed
  без dev-server; опция `!app.isPackaged` — на будущее, не требуется).
- 2026-07-02 (M22.4) Слой данных рендерера: `src/ui/src/api.js` — тонкая no-throw обёртка над
  `window.api.*` (контракт preload.cjs 1:1; без моста read-вызовы → null, `onLiveUpdate` → no-op
  отписка — страница жива и в обычном браузере); `state/data.js` — сигналы
  `metrics/live/accounts/tasks` + `startDataLayer()` (идемпотентно): подписка `onLiveUpdate`→сигнал
  `live` + начальный `live()`, метрики раз в 5 с (агрегация истории — дорогая/медленная),
  accounts+tasks раз в 1 с (кадентность loadControl, M13.1), каждый вызов `.catch(()=>null)` —
  сбой не роняет окно, сигнал держит прежнее значение; `state/theme.js` — сигнал dark/light,
  `[data-theme]` на `<html>` (под токены M23), localStorage под try/catch; `state/toasts.js` —
  очередь тостов с авто-ttl (ToastHost — M22.5). `main.jsx`: initTheme+startDataLayer, строка
  статуса из сигналов, `globalThis.__hhState` — отладочный доступ из DevTools (acceptance;
  renderer-local, только числа/статусы). ОСОБЕННОСТЬ СЕССИИ: Electron GUI из-под ралфа НЕ
  стартует (Chromium замерзает сразу после allocator-init — job-object харнесса режет GUI-spawn;
  `--no-sandbox` не помогает, `cmd start` → Access denied; `electron --version` работает) →
  live-acceptance прогнан Playwright-Chromium headless по СОБРАННОМУ `dist/index.html` (file://,
  `--allow-file-access-from-files` — выравнивание с Electron, который module-script под file://
  разрешает, проверено M22.3) со стабом `window.api` точного контракта: 15/15 PASS — сигналы
  наполняются, live-пуш перерисовывает UI, тема применяется, без моста/без задач 0 ошибок консоли;
  реальный Electron+мост живьём верифицирован в M22.3 (CDP). Прогнано: `node --check` на 4 новых
  .js ок, `npm run ui:build` ок, `npm test` 1321/1321. code-reviewer (Opus) APPROVE WITH NITS —
  все ниты косметические (муддл-комментарий поправлен; интервалы без teardown = идиома app.js:404;
  начальный live() — belt-and-suspenders поверх force-push tick(true); __hhState в проде принят
  by design). security-reviewer не требовался (renderer-only, секреты/сессии/PII/сеть не тронуты).
- 2026-07-03 (M22.5) Каркас навигации собран (итерация подхватила недописанные прошлой сессией
  router.js/AppShell.jsx/ToastHost.jsx и довела до конца): `router.js` — мини хеш-роутер на сигнале
  (`ROUTES` = 7 разделов как единый источник для сайдбара и VIEWS-маппинга; пустой/мусорный хеш →
  dashboard, прямой ввод не ломает окно; initRouter идемпотентен как initTheme/startDataLayer);
  `components/AppShell.jsx` — сайдбар (`<a href="#/…">`, активный пункт подсвечен, футер со
  статусом IPC-моста) + топбар (заголовок текущего раздела, тумблер темы ☾/☀);
  `components/ToastHost.jsx` — рендер очереди state/toasts.js (замена alert(), наполнят M24/M25);
  7 заглушек `views/{Dashboard,Accounts,Tasks,Live,History,Settings,Onboarding}.jsx` (каждая
  называет свой наполняющий milestone — файловые границы волны 2 готовы); `main.jsx` — VIEWS-маппинг
  route→вид внутри `<AppShell>` + ToastHost, `route` добавлен в __hhState; `skeleton.css` —
  CSS-переменные dark (дефолт, палитра старой панели) / light через `[data-theme]` + разметка
  каркаса/тостов (временно, заменит design-CSS в M26). Acceptance — headless-Chromium по собранному
  dist со стабом window.api (Electron GUI из-под ралфа не стартует, урок M22.4; живой мост проверен
  в M22.3): 21/21 PASS — 7 пунктов навигации, клик меняет хеш+вид+топбар, мусорный хеш → дефолт,
  все 7 разделов рендерятся, тема dark→light переключается+пишется в localStorage+переживает
  reload+light-палитра реально применяется к body, тост рендерится и закрывается крестиком,
  live-пуш перерисовывает, 0 console-ошибок с мостом и без. Прогнано: `node --check router.js` ок,
  `npm run ui:build` ок (24 модуля), `npm test` 1321/1321. code-reviewer (Opus) APPROVE WITH
  NITS — нит «полу-гард typeof location» внесён (гард снят, модуль living-in-renderer); unused
  `navigate`/kind-кламп в pushToast/дубль-фоллбек route — приняты как форвард-ниты на M24/M25.
  security-reviewer не требовался (renderer-only, секреты/сессии/PII/сеть не тронуты).
- 2026-07-03 (M22.6) Примитивы Cloud UI: новый `components/primitives.jsx` — 17 stateless
  Preact-компонентов (Card, StatCard, Button, Badge, StatusDot, ProgressBar, Table, Toast, Modal,
  Tabs, Toggle, TextField, NumberField, Select, EmptyState, Skeleton, ChartCard) на классах-каноне
  M23.3 (`.cui-*`; расширения вне канона: `.cui-stat`, `.cui-chart` — зафиксировать при слиянии
  с M23 в M26). Цвета в JSX не хардкодятся — только классы; инлайн-стили — геометрия (width%
  прогресса, height графика). Защита от мусорных данных: StatusDot клампит неизвестный state в
  'idle' (state приходит из live-данных), ProgressBar — 0..100 (NaN/max≤0 safe), Skeleton — 1..10
  строк, Table с пустыми rows — «Нет данных». ChartCard — обёртка Card+canvas БЕЗ импорта Chart.js
  (ref-колбэк onCanvas; проводка графиков — M24.3; devDeps остаются ровно 3: vite/preact/signals).
  ToastHost переведён на примитив Toast (контейнер `.cui-toast-host`); 7 заглушек видов получили
  компактные демо-блоки «Примитивы Cloud UI (M22.6)» — все 17 примитивов рендерятся, данные
  статические/локальный useState, БЕЗ вызовов window.api (наполнение — M24/M25). skeleton.css:
  +`--warn`/`--info` в обе темы, минимальные `.cui-*`-стили на существующих переменных (soft-фоны
  badge через color-mix — target chrome140), старый блок `.toast*` удалён (мигрирован в
  `.cui-toast*`). Прогнано: `npm run ui:build` ок (25 модулей), `npm test` 1321/1321, headless-
  Chromium acceptance по собранному dist со стабом window.api (урок M22.4) — 28/28 PASS: примитивы
  во всех 7 разделах, интерактив (модалка открывается/закрывается, тост пушится и закрывается
  крестиком, табы переключаются, тумблер и поля ввода работают), ProgressBar 42%+aria-valuenow,
  0 console-ошибок. code-reviewer (Opus) APPROVE WITH NITS: пустые CSS-правила (.cui-card-body/
  .cui-toast-message) убраны; кламп kind/variant у Toast/Badge/Button — принят как форвард-нит
  на проводку M24/M25 (variant задаёт программист, все вызовы валидны; у StatusDot кламп есть,
  т.к. его вход — живые данные). security-reviewer не требовался (renderer-only, секреты/сессии/
  PII/сеть не тронуты).
