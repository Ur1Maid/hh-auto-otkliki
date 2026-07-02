# PROGRESS M30 — helper-hardening

Начат: setup.

2026-07-02 | M30.1 | DONE | never-throw хардненинг `src/lib/urls.js`: обе функции (`normalizeHhUrl`/`normalizeVacancyUrl`) получили guard `typeof url !== 'string' → ''` + `new URL()` в try/catch → ''. Поведение на валидной строке байт-в-байт прежнее (guard проходит насквозь, hash/pathname/search-обработка не тронута). Побочный фикс: раньше `new URL(null, base)` НЕ бросал, а коэрсил в `https://hh.ru/null` — теперь мусор честно даёт ''. Callers совместимы (`normalizeVacancyUrl(item.url || '')`, `... || url`); try/catch-обёртки в scoreCache.js/vacancyPriority.js оставлены нетронутыми (чужие файлы по SPLIT-правилу, теперь просто не срабатывают). +2 guard-теста в test/urls.test.mjs (null/undefined/42/{}/массив/'http://[' → '' для обеих). code-reviewer (Opus) APPROVE (0 нитов); security-reviewer не требуется (нет секретов/сессий/PII/сети). node --check ок. npm test 1334/1334 зелёных.
