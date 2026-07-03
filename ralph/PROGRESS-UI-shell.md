# PROGRESS — M34 (ui-shell): сайдбар-рейл + иконки + дедуп заголовков + отступы

Ветка `ralph/ui-shell` (SPLIT). Владеет: `AppShell.jsx`, `components/icons.jsx` (новый),
`app.css`, `views/**`, этот файл. Не трогать: `main.jsx`, electron/preload, `design/*.css`,
`primitives.jsx`, бэкенд.

## 2026-07-04 — M34.1 icons.jsx
Создан `src/ui/src/components/icons.jsx` — единый набор inline-SVG иконок:
- Общая обёртка `Svg`: viewBox 24, `fill=none`, `stroke=currentColor`, stroke-width 1.75,
  round caps/joins, `aria-hidden` (декоративные — лейбл несёт текст рядом), размер через
  проп `size` (дефолт 18).
- 10 экспортов (ровно «только НУЖНЫЕ» из ROADMAP): навигация — `IconDashboard`, `IconAccounts`,
  `IconTasks`, `IconHistory`, `IconSettings`; статусы/действия — `IconLiveDot`, `IconStart`,
  `IconStop` (заливка `currentColor`, `stroke=none`); UI — `IconChevron` (collapse),
  `IconExternal`.
- Монохром: ни одного хардкод-цвета, только `currentColor` (наследует цвет текста/токен).
  Икон-пакеты и веб-шрифты не подключались (CSP `default-src 'none'`).

Бандл: модуль пока НЕ импортируется (проводка в сайдбар/рейл — M34.2), Rollup tree-shake
выкидывает неиспользуемый ESM → сборка без изменений (29 модулей, js gzip 91.06KB — как до
правки). Бюджет ≤3KB gzip тривиально выполнен (дельта 0); фактический прирост при подключении
замерю в M34.2.

Верификация: `npm run ui:build` зелёный, `npm test` 1415/1415. Тривиальный дифф (статическая
SVG-разметка, без логики/селекторов/промптов) — Opus code-reviewer не гонялся.

## Граница честности
Electron-GUI не стартует из этой сессии (job-object) — визуальный smoke иконок будет при
проводке в M34.2 (acceptance UI = ui:build + electron + визуалка, см. `verify-ui`).
