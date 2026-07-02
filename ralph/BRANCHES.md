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
