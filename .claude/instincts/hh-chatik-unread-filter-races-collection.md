---
name: hh-chatik-unread-filter-races-collection
confidence: 0.9
created: 2026-07-04
tags: [playwright, hh-ru, chat, messages, virtualized]
---

# Action
Не доверяй чекбоксу «только непрочитанные» для ВЫБОРА тредов — фильтруй собранные треды по
бейджу непрочитанного (`thread.unread === true`) всегда (кроме `includeRead`). Чекбокс оставляй
лишь ради короткого списка (меньше раундов скролла). Причина: `enableOnlyUnreadFilter` кликает
галочку, но `collectThreadsScrolling` стартует раньше, чем hh.ru дорисовывает отфильтрованную
выдачу — гонка, и скролл успевает собрать ВЕСЬ список.

# Evidence
Живой прогон (belonogov, 2026-07-03, `--task messages --live`): лог
`{"event":"filter","clicked":true,"checkedAfter":true,"ok":true}` — галочка встала, но
`{"event":"threads","filterEnabled":true,"collected":145,"targets":145}` — при 1 реально
непрочитанном треде собрано и взято в обработку 145. Демон кликал по ячейкам, которых уже нет в
отфильтрованном DOM (клик в `.catch(()=>{})` молча глотается) → «зашёл, но не просматривает».
Прежний код при `filterEnabled` брал ВСЕ собранные треды как непрочитанные
(`filterEnabled ? threads : threads.filter(unread)`). Фикс — всегда `threads.filter(t => t.unread === true)`:
следующий прогон дал `collected:1, targets:1, processed:1`. Бейдж непрочитанного надёжен —
реальный unread-тред несёт его (скролл видит строку), прочитанные — нет.

# Examples
```js
// WRONG — доверяем чекбоксу, ловим гонку «фильтр не осел» → 145 таргетов:
const targets = filterEnabled ? threads : threads.filter((t) => t.unread === true);
// RIGHT — всегда по бейджу (чекбокс только сокращает список для скролла):
const targets = includeRead ? threads : threads.filter((t) => t.unread === true);
```
Смежные грабли того же класса — [[hh-data-qa-may-be-multivalue]] (точный `data-qa=` не находил
сам чекбокс `chatik-checkbox-only-unread`, нужен `~=`), [[hh-chatik-thread-list-virtualized]]
(виртуализация списка), [[hh-chatik-inline-not-iframe]]. Общая тема: сверять с живым DOM, мок-тест
не доказывает живой поток. Определение автора (`chat-bubble-author-name` в фрагменте → employer)
проверено на живом DOM 2026-07-04 и КОРРЕКТНО — не трогать без нужды.
