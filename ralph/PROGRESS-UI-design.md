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
