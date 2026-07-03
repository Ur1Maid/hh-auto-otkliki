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

## 2026-07-04 — M34.2 задвигающийся сайдбар
Иконки M34.1 проведены в навигацию + добавлено сворачивание в иконочный рейл.
- `icons.jsx`: +`IconLogin` (дверь+стрелка внутрь) — у раздела «Вход»/onboarding не было
  nav-иконки (M34.1 отдал 5 nav-иконок на 7 маршрутов; `live`→`IconLiveDot` уже был).
- `AppShell.jsx`: `NAV_ICONS` (иконка на каждый из 7 ROUTES, fallback IconDashboard), пункт
  навигации = `<Icon>` + `.nav-item__label`; шапка сайдбара (`.sidebar-head`) = бренд + кнопка
  сворачивания (настоящий `<button>`, `IconChevron`, `aria-label`/`aria-expanded`, `title`).
  Свёрнутость — модульный сигнал `collapsed` + персист `localStorage['ui.sidebar']` (паттерн
  theme.js, try/catch); единственный потребитель — AppShell, отдельный state/-модуль не заведён
  (и `state/**` — территория M22).
- `app.css`: `.sidebar { transition: width var(--dur) var(--ease) }`; свёрнутый рейл
  `.shell--collapsed .sidebar { width:56px }` — бренд/подписи/футер `display:none`, иконки
  центрируются, шеврон `rotate(180deg)`; кнопка-ghost на токенах. На `≤720px` рейл выключен
  (сайдбар — верхняя полоса как раньше): кнопка скрыта, ширина/подписи возвращены.

Все геометрия/цвета — токены `--sp-*`/`--dur`/`--ease`/`--r-sm`/`--fg-*`/`--bg-*` (без хардкода).
Acceptance-инварианты: переживает перезапуск (localStorage) ✓; обе темы (только токены) ✓;
клавиатурно достижимо (button) ✓; `<720px` прежнее поведение ✓.

Бандл: js gzip 91.06→91.88KB (Δ≈0.82KB — иконки теперь импортируются; 29→30 модулей),
css gzip ~3.69KB. Бюджет ≤3KB gzip (из M34.1) выполнен.

Верификация: `npm run ui:build` зелёный, `npm test` 1415/1415. Frontend-only дифф (JSX+CSS,
без логики/селекторов/промптов/секретов) — Opus code-reviewer не гонялся, самопроверка
orchestrator.

## 2026-07-04 — M34.3 дедуп заголовков
Топбар (`AppShell.jsx:93` `.topbar-title` = `current.title`) уже показывает название раздела,
а каждая вьюха дублировала его собственным `<h2>`. Удалены 12 таких `<h2>` во всех 7 вьюхах
(включая варианты loading/empty/main): Dashboard «Обзор» ×2, Accounts «Аккаунты» ×3,
Onboarding «Вход» ×3, History «История» ×2, Tasks «Управление», Settings «Настройки»,
Live «Сейчас». В History flex-строка мета-инфо (`обновлено …` + кнопка «Обновить») сохранена —
убран только h2. Ни один `.cui-card__title` название раздела дословно не повторяет (проверено
grep: заголовки карточек — «Ресурсы»/«Активность»/«Алерты»/«Внешний вид» и т.п.).
Верификация: `npm run ui:build` зелёный, `npm test` 1415/1415. Дифф — только удаление разметки
(без логики/CSS/селекторов) → Opus-ревью не гонялся, самопроверка orchestrator.

## Граница честности
Electron-GUI не стартует из этой сессии (job-object, урок M22.4) — визуальный smoke обеих тем и
живого сворачивания будет на ручной проверке (`verify-ui`: ui:build + electron + визуалка).
Здесь верифицированы сборка + тесты + самопроверка диффа.

## 2026-07-04 — M34.4 аудит отступов
Инлайн px-spacing в 7 вьюхах (`views/**.jsx`) переведён на шкалу токенов `--sp-*`.
- Маппинг: 4→sp-1, 6/8→sp-2, 10/12→sp-3, 16→sp-4. Off-scale 6px/10px сняты на шкалу.
- Сетки карточек унифицированы на `gap: var(--sp-5)` (24px, воздух между карточками):
  History `statGridStyle`/`chartGridStyle`, Dashboard `dash-kpis`; секция `dash-cols` —
  gap+marginTop на `--sp-5` (разделение KPI-ряда и колонок).
- Non-spacing px НЕ тронуты: fontSize/minWidth/flex-basis/outline(Live)/translateY.
- `app.css` уже был чист — только `gap:2px` (nav) и `translateY(4px)` (keyframe view-in) =
  допустимые 1-2px смещения из acceptance.
- Про «текст прилипает к краям» (карточка РЕСУРСЫ на скринах): `.cui-card` уже имеет
  `padding: var(--sp-4)` (components.css:17) — прилипания из-за самой карточки нет; тесноту
  давали 12px-гриды, снятые переходом на sp-5.

Верификация: grep инлайн px-отступов по 7 вьюхам = 0; `git diff` 41/41 (только значения,
структура не менялась); `ui:build` exit 0 (30 модулей); `npm test` 1415/1415. Frontend-only
дифф (свап токенов, без логики) — Opus-ревью не гонялся, самопроверка orchestrator.
GUI-smoke обеих тем — на ручной verify-ui (Electron не стартует из сессии ралфа, урок M22.4).
