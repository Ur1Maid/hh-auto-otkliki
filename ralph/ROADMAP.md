# ROADMAP — источник истины для Ralph

> Это рабочий backlog автономного цикла Ralph. Цикл на КАЖДОЙ итерации читает этот файл,
> берёт **одну** верхнюю невыполненную задачу `[ ]` из активного майлстоуна, делает её,
> верифицирует, коммитит и отмечает `[x]`. Держи задачи маленькими (≈1 коммит каждая).
>
> Формат задачи: `- [ ] (ID) Заголовок — Acceptance: <как проверить, что готово>`
> Активный майлстоун помечен **▶ ACTIVE**. Когда все задачи майлстоуна `[x]`, сними метку
> ACTIVE, поставь её на следующий и продолжай. Когда всё `[x]` — выведи `RALPH: ALL DONE`.
>
> **Порядок = приоритет.** Сначала фундамент (M1–M2), затем продуктовые фичи (M3–M7),
> затем общий хардненинг (M8–M10), который страхует фичи.
>
> **Инварианты на весь backlog (проверяет orchestrator/security-reviewer):**
> отклики по 3 резюме одновременно — сохранить; honesty-гардрейлы DeepSeek — не ослаблять;
> ключ/сессии/PII — не логировать/не коммитить; реальный браузерный флоу — не гонять против
> реальных аккаунтов в тестах. DOM-задачи требуют живого HTML от пользователя (research-first):
> их acceptance = чистый парсер на сохранённом санитизированном фикстуре + ручная проверка.

---


> Завершённые майлстоуны **M0–M21** вынесены в `ralph/ROADMAP-DONE.md` (архив), чтобы этот
> файл оставался лёгким — Ralph перечитывает его каждой итерацией. Здесь только активные (M22+).

**Блок M22–M26 — редизайн панели на дизайн-систему «Cloud UI» (полная переработка UX).**
Заказ пользователя (2026-07-02): «расширение cloud design» = современная **визуальная** дизайн-система
(не облачный бэкенд); полная переработка UX Electron-панели; разрешён шаг сборки + лёгкий фреймворк.
Полный дизайн-план: `C:\Users\nikita\.claude\plans\cloud-design-precious-puppy.md`.
Стек рендерера: **Vite + Preact + @preact/signals** (собранные статические файлы в `src/ui/dist/`).

Работа разбита на **параллельные 🔀 SPLIT-ветки в две волны** (см. `ralph/BRANCHES.md`):
- **Волна 1 (параллельно, стартуют сразу от `ralph/auto`):** M22 `ralph/ui-foundation` ‖ M23 `ralph/ui-design`.
- **Волна 2 (параллельно, ПОСЛЕ слияния волны 1 в `ralph/auto`):** M24 `ralph/ui-parity` ‖ M25 `ralph/ui-newux`.
- **M26** — интеграция design-CSS в приложение + полировка + сдача — последовательно на `ralph/auto` после волны 2.

**Инварианты блока (проверяет orchestrator/security-reviewer):** рантайм-зависимости проекта НЕ растут
(Playwright — единственная; всё новое — только `devDependencies`); IPC-контракт и `src/preload.cjs` по
смыслу не меняются; CSP в проде остаётся строгим (`script-src 'self'`, офлайн `loadFile(dist)`);
`contextIsolation/sandbox` сохранены; приватность метрик (только числа/статусы) не ослабляется;
`npm test` (~860) зелёный на КАЖДОЙ задаче. UI на JSX тестами `node --test` не покрывается —
acceptance UI-задач = сборка проходит + `npm run electron` открывает окно + ручная визуальная проверка
(research-first, как для DOM-задач). Каждая ветка правит ТОЛЬКО свои файлы («Владеет» в BRANCHES.md).

