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
