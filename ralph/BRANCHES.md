# Ветки разработки Ralph (🔀 SPLIT-майлстоуны)

Некоторые майлстоуны `ralph/ROADMAP.md` разрабатываются ПАРАЛЛЕЛЬНО — каждый в своей ветке, чтобы
Ralph мог гнать их независимо. Такие майлстоуны помечены `🔀 SPLIT→<ветка>`. После завершения обеих
веток человек сливает их обратно в `ralph/auto`. Дизайн задач подобран так, чтобы конфликтов при
слиянии было как можно меньше.

## Карта веток

| Ветка | Майлстоун | Тема | Владеет файлами | Не трогать |
|---|---|---|---|---|
| `ralph/speed-messages` | **M20** | Ускорение ответов на сообщения | `src/messages.js`, `src/lib/threadScrollPlan.js`, `src/lib/chatReady.js`, их `test/*.test.mjs`, `ralph/PROGRESS-M20.md` | `src/review.js`, `src/browser.js`, `pacing.js`, `selectors.js`, `deepseek.js` |
| `ralph/speed-apply` | **M21** | Ускорение откликов | `src/review.js`, `src/browser.js`, `src/lib/slowMo.js`, `src/lib/applyWait.js`, их `test/*.test.mjs`, `ralph/PROGRESS-M21.md` | `src/messages.js` (+ его lib), `pacing.js`, `selectors.js`, `deepseek.js` |

Обе ветки создаются от `ralph/auto` и содержат ОБЕ секции ROADMAP (M20 и M21), но `▶ ACTIVE` стоит
только на «своём» майлстоуне — Ralph в ветке работает лишь над ним и не переходит на чужой 🔀 SPLIT
(правило в `ralph/PROMPT.md`).

## Как запускать

Каждую ветку — своим прогоном Ralph (параметр `-Branch` добавлен в `ralph.ps1`):

```powershell
# Ускорение сообщений (M20)
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/speed-messages -MaxIterations 10
# Ускорение откликов (M21) — можно параллельно (другое окно/машина) или после
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/speed-apply -MaxIterations 10
```
Стоп — как обычно: файл `ralph/STOP` или `-MaxIterations`.

## Правила, снижающие конфликты слияния

1. **Непересекающиеся файлы.** Каждая ветка правит ТОЛЬКО файлы из своей колонки «Владеет».
   Список «Не трогать» — территория соседней ветки/общая: любая правка там = конфликт.
2. **Новая логика — в НОВЫЙ модуль.** Не редактировать общие `pacing.js` / `selectors.js` /
   `deepseek.js`; выносить в новый `src/lib/<уникальное-имя>.js`.
3. **Отдельный прогресс-файл.** Ветка пишет замеры/лог в свой `ralph/PROGRESS-M20.md` /
   `ralph/PROGRESS-M21.md`, НЕ в общий `ralph/PROGRESS.md` (иначе конфликт на каждом append).
4. **Непересекающиеся секции ROADMAP.** M20 и M21 — разные секции; `[x]` и `▶ ACTIVE` каждая ветка
   ставит только в своей → git сливает разные строки без конфликта.
5. **Не авто-переходить на чужой майлстоун.** «Свой» весь `[x]` → `RALPH: ALL DONE`; ACTIVE на другой
   🔀 SPLIT не переносить.

## Слияние по завершении

Когда обе ветки готовы (все `[x]`, `npm test` зелёный в каждой):
```powershell
git checkout ralph/auto
git merge ralph/speed-messages   # затем npm.cmd test
git merge ralph/speed-apply      # затем npm.cmd test
```
Ожидаемые конфликты минимальны: непересекающиеся source-файлы и разные секции ROADMAP сливаются сами.
После каждого `merge` — `npm.cmd test` зелёный; затем влитую ветку можно удалить.

---

## Карта веток — редизайн панели «Cloud UI» (M22–M26)

Полный дизайн-план: `C:\Users\nikita\.claude\plans\cloud-design-precious-puppy.md`. Работа разбита на
две **волны**. Внутри волны ветки идут ПАРАЛЛЕЛЬНО (непересекающиеся файлы). Волна 2 стартует ПОСЛЕ
слияния волны 1 в `ralph/auto` (виды импортируют примитивы и запускаются на собранном каркасе).