## M22 — UI: build-тулинг + каркас приложения 🔀 SPLIT→ralph/ui-foundation
Волна 1. **Владеет:** `package.json` (ui-скрипты + devDeps), `vite.config.js`, `.gitignore`,
`src/electron-main.js`, `src/ui/index.html`, `src/ui/src/{main.jsx,router.js,api.js}`,
`src/ui/src/state/**`, `src/ui/src/components/**.jsx` (примитивы Preact + `AppShell`),
`src/ui/src/views/**.jsx` (ЗАГЛУШКИ 7 разделов), `ralph/PROGRESS-UI-foundation.md`. **Не трогать:**
`src/ui/src/design/*.css` (территория M23), `src/lib/**`, `src/review.js`, `src/messages.js`, бэкенд.
Приложение на этой ветке собирается и запускается со СВОИМ минимальным `src/ui/src/skeleton.css`
(без импорта design-CSS — интеграция в M26), чтобы ветка была самодостаточной.
- [x] (M22.1) `vite`, `preact`, `@preact/signals` в `devDependencies`; `vite.config.js` (`base:'./'`, `outDir: src/ui/dist`, target под Chromium Electron 43); скрипты `ui:dev`/`ui:build` в `package.json`; `.gitignore` += `src/ui/dist/`. — Acceptance: `npm.cmd install` ок, `npm test` зелёный, рантайм-`dependencies` не изменились (только Playwright). [Сделано 2026-07-02: vite ^8.1.3 / preact ^10.29.3 / @preact/signals ^2.9.2 (только devDeps, lock — весь registry.npmjs.org); vite.config.js: root src/ui, base './', outDir dist (=src/ui/dist), target chrome140 (консервативный floor Electron 43), JSX через esbuild automatic+jsxImportSource preact (без плагинов — ровно 3 одобренных пакета), dev-server только 127.0.0.1. npm test 1321 зелёных. code-reviewer APPROVE W/NITS (инфо: сборка UI требует Node ≥20.19 — engines не трогаем, рантайм честно >=20).]
- [x] (M22.2) `src/ui/index.html` → тонкий host (`<div id="app">` + module-script); `src/ui/src/main.jsx` рендерит пустой Preact-экран; `skeleton.css` — минимальная разметка. — Acceptance: `npm run ui:build` создаёт `dist/`. [Сделано 2026-07-02: тонкий host с CSP byte-в-byte как раньше; main.jsx (Preact render в #app) + skeleton.css (палитра старой панели); app.js/vendor сохранены как эталон паритета M24 (ссылки из host убраны). `ui:build` ок (dist/ с относительными ./assets/), `npm test` 1321 зелёных. code-reviewer APPROVE W/NITS — нits форвардные для M22.3: проверить, что module-script с `crossorigin` реально исполняется под file://+loadFile.]
- [x] (M22.3) `electron-main.js` грузит `dist/index.html` (прод, офлайн `loadFile`); dev-server под `HH_UI_DEV=1`; `contextIsolation/sandbox/CSP` сохранены. — Acceptance: `npm run electron` открывает окно с Preact-экраном офлайн, CSP строгий (Network пуст). [Сделано 2026-07-02: прод — loadFile(dist/index.html) c existsSync-гардом (подсказка ui:build); HH_UI_DEV=1 — loadURL Vite dev-server (только 127.0.0.1:5173, подсказка ui:dev при недоступности); will-navigate: прод блокирует всё (byte-эквивалент старого), dev разрешает только loopback-префикс (userinfo-байпас закрыт trailing-slash). Dev-only inline-плагин vite (apply:'serve') добавляет connect-src loopback для HMR-websocket — прод dist/index.html byte-идентичен (проверено rebuild+diff). Живая CDP-проверка ОБОИХ режимов: прод — file://dist, Preact h1 отрендерен (crossorigin module-script работает под file:// — форвард-нит M22.2 закрыт), window.api жив, 0 console-ошибок, ресурсы только file://; dev — только 127.0.0.1:5173, 0 ошибок. code-reviewer APPROVE W/NITS (нит dev-подсказки внесён), security-reviewer PASS (0 crit/high; 2 LOW dev-only accepted). npm test 1321 зелёных.]
- [x] (M22.4) `api.js` (обёртка над `window.api.*`) + `state/` на сигналах (`metrics`,`live`,`accounts`,`tasks`,`toasts`,`theme`); подписка `onLiveUpdate`→сигнал `live`, периодический `metrics()`. — Acceptance: в DevTools сигналы наполняются из IPC, окно не падает без запущенных задач. [Сделано 2026-07-02: api.js — no-throw обёртка (без моста read→null, отписка no-op); state/data.js — сигналы metrics/live/accounts/tasks, onLiveUpdate→live + начальный live(), метрики раз в 5с, accounts/tasks раз в 1с (кадентность loadControl), все вызовы `.catch(()=>null)`; state/theme.js — [data-theme] на <html> + localStorage; state/toasts.js — очередь с ttl; main.jsx — строка статуса из сигналов + `globalThis.__hhState` (DevTools-acceptance). Electron GUI в сессии ралфа не стартует (job-object режет GUI-spawn; `cmd start` — Access denied) → acceptance прогнан headless-Chromium-харнессом по СОБРАННОМУ dist c window.api-стабом точного контракта preload: 15/15 PASS (сигналы наполняются, пуш перерисовывает UI, без моста/задач не падает, 0 console-ошибок); сам мост живьём проверен в M22.3. ui:build ок, npm test 1321 зелёных. code-reviewer (Opus) APPROVE W/NITS (нит-комментарий поправлен; интервалы без teardown = идиома app.js; __hhState в проде — by design для acceptance).]
- [x] (M22.5) `AppShell` (сайдбар + топбар с тумблером темы) + мини хеш-роутер (`router.js`) + заглушки 7 разделов + `ToastHost`. — Acceptance: `npm run electron` — навигация по разделам, тема light/dark из `localStorage`. [Сделано 2026-07-03: router.js — хеш-роутер на сигнале (ROUTES = 7 разделов, мусорный/пустой хеш → dashboard, initRouter идемпотентен); AppShell.jsx (сайдбар из ROUTES + топбар с заголовком раздела и тумблером темы + строка IPC-моста), ToastHost.jsx (очередь из state/toasts.js, крестик → removeToast); 7 заглушек views/*.jsx (каждая называет наполняющий её milestone M24/M25); main.jsx: VIEWS-маппинг route→вид внутри AppShell+ToastHost; skeleton.css: CSS-переменные dark(дефолт)/light через [data-theme] + каркас/тосты. Electron GUI из-под ралфа не стартует (job-object, урок M22.4) → acceptance headless-Chromium по собранному dist со стабом window.api: 21/21 PASS (7 разделов, клик-навигация+хеш+топбар, мусорный хеш→дефолт, тема dark→light+localStorage+переживает reload+light-палитра применяется, тост рендер/закрытие, live-пуш, 0 console-ошибок с мостом и без). ui:build ок, npm test 1321 зелёных. code-reviewer (Opus) APPROVE W/NITS — нит location-гарда внесён; navigate-экспорт/kind-кламп/дубль-фоллбек — приняты как форвард на M24/M25.]
- [x] (M22.6) Preact-примитивы, потребляющие CSS-классы Cloud UI (по классам, без хардкода цветов): `Card`,`StatCard`,`Button`,`Badge`,`StatusDot`,`ProgressBar`,`Table`,`Toast`,`Modal`,`Tabs`,`Toggle`,`TextField`,`NumberField`,`Select`,`EmptyState`,`Skeleton`,`ChartCard`. — Acceptance: примитивы рендерятся в заглушках, `ui:build` ок. [Сделано 2026-07-03: `components/primitives.jsx` — 17 stateless-примитивов на классах-каноне M23.3 (`.cui-card/-btn--…/-badge--…/-dot--…/-progress/-table/-toast/-modal/-tabs/-switch/-field/-empty/-skeleton` + расширения `.cui-stat`/`.cui-chart`), цвета в JSX не хардкодятся (инлайн — только геометрия width%/height); клампы: StatusDot→'idle' на мусорный state, ProgressBar 0..100 (NaN/max≤0-safe), Skeleton 1..10, Table пустые rows→«Нет данных»; ChartCard БЕЗ импорта Chart.js (ref-колбэк canvas, проводка — M24.3; devDeps остаются ровно 3). ToastHost переведён на примитив Toast (`.cui-toast-host`). 7 заглушек получили демо-блоки (все 17 примитивов, статические данные, без window.api). skeleton.css: `--warn`/`--info` в обе темы, минимальные `.cui-*`-стили на переменных (soft-фоны через color-mix, chrome140), старые `.toast*` удалены. Acceptance headless-Chromium по dist со стабом window.api: 28/28 PASS (рендер во всех 7 разделах, модалка/тост/табы/тумблер интерактивны, ProgressBar 42%+aria, 0 console-ошибок). ui:build ок, `npm test` 1321 зелёных. code-reviewer (Opus) APPROVE W/NITS — пустые CSS-правила убраны; кламп kind/variant у Toast/Badge/Button — принят форвард-нитом на M24/M25 (variant задаёт программист, вызовы валидны).]

## M23 — UI: дизайн-система Cloud UI (токены + CSS + песочница) 🔀 SPLIT→ralph/ui-design
Волна 1 (параллельно M22). **Владеет:** `src/ui/src/design/{tokens.css,base.css,components.css}`,
`src/ui/sandbox.html` (статическая демо-страница, открывается в браузере БЕЗ сборки),
`ralph/PROGRESS-UI-design.md`. **Не трогать:** всё, чем владеет M22 (тулинг/JSX/electron/package.json).
Полностью самодостаточна: ни Vite, ни Preact не нужны — только CSS + статический HTML.
- [x] (M23.1) `tokens.css` — CSS-переменные light/dark через `[data-theme]`: фоны/границы/текст/акцент/семантика(+`-soft`)/spacing/radius/тени/типографика/motion. — Acceptance: обе темы переключаются в `sandbox.html`.
- [x] (M23.2) `base.css` — reset + типографика на токенах. — Acceptance: базовые стили видны в песочнице.
- [x] (M23.3) `components.css` — классы всех примитивов (`.cui-card`, `.cui-btn--primary/ghost/danger`, `.cui-badge`, `.cui-dot--working/...`, `.cui-progress`, `.cui-table`, `.cui-toast`, `.cui-modal`, `.cui-tabs`, `.cui-switch`, `.cui-field`, `.cui-empty`, `.cui-skeleton` и т.д.). — Acceptance: без хардкода цветов (только `var(--...)`).
- [x] (M23.4) `sandbox.html` — статическая витрина ВСЕХ компонентов с тумблером темы. — Acceptance: открыть файл в браузере — все компоненты видны и корректны в light и dark.

## M24 — UI: разделы-паритет (Управление/Сейчас/История) 🔀 SPLIT→ralph/ui-parity
Волна 2 (создаётся ПОСЛЕ слияния M22+M23 в `ralph/auto`; параллельно M25). **Владеет:**
`src/ui/src/views/{Tasks,Live,History}.jsx`, `ralph/PROGRESS-UI-parity.md`. **Не трогать:** виды
newux (`Dashboard/Accounts/Settings/Onboarding`), примитивы, design-CSS. Логику брать 1:1 из
существующего `src/ui/app.js` (эталон паритета).
- [x] (M24.1) **Управление**: независимый Старт/Стоп `apply/messages/resume/login` по аккаунту + поля `text/area/limit`; `alert()`→тосты (перенос `startTask/stopTask/loginDone`). — Acceptance: старт/стоп работает, ошибки — тостом. [Сделано 2026-07-03: Tasks.jsx — перенос 1:1 из app.js:86–229 (payload `{task,account,live:true}`+text/area/limit c trim/Number.isFinite, controlStopped-семантика на сигнале, строка «Вход» Войти/Готово/Стоп + «нужен вход» из live.liveness==='logged_out', статусы LIVE·pid/идёт вход·pid/остановлено/простаивает); alert()→pushToast('error'), ручной loadControl()→сигналы accounts/tasks (опрос 1 с в data.js — задержка флипа Старт ≤1 с, принято ревью); `accCtlId` экспортирован как якорь для «→ Войти» (проводка — M24.2); инлайн — только геометрия, цвета — .cui-классы. Acceptance headless-Chromium по dist со стабом window.api (Electron GUI из-под ралфа не стартует, урок M22.4; чистому Chromium нужен --allow-file-access-from-files для crossorigin module-script на file://): 25/25 PASS (рендер/якорь, payload live:true+DevOps/1/200, disabled-состояния, «остановлено», ошибки старт/стоп тостом без alert, «нужен вход»+primary Войти, loginDone, EmptyState, 0 console-ошибок). ui:build ок, npm test 1361 зелёных. code-reviewer (Opus) APPROVE — 2 minor приняты как паритет (нет мгновенного refresh — сигналы+опрос; controlStopped не чистится — как в app.js).]
- [x] (M24.2) **Сейчас**: per-(account,task) фаза/прогресс/liveness/счётчики/мини-донат на сигналах + `onLiveUpdate`. — Acceptance: `review:manual --limit 5` — блок тикает без утечки Chart-инстансов. [Сделано 2026-07-03: Live.jsx — порт 1:1 из app.js:230–390 (LIVENESS_LABEL/LIVE_TASK_LABEL/fmtAge/строка ресурсов+токенов/строка счётчиков — дословно; ряд на (account,task) с ключом acc+'\0'+task); мини-донат — вендоренный Chart.js 4.5.1 UMD side-effect-импортом (Vite бандлит локально, CSP 'self', devDeps не растут), lifecycle БЕЗ утечки: график создаётся один раз на ряд, update-in-place на тиках, destroy только при размонтировании (vs destroy-всё-на-тик в app.js M17.4); цвета доната/подсветки — из токенов (--ok/--muted/--info/--err, getComputedStyle; хардкод hex убран), легенда — Badge; «→ Войти» → navigate('tasks')+скролл к accCtlId+outline var(--accent) (якорь из M24.1). Реальный review:manual из-под ралфа не гоняем (запрет PROMPT.md) → acceptance headless-Chromium по dist со стабом window.api: 27/27 PASS (рендер всех полей, 20 live-пушей → 0 новых Chart-инстансов/0 destroy/данные обновились, удаление ряда → ровно 1 destroy, уход/возврат на раздел → destroy/re-create, пустой снимок → EmptyState, «→ Войти» → #/tasks+подсветка, без моста не падает, 0 console-ошибок). ui:build ок, npm test 1361 зелёных. code-reviewer (Opus) APPROVE W/NITS — ниты косметические (|| 0 в строке счётчиков), оставлен паритет с app.js (бэкенд нормализует toNum, heartbeat.js:53–58).]
- [x] (M24.3) **История**: карточки-агрегаты + 6 графиков + алерты через `ChartCard`; графики строятся только для видимого раздела. — Acceptance: графики/алерты рисуются из `metrics()`, «Обновить» работает. [Сделано 2026-07-03: History.jsx — порт 1:1 из app.js:9–84,394–405 (8 StatCard-агрегатов, алерты CRIT/WARN + «всё спокойно», 6 графиков byDay/byStatus/byAccount/funnel/scoring/messages через общий MetricChart→ChartCard); lifecycle без утечки (create-once/update-in-place/destroy-on-unmount, паттерн M24.2), «только для видимого раздела» — SPA-роутинг вместо `<details open>`; цвета/оси/легенды — из токенов (--info/--ok/--warn/--err/--accent/--muted/--text/--border, хардкод hex убран), палитра byStatus циклится по индексу; «Обновить» — разовый api.metrics()→сигнал metrics (без нового опроса), ошибка → toast, старые данные сохраняются; metrics==null → EmptyState. Acceptance headless-Chromium по dist со стабом window.api: 28/28 PASS (значения 8 карточек, алерты+пустой случай, ровно 6 Chart-инстансов / 0 destroy на обновлении, «Обновить» тянет новый снимок in-place, ошибка→тост+старые данные, уход→6 destroy/возврат→6 новых, без моста EmptyState и не падает, 0 console-ошибок). ui:build ок, npm test 1361 зелёных. code-reviewer (Opus) APPROVE W/NITS — ниты внесены (JSDoc-инвариант «build чистая от m», catch без незанятой переменной); hasBridge-disable кнопки — принят как out-of-parity.]

## M25 — UI: новые разделы UX (Обзор/Аккаунты/Настройки/Онбординг) 🔀 SPLIT→ralph/ui-newux
Волна 2 (параллельно M24). **Владеет:** `src/ui/src/views/{Dashboard,Accounts,Settings,Onboarding}.jsx`,
`ralph/PROGRESS-UI-newux.md`. **Не трогать:** виды паритета (`Tasks/Live/History`), примитивы, design-CSS.
- [ ] (M25.1) **Обзор**: hero-KPI (сегодня/всего, конверсия, ответы, ≈стоимость) + лента живой активности + сводка здоровья аккаунтов. — Acceptance: наполняется из `metrics()`+`live()`.
- [ ] (M25.2) **Аккаунты**: карточка на аккаунт (статус сессии, KPI из `responses.byAccount`, быстрые Старт/Стоп/Войти). — Acceptance: отражает залогин/разлогин, запускает задачи.
- [ ] (M25.3) **Настройки**: тумблер темы, «Стоп всех задач», автозапуск (дублируют трей); рабочие часы/пороги — read-only с пометкой «нужен новый IPC». — Acceptance: тема/стоп-всех/автозапуск работают из UI.
- [ ] (M25.4) **Онбординг/Вход (wizard)**: при отсутствии аккаунтов/разлогине — гайд «Войти→hh.ru→Готово» поверх login-флоу + EmptyState. — Acceptance: мастер открывает окно логина hh.ru, «Готово» сохраняет сессию.

## M26 — UI: интеграция + полировка + сдача (последовательно на `ralph/auto`)
После слияния всех SPLIT-веток. Здесь встречаются файлы M22 (main.jsx) и M23 (design-CSS).
- [ ] (M26.1) Интеграция: импорт `design/{tokens,base,components}.css` в `main.jsx`, удаление временного `skeleton.css`. — Acceptance: приложение полностью стилизовано Cloud UI, `ui:build` ок.
- [ ] (M26.2) Полировка: микроанимации, скелетоны загрузки, пустые состояния, доступность (фокус/`aria`/контраст обеих тем), адаптив, клавиатурные шорткаты. — Acceptance: визуально плавно, навигация с клавиатуры.
- [ ] (M26.3) Доки + чистка: обновить `CLAUDE.md`/`README.md` (build-шаг фронта, скрипты, статус dev-deps); удалить мёртвый `src/ui/app.js` + старый инлайн-CSS после подтверждённого паритета. — Acceptance: приложение полностью на Cloud UI, `npm test` зелёный, старого рендерера нет.

## M27 — Устойчивость apply-прогона (не падать целиком) 🔀 SPLIT→ralph/apply-resilience
Боль (2026-07-02, ревью текущей версии): единичные сбои роняют весь прогон или засоряют лог каскадом
одинаковых ошибок. EVIDENCE (research-first): мульти-аккаунт `Promise.all(jobs)` без изоляции
(review.js:2228) — падение одного аккаунта роняет остальные и итоговый `formatSummary` не выполнится;
цикл вакансий не прерывается при закрытом браузере/контексте → десятки одинаковых
`Target page … has been closed` (наблюдалось вживую: 99 ошибок за 4 с); `input.fill()`/`field.fill()`
без `.catch()` (review.js:1300, 1633) — единственные незащищённые DOM-вызовы формы; индекс поля из
модели без нижней границы (review.js:1621) — `-1` → `nth(-1)` пишет в последнее поле.
**Ветка:** `ralph/apply-resilience` (от свежего `ralph/auto` ПОСЛЕ слияния волны «скорость» M20+M21 —
иначе конфликт в `review.js`). **Владеет:** `src/review.js`, новые `src/lib/flowFatal.js`,
`src/lib/fieldIndex.js` (+ их `test/*.test.mjs`), `ralph/PROGRESS-M27.md`. **Не трогать:** `src/messages.js`
(+ его lib), `pacing.js`, `selectors.js`, `deepseek.js`.
**Инвариант:** honesty-гарды и `--dry-run` submit-гард НЕ трогать; анти-бот пейсинг M13 сохранить;
поведение УСПЕШНОГО прогона не менять — только устойчивость к сбоям. Каждая задача — тест, `npm test` зелёный.
- [ ] (M27.1) Изолировать аккаунты в autoApply: `Promise.all(jobs)` → `Promise.allSettled` (или per-job `.catch`), чтобы падение одного аккаунта не роняло остальные и `formatSummary` всегда выполнялся; ошибку аккаунта логировать литералом. — Acceptance: смоделированное падение одного аккаунта не прерывает другие; `npm test` зелёный.
- [ ] (M27.2) `src/lib/flowFatal.js`: чистый `isFlowFatal(error)` (распознаёт `Target page/context/browser has been closed`) + тест; в цикле вакансий при fatal — `break` с ОДНОЙ записью, а не каскад одинаковых. — Acceptance: закрытие браузера завершает прогон одной ошибкой, не N; тест предиката (never-throws).
- [ ] (M27.3) Обернуть `input.fill()`/`field.fill()` (review.js:1300, 1633) в `.catch(() => {})` как остальные DOM-вызовы формы; отцепившийся input не роняет вакансию. — Acceptance: fill не выбрасывает наружу; детект/счётчики полей сохранены; `node --check` ок.
- [ ] (M27.4) `src/lib/fieldIndex.js`: чистый `clampFieldIndex(index, count)` (отбрасывает `<0` и `≥count`, NaN) + тест; провести перед `textInputs.nth(index)`/`choiceInputs.nth(...)` (review.js:1621, 1629, 1650). — Acceptance: индекс из модели вне диапазона пропускается, а не пишет в чужое поле; тест на -1/999/NaN.

## M28 — Быстрый скип уже-откликнутых (ранняя детекция + кэш) 🔀 SPLIT→ralph/apply-fastskip
Боль: на повторных прогонах уже-откликнутые вакансии грузятся целиком (goto + 700 мс + полное чтение
текста) ДО детекции — минуты впустую. EVIDENCE: `pageLooksApplied` проверяется после `getVacancyText`
и `waitForTimeout(700)` (review.js:1722–1737); замер вживую — 53 уже-откликнутых × ~7.6 с ≈ 6.6 мин.
**Ветка:** `ralph/apply-fastskip` (ПОСЛЕ M27 — та же территория `review.js`, последовательно, не параллельно
с M27). **Владеет:** `src/review.js`, новый `src/lib/appliedCache.js` (+ `test`), `ralph/PROGRESS-M28.md`.
**Не трогать:** то же, что M27.
**Инвариант:** кэш только помечает «уже откликнулись» — НИКОГДА не пропускает к отклику; honesty/скоринг
не трогать; `--dry-run` submit-гард не трогать.
- [ ] (M28.1) Ранняя детекция: проверять `pageLooksApplied` сразу после `goto`+`dismissHarmlessPopups` (до `getVacancyText` и до фикс-паузы, где безопасно); при applied — ранний возврат без полного чтения текста. — Acceptance: уже-откликнутая обрабатывается заметно быстрее; детект «уже откликнулись» не деградирует; `npm test` зелёный.
- [ ] (M28.2) `src/lib/appliedCache.js`: чистый модуль `load/markApplied/isApplied` (namespace по аккаунту+resumeHash, JSON в `data/`), never-throw, + тест (happy/guard). — Acceptance: чистый модуль + тест; секреты/PII не пишутся.
- [ ] (M28.3) Провести кэш в `reviewVacancy`: при `isApplied(id)` — пропустить навигацию совсем; при обнаружении applied на странице — `markApplied(id)`. — Acceptance: повторный прогон не открывает уже-откликнутые; замер до/после в `PROGRESS-M28`.

## M29 — Жизненный цикл задач в панели (не осиротить процессы) 🔀 SPLIT→ralph/panel-lifecycle
Боль (ревью): выход из панели НЕ останавливает запущенные задачи → осиротевшие node-процессы, live-отклики
продолжают идти без ведома пользователя; двойной старт может создать дубль. EVIDENCE: `app.on('before-quit')`
чистит только таймер (electron-main.js:254–256), `stopAllTasks()` определён, но не вызывается; гонка
check→spawn в `taskRunner` (taskRunner.js:95–111).
**Ветка:** `ralph/panel-lifecycle` (от `ralph/auto` ПОСЛЕ слияния волны 1 UI — `src/electron-main.js`
владеет и M22 (M22.3 грузит `dist/index.html`), параллельно = конфликт; `taskRunner.js`-часть независима,
но ветку проще двигать целиком после M22/M23).
**Владеет:** `src/electron-main.js`, `src/lib/taskRunner.js` (+ `test`), `ralph/PROGRESS-M29.md`.
**Не трогать:** `src/review.js`, `src/messages.js`, UI-виды/design-CSS/JSX (территория M22–M26).
**Инвариант:** `contextIsolation`/`sandbox`/CSP НЕ ослаблять; аудит-лог стоп/старт без ключа/PII.
- [ ] (M29.1) На выход приложения останавливать задачи: в `before-quit` (и при настоящем quit) вызвать `stopAllTasks()` перед завершением, дождаться best-effort остановки. — Acceptance: «Выйти» останавливает запущенные review/messages/daemon; нет осиротевших процессов; аудит-запись без секретов.
- [ ] (M29.2) Закрыть гонку старта в `taskRunner`: синхронно резервировать слот `(account,task)` в Map ДО `spawn` (атомарная проверка-и-вставка), чтобы двойной `dash:start` не создавал дубль. — Acceptance: два быстрых `start` одного `(account,task)` → один процесс; тест реестра.

## M30 — Хардненинг чистых хелперов (never-throw на плохом входе) 🔀 SPLIT→ralph/helper-hardening
Боль (ревью): часть хелперов бросает на не-строке, нарушая конвенцию «хелперы никогда не бросают на плохом
входе» (зафиксирована в scoreCache.js:32). EVIDENCE: `urls.js` `normalizeHhUrl`/`normalizeVacancyUrl`
вызывают `new URL()` без guard — бросают на null/undefined (сейчас лишь обёрнуто в try/catch у вызывающих);
`text.js` `cleanGeneratedAnswer` без type-guard (защищён контрактом deepseek, но хрупко).
**Ветка:** `ralph/helper-hardening` (НЕЗАВИСИМА, стартует сразу от `ralph/auto`).
**Владеет:** `src/lib/urls.js`, `src/lib/text.js` (+ их `test/*.test.mjs`), `ralph/PROGRESS-M30.md`.
**Не трогать:** всё остальное.
**Инвариант:** поведение на ВАЛИДНОМ входе не менять — только добавить never-throw для мусора.
- [x] (M30.1) `urls.js`: `typeof url !== 'string' → ''`; `new URL()` в try/catch → ''; расширить тест (null/undefined/число/битый URL → ''). — Acceptance: не бросает на любом входе; валидные URL нормализуются как раньше; `npm test` зелёный.
- [x] (M30.2) `text.js` `cleanGeneratedAnswer`: не-строка → ''; тест на null/undefined/число. — Acceptance: не бросает; фильтры на валидном тексте не изменены.

## M31 — .claude: конфиг под текущий проект (правила/скиллы/инстинкты) 🔀 SPLIT→ralph/claude-config
Заказ (2026-07-02): подтянуть `.claude/**` под то, чем проект стал (Electron-панель, Vite/Preact UI,
worktree/registry-воркфлоу) — сейчас там НЕТ ничего про фронтенд/Electron и про наш же worktree-флоу.
Файлы `.claude/**` не трогает НИ ОДИН из M20–M30 → НЕЗАВИСИМА, стартует сразу от `ralph/auto`,
параллельна всему; желательно СЛИТЬ до волны 2 (тогда `frontend.md` направит ревью M24/M25).
**Ветка:** `ralph/claude-config`. **Владеет:** `.claude/rules/**`, `.claude/skills/**`,
`.claude/instincts/**`, `.claude/agents/security-reviewer.md`, `.claude/settings.json`,
`ralph/PROGRESS-M31.md`. **Не трогать:** `src/**`, `package.json`, `CLAUDE.md`/`README.md`
(консолидация доков координируется с M26.3), `ralph/ralph.ps1`.
**Инвариант:** только конфиг/доки Claude Code; код и `npm test` не меняются.
- [ ] (M31.1) `.claude/rules/frontend.md` (новый): Electron (main/preload/IPC, строгий CSP `script-src 'self'`, офлайн `loadFile(dist)`, `contextIsolation/sandbox`, loopback, `ELECTRON_RUN_AS_NODE`-spawn) + рендерер (Vite+Preact+@preact/signals, CSS-токены `var(--)`, без роста рантайм-deps, приватность метрик — только числа/статусы). Источник: план cloud-design + код. — Acceptance: покрыты main/preload/renderer/CSP/deps/privacy.
- [ ] (M31.2) Расширить `.claude/rules/security.md` + агент `.claude/agents/security-reviewer.md` Electron-поверхностью (CSP-обход, широкий preload, не-loopback bind, PII в UI-метрики, spawn-env). — Acceptance: threat model включает рендерер/IPC.
- [ ] (M31.3) `.claude/rules/testing.md`: зафиксировать, что JSX-UI не покрывается `node --test`; acceptance UI = `ui:build` + `electron` + ручная визуалка. — Acceptance: правило отражает UI-acceptance.
- [ ] (M31.4) `.claude/skills/merge-milestone`: безопасное слияние завершённой SPLIT-ветки (проверить `ralph/runs/*`=done → `git merge` → `npm test` → `ui:build` → разрулить тривиальные ROADMAP/PROGRESS). — Acceptance: SKILL.md с чек-листом и командами.
- [ ] (M31.5) `.claude/skills/ralph-run`: безопасный запуск/мониторинг прогона (сперва `ralph/runs/*.json` + `git worktree list`, PATH к claude, модель, worktree, стоп через STOP/MaxIterations). — Acceptance: SKILL.md.
- [ ] (M31.6) `.claude/skills/verify-ui`: `ui:build` + `electron` + визуальная/CSP-проверка панели (аналог `verify-live-flow` для фронта). — Acceptance: SKILL.md с процедурой и гейтами.
- [ ] (M31.7) Инстинкты (+ обновить `instincts/README.md`): worktree на общем дереве (`git checkout` уводит ветку под работающим агентом → изоляция через worktree+`ralph/runs/`); свериться с `ralph/runs/` перед запуском (был почти-дубль M22/M23); headless-Ralph требует залогиненного `claude` (`/login`), путь `claude.exe` в `AppData\Roaming\Claude\claude-code\<ver>`. — Acceptance: файлы-инстинкты + индекс.
- [ ] (M31.8) `.claude/settings.json`: allowlist частых read-only команд (`git status`/`log`, `npm test`, `node --check`) для меньшего числа промптов; без прав на запись/сеть. — Acceptance: валидный JSON.
