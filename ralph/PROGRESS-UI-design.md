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
- (пока пусто — Ralph заполняет по мере выполнения M23.1…M23.4)
