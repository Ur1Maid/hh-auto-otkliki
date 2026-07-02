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