### Волна 1 — параллельно, стартуют сразу от `ralph/auto`

| Ветка | Майлстоун | Тема | Владеет файлами | Не трогать |
|---|---|---|---|---|
| `ralph/ui-foundation` | **M22** | Build-тулинг (Vite/Preact) + каркас приложения (AppShell/роутер/state/примитивы/заглушки видов) | `package.json`, `vite.config.js`, `.gitignore`, `src/electron-main.js`, `src/ui/index.html`, `src/ui/src/{main.jsx,router.js,api.js}`, `src/ui/src/state/**`, `src/ui/src/components/**.jsx`, `src/ui/src/views/**.jsx` (заглушки), `src/ui/src/skeleton.css`, `ralph/PROGRESS-UI-foundation.md` | `src/ui/src/design/*.css` (M23), `src/lib/**`, `src/review.js`, `src/messages.js`, весь бэкенд |
| `ralph/ui-design` | **M23** | Дизайн-система Cloud UI: токены + CSS-классы примитивов + статическая витрина (без сборки) | `src/ui/src/design/{tokens.css,base.css,components.css}`, `src/ui/sandbox.html`, `ralph/PROGRESS-UI-design.md` | всё, чем владеет M22 (тулинг/JSX/electron/`package.json`) |

Обе — от `ralph/auto`, конфликтов при слиянии нет: одна владеет `.jsx`/тулингом, другая — `.css`/витриной.

### Волна 2 — параллельно, СОЗДАЮТСЯ после слияния волны 1 в `ralph/auto`

| Ветка | Майлстоун | Тема | Владеет файлами | Не трогать |
|---|---|---|---|---|
| `ralph/ui-parity` | **M24** | Разделы-паритет: Управление / Сейчас / История (1:1 из `src/ui/app.js`) | `src/ui/src/views/{Tasks,Live,History}.jsx`, `ralph/PROGRESS-UI-parity.md` | виды newux, примитивы, design-CSS |
| `ralph/ui-newux` | **M25** | Новые разделы: Обзор / Аккаунты / Настройки / Онбординг | `src/ui/src/views/{Dashboard,Accounts,Settings,Onboarding}.jsx`, `ralph/PROGRESS-UI-newux.md` | виды паритета, примитивы, design-CSS |

`M26` (интеграция design-CSS + полировка + сдача) — НЕ ветка: делается последовательно на `ralph/auto`
после слияния волны 2 (там впервые встречаются `main.jsx` из M22 и design-CSS из M23).

### Как запускать (Ralph CLI)

Волна 1 — два параллельных прогона (разные окна PowerShell):
```powershell
# M22 — каркас + тулинг
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/ui-foundation -MaxIterations 12
# M23 — дизайн-система (параллельно, другое окно)
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/ui-design -MaxIterations 8
```
> Headless-Ralph требует, чтобы CLI `claude` был залогинен (`claude` → `/login`). Если в логе
> `ralph/logs/iter-*.log` видно «Not logged in · Please run /login» — сначала войдите в CLI, потом
> перезапустите прогон.

Слияние волны 1 и создание волны 2:
```powershell
git checkout ralph/auto
git merge ralph/ui-foundation   # затем npm.cmd test
git merge ralph/ui-design       # затем npm.cmd test + npm.cmd run ui:build
git branch ralph/ui-parity ralph/auto
git branch ralph/ui-newux  ralph/auto
```
Волна 2 — два параллельных прогона:
```powershell
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/ui-parity -MaxIterations 8
powershell -ExecutionPolicy Bypass -File ralph\ralph.ps1 -Branch ralph/ui-newux  -MaxIterations 8
```
Финал:
```powershell
git checkout ralph/auto
git merge ralph/ui-parity   # затем npm.cmd test
git merge ralph/ui-newux    # затем npm.cmd test
# далее M26 (интеграция + полировка + сдача) прямо на ralph/auto
```

`▶ ACTIVE` в `ralph/ROADMAP.md` стоит только на «своём» майлстоуне ветки (M22 на `ralph/ui-foundation`,
M23 на `ralph/ui-design`); правила снижения конфликтов — те же, что для M20/M21 выше.

---

## Что сейчас в работе — реестр прогонов `ralph/runs/`

