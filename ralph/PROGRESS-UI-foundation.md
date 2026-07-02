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
- (пока пусто — Ralph заполняет по мере выполнения M22.1…M22.6)
