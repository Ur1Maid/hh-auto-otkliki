# PROGRESS — M23 (ralph/ui-design): дизайн-система «Cloud UI» (токены + CSS + песочница)

Ветка волны 1 (параллельно `ralph/ui-foundation`). Задачи и правила — в `ralph/ROADMAP.md` (M23) и
`ralph/BRANCHES.md`. Дизайн-план: `C:\Users\nikita\.claude\plans\cloud-design-precious-puppy.md`.

Полностью самодостаточна: ни Vite, ни Preact не нужны. Правит ТОЛЬКО
`src/ui/src/design/{tokens.css,base.css,components.css}` и `src/ui/sandbox.html` (статическая витрина,
открывается в браузере без сборки). Всё, чем владеет M22 (тулинг/JSX/electron/package.json), НЕ трогать.

## Инварианты
- Цвета — только через `var(--...)` (без хардкода); light/dark через `[data-theme]`.
- Ничего из бэкенда/тулинга не изменяется — чистый CSS + статический HTML.
- Слияние с M22 бесконфликтно: разные файлы (`.css`/витрина против `.jsx`/тулинга).

## Журнал
- 2026-07-02 (M23.1) `src/ui/src/design/tokens.css` + минимальный `src/ui/sandbox.html`. Токены по
  дизайн-плану (cloud-design-precious-puppy.md:69-83): тёмная тема — дефолт на `:root, [data-theme="dark"]`
  (база от текущих `#0f1115/#171a21/#242832`), светлая — `[data-theme="light"]` переопределяет ВСЕ
  цвет/тень-токены (паритет проверен ревьюером пофамильно); шкалы (spacing 4…48, radius 8/12/16/full,
  типографика 11–28 system-ui, motion) — только в root-блоке, темы их наследуют. Акцент — облачный синий
  (`#4da3ff` dark / `#2a7de1` light) + gradient + `-soft`; семантика success/warning/danger/info/neutral
  с 12%-альфа `-soft`-парами, для светлой темы затемнена ради контраста. `sandbox.html` — статическая
  страница (file://, без сборки/сети, inline-CSS только на `var(--...)`): секции Поверхности/Текст/
  Акцент/Семантика/Радиусы-тени + тумблер темы с localStorage (`cui-sandbox-theme`, try/catch на
  file://-ограничения); полная витрина всех компонентов = M23.4. Прогнано: `npm test` 1321/0 зелёный;
  headless-Chromium скриншоты обеих тем + programmatic-проверка toggle/restore. Ревью: code-reviewer
  (Opus) APPROVE WITH NITS — оба нита закрыты (localStorage-guard, комментарий к 14%-альфе accent-soft);
  security-reviewer не требовался (нет секретов/сети/PII). Имплементация — субагент implementer (Sonnet)
  по точному спеку оркестратора.
- 2026-07-02 (M23.2) `src/ui/src/design/base.css` — reset + типографика на токенах. Modern-reset
  (`box-sizing: border-box` на всё, `* { margin: 0 }`) + документ (bg/fg/font/transition на body),
  типографика h1–h6 (fs-2xl→fs-sm, lh-tight, fw-semibold; h6/small — fg-muted), strong/b, ссылки
  (accent + hover-underline), code/pre/kbd (font-mono; code — bg-inset/border/r-sm), формы
  (`font: inherit`, button cursor:pointer), медиа (block, max-width 100%), доступность
  (`:focus-visible` accent-outline, `::selection` accent/accent-fg, `prefers-reduced-motion`).
  Цвета ТОЛЬКО `var(--...)` — все 25 используемых переменных сверены с tokens.css. `sandbox.html`:
  подключён base.css, инлайн-дубли (глобальный box-sizing, body-блок, `margin:0` заголовков)
  удалены; добавлена демо-секция «Базовые стили (base.css)» (h1–h4, p со strong/a/code/small,
  нестилизованная кнопка); `section h2`→`section > h2`, чтобы демо-заголовки внутри секции
  показывали именно base.css. Прогнано: `npm test` 1321/0 зелёный; headless-Chromium на file:// —
  обе темы: h1 28px/600, демо-h2 22px (инлайн не перебивает), link/code/button стилизованы,
  body margin 0, transition тем работает (проверка стилей после 400мс — transition-артефакт учтён);
  скриншоты обеих тем просмотрены. Ревью: code-reviewer (Opus) APPROVE WITH NITS — оба нита
  намеренные/вне скоупа (глобальный margin-reset = осознанный modern-reset паттерн, на нём держится
  скоупинг демо; `pre`-паддинги/overflow → M23.3 components.css). security-reviewer не требовался
  (чистый CSS/статический HTML, без секретов/сети/PII).
- 2026-07-02 (M23.3) `src/ui/src/design/components.css` — все компонентные примитивы `.cui-*`:
  карточки (`.cui-card`, `__header/__title`, `.cui-chart-card__canvas`), StatCard (`.cui-stat__value/
  __label/__hint`), кнопки (`.cui-btn` + `--primary/--ghost/--danger/--icon/--sm`, `:disabled`,
  hover-гарды `:not(:disabled)`), бейджи (`.cui-badge` = neutral-база + `--success/--warning/--danger/
  --info/--accent`, стиль пилюль из песочницы), StatusDot (`.cui-dot--working` с pulse-анимацией /
  `--stalled/--captcha/--limit/--logged-out|--logged_out/--idle` — зеркалит liveness liveStatus.js:25-30
  и цвета старой панели index.html:42-47), прогресс (`.cui-progress`+`__bar` на accent-gradient),
  таблица, тосты (`.cui-toast-host`, `.cui-toast` + 4 варианта, slide-in), модалка
  (`.cui-modal-backdrop` на новом токене `--overlay` — единственное дополнение tokens.css, обе темы),
  вкладки, CSS-only switch на чекбоксе, поля (`.cui-field`, `.cui-input/.cui-select`, `--error` с
  danger-фокус-кольцом), `.cui-empty`, `.cui-skeleton` (shimmer), `pre`-блоки (закрыт отложенный нит
  M23.2). Хардкода цветов 0 — grep `#hex|rgb(|hsl(` по components.css пуст; все 49 `var(--…)` сверены
  с tokens.css; infinite-анимации гасятся глобальным prefers-reduced-motion из base.css. Прогнано:
  `npm test` 1321/0 зелёный; headless-Chromium превью ВСЕХ компонентов в обеих темах (скриншоты
  просмотрены + programmatic-проверки: btn--primary=--accent, backdrop=--overlay, dot--working=
  --success, switch:checked=--accent, прогресс-бар >0). Ревью: code-reviewer (Opus) APPROVE WITH
  NITS — ниты 1-2 исправлены (красное фокус-кольцо у error-поля вместо синего; комментарий
  danger-кнопки описывал hover вместо дефолта), ниты 3-4 приняты как осознанные (soft-кольцо
  фокуса инпутов при accent-рамке; `pre` в components.css — закрытие нита M23.2). security-reviewer
  не требовался (чистый CSS, без секретов/сети/PII). Имплементация — субагент implementer (Sonnet)
  по спеку оркестратора; sandbox.html не тронут — полная витрина = M23.4.
- 2026-07-02 (M23.4) `src/ui/sandbox.html` — полная статическая витрина ВСЕХ компонентов. Подключён
  components.css; h1 → «Cloud UI — песочница»; 6 токен-секций M23.1-M23.2 сохранены как были; +15
  секций примитивов: Карточки (card+header/title, 3 StatCard, ChartCard с dashed-плейсхолдером 220px),
  Кнопки (primary/ghost/danger/sm/icon ⚙✕ + disabled primary/ghost), Бейджи (все 6), Статус-точки
  (все 6 с подписями), Прогресс (35%/80% инлайн-width — контракт потребителя), Таблица (композиция
  badge+dot в ячейках), Вкладки (клик переносит is-active), Переключатель (unchecked/checked), Поля
  (input+hint / select / --error / disabled), Пустое состояние, Скелетон (3 полосы в карточке), Тосты
  (4 статических + живой демо-хост: кнопка добавляет toast--info в фиксированный .cui-toast-host,
  авто-удаление 3с), Модалка (backdrop скрыт `hidden` + page-override `[hidden]{display:none}` —
  класс задаёт display:flex; открытие/крестик/Отмена/Подтвердить/клик-по-подложке с гардом
  `event.target===backdrop`), Код-блок (pre>code). Вторая IIFE в стиле первой (var/function, без
  localStorage → file://-safe). Хардкод-цветов в новых стилях 0 (все var(--…)); демо-данные
  вымышленные (ivan.petrov/maria.k/alex.dev — не PII). Прогнано: `npm test` 1321/0 зелёный;
  headless-Chromium file:// — 18/18 programmatic-проверок (56 обязательных селекторов в DOM;
  btn=accent/dot=success/input=bg-inset в ОБЕИХ темах; backdrop=--overlay; вкладки/модалка/живой
  тост/тумблер темы работают; 0 JS-ошибок) + скриншоты dark/light/modal просмотрены. Ревью:
  code-reviewer (Opus) APPROVE WITH NITS — оба нита информационные, приняты без правок (a11y
  модалки role/Escape/focus-trap — демо-страница, реальная a11y = M26.2; toast--info только в живом
  демо — намеренная асимметрия). security-reviewer не требовался (статический HTML, без
  секретов/сети/PII). Имплементация — субагент implementer (Sonnet) по спеку оркестратора.
  M23 ЗАКРЫТ ПОЛНОСТЬЮ (M23.1-M23.4 все [x]) — ветка ralph/ui-design готова к слиянию волны 1.