Чтобы не запустить второй прогон на уже занятой ветке (и вообще видеть, что гонится), `ralph.ps1`
ведёт **центральный реестр** активных прогонов — по файлу на ветку в `ralph/runs/<хвост>.json`
(git-ignored, в ГЛАВНОМ клоне; прогоны всех worktree сходятся сюда). Пишется детерминированным
shell'ом при старте (`status:"running"`) и в `finally` при завершении (`done`/`stopped`/
`max_iterations`) — 0 токенов модели. При старте на ветке, уже помеченной `running`, скрипт печатает
предупреждение о возможном дубле.

**ПЕРЕД тем как запускать/трогать ветку — проверь, что она не занята:**
```powershell
Get-Content ralph\runs\*.json           # что и когда гонится (branch/milestone/status/worktree/pid)
git worktree list                        # какие рабочие деревья существуют
```
Поля: `branch, milestone, status, startedUtc, endedUtc, pid, worktree, model, host`. Запись `running`
со свежим `startedUtc` = ветка занята, не лезь. `done`/`stopped` = свободна.

---

## Полная карта веток и майлстоунов (M20–M31) — авторитетная

Живой СТАТУС смотри в `ralph/runs/*.json` (см. выше) — здесь фиксирована только СТРУКТУРА
(ветка ↔ майлстоун ↔ владение ↔ зависимости), она не меняется по ходу прогонов.

| Майлстоун | Ветка (worktree) | Тема | Владеет (ключевое) | Зависит от / гейт |
|---|---|---|---|---|
| **M20** | `speed-messages` | сообщения-скорость | messages.js, threadScrollPlan, chatReady | — (влит в auto) |
| **M21** | `speed-apply` | отклики-скорость | review.js, browser.js, slowMo, applyWait | — (влит в auto) |
| **M22** | `ui-foundation` | UI каркас+тулинг | package.json, vite, **electron-main.js**, ui/**.jsx | — (волна 1) |
| **M23** | `ui-design` | UI дизайн-система | ui/src/design/*.css, sandbox | — (волна 1) |
| **M24** | `ui-parity` | UI разделы-паритет | ui/views/{Tasks,Live,History} | **слияние волны 1** (M22+M23) |
| **M25** | `ui-newux` | UI новые разделы | ui/views/{Dashboard,Accounts,Settings,Onboarding} | **слияние волны 1** |
| **M26** | (на `ralph/auto`) | UI интеграция+сдача | main.jsx+design-css, CLAUDE.md | слияние волны 2 (M24+M25) |
| **M27** | `apply-resilience` | apply-устойчивость | review.js, flowFatal, fieldIndex | **слияние скорости** (M20+M21) ✔ уже влито |
| **M28** | `apply-fastskip` | apply-fastskip | review.js, appliedCache | **M27** (та же review.js, последовательно) |
| **M29** | `panel-lifecycle` | panel-lifecycle | **electron-main.js**, taskRunner.js | ⚠️ **M22** (electron-main.js!) → после волны 1 |
| **M30** | `helper-hardening` | never-throw хелперы | urls.js, text.js | — (независим) |
| **M31** | `claude-config` | .claude под проект | .claude/** | — (независим; слить до волны 2) |

**⚠️ Конфликт-находка:** M29 и M22 ОБА владеют `src/electron-main.js` → параллельно нельзя; **M29
стартовать после слияния волны 1** (билдится на electron-main.js от M22).

**Порядок слияний (минимум конфликтов):**
`M20,M21`✔ → `M30`,`M31` → `M27` → `M28`  ‖  UI: `M22,M23` → волна1-merge → `M24`,`M25`,`M29` → волна2-merge → `M26`.

Каждая ветка = один майлстоун; `▶ ACTIVE` в её ROADMAP стоит только на своём; правила снижения
конфликтов (непересекающиеся файлы / новый модуль / свой PROGRESS-Mnn / не авто-переход) — как выше.

## Лимит параллелизма (беречь session-лимит аккаунта)
Не запускай больше **2** циклов Ralph одновременно на одном аккаунте: cache-read токены
суммируются по ходам и валят общий session/usage-лимит (наблюдалось — при 3–4 параллельных
прогонах лимит бился дважды за вечер, 20:20 и 1:20). Тяжёлую интерактивную сессию во время
прогонов тоже держи лёгкой.
