# PROGRESS — M28 (apply-fastskip)

Ветка: `ralph/apply-fastskip` (от `ralph/apply-resilience` @ c4d136b — последовательно ПОСЛЕ
работ M27 на той же территории `src/review.js`, как требует ROADMAP; включает M27.1).
Выполнено **вручную** (оператор + Claude в интерактивной сессии), не циклом Ralph, 2026-07-03.

## Статус: M28 полностью `[x]` — merge в `ralph/auto` вместе с/после ветки M27

## M28.1 — ранняя детекция «уже откликнулись»
- Было: `pageLooksApplied` проверялся ПОСЛЕ `getVacancyText` (полное чтение текста) — applied-
  вакансия впустую проходила дорогое чтение (фикс-пауза 700мс уже была убрана в M21.2 → settlePage).
- Стало (`src/review.js`): проверка сразу после `goto` + `dismissHarmlessPopups` + `settlePage(h1)`,
  ДО `onPhase(SCORING)`/заголовка/`getVacancyText`; при applied — best-effort чтение h1 (нужен
  логу/сводке) и ранний `return {status:'already_applied', title}`. Поздняя дублирующая проверка убрана.
- Детект не деградирует: тот же `isAlreadyApplied`/APPLIED_PATTERNS по тому же `getVisibleText`;
  теоретический false-negative (баннер не дорисован) безопасен — дальше apply-путь не найдёт
  кнопку отклика → `manual_needed`, к отклику не ведёт (та же страховка была и раньше).

## M28.2 — src/lib/appliedCache.js (+12 тестов)
- `appliedKey(account, resumeHash, vacancyUrl)` — namespace по аккаунту+резюме; URL канонизируется
  `normalizeVacancyUrl` под try/catch (битый/не-строковый вход → `''`, никогда не бросает).
- `isApplied(cache, key)` / `markApplied(cache, key, at)` — never-throw; `at` (ISO-строка)
  передаётся вызывающим — тесты без Date.now, детерминированы.
- `loadAppliedCache`/`saveAppliedCache` — реюз generic `loadCache`/`saveCache` (scoreCache.js):
  битый JSON → `{}`, merge-с-диском при сохранении (параллельные аккаунты не затирают друг друга).
- Приватность: в `data/applied-cache.json` только локальный алиас аккаунта, resumeHash,
  канонический URL, время отметки — без резюме/зарплат/ключей/PII. Файл в `.gitignore`.
- `test/appliedCache.test.mjs`: 12 тестов — ключ/namespace/guard-мусор (включая бросающий
  `new URL`), happy mark→is, no-op на плохом входе, файловый round-trip, merge-save.

## M28.3 — проводка кэша в reviewVacancy
- Самое начало `reviewVacancy` (до M21.3-проверки плашки): `isApplied` → ранний
  `return {status:'already_applied'}` — **без goto вовсе** (0 навигации, 0 токенов).
- `markApplied`: (а) при обнаружении applied на странице (M28.1-ветка); (б) после успешного
  live-отклика (`clicked`) — повторный прогон не откроет только что откликнутые. `dry_run`/
  `skipped`/`manual_needed` НЕ помечаются.
- Загрузка/сохранение в `processAccount` рядом со scoreCache (сохранение в `finally`, merge-save).
- **ИНВАРИАНТ M28 соблюдён:** кэш только помечает «уже откликнулись» и ведёт к раннему skip —
  он никогда не пропускает вакансию К отклику и не участвует в скоринге. Honesty-гардрейлы,
  `--dry-run` submit-гард (`isSubmitAllowed`), лимиты — не тронуты.

## Замер до/после
Живой прогон против реального аккаунта сознательно НЕ гонялся (правило: не тестировать на реальных
аккаунтах; live-замер — при следующем штатном прогоне оператора). Аналитическая оценка на базе
EVIDENCE из ROADMAP (замер вживую до изменения: 53 уже-откликнутых × ~7.6 с ≈ 6.6 мин):
- Первый повторный визит applied-вакансии (кэш ещё пуст): экономится `getVacancyText` + заголовок
  до детекта — детект наступает сразу после settlePage (~1–3 с вместо ~7.6 с, ≈2–5× быстрее).
- Последующие прогоны (вакансия в кэше): 0 goto, 0 чтений, только строка лога (~мс вместо ~7.6 с).
  Для пула из 53 уже-откликнутых: ≈6.6 мин → ≈0 с.

## Проверки
- `npm test`: **1370/1370 зелёных, 0 fail** (из них 12 новых appliedCache).
- `node --check src/review.js`, `node --check src/lib/appliedCache.js` — ок.
- Территория соблюдена: `src/review.js`, новый `src/lib/appliedCache.js` + тест, `.gitignore`
  (строка кэша), этот файл. `src/messages.js`/скоринг/гарды — не тронуты.
