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

## M0 — Verification harness (предусловие Ralph) ▶ DONE
- [x] (M0.1) `npm test` через `node --test`, smoke-тест `node --check` на всех `src/*.js`.
- [x] (M0.2) Ralph-скрипты, PROMPT, ROADMAP, PROGRESS, ветка `ralph/auto`.

## M1 — Извлечь чистую логику из `src/review.js` в тестируемые модули ▶ DONE
Цель: вынести функции без сайд-эффектов в `src/lib/*` с `export`, переиспользовать их в
`review.js` (импортом), покрыть unit-тестами. `review.js` исполняется при импорте — тестировать
можно только извлечённые модули. Каждая задача оставляет `npm test` зелёным и не меняет поведения.

- [x] (M1.1) `src/lib/text.js`: вынести `parseJsonObject`, `cleanGeneratedAnswer`; импортировать в `review.js`. `test/text.test.mjs`: fenced ```json```, JSON с префиксом, мусор → дефолт; снятие кавычек/`NO_ANSWER`/плейсхолдеров. — Acceptance: `npm test` зелёный, `node --check src/review.js` ок.
- [x] (M1.2) `src/lib/fields.js`: `detectFieldKind`, `isSalaryContext`, `isGenericFieldContext`, `getMainQuestion`. Тест: ветки salary/coverLetter/answer/unknown. — Acceptance: `npm test` зелёный.
- [x] (M1.3) `src/lib/knowledge.js`: `normalizeText`, `getSearchTerms`, `extractResumeKeywords`, `pickKnowledgeChunks`. Тест: границы слов, отбор top-N. — Acceptance: `npm test` зелёный.
- [x] (M1.4) `src/lib/urls.js`: `normalizeHhUrl`, `normalizeVacancyUrl`. Тест: валидные/невалидные vacancy URL, срез query/hash. — Acceptance: `npm test` зелёный.
- [x] (M1.5) `src/lib/answers.js`: `optionMatches`, `looksLikeEmployerVoice`, `matchesAnyPattern`. Тест: матчинг опций, детект employer-voice. — Acceptance: `npm test` зелёный.

## M2 — DeepSeek-клиент как модуль (фундамент для экономии токенов) ▶ DONE
- [x] (M2.1) Вынести `callDeepSeek` в `src/lib/deepseek.js` (сигнатура без изменений): timeout, `!ok`, 402. Тест с замоканным `fetch`. — Acceptance: `npm test` зелёный, ключ не логируется.
- [x] (M2.2) Ретрай с backoff на сетевые ошибки/429 (не на 402). Тест на число попыток. — Acceptance: тест зелёный.
- [x] (M2.3) Юнит-тест: `appendDeepSeekDebug` никогда не содержит `apiKey`/`Authorization`. — Acceptance: тест зелёный.

## M3 — Экономия токенов DeepSeek (фича #1: «тратит слишком много») 🎯 ▶ DONE (M3.3 low-match reject закрыт 2026-07-01 через ревью-гейт)
> РЕАКТИВИРОВАН пользователем (2026-07-01): пройтись по отложенным M3.x заново. Пользователь
> прислал живой SERP-HTML (`D:/workplace/hh_search_body.txt`) с плашкой «Подходит по навыкам на N%»
> и company-текстом → M3.3/M3.8 РАЗБЛОКИРОВАНЫ (селекторы верифицированы, задачи actionable);
> разрешил живой прогон с ключом → M3.12 РАЗБЛОКИРОВАН (замер, оператор/оркестратор). M3.5/M3.11
> остаются отложенными с обоснованием; M3.14 сделан. ЗАДАЧА РАЛФА: по каждой отложенной задаче свежий
> research-first и либо (a) реализовать чистым модулем+тестом, если блокер снят (напр. M3.14 —
> появился `config/accounts/*/preferences.txt` со структурой), либо (b) если блокер жив (нужен
> живой DOM карточек поиска / живой API / конфликт с 3-резюме-параллелью / риск на honesty) —
> обновить обоснование в строке задачи актуальным фактом и пометить `[x]` как «пересмотрено,
> остаётся отложенной: <причина>» (НЕ угадывать, НЕ ослаблять инварианты). Каждая итерация
> оставляет `npm test` зелёным.
**Инсайт по стоимости:** доминирует ВХОДНОЙ объём на скоринге. `scoreVacancyWithDeepSeek`
(review.js:720) на каждую вакансию шлёт полный текст вакансии (до 9000 симв., `getVacancyText`
review.js:356) + полное резюме, ×200 ×3 аккаунта ≈ 600 вызовов по ~4000 вход. токенов; вывод 120.
Поэтому бьём по трём осям: (A) число вызовов, (B) размер входа, (C) убрать модель где можно.
Инвариант: 3-резюме-параллель и все функции сохраняем; honesty-гардрейлы не трогаем. Каждая
задача — чистый модуль + тест; замеры экономии писать в `PROGRESS.md`.

### A. Меньше вызовов
- [x] (M3.1) ПЕРЕОПРЕДЕЛЕНО пользователем (2026-06-26): не skip-пре-фильтр, а ПРИОРИТИЗАЦИЯ без отсева. По присланному HTML поиска верифицированы селекторы: карточка `[data-qa="vacancy-serp__vacancy"]`, заголовок `a[data-qa="serp-item__title"]`, метка удалёнки `[data-qa="vacancy-label-work-schedule-remote"]`. `collectFromSearch` теперь собирает {url, remote} по карточкам (+ flat-fallback, ни одна вакансия не теряется) и возвращает в порядке удалёнка→остальные через чистый `src/lib/vacancyPriority.js: prioritizeRemoteFirst`. Проверено на реальном HTML: 50 вакансий, 21 удалёнка в начале. Acceptance: `npm test` зелёный (822), 7 юнит-тестов приоритизации.
- [x] (M3.2) 🔥 `src/lib/localScore.js`: локальная релевантность (overlap/TF-IDF по резюме). DeepSeek звать ТОЛЬКО для «серой зоны» (порог-окно, напр. 40–70); явные да/нет решаются локально. Тест на синтетике. — Acceptance: доля вакансий в DeepSeek заметно падает.
- [x] (M3.3) ЗАКРЫТО (2026-07-01, ревью-гейт пройден). ОСТАВШАЯСЯ часть проведена: `collectFromSearch` возвращает `matchByUrl` (canonical URL → matchPercent), протянуто через `collectVacanciesForAccount`→`processAccount`→`reviewVacancy` как `matchPercentFromCard`; в `reviewVacancy` добавлен БЕЗОПАСНЫЙ low-match pre-reject — `isConfidentMatchReject(matchPercentFromCard)` (порог 20) делает выделенный `return {status:'skipped', scoredBy:'match-badge'}` ДО любого DeepSeek-скоринга (0 токенов). Инвариант M3.2 сохранён СТРУКТУРНО: отдельный return → reject НИКОГДА не доходит до apply-пути, независимо от `--min-score` (не сравнивается с minScore). null-плашка → `isConfidentMatchReject(null)===false` (без сигнала не режем). URL-канонизация идентична `remoteSet.has(...)`. code-reviewer APPROVE (нит: комментарий scoredBy дополнен 'match-badge'), security-reviewer PASS (0 crit/high/med/low: плашка untrusted → только кламп 0..100 int, лог печатает только санитизированное число, нет нового сетевого выхода). `npm test` 1328 зелёных, `node --check src/review.js` ок. ИСХОДНАЯ ЗАДАЧА (для истории): РАЗБЛОКИРОВАНО живым SERP-HTML (`D:/workplace/hh_search_body.txt`). EVIDENCE: плашка «Подходит по навыкам на N%» подтверждена ВНУТРИ карточки `[data-qa="vacancy-serp__vacancy"]` (опциональна — есть не у всех карточек; значения 71/80/85/100%). БЕЗ `data-qa` — только хешированный класс `magritte-tag__label___…`, поэтому селектор ТЕКСТОВЫЙ: regex `/Подходит по навыкам на\s*(\d+)%/` (nbsp между словами → `\s`, кириллица-safe без `\b`/`\w`, урок M11.6). ЗАДАЧА: расширить пер-карточный `page.evaluate` в `collectFromSearch` (review.js) — вынимать `matchPercent` (0..100|null) по каждой карточке. Использование СТРОГО по инварианту M3.2 (локальное только ОТКЛОНЯЕТ, НИКОГДА не пропускает к отклику без модели): (a) приоритизация как remote-first M3.1 — выше matchPercent раньше; (b) БЕЗОПАСНЫЙ пре-reject — очень низкий matchPercent (порог, напр. `<30`) → skip DeepSeek-скоринга (0 токенов) как уверенный reject (это НЕ пропуск-к-отклику). Чистый `src/lib/matchBadge.js` (`parseMatchPercent(text)` + `isConfidentMatchReject(pct, threshold)` + интеграция в приоритет) + тест на синтетике/мини-фикстуре; проводка в evaluate — resilient. Honesty/safety не ослаблять (reject≠apply). — Acceptance: matchPercent извлекается из nbsp-текста, низкий → 0-токенов reject, порядок сохраняет удалёнку+высокий-матч; `npm test` зелёный. ЧАСТИЧНО СДЕЛАНО (2026-07-01, оркестратор): `src/lib/matchBadge.js` (parseMatchPercent nbsp-safe + isConfidentMatchReject, консервативный порог 20, +9 тестов) готов; `loadSearchPage` вынимает текст плашки, `collectFromSearch` парсит → `matchPercent`; `prioritizeRemoteFirst` расширен вторичным ключом «выше match раньше» внутри remote/не-remote групп (backward-compat: без плашки — DOM-порядок; +4 теста). ОСТАЛОСЬ (для ралфа под code/security-review): провести БЕЗОПАСНЫЙ low-match pre-reject (`isConfidentMatchReject`) в скоринг-путь reviewVacancy (только ОТКЛОНЯЕТ, thread `matchPercent` как `remoteSet`) — поведенческое изменение apply-флоу, требует ревью-гейта; оркестратор его НЕ трогал (ралф rate-limited).
- [x] (M3.4) ◐ Батч-скоринг `scoreVacanciesBatch` в `deepseek.js`: N вакансий (заголовок+усечённый срез) одним вызовом → `[{id,score,reason}]`, кламп каждого, парс через `parseJsonObject`. Тест с замоканным `fetch`. — Acceptance: один вызов на N. (Реализовано как `src/lib/batchScore.js`, standalone-блок; во флоу review.js не проведён — интерактивный флоу по одной вакансии; батч-пред-пасс будет в демоне M7.)
- [x] (M3.5) ПЕРЕСМОТРЕНО (2026-07-01), остаётся отложенной: блокер жив, revisit-условие не выполнено. (1) Кросс-аккаунтный конфликт СОХРАНЯЕТСЯ: `processAccount` по каждому аккаунту заворачивается в `Promise.all` (review.js:2011-2013, autoApply) — независимые процессы/браузеры, каждый со своим `scoreCache`; общий модельный gate требовал бы кросс-аккаунтной синхронизации, ломающей эту изоляцию. (2) Revisit-условие «батч-пред-пасс демона (M7) с общим пулом» НЕ наступило: `runApplyPass` (daemon.js:110-134) просто спавнит один `review.js` со всеми аккаунтами и делегирует обратно в тот же параллельно-независимый дизайн — общего пула вакансий нет; `batchScore.js` (M3.4) остаётся standalone, во флоу не проведён. (3) Выгода маргинальна: доминирующий junk уже отсекается локальным reject БЕЗ модели (0 токенов, review.js:1592-1608 `localRelevanceScore`+`needsModelScoring`); общий gate сэкономил бы лишь на borderline-выживших (1 вызов вместо 3) — недостаточно, чтобы оправдать слом аккаунт-изоляции. Разблокировать = переход на демон-батч-пред-пасс с общим пулом вакансий (не угадывать, не ослаблять 3-резюме-инвариант).
- [x] (M3.6) ◐ `src/lib/scoreCache.js` → `data/score-cache.json` (git-ignored) по `vacancyId`+хэш резюме; инвалидация при смене резюме. Тест hit/miss. — Acceptance: повторный прогон неизменных = 0 новых вызовов; путь в `.gitignore`.
- [x] (M3.7) ◐ Проверять «уже откликнулись»/«отклик отправлен» (`APPLIED_PATTERNS`) ДО скоринга — не тратить токены на недоступное. — Acceptance: applied-вакансии скоринг не вызывают.
- [x] (M3.8) РЕАЛИЗОВАНО (2026-07-01, оркестратор — ралф был rate-limited). EVIDENCE: company-селектор `[data-qa="vacancy-serp__vacancy-employer-text"]` (50/50 карточек, «Volna.tech»). `loadSearchPage` (review.js) теперь вынимает `company`+`title` по карточке; `src/lib/vacancyDedup.js: dedupeReposts(cards)` схлопывает репосты с одинаковым нормализованным `title+company` (разные id/url), сохраняя ПЕРВУЮ; пустая company/title → НЕ схлопывает (консервативно); битые элементы пропускаются. Проведён в `collectFromSearch` перед приоритизацией (лог «репостов схлопнуто N», без PII). +7 тестов. Acceptance выполнен: репост схлопывается, разные компании с одним title не сливаются, пустая company не режет; `npm test` 1290 зелёный. ЗАМЕТКА: сделано без code/security-reviewer (ралф rate-limited до 06:40 Екб) — только удаляет точные дубли (никогда не создаёт отклик); ревью-пасс желателен при следующем разблокe ралфа.

### B. Меньше входа на вызов
- [x] (M3.9) 🔥 `src/lib/vacancyExtract.js`: усечь текст для скоринга 9000→~1500 симв., вынимая блок «Требования/Обязанности» и выкидывая бойлерплейт (о компании/льготы/юр.). Тест на фикстурах. — Acceptance: вход скоринга кратно меньше, релевантность сохранена.
- [x] (M3.10) 🔥 «Профиль резюме»: один раз на аккаунт строить короткую выжимку (роль + список навыков) и слать её в скоринг вместо полного `resume.md`. Чистая `buildResumeProfile`. Тест. — Acceptance: скоринг использует профиль, не полный текст.
- [x] (M3.11) ПЕРЕСМОТРЕНО (2026-07-01), остаётся отложенной: revisit-условие «форменные вызовы стали заметной статьёй» НЕ выполнено; risk/reward без изменений. (1) МАЛО ВЫЗОВОВ: `askDeepSeekForm` (review.js:1321) достижим только через `completeApplicationFlow` (review.js:1681) ПОСЛЕ прохождения порога (`relevance.score < deepSeekContext.minScore` → skip, review.js:1626-1628; дефолт minScore=65, review.js:51) и dry-run-гарда (review.js:1633) — т.е. лишь ~10-30 из 200 вакансий. Доминанта стоимости (M3 header:52-55) — ВХОД скоринга (~600 вызовов ×~4000 ток.), не форма. (2) РИСК НА HONESTY: форменный вызов = исходящее действие (сопроводительное/вопросы работодателя); в user-промпт идёт ПОЛНЫЙ `resume` (review.js:1358-1359), не профиль M3.10 — усечение именно здесь обеднит данные там, где honesty-гардрейл (review.js:1349-1352 «не выдумывай…», «если нельзя честно — не добавляй») требует полноты, ради маргинальной экономии на десятках вызовов. Дешёвые оси уже закрыты БЕЗ риска: RAG ужат/скоуплен по kind (M3.15, review.js:1331-1333), сопроводительное только когда обязательно (M3.13, review.js:1008 `coverLetterRequired`), salary — только при `needsSalary` (review.js:1332,1385). Разблокировать = замер (M3.16-счётчик), показавший форму заметной статьёй токенов, + безопасный способ усечь без потери honesty-данных (не угадывать, не ослаблять гардрейлы).

### C. Убрать модель / инфраструктура
- [x] (M3.12) ЗАМЕРЕНО НА ЖИВОМ ПРОГОНЕ (2026-07-01, оркестратор, ключ разрешён пользователем). БЕЗОПАСНЫЙ `--dry-run` прогон (startsev, `--text DevOps --area 1 --limit 3`): полный скоринг реальными вызовами DeepSeek, 0 сабмитов. РЕЗУЛЬТАТ: `вызовов 4, вход 14603 токенов, выход 265, всего 14868, из них cache-hit 6144` → **~42% входных токенов обслужено context-cache DeepSeek** на стабильном префиксе (резюме первым). Первый вызов праймит кэш, вызовы 2-4 попадают — cache-hit>0 подтверждён ЗАМЕРОМ (2-й прогон не нужен, эффект виден внутри прогона). Реализуемая часть (стабильный префикс + счётчик `prompt_cache_hit_tokens`, M3.16) работает как задумано. Acceptance выполнен: cache-hit замерен и зафиксирован числами. ЗАМЕТКА: belonogov в том же прогоне завис на сборе (>30с, session-flagged/captcha — специфично для аккаунта, startsev чист) → нужен re-login belonogov (follow-up M18).
- [x] (M3.13) 🔥 Сопроводительное только когда обязательно: `coverLetterRequired(form, pageText)` И только для вакансий выше высокого порога. Тест на фикстурах форм. — Acceptance: опциональные письма = 0 токенов.
- [x] (M3.14) РЕАЛИЗОВАНО (2026-07-01, блокер снят): revisit-условие «structured prefs» выполнено — появился `config/accounts/*/preferences.txt` со структурой «ключ: значение» (пример: `config/accounts/example/preferences.example.txt`, готовность к переезду/командировки/тип занятости/формат/график/локация/гражданство/…). Больше НЕ угадывание: чистый `src/lib/preferenceAnswer.js` (`parsePreferences`/`findPreferenceCategory`/`answerFromPreferences`) возвращает на типовые вопросы работодателя ТОЛЬКО явно указанное кандидатом значение; пустое/неизвестное/нераспознанное → `null` (вызывающий: модель или NO_ANSWER) — honesty сохранён, никакой фабрикации. 10 категорий, кириллица-safe regex (без `\b`/`\w`, урок M11.6), never-throws. `answerFromPreferences` звать вместо DeepSeek на переезд/занятость/командировки/формат/график/локацию → 0 токенов на эти поля. 44 юнит-теста (дизамбигуация переезд↔«за рубеж», защита `Релокация`↔`Локация`, мусорный массив). Проводка в live-форму `askDeepSeekForm` (review.js) = gated follow-up (исходящее действие, дефолт dry-run), как M3.4/M3.6. Acceptance: `npm test` зелёный (1271).
- [x] (M3.15) ◐ Ужать RAG: чанков 3→2, короче срез, прикладывать только к kind, которым нужно (не salary/короткие). Тест лимитов. — Acceptance: меньше токенов, поведение сохранено.

### Замер
- [x] (M3.16) Счётчик токенов/вызовов за прогон (вход/выход, cache-hit) в summary; зафиксировать «до/после» в `PROGRESS.md`. — Acceptance: видно суммарное снижение.

## M4 — Авто-ответы на сообщения hh.ru (фича: отвечать на все сообщения)
Новый модуль `src/messages.js`. Untrusted-вход (письма работодателей) → prompt-injection: гардрейлы
сохраняют авторитет, текст письма никогда не становится селектором/командой.
- [x] (M4.1) research-first: пользователь даёт HTML страницы «Сообщения»/переговоров. Зафиксировать селекторы в `src/lib/selectors.js`, создать скелет `src/messages.js`. — Acceptance: парсится; evidence в PROGRESS.
- [x] (M4.2) Детект непрочитанных тредов (text/role-based, индикатор непрочитанного). Чистый парсер на фикстуре. — Acceptance: различает unread/read на фикстуре.
- [x] (M4.3) Чтение треда + извлечение последнего сообщения работодателя (санитизация untrusted). Тест на фикстуре. — Acceptance: извлечение корректно.
- [x] (M4.4) `src/lib/replyPolicy.js`: локальные правила «нужен ли ответ» (системные/авто-сообщения, «отклик просмотрен», приглашения vs вопросы) → DeepSeek зовём ТОЛЬКО на настоящие вопросы. Тест правил. — Acceptance: для no-reply кейсов 0 токенов.
- [x] (M4.5) Генерация ответа через DeepSeek только когда нужно: candidate-voice, honesty, `NO_ANSWER`→пометить на ручную, длина ограничена. Тест с замоканным `fetch`. — Acceptance: ответ только для тредов-вопросов.
- [x] (M4.6) Отправка ответа: по умолчанию `--reply-manual` (подтверждение, т.к. исходящее действие наружу); `--reply-auto` — без подтверждения. Идемпотентность: помечать обработанные треды, без дублей. — Acceptance: нет двойных ответов; дефолт требует подтверждения. РЕШЕНИЕ (2026-06-25): идемпотентность ЕСТЕСТВЕННАЯ — опираемся на replyPolicy (после отправки последнее сообщение в треде наше → следующий поллинг такой тред skip-ает) + лёгкий in-memory set обработанных за сессию; БЕЗ файла состояния.
- [x] (M4.7) 15-мин поллинг в демоне: refresh страницы → скан непрочитанных → обработка. — Acceptance: цикл с интервалом, останавливается по расписанию/STOP. [Тестируемое ядро `src/lib/pollLoop.js` (runPollingLoop, интервал/стоп/изоляция/maxIter) + браузерная оркестрация `processUnread` в messages.js (dry-run дефолт, handshake трекера, изоляция тредов); реальный запуск демона — за подтверждением.]

## M5 — Микро-правки резюме для очков активности (фича: каждые 30 мин)
Чувствительно (правим реальный PII-файл) → канонический бэкап + обратимость + лимит дивергенции.
- [x] (M5.1) research-first: предпочесть нативную кнопку hh.ru «обновить дату/поднять резюме» (активность без изменения текста, есть кулдаун). Зафиксировать селекторы. — Acceptance: evidence в PROGRESS. [Живой HTML резюме hh.ru от пользователя: data-qa="resume-update-button", активный лейбл «Поднять в поиске», кулдаун «Обновить можно через {время}», canTouch-флаг. Селекторы в selectors.js, src/lib/resumeBump.js + 24 теста.]
- [x] (M5.2) Если нативной кнопки нет: `src/lib/microEdit.js` — обратимая правка безопасного поля (whitespace/синоним) с мгновенным ре-сейвом; канонический снимок сохраняется, дифф минимален. Чистые `applyMicroEdit`/`revert`. Тест обратимости. — Acceptance: правка обратима, канон сохранён.
- [x] (M5.3) Кулдаун/рейт-лимит на аккаунт (cadence 30 мин, уважать кулдаун hh.ru). Чистый планировщик. Тест. — Acceptance: не чаще допустимого.
- [x] (M5.4) Интеграция в 30-мин цикл демона + лог активности. — Acceptance: цикл идёт, события логируются. [daemon.js runMicroEditPass: навигация на /applicant/resumes + bumpResume (dry-run наследуется), изоляция аккаунта, browser.close в finally, report.recordResumeEdit(applied=bumped); кулдаун hh.ru детектится сам → дёшево вызывать каждые 30 мин.]

## M6 — Тейлоринг резюме после прогона 200 откликов (фича: подгонять под вакансии, не уходя далеко)
- [x] (M6.1) Адаптировать существующий `buildResumeUpgradeReport`/коллектор, чтобы возвращал машинно-применимые предложения (additive skills/фразы с обоснованием). Тест структуры. — Acceptance: structured suggestions + тест.
- [x] (M6.2) `src/lib/resumeTailor.js`: применять только additive, обоснованные правки; лимит дивергенции (≤ N изменённых строк / similarity ≥ порога к оригиналу) + timestamped-бэкап `resume.md`. Чистые функции диффа/лимита. Тест порога. — Acceptance: правки в пределах лимита, бэкап создан, honesty сохранён (никаких выдуманных навыков). [Чистые функции готовы; реальная запись файла + бэкап — M6.3, за подтверждением.]
- [x] (M6.3) Привязка к концу apply-прогона (после 200 откликов). — Acceptance: после прогона resume.md получает ограниченные правки + бэкап + отчёт. [Safe writer `src/lib/resumeWriter.js` (dry-run дефолт, бэкап-до-перезаписи, fs-инъекция) + привязка в finishResumeUpgradeReport: отчёт получает машинно-применимые предложения (M6.1). Реальная запись resume.md = operator-gated (явные approvedSkills + dryRun:false), т.к. honesty запрещает авто-добавление неодобренных навыков.]

## M7 — Дневной демон + автозапуск 09:00–18:00 МСК (фичи: работа весь день + расписание)
- [x] (M7.1) `src/lib/schedule.js` (чистые функции МСК независимо от TZ ПК): `isWithinWorkingHours(now)`, `nextRunAt(...)` для Europe/Moscow. Тест на фиксированных датах. — Acceptance: детерминированно, тест зелёный.
- [x] (M7.2) `src/daemon.js` (или `--daemon`): на старте — прогон 200 откликов по 3 аккаунтам → тейлоринг резюме (M6) → далее переплетённые циклы: сообщения каждые 15 мин (M4), микро-правки каждые 30 мин (M5); до 18:00 МСК. Чистый «планировщик решений» (что запускать в момент T) — тест. — Acceptance: решения планировщика покрыты тестом. [Чистый планировщик `src/lib/daemonPlan.js` готов+покрыт; реальный цикл `src/daemon.js` (исполнение наружу) — за подтверждением.]
- [x] (M7.3) Устойчивость: STOP-файл/Ctrl-C, лог на итерацию, изоляция ошибок (одна вакансия/тред не роняет весь день). Тест изоляции. — Acceptance: ошибка локализуется. [Чистый примитив `src/lib/isolate.js` (runIsolated/runIsolatedTask/isStopRequested) готов+покрыт; фактический STOP-файл/обработчик сигналов/лог-на-итерацию — IO живого демона, за подтверждением.]
- [x] (M7.4) `scripts/register-task.ps1` + `scripts/unregister-task.ps1`: Windows Task Scheduler, ежедневный запуск `npm run daemon` в 09:00 (документировать МСК/таймзону). — Acceptance: задача регистрируется (проверить `schtasks /query` в ревью; авто-запуск не дёргаем). [Скрипты написаны, parse-OK, UTF-8 BOM (PS 5.1); npm-скрипт daemon добавлен; авто-запуск не дёргали.]
- [x] (M7.5) README демона + safety-доку (что делает наружу, как остановить). — Acceptance: доки на месте. [docs/daemon.md: что наружу/гарды/флаги/как остановить (DAEMON_STOP+Ctrl-C)/автозапуск/ограничения.]

## M8 — Hardening Playwright-флоу (страхует M3–M7) ▶ DONE
> Прыгаем сюда после M3: M4.6/M4.7 (отправка/демон) и M5/M6/M7 (правка реального PII-резюме,
> дневной демон) — это граница «действие наружу / правка реального PII», требует подтверждения
> пользователя перед реализацией. M8/M9/M10 — чистый хардненинг/наблюдаемость/CI без выхода наружу.
>
> СТАТУС (2026-06-26): Чистые блоки + execution-слой за safe-гардами СДЕЛАНЫ. Выбор пользователя
> «писать код за safe-гардами» выполнен: M4.6 (отправка), M4.7 (поллинг+оркестрация), M6.3 (запись
> resume.md), M7.2-демон (src/daemon.js), M7.4 (Task Scheduler), M7.5 (docs/daemon.md) — все с
> дефолтом dry-run, никогда не запускались против реальных аккаунтов. Тесты 76→791, зелёные.
> M5.1/M5.4 ЗАКРЫТЫ (2026-06-26): пользователь прислал живой HTML резюме → нативная кнопка
> «Поднять в поиске» (data-qa="resume-update-button") зафиксирована, resumeBump.js проведён в
> MICRO_EDIT-шаг демона (dry-run дефолт). ВСЕ actionable-задачи роадмапа ВЫПОЛНЕНЫ.
> ОСТАЛИСЬ ТОЛЬКО M3-отсрочки (M3.1/3.3/3.5/3.8/3.11/3.12/3.14) — с обоснованием в строках
> задач (заблокированы живым DOM/API карточек поиска либо маргинальны/рискованны под инвариантами).
- [x] (M8.1) Единый реестр селекторов/паттернов в `src/lib/selectors.js` (`RESPONSE_BUTTON_TEXTS`, `APPLICATION_FLOW_BUTTON_TEXTS`, `APPLIED_PATTERNS`, `REQUIRED_MANUAL_PATTERNS`). — Acceptance: `npm test` зелёный, флоу не изменился.
- [x] (M8.2) `--dry-run`: полный разбор/скоринг, но НИКОГДА не кликать submit. Тест флага + явный гард перед сабмитом. — Acceptance: тест зелёный.
- [x] (M8.3) Гарантия закрытия browser/context на всех путях ошибок (демон работает часами). Ревью + ручная проверка. — Acceptance: нет утечек контекста.

## M9 — Наблюдаемость
- [x] (M9.1) Структурный summary в конце прогона аккаунта (просмотрено/отклики/пропуски/локально-пропущено/ошибки/токены) + `logs/summary-<account>.json`. — Acceptance: `npm test` зелёный, summary появляется.
- [x] (M9.2) Дневной отчёт демона (откликов/сообщений-обработано/правок-резюме/токенов за день) → `logs/daily-<date>.json`. — Acceptance: тест агрегатора зелёный. [Чистый агрегатор `src/lib/dailyReport.js` (createDailyReport + dailyReportFileName) готов+покрыт; запись файла — живой демон, за подтверждением.]

## M10 — Конфиг и CI
- [x] (M10.1) `src/lib/validateConfig.js` + тест: понятная ошибка при пустом `.env`/незаполненном resume. — Acceptance: тест зелёный.
- [x] (M10.2) GitHub Actions `ci.yml`: `npm ci` + `npm test` на push/PR (без Playwright-браузеров). — Acceptance: YAML валиден (проверка в ревью).

## M11 — Панель управления: запуск и отслеживание откликов / сообщений / резюме ▶ DONE
Боль (2026-06-29): дашборд — read-only агрегатор за всю историю. Нужна **панель управления**, через
которую оператор: (1) ЗАПУСКАЕТ по выбранному аккаунту любую из трёх задач — отклики, ответы на
сообщения, правки резюме; (2) в реальном времени ОТСЛЕЖИВАЕТ их — текущий шаг/прогресс, ресурсы
(RSS/CPU), токены и оценка стоимости DeepSeek за сегодня, индикатор живости; (3) видит капчу/антибот
и зависание сразу (урок 2026-06-29: belonogov словил «Подтвердите, что вы не робот» на 529-й
вакансии — в логе это всплыло постфактум). Расширяем существующий `src/dashboard.js` до
управляющей панели (локальный сервер 127.0.0.1), не ломая текущие агрегаты.
**Инвариант (УСИЛЕННЫЙ — панель ЗАПУСКАЕТ действия наружу):** сервер слушает только `127.0.0.1`,
без внешнего bind; live-действия — явный opt-in в UI (тумблер Dry-run→Live) + подтверждение, дефолт
**dry-run**; одна задача на аккаунт одновременно (никаких дублей-процессов); запуск/стоп идут через
существующий `daemon.js` (`--task`, STOP-файл/kill PID) — НЕ плодим новый путь действий наружу;
ключ/PII/тексты писем не отдаём в UI и не логируем (только числа/шаги/счётчики); новые файлы
статуса/ресурсов — git-ignored; каждая чистая часть — модуль + тест (ресурсы/состояние через
инъекцию, без реального `process` в тестах); **обязателен security-reviewer** (сетевая поверхность +
запуск live). Honesty-гардрейлы и 3-резюме-инвариант — не трогаем.

### A. Субстрат наблюдаемости (данные для панели)
- [x] (M11.1) `src/lib/heartbeat.js`: чистые `buildHeartbeat({task, account, phase, index, total, lastEvent, state, ts})` и `isStale(heartbeat, now, thresholdMs)`. Тест: формирование записи, свежий/устаревший хартбит, guard на не-объект/null. — Acceptance: `npm test` зелёный.
- [x] (M11.2) Писать heartbeat из живого флоу: `review.js` и `daemon.js` на каждом шаге/итерации перезаписывают `logs/status/<account>.json` (task, шаг, index/total, lastEvent, ts) через `heartbeat.js`. Путь в `.gitignore`. — Acceptance: файл обновляется по ходу прогона; секретов/PII нет; `node --check` на обоих ок. [Тонкая IO-обёртка `src/lib/statusWriter.js: writeHeartbeatFile` (best-effort, DI, 5 тестов) над чистым buildHeartbeat. review.js пишет старт/прогресс(index+result.status)/ошибка/done в цикле вакансий; daemon.js — старт/done в messages+resume шагах (apply пишет дочерний review.js). lastEvent — только статус-энам/литералы, без PII. `logs/status/` в .gitignore. code-review APPROVE, security PASS.]
- [x] (M11.3) `src/lib/resourceSample.js`: чистый `sampleProcessResources({memoryUsage, cpuUsage, prevCpu, elapsedMs})` → `{rssMb, heapMb, cpuPercent}` + `formatResources(...)`. Тест на инъецированных значениях (без реального `process`). — Acceptance: тест зелёный.
- [x] (M11.4) Семплинг ресурсов в демоне: раз в итерацию писать строку в `logs/resources.jsonl` (`ts, rssMb, heapMb, cpuPercent, openContexts`) через `resourceSample.js`. Путь в `.gitignore`. — Acceptance: jsonl растёт, поля корректны, без секретов.
- [x] (M11.5) Живой счётчик токенов/стоимости «за сегодня»: дать `runUsageCounter`/summary публичный снимок текущего накопителя (вход/выход/cache-hit/оценка $) без завершения прогона. Чистый агрегатор + тест. — Acceptance: снимок читается в любой момент прогона, тест зелёный. [`usageCounter.liveSnapshot(pricing)` → `{...snapshot(), estimatedCostUsd}`, делегирует оценку $ в `metrics.estimateCost` (единый источник цен, без price-drift); не мутирует состояние, never-throws. 5 тестов (делегирование, custom pricing, нули, идемпотентность чтения). code-reviewer APPROVE.]
- [x] (M11.6) `src/lib/runState.js`: чистые `detectAntiBot(pageTextOrSignals)` (капча/«подтвердите, что вы не робот») и `detectStalledRun(heartbeat, now, thresholdMs, withinWorkingHours)` → state `captcha`/`stalled`/`ok`; пишутся в heartbeat и warn в `logs/alerts.jsonl` (через `alerts.js`). Тест ветвей. — Acceptance: капча/stale-в-окне → warn-state; свежий/вне окна → ok. [Чистый модуль + `resolveRunState` (captcha>stalled>ok) + 20 тестов. Проводка state→heartbeat + warn→alerts.jsonl из живого review.js/daemon.js — gated follow-up (как M11.2/M11.4 для M11.1/M11.3).]

### B. Управление из панели (запуск / стоп)
- [x] (M11.7) `src/lib/taskControl.js`: чистые `buildTaskCommand({task, account, live, limit, text, area})` → argv для `daemon.js --task <apply|messages|resume>` (без live → dry-run-дефолт) и `canStart(runningTasks, account, task)` (одна задача на аккаунт). Тест маппинга + отказа на дубль. — Acceptance: argv корректны, live только по флагу, дубль отклонён. [Чистый модуль: `buildTaskCommand` (алиасы poll/bump/micro-edit как в daemonArgs, `--live` ТОЛЬКО при live===true, limit/text/area только для apply, limit→floor целого) + `canStart` (одна задача на аккаунт, защита от не-массива/мусора/плохого account/task). 65 тестов, argv верифицирован на round-trip через parseDaemonArgs (code-reviewer APPROVE). npm test 1015 зелёных.]
- [x] (M11.8) Управляющий слой в `dashboard.js`: `POST /api/start` спавнит `node src/daemon.js --task … --account … [--live]` (через `taskControl.js`), трекает PID, дефолт dry-run; `POST /api/stop` — STOP-файл/kill трекаемого PID. Слушать только `127.0.0.1`. — Acceptance: задача стартует и останавливается из UI; без live — dry-run; повторный старт той же задачи/аккаунта отклоняется (409). [src/lib/taskRunner.js: createTaskRunner(DI spawn/kill/now) — реестр задач по аккаунту над чистым taskControl.js (buildTaskCommand/canStart): дубль→409, spawn-сбой→500 без занятия аккаунта, exit/close/error освобождают аккаунт. dashboard.js: POST /api/start|/api/stop + GET /api/tasks, readJsonBody(64KB cap), createServer(deps) с инъекцией runner, bind только 127.0.0.1. Безопасность: live ТОЛЬКО при body.live===true; argv массивом в spawn (без shell); ответы/логи = только account/task/pid/live (без ключа/PII); +loopback-guard isLoopbackRequest (Host+Origin) против cross-origin POST/DNS-rebinding. code-reviewer APPROVE w/nits (закрыт misleading LIVE-лог + double-reject), security-reviewer PASS 0 crit/high (закрыт MEDIUM CSRF/Origin). +26 тестов. npm test 1041.]
- [x] (M11.9) Безопасность управления: live-запуск требует явного `live:true` в теле + лог «LIVE запущен оператором: <task>/<account>» (без секретов/PII); подтвердить, что bind только loopback. **security-reviewer**. — Acceptance: security-reviewer PASS; dry-run дефолт; нет внешнего bind; в логах нет ключа/писем. [Аудит-лог был мёртв в проде: createServer звал createTaskRunner() без log → дефолт no-op (taskRunner.js:40). Проведён реальный логгер console.log (конвенция проекта, dashboard.js:360) → строка «LIVE запущен оператором: <task>/<account>» теперь реально пишется в stdout (только task/account/live/pid, без ключа/PII/text). Остальные инварианты M11.9 уже стояли с M11.8: live строго live===true (3 слоя), bind только 127.0.0.1 + isLoopbackRequest, spawn argv-массивом без shell. security-reviewer PASS (0 crit/high, 2 инфо-Low); code-reviewer APPROVE. +2 теста (LIVE-аудит присутствует / dry-run не помечается LIVE). npm test 1041→1043.]

### C. UI панели
- [x] (M11.10) Блок «Управление» в дашборде: по каждому аккаунту три действия (Отклики / Сообщения / Резюме) со статусом idle/running/stopped, тумблер **Dry-run↔Live** с подтверждением на Live и кнопкой Стоп; дёргает `/api/start`/`/api/stop`. — Acceptance: кнопки запускают/останавливают задачи, Live требует подтверждения, статус обновляется.
- [x] (M11.11) Блок «Сейчас» в дашборде: по каждому аккаунту текущая задача/шаг/прогресс, индикатор живости (зелёный «работает» / красный «завис» / оранжевый «капча»), последние N событий, RSS/CPU, токены и оценка $ за сегодня; читает `logs/status/*` + `logs/resources.jsonl` + heartbeat; автообновление. Существующие агрегаты не ломать. — Acceptance: панель показывает живое состояние, на капче/зависании — явная пометка, агрегаты на месте. [Чистый `src/lib/liveStatus.js` (buildLiveView/accountLiveness: captcha>done→idle>stalled-в-окне>working, progressPct, sanitizeEvent→только {status,at}) + 17 тестов. dashboard.js: collectLive() (хартбиты logs/status/*.json + resources.jsonl + per-account responses-лог через getAccountLogPath) + GET /api/live (read-only, без loopback-гарда как /api/metrics) + UI-блок «Сейчас» (индикатор-точки, прогресс-бар, ресурсы, токены/$ из metrics, автообновление 5с). PII: title/url вакансий НЕ отдаём (whitelist {status,at}, тест-enforced). security-reviewer PASS (0 crit/high/med), code-reviewer APPROVE. npm test 1063 зелёных (+20).]

## M12 — Панель: фокус на ТЕКУЩЕМ прогоне + параллельный запуск трёх задач ▶ DONE
Боль (2026-06-30, от пользователя): (1) панель показывает статистику за всю историю — а нужно
ТОЛЬКО текущий прогон: что программа делает сейчас (собирает вакансии / откликается / умерла на
чём-то / почему ошибки); агрегаты за всё время — шум. (2) Сейчас жёсткое «одна задача на аккаунт»
не даёт запустить отклики + сообщения + резюме ОДНОВРЕМЕННО — а это нужно.
**Инвариант:** сохранить всю безопасность M11 (bind только `127.0.0.1` + loopback-guard; live —
явный per-task opt-in + подтверждение, дефолт dry-run; ключ/PII/тексты писем не отдавать/не
логировать); параллельные задачи = независимые процессы, каждый со своим браузером → изоляция и
закрытие контекста на всех путях; honesty-гардрейлы и 3-резюме — не трогать; чистые части —
модуль + тест; **security-reviewer обязателен** на изменения конкурентности (taskRunner) и spawn.

### A. Фокус на текущем прогоне (что делает программа сейчас)
- [x] (M12.1) Богатый heartbeat по фазам из `review.js`: `phase` ∈ `collecting` (собирает вакансии: собрано N) / `scoring` (оценивает i/total) / `applying` (откликается i/total) / `done` / `error`; при ошибке — короткая причина (енам/литерал, БЕЗ PII/секретов/текста вакансии). Чистый маппер фазы + тест. — Acceptance: status-файл отражает текущую фазу и причину ошибки; PII не утекает (тест).
- [x] (M12.2) Блок «Сейчас» показывает фазу СЛОВАМИ: «Собирает вакансии: 250», «Откликается 12/40», «Ошибка: <причина>», «Капча», «Готово». Чистый формат-хелпер `formatPhase` + тест. — Acceptance: видно текущее действие человекочитаемо. [Чистый `formatPhase(snapshot)` в runPhase.js (captcha>фаза; collecting/scoring/applying/done/error→русские фразы; ошибки маппятся в фикс-метки REASON_LABELS, raw lastEvent НЕ эхо-ится — PII-safe, тест); проведён через liveStatus.buildLiveAccount→`phaseLabel`; dashboard рендерит a.phaseLabel + убран дубль прогресса из live-meta. +11 тестов. code-reviewer APPROVE WITH NITS (нит-фиксы внесены). npm test 1087 зелёных.]
- [x] (M12.3) Счётчики ТЕКУЩЕГО прогона (не за всё время): отправлено/пропущено/ошибок/токенов за ЭТОТ запуск (из heartbeat/summary активного прогона, не из накопленных логов). Чистый агрегатор + тест. — Acceptance: цифры относятся к активному прогону, обнуляются на новый запуск. [Чистый `src/lib/runCounters.js: buildRunCounters({summary, tokens})` — проекция снимка runSummary.snapshot() + usageCounter.snapshot()/liveSnapshot() в фокус-счётчики панели: sent=applied+dryRun (зеркалит review.js appliedSoFar), skipped/manual/alreadyApplied/errors/viewed, tokens{calls,prompt,completion,totalTokens(пересчёт),cacheHit,estimatedCostUsd(passthrough, цены не считаем — единый источник metrics.estimateCost)}. «Обнуляется на новый запуск» т.к. источник — свежий per-run инстанс; пустой snapshot→нули (тест). Never-throw, без NaN-утечек, без IO/PII. +19 тестов. code-reviewer APPROVE WITH NITS (нит-доку закрыт). Проводка в dashboard — M12.4/M12.6. npm test 1106 зелёных.]
- [x] (M12.4) Переориентировать дашборд на «сейчас»: блоки «Управление» + «Сейчас» — наверху и в фокусе; агрегатные графики за всю историю убрать со старта (свернуть под раскрывающийся блок «История» или отдельный путь `/history`). — Acceptance: дефолтный экран — текущий прогон, история не мешает и доступна по запросу.

### B. Параллельный запуск трёх задач на одном аккаунте
- [x] (M12.5) `taskControl.canStart` + `taskRunner`: ключ реестра `account+task` вместо `account` → разрешить `apply`+`messages`+`resume` ОДНОВРЕМЕННО на одном аккаунте; дубль той же пары `task+account` по-прежнему 409. Тест конкурентности. — Acceptance: три задачи на один аккаунт стартуют параллельно; повтор той же пары отклонён. [Чистый слой: `canStart` теперь pair-aware (нормализует обе стороны через `normalizeTask` → алиас poll/bump не обходит 409); `taskRunner.running` re-keyed на составной `keyOf(account,task)` (NUL-разделитель), cleanup-closure сверяет identity по составному ключу; `stop({account,task?})` — task опционален и тоже нормализуется (алиасы; unknown→400), без task → стоп всех задач аккаунта (1→`{task}`, N→`{stopped:[]}`). security-reviewer PASS (0 crit/high/med; 1 LOW операционная заметка: параллельные live-дети одного аккаунта делят `.hh-session/<acc>/storage-state.json` и `data/score-cache.json` — пре-existing дизайн, теперь обнажён снятием сериализации; разрулить = M12.6+ / отдельная задача). code-reviewer: backend-ядро APPROVE; UI dashboard оставлен НАМЕРЕННО нетронутым — проводка per-task строк / per-task Стоп / неблокирующего старта = M12.6 (status per-task) + M12.7/M12.8 (UI). До них дашборд ведёт себя как раньше (одна задача на аккаунт через UI), новая конкуренция доступна только через `/api/start` напрямую. +8 тестов (конкуренция 3 задач, stop по task/без task/alias/unknown→400, stale-exit identity). npm test 1106→1116 зелёных.]
- [x] (M12.6) Heartbeat/статус по ЗАДАЧЕ: `logs/status/<account>__<task>.json` (review.js/daemon-шаги пишут свой файл) — чтобы статусы трёх параллельных задач не перетирали друг друга; `liveStatus`/`collectLive` читают per-task. Тест чтения нескольких. — Acceptance: три статуса одного аккаунта не конфликтуют.
- [x] (M12.7) UI «Управление»: кнопки задач НЕ блокируют друг друга; статус, тумблер Live и Стоп — отдельно на КАЖДУЮ задачу (а не одна строка на аккаунт). — Acceptance: можно запустить и независимо останавливать каждую из трёх; статусы раздельные.
- [x] (M12.8) UI «Сейчас»: несколько активных задач на аккаунт (apply/messages/resume) — каждая своей строкой со своей фазой/прогрессом/живостью. — Acceptance: при параллельном запуске видно три независимых прогона.

---

## M13 — Скорость: человеческий пейсинг откликов 0.5–3.5 с + быстрый refresh панели ▶ DONE
Решение пользователя (2026-07-01, подтверждено уточнением «и то, и другое»): (1) пауза между
откликами должна быть **0.5–3.5 с** (сейчас дефолт 2–7 с, review.js:51-52) — быстрее и
человекоподобнее; (2) панель должна обновляться за <1 с (был polling 5 с). Бэкенд остаётся
Node.js — пользователь подтвердил: **FastAPI НЕ добавляем**, Electron (M15) оборачивает Node
напрямую. Инвариант: антибот-пейсинг только в боевом режиме (в `--dry-run` не тормозим), пауза
не после последней вакансии — сохранить (review.js:1840-1848).

- [x] (M13.1) Снизить `setInterval` в `loadLive` и `loadControl` с 5000 до 1000 мс (PAGE-шаблон dashboard.js). — Acceptance: видимый лаг обновления ≤ 1 с; `npm test` зелёный.
- [x] (M13.2) Пейсинг откликов 0.5–3.5 с: `DEFAULT_MIN_DELAY_SEC` 2→0.5, `DEFAULT_MAX_DELAY_SEC` 7→3.5 (review.js:51-52). Убедиться, что `randomDelayMs(minMs,maxMs)` и `parseArgs`-валидация (`--min-delay`/`--max-delay`, review.js:114-122) корректны на дробных секундах (0.5·1000=500 мс); обновить console-строку «Антибот: пауза …с» и любые примеры в README/CLAUDE.md/docs, где фигурирует 2–7. Тест `pacing.js` на дробных границах (min=0.5,max=3.5 → результат в [500,3500] мс). — Acceptance: боевой прогон делает паузу 0.5–3.5 с между откликами; `npm test` зелёный.
- [x] (M13.3) SSE-эндпоинт `GET /api/stream` в `dashboard.js`: сервер каждые 400 мс проверяет mtime файлов `logs/status/*.json` + `logs/resources.jsonl`; при изменении pushит `data: <json-снимок>\n\n`. Клиент: `new EventSource('/api/stream')` заменяет `setInterval loadLive`; fallback — polling 2 с если SSE недоступен. Слушать только `127.0.0.1` (как остальной сервер). Тест: mock-файл изменяется → событие отправлено. — Acceptance: задержка обновления < 500 мс от записи heartbeat.

## M14 — Метка «лимит откликов достигнут» ▶ DONE
hh.ru блокирует отклики при достижении дневного лимита — показывает баннер/текст на странице
отклика. Детект → `status='limit_reached'` + heartbeat `state='limit'` → graceful-стоп прогона
(дальше откликаться бессмысленно) → оранжевый badge «Лимит откликов» в панели «Сейчас».
ЧИСТЫЕ паттерны+state+badge можно сделать автономно (текстовые regex, как `APPLIED_PATTERNS`);
**живая проверка формулировок hh.ru — follow-up с пользователем** (паттерны легко дополнить, как
любые text-паттерны в `playwright.md`).

- [x] (M14.1) `src/lib/limit.js`: `LIMIT_PATTERNS` (русские формулировки дневного лимита hh.ru: «вы откликнулись на максимальное количество вакансий», «лимит откликов исчерпан», «достигли лимита откликов», «сегодня больше нельзя откликаться» — кириллица-safe regex БЕЗ `\b`/`\w`-границ на кириллице, урок M11.6) + `isLimitReached(pageText)` (guard на не-строку, never-throws). Пометить в JSDoc: формулировки нуждаются в живой верификации от пользователя. — Acceptance: `npm test` зелёный; модуль матчит сид-формулировки, не бросает на мусоре. ПОМЕТКА в PROGRESS: live-verify паттернов = follow-up.
- [x] (M14.2) Детект лимита в `reviewVacancy`: перед/после клика отклика проверить текст страницы через `isLimitReached`; при совпадении → результат `status='limit_reached'`, heartbeat `state='limit'`, цикл прерывается gracefully (`break`, не бросает; finally закрывает браузер). Untrusted текст страницы только `.test()`-матчится, наружу не эхо-ится (prompt-injection-safe). Тест на фикстуре/мок-результате. — Acceptance: `npm test` зелёный; при лимите прогон останавливается, heartbeat несёт `state='limit'`.
- [x] (M14.3) UI-badge: `accountLiveness` (liveStatus.js) распознаёт `state='limit'` → новый литерал `LIVENESS_LIMIT='limit'` (приоритет рядом с captcha); `formatPhase` (runPhase.js) → `phaseLabel='Лимит откликов'` при `state==='limit'`; dashboard.js рендерит оранжевый badge (класс `lv-limit`/`st-stop`-стиль). Тесты `formatPhase` + `accountLiveness` на `state='limit'`. — Acceptance: при `state='limit'` панель «Сейчас» показывает метку «Лимит откликов».

## M15 — Electron десктоп-приложение ▶ DONE
Обернуть существующий Node.js сервер в Electron: `BrowserWindow` открывает `http://127.0.0.1:8787`,
tray-иконка, автозапуск сервера. Бэкенд (`dashboard.js`, `daemon.js`, `review.js`) не меняется.
Новая зависимость `electron` — только devDependency, не меняет production-поведение CLI.
**Пользователь подтвердил (2026-07-01): десктоп = Electron поверх Node, FastAPI/Python НЕ
добавляем** — вся автоматизация (Playwright), DeepSeek-клиент и ~1123 теста остаются на Node.

- [x] (M15.1) `npm install --save-dev electron`; `src/electron-main.js`: запускает дочерний процесс `node src/dashboard.js`, ждёт порт, создаёт `BrowserWindow` 1280×800 с `http://127.0.0.1:8787`; при закрытии окна — завершает дочерний процесс. `package.json` script `"electron": "electron src/electron-main.js"`. `node --check src/electron-main.js` ок. — Acceptance: `npm run electron` открывает окно с панелью.
- [x] (M15.2) Tray-иконка (`assets/tray.png` 16×16 PNG, нарисовать программно через `nativeImage`): меню «Открыть панель», «Стоп всех задач» (POST /api/stop по каждому аккаунту), «Выйти»; закрытие окна → скрыть в трей, не завершать приложение. — Acceptance: иконка появляется, меню работает.
- [x] (M15.3) Автозапуск с системой (Windows): пункт меню трея «Запускать при старте» → `app.setLoginItemSettings({openAtLogin: true/false})`; состояние persists между запусками. — Acceptance: toggle работает, `app.getLoginItemSettings().openAtLogin` отражает выбор.

## M16 — LIVE-задачи доходят до конца: дочерние процессы как Node + без stdin-ловушек ▶ DONE
Боль (2026-07-01, от пользователя + прямое наблюдение в проде): LIVE-задачи, запущенные из
панели/демона, НЕ доходят до конца. Две подтверждённые причины:
  1. **Apply виснет на `collecting`.** Дочерние процессы спавнятся `spawn(process.execPath,…)`
     (daemon.js:84 `spawnNode`, taskRunner.js, electron-main.js). Когда цепочка стартует из
     Electron, `process.execPath` = `electron.exe` БЕЗ `ELECTRON_RUN_AS_NODE` → review.js/daemon.js
     исполняются как Electron-app, а не Node → Playwright/навигация виснут. Плюс сбор вакансий и
     открытие chatik-фрейма не имеют таймаут-гарда → любой стопор зависает навсегда.
  2. **Messages виснут на подтверждении.** `daemon.js:212-214`: при `!replyAuto` зовётся
     `confirm()` (prompts.js readline на stdin) — а интерактивного stdin нет (панель/демон/headless)
     → блокировка навсегда. Сгенерированный ответ так и не уходит.
**Инвариант безопасности:** НИ ОДНО реальное действие (отклик/отправка) не должно зависеть от
интерактивного stdin при запуске из панели/демона; dry-run по-прежнему ничего не шлёт; honesty-
гардрейлы и `decideSend`-гейт (replyAuto===true строго) НЕ ослаблять; `live` — только явный opt-in.
**security-reviewer обязателен** (исходящие действия на реальном аккаунте + spawn/env).

- [x] (M16.1) `src/lib/spawnEnv.js`: чистый `nodeSpawnEnv(baseEnv = process.env)` → копия env с `ELECTRON_RUN_AS_NODE: '1'` (никогда не мутирует вход; не тащит секреты в лог). Проводка во ВСЕ внутренние spawn `process.execPath`: `electron-main.js` (→ dashboard), `taskRunner.js` (→ daemon), `daemon.js` `spawnNode` (→ review). Под обычным `node` переменная игнорируется (безопасно/no-op). Тест чистой функции (ставит флаг, не мутирует baseEnv, сохраняет прочие ключи). — Acceptance: `npm test` зелёный; LIVE-apply из панели доходит до фазы `applying` (не виснет на `collecting`); `node --check` всех тронутых файлов ок.
- [x] (M16.2) TTY-aware подтверждения в `prompts.js`: чистый `resolveConfirmPolicy({ isTTY, autoFlag })` → `'auto' | 'prompt' | 'decline'` (нет TTY и нет autoFlag → `'decline'`, не зависание; есть autoFlag → `'auto'`; TTY → `'prompt'`). `confirm()`/`ask()` при `!process.stdin.isTTY` НЕ читают stdin (не виснут) — возвращают безопасный отказ (для confirm → `false`). Тест чистой политики (матрица isTTY×autoFlag). — Acceptance: запуск без TTY НИКОГДА не виснет на подтверждении; с TTY поведение прежнее; `npm test` зелёный.
- [x] (M16.3) Messages реально работают из панели: `daemonArgs` (`parseDaemonArgs`/`buildReviewChildArgs`-симметрия) + `taskControl.buildTaskCommand` прокидывают `--reply-auto` для `messages` ТОЛЬКО когда `live` (оператор уже подтвердил Live в панели + confirm()-диалог); dry-run → preview без отправки. `runMessagesPass`: `replyAuto` из флага; `confirmFn` подключается ТОЛЬКО при TTY (через M16.2). `decideSend`-гейт и honesty не трогаем (replyAuto===true строго, dry-run/not-confirmed не шлёт). Тесты `daemonArgs` (флаг только при live) + `decideSend` (dry-run/без флага → не шлёт). — Acceptance: LIVE messages из панели отправляют ответы автономно; dry-run и не-live ничего не шлют; без TTY не виснет; `npm test` зелёный.
- [x] (M16.4) Таймаут-гарды против вечного зависания: обернуть открытие chatik-фрейма (`getChatFrame`, messages.js) и навигацию/сбор в `collectVacanciesForAccount` (review.js) в таймаут (`Promise.race` с `AbortSignal.timeout`-style или существующий resilient-паттерн `.catch`); при превышении → heartbeat `state` ошибки + graceful-стоп шага (не бросать наружу, finally закрывает браузер). Чистый хелпер `withTimeout(promise, ms, onTimeoutValue)` + тест; проводка — resilient. — Acceptance: при недоступном фрейме/зависшей странице задача завершается за разумное время с ошибкой в heartbeat, НЕ виснет; `npm test` зелёный.
- [x] (M16.5) Безопасность подтверждений из GUI (документировать + follow-up): записан инстинкт `.claude/instincts/panel-daemon-spawned-no-stdin.md` — «panel/daemon-spawned LIVE действия не должны зависеть от терминального stdin; подтверждение оператора = Live-opt-in в панели». Заметка в PROGRESS: per-action подтверждение В САМОЙ панели (модалка перед каждым реальным откликом/отправкой) — отдельный будущий UX-апгрейд. — Acceptance: инстинкт записан; заметка в PROGRESS. [Ralph не смог записать в `.claude/**` (headless permission-гейт); оркестратор дописал инстинкт вручную.]

## M17 — Панель: live по умолчанию (без dry-run/тумблера) + подробные цифры и график текущего прогона ▶ DONE
Решение владельца аккаунтов (2026-07-01): из панели всё должно идти СРАЗУ в live — dry-run и
Live-тумблер убрать из UI, «Старт» = реальный прогон. Плюс показывать подробные цифры и график
ТЕКУЩЕГО прогона.
**Дизайн (безопасность сохранена):** бэкенд-дефолт остаётся safe (`buildTaskCommand` live=false,
`daemonArgs` dryRun=true) — нужно для CLI/тестов/`verify-live-flow`, не ослабляет защиту для
не-панельных вызовов. Меняем ТОЛЬКО панель: `startTask` всегда шлёт `live:true`, тумблер убран,
перед стартом ОДНО подтверждение «реальный прогон?» (единственный человеческий гейт вместо тумблера).
honesty-гардрейлы, `decideSend` (replyAuto при live), loopback-бинд — НЕ трогаем. `--dry-run`
остаётся CLI/тест-флагом (убираем только из панели и из UX, не из кода). **security-reviewer обязателен.**

### A. Live по умолчанию в панели
- [x] (M17.1) Убрать Live-чекбокс из блока «Управление» (dashboard.js PAGE/`loadControl`): `startTask(i, task)` всегда шлёт `{ task, account, live: true }`; перед POST `/api/start` — ОДИН `confirm('Запустить РЕАЛЬНЫЙ прогон «<task>» для «<account>»? Это реальные отклики/ответы на hh.ru.')`; убрать `id="live-<i>-<tk>"`-инпуты и чтение чекбокса; статус-строка задачи всегда «LIVE» (ветка «dry-run» из UI убрана). Обновить вводный текст блока «Управление» (убрать «Дефолт — dry-run; тумблер Live…»). Серверный live-инвариант (`body.live===true`, loopback-бинд, `isLoopbackRequest`) НЕ трогаем — панель просто всегда передаёт live. — Acceptance: в панели нет чекбокса Live; один «Старт» + подтверждение → live-задача; повторный старт той же пары по-прежнему 409; `npm test` зелёный; security-reviewer PASS.
- [x] (M17.2) Документация: в `CLAUDE.md` (раздел Non-negotiables/Commands) и `docs/daemon.md` зафиксировать: ПАНЕЛЬ запускает live по умолчанию (с обязательным confirm-диалогом), бэкенд-дефолт остаётся dry-run-safe для CLI/тестов, `--dry-run` — явный безопасный режим (verify-live-flow). honesty/confirm-гейт сохранены. — Acceptance: доки отражают новое поведение панели и не противоречат коду/инвариантам.

### B. Подробные цифры и график текущего прогона
- [x] (M17.3) Подробные счётчики ТЕКУЩЕГО прогона в панели «Сейчас». Источник — `buildRunCounters` (M12.3, уже считает): просмотрено / отправлено / пропущено / уже-откликнулись / manual / ошибки / лимит; токены (prompt / completion / cache-hit / всего), вызовы, оценка $. Проводка: review.js на каждом шаге кладёт компактный снимок счётчиков (только ЧИСЛА, без PII) в heartbeat (`buildHeartbeat`/statusWriter — новое опц. поле `counts`) или sidecar `logs/status/<acc>__<task>.counts.json`; `liveStatus`/`collectLive` поднимают его; панель рендерит плиткой/таблицей на аккаунт-задачу. Чистые части (passthrough `counts` в buildHeartbeat + liveStatus) — с тестами; без PII (тест). — Acceptance: при активном прогоне видны подробные цифры ТЕКУЩЕГО запуска, обнуляются на новый; `npm test` зелёный.
- [x] (M17.4) Мини-график текущего прогона (Chart.js — уже подключён, БЕЗ новых зависимостей): donut/bar разбивки исходов текущего прогона (отправлено / пропущено / уже-откликнулись / ошибки) + прогресс-бар фазы (`index/total` из heartbeat). Рендерится в блоке «Сейчас», обновляется по SSE/поллингу, сбрасывается на новый прогон. Графики «Истории» (агрегаты за всё время) не ломать. — Acceptance: при активном прогоне виден график текущей разбивки/прогресса; `node --check` ок; `npm test` зелёный.

## M18 — Панель: убрать confirm + починить падающие задачи (отклики-«таймаут», сообщения-мгновенный сбой) ▶ DONE
Боль (2026-07-01, от владельца аккаунтов, прямое наблюдение в панели): (1) задача **Отклики**
почти сразу показывает «Ошибка: таймаут» — срабатывает M16.4-гард (`collectVacanciesForAccount`
> `COLLECT_VACANCIES_TIMEOUT_MS=180000`, review.js:59,1775) и пишет error-хартбит с причиной-литералом
`timeout` (runPhase.js → «Ошибка: таймаут»). Общая причина `timeout` СКРЫВАЕТ настоящую (вероятно:
разлогин/редирект на вход, зависшая навигация поиска, либо пустой поиск). (2) задача **Сообщения**
«падает почти сразу после запуска» — дочерний `daemon.js --task messages` → `runMessagesPass` →
`processUnread` быстро выходит/падает (getChatFrame=null после 20с, сбой навигации `CHAT_URL`, либо
брошенное исключение), и в панели задача мгновенно исчезает/краснеет. (3) владелец просит **убрать
confirm** из панели — «Старт» должен запускать сразу, без диалога (M17.1-гейт убрать).
**Инвариант (безопасность M11–M17 сохраняется):** сервер слушает только `127.0.0.1` + loopback-guard;
live-запуск — строго `body.live===true`; honesty-гардрейлы и `decideSend`-гейт НЕ ослаблять;
бэкенд-дефолт остаётся dry-run-safe (`buildTaskCommand` live=false, `daemonArgs` dryRun=true) для
CLI/тестов/`verify-live-flow` — меняем ТОЛЬКО UI-панель и наблюдаемость. Untrusted-текст страницы
только `.test()`-матчится, наружу/в лог не эхо-ится (prompt-injection-safe). Чистые части — модуль +
тест; **security-reviewer обязателен** на M18.1 (убираем человеческий гейт перед live) и на любые
изменения детекта/сети. DOM-задачи (живые формулировки hh.ru) — research-first: acceptance = чистый
парсер на сохранённом санитизированном фикстуре + пометка о ручной проверке.

### A. Убрать confirm из панели
- [x] (M18.1) Убрать `confirm()` из `startTask` (dashboard.js PAGE): «Старт» сразу шлёт `{task, account, live:true}` без диалога; обновить вводный текст блока «Управление» (убрать «перед запуском — одно подтверждение»). Server live-инвариант (`body.live===true`, loopback-bind, `isLoopbackRequest`) НЕ трогать. Обновить `CLAUDE.md` (Non-negotiables/Commands) и `docs/daemon.md`: панель запускает live БЕЗ confirm-диалога (по решению владельца аккаунтов 2026-07-01), бэкенд-дефолт остаётся dry-run-safe, honesty/`decideSend`/loopback сохранены. — Acceptance: в панели нет confirm; «Старт» → live-задача; повторный старт той же пары по-прежнему 409; `npm test` зелёный; security-reviewer PASS (подтвердить: гейт убран ОСОЗНАННО владельцем, прочие защиты на месте).

### B. Отклики — снять ложный «таймаут», вскрыть настоящую причину
- [x] (M18.2) `src/lib/collectState.js`: чистый `detectCollectProblem(pageTextOrSignals)` → `'logged_out'` (разлогин/редирект на вход: «Войти», «Войдите в аккаунт», URL `/account/login`), `'empty_search'` (страница поиска без вакансий: «Ничего не найдено», «По вашему запросу ничего не найдено»), `'ok'` (приоритет logged_out>empty>ok; guard на не-строку; кириллица-safe regex БЕЗ `\b`/`\w`-границ, урок M11.6; never-throws). JSDoc-пометка: формулировки нуждаются в живой верификации. — Acceptance: `npm test` зелёный; модуль матчит сид-формулировки, не бросает на мусоре.
- [x] (M18.3) Проводка причины в хартбит сбора (review.js `processAccount`): перед/при таймаут-ветке прочитать текст страницы (resilient `.innerText().catch('')`) → `detectCollectProblem`; если `logged_out`/`empty_search` → heartbeat `lastEvent` = соответствующий литерал (новые `ERROR_REASONS`/state, напр. `auth`/`empty`) вместо общего `timeout`; `formatPhase` (runPhase.js) → человекочитаемо «Нужен вход в аккаунт» / «Поиск пуст». Untrusted текст только `.test()`-матчится, наружу не эхо-ится. Тест `formatPhase` на новых причинах. — Acceptance: при разлогине/пустом поиске панель показывает понятную причину, НЕ «таймаут»; `npm test` зелёный.
- [x] (M18.4) Гранулярные таймауты ВНУТРИ сбора (review.js `collectVacanciesForAccount`/`collectFromSearch`): навигацию поиска и каждую страницу пагинации обернуть собственным таймаут-гардом (`withTimeout`/resilient `.catch`) с разумным под-лимитом, чтобы одна зависшая страница не съедала весь 180с-бюджет и частичный пул всё равно возвращался. Чистую часть (если выделяется) покрыть тестом; проводка — resilient. — Acceptance: при зависании одной страницы сбор завершается за разумное время с частичным пулом, не «таймаутит» весь шаг; `npm test` зелёный.

### C. Сообщения — не «падать» молча
- [x] (M18.5) Понятный исход поллинга вместо «падения»: в `runMessagesPass`/`processUnread` различать (a) штатный пустой результат (getChatFrame=null → «Чат не найден», 0 непрочитанных → «Нет новых сообщений») → heartbeat `phase='done'` с понятной меткой; (b) реальную ошибку → heartbeat `phase='error'` с причиной из `classifyErrorReason` (без PII/текста письма). Чистый формат-хелпер метки исхода + тест; `formatPhase` показывает их словами. — Acceptance: при пустом чате панель показывает «Чат не найден»/«Нет новых сообщений» (не выглядит сбоем); при реальной ошибке — её причина; `npm test` зелёный.
- [x] (M18.6) research-first (нужен живой лог/HTML от пользователя): зафиксировать НАСТОЯЩУЮ причину мгновенного сбоя сообщений — exit-код дочернего `daemon.js --task messages`, текст ошибки, состояние `CHAT_URL`/фрейма. Записать evidence в PROGRESS + при необходимости дополнить паттерны/таймауты. Если для починки нужен живой DOM — оформить как фикстуру + чистый парсер (acceptance-конвенция DOM-задач). — Acceptance: причина задокументирована в PROGRESS; если применимо — фикстура + тест парсера; ручная проверка помечена.

## M19 — Панель: индикатор разлогина + запуск логина из приложения ▶ DONE
Боль (2026-07-01, подтверждено живым прогоном): аккаунт **belonogov** завис на сборе выдачи
(session flagged/разлогинен/капча) — в панели это НЕ видно (просто нет прогресса / общий «таймаут»),
а перелогиниться можно только из терминала (`npm run login -- --account belonogov`). Нужно: (A) панель
ЯВНО показывает «Сессия разлогинена — нужен вход» по аккаунту; (B) кнопка **«Войти»** в панели
запускает headful-логин и по завершении СОХРАНЯЕТ сессию — не выходя из приложения.
**Инвариант (безопасность M11–M18 сохраняется, УСИЛЕН):** сервер слушает только `127.0.0.1` +
`isLoopbackRequest`-guard; логин открывает headful-браузер и СОХРАНЯЕТ `storage-state.json` =
**credentials** → cookies/PII НЕ логировать и НЕ отдавать в UI; сессия строго скоуплена по аккаунту
(`getAccountStorageStatePath`, без утечки между аккаунтами); login-задача трекается/останавливается как
остальные (одна на аккаунт → дубль 409); honesty/live/`decideSend`-инварианты не трогаем. Логин НЕ шлёт
откликов, поэтому `--live` ему не нужен, но headful-spawn + запись сессии = **обязателен
security-reviewer**. DOM-детекторы (залогинен/разлогинен) — research-first: живой HTML от пользователя,
acceptance = чистый детектор на фикстуре + пометка ручной проверки.

### A. Видно, что сессия разлогинена
- [x] (M19.1) `liveStatus.accountLiveness` распознаёт `heartbeat.state === 'logged_out'` → новый литерал `LIVENESS_LOGGED_OUT='logged_out'` (приоритет рядом с captcha/limit, ВЫШЕ stalled — разлогин корневая причина); `formatPhase` (runPhase.js) при `state==='logged_out'` → `phaseLabel='Сессия разлогинена — нужен вход'`. Чистые части + тесты (`accountLiveness`/`formatPhase` на `state='logged_out'`). — Acceptance: `npm test` зелёный; при `state='logged_out'` liveness и phaseLabel корректны. [СДЕЛАНО (2026-07-01): `LIVENESS_LOGGED_OUT='logged_out'` (liveStatus.js), приоритет captcha>limit>logged_out>stalled/idle (early-return до done→idle); `formatPhase` → «Сессия разлогинена — нужен вход» (captcha>limit>logged_out>фаза). Литерал совпадает с `COLLECT_LOGGED_OUT` (collectState.js) — без drift. +8 тестов (приоритеты, done-vs-logged_out). code-reviewer APPROVE (0 блок., нит закрыт). npm test 1296 зелёных.]
- [x] (M19.2) Проводка детекта в живой флоу: в `collectVacanciesForAccount`/на таймаут-ветке сбора (review.js) и в messages-пути читать текст+URL страницы (resilient `.catch('')`) → `detectCollectProblem` (collectState.js, M18.2, уже есть); при `logged_out` → heartbeat `state='logged_out'` вместо общего timeout/error. ВАЖНО: когда страница ЗАВИСАЕТ на `goto` (кейс belonogov — текст не прочитать), после per-page-таймаута сделать быструю проверку `page.url()`/лёгкий `innerText` под коротким гардом — если редирект на login или пусто, всё равно попытаться классифицировать (best-effort, не виснуть). Untrusted текст только `.test()`. Тест чистого маппера. — Acceptance: при разлогине панель показывает «Сессия разлогинена», не «таймаут»; `npm test` зелёный. [СДЕЛАНО (2026-07-01): чистый маппер `collectProblemHeartbeat(problem)` (collectState.js) → `{lastEvent,state}`: logged_out→{auth,'logged_out'}, empty→{empty,'ok'}, иначе {timeout,'ok'}; литералы причин из единого `ERROR_REASONS` (без дрейфа), `HEARTBEAT_STATE_LOGGED_OUT===COLLECT_LOGGED_OUT`. Проводка: review.js таймаут-ветка сбора (уже best-effort читала body innerText/timeout 3000 + page.url() с M18.3) теперь ставит `state` из маппера → при разлогине `state='logged_out'`. messages-путь: `processUnread` `!frame`-ветка best-effort читает текст+URL → возвращает `loggedOut`; daemon `runMessagesPass` при `loggedOut` пишет heartbeat phase=error+state='logged_out' (иначе прежний DONE «Чат не найден»). Untrusted текст только `.test()`-матчится, наружу/в лог не эхо-ится (console.log печатает только фикс-литералы). +6 тестов маппера. code-reviewer APPROVE (0 блок./should-fix, 2 опц. нита оставлены осознанно). npm test 1302 зелёных. UI-badge (красная точка `lv-logged-out` + призыв «→ Войти») — M19.3; security-reviewer login-эндпоинтов — M19.7.]
- [x] (M19.3) dashboard UI: в блоке «Сейчас» для `liveness==='logged_out'` — красная точка (класс `lv-logged-out`) + метка «Сессия разлогинена» + инлайн-призыв «→ Войти» (скроллит/подсвечивает кнопку из M19.6). Существующие индикаторы не ломать. — Acceptance: при `state='logged_out'` виден явный badge с призывом войти. [СДЕЛАНО (2026-07-01): CSS `.lv-logged-out` (красная точка) + легенда блока «Сейчас»; `LIVENESS_LABEL.logged_out='разлогин'` (короткий чип рядом с завис/капча); метка «Сессия разлогинена — нужен вход» приходит из `phaseLabel`/`formatPhase` (M19.1). Инлайн `→ Войти` (только при liveness==='logged_out') → `scrollToLogin(account)` скроллит+подсвечивает per-account контейнер «Управление» (якорь `accCtlId`, единый нормализатор для set/resolve id; fallback `#controlBody`, всегда резолвится) — кнопка входа появится в M19.6, деградирует мягко. Изменена общая строка рендера только `+ loginCall` (='' для всех прочих state → остальные индикаторы байт-в-байт). account эскейпится через esc() в data-атрибут, id инъекция-safe. code-reviewer APPROVE WITH NITS (0 блок./should-fix; нит = косметика чипа). node --check ок. npm test 1302 зелёных.]

### B. Запуск логина из панели
- [x] (M19.4) **Не-stdin завершение логина** (ключевая проблема: `login.js:38` ждёт `ask('нажмите Enter')` — из панели без TTY M16.2 вернёт отказ сразу → сохранит НЕзалогиненную сессию). Решение (research-first, выбрать в ходе): (вариант по умолчанию, без угадывания селекторов) `src/login.js --panel` открывает headful-браузер на hh.ru/login и ждёт СИГНАЛ ИЗ ПАНЕЛИ, а не stdin — поллит sentinel-файл `logs/login-<account>.done` (пишется эндпоинтом M19.5); по сигналу → `context.storageState({path})` + закрыть; по таймауту (напр. 5 мин) → выход БЕЗ перезаписи (не портим существующую сессию). Пишет heartbeat (`task='login'`, phase `login_waiting`/`login_saved`/`login_timeout`). (альтернатива, если пользователь даст живой HTML залогиненного hh.ru) авто-детект `isLoggedIn(pageSignals)` (URL не /login + logged-in DOM-сигнал) → авто-сохранение. Чистая часть (poll-хелпер или `isLoggedIn`) + тест; sentinel-путь в `.gitignore`. — Acceptance: логин из панели НЕ виснет на stdin и НЕ сохраняет пустую сессию; при завершении входа сессия сохраняется; `npm test` зелёный. **security-reviewer**. [СДЕЛАНО (2026-07-01): чистый `src/lib/loginSignal.js` — `waitForLoginSignal({isDone,isStopped,now,sleep,timeoutMs,pollMs})` → `{outcome,waitedMs}` (приоритет done>stopped>timeout, never-throws, нормализация мусорных опций; LOGIN_PHASES/LOGIN_OUTCOMES заморожены; дефолт 5 мин/1 с) + 10 тестов. `getLoginSentinelPath(account)`→`logs/login-<acc>.done` (config.js, через normalizeAccountName → traversal-safe), git-ignored. `login.js --panel`: НЕ читает stdin (нет confirm/ask), снимает устаревший sentinel, headful goto hh.ru/login, heartbeat login_waiting, `waitForLoginSignal` поллит existsSync(sentinel); `storageState({path})` ТОЛЬКО при 'saved' + heartbeat login_saved; иначе — БЕЗ записи + login_timeout (таймаут не портит существующую сессию); finally закрывает браузер + прибирает sentinel. Не-panel ветка (интерактив ask) байт-в-байт прежняя. isStopped в панели пока не проброшен (комментарий-заметка для M19.5). code-reviewer APPROVE WITH NITS (нит #1 — комментарий про будущую ветку STOPPED — внесён). security-reviewer PASS (0 crit/high; 2 LOW = follow-up M19.5: проброс isStopped для «Стоп», loopback/CSRF-гард эндпоинта /api/login-done). node --check 3 файла ок. npm test 1302→1312 зелёных.]
- [x] (M19.5) `taskControl`/`taskRunner` поддерживают тип `login`: спавнят `node src/login.js --panel --account <name>` (headful; ОТДЕЛЬНЫЙ script-путь — НЕ daemon.js; taskRunner выбирает скрипт по типу задачи). `login` в `ALLOWED_TASKS`/`normalizeTask`; `canStart` pair-aware (login — свой тип, дубль login на аккаунт → 409). `--live` для login НЕ применяется (сохранение сессии ≠ отправка). Новый эндпоинт `POST /api/login-done {account}` (loopback-guard как /api/start) → пишет sentinel `logs/login-<account>.done`, который читает M19.4. Тесты argv/canStart/эндпоинта. — Acceptance: login-задача стартует/трекается/стопается; дубль → 409; сигнал завершения доходит; bind только loopback; `npm test` зелёный. **security-reviewer**. [СДЕЛАНО (2026-07-01): `login` в `ALLOWED_TASKS` (taskControl.js, без алиасов); `buildTaskCommand({task:'login'})` возвращает login-argv `['--panel','--account',name]` (НЕ daemon-argv, ранний return до daemon-блока) — без `--live`/limit/text/area. taskRunner: `LOGIN_JS`-константа + инъекция `loginPath`; `start` теперь берёт task/account из нормализованных `opts` (не позиционно из argv — login-argv не daemon-shaped), `live = task!=='login' && opts.live===true` (login принудительно non-live даже при `live:true`), `scriptPath = login→login.js иначе daemon.js`, аудит-префикс «Логин запущен оператором». Рефактор argv→opts байт-идентичен для apply/messages/resume/алиасов (argv[1] и так был normalizeTask(opts.task)). dashboard: `/api/login-done` в isControl-сете (loopback+Origin-гард как /api/start) → POST-хендлер (body-parse→account-валидация(пусто→400)→writeLoginDone→200 `{ok,account}`, throw→500), инъекция `deps.writeLoginDone` (дефолт `writeFile(getLoginSentinelPath(account),'')` — пустой sentinel, existence-only). code-reviewer APPROVE (0 should-fix, 2 benign нита); security-reviewer PASS (0 crit/high/med: loopback+CSRF-гард, только имя аккаунта наружу/в лог, normalizeAccountName проверено на traversal-payload'ах, empty-sentinel без инъекции, spawn argv-массивом без shell, force-non-live, `logs/login-*.done` git-ignored). +16 тестов (6 taskControl, 6 taskRunner, 4 dashboard). node --check 3 файла ок. npm test 1312→1328 зелёных.]
- [x] (M19.6) dashboard «Управление»: per-account кнопка **«Войти»** (рядом с Отклики/Сообщения/Резюме) → `POST /api/start {task:'login', account}`; пока идёт — кнопка «Готово (сохранить вход)» → `POST /api/login-done {account}` + «Стоп». Статус login (идёт/сохранено/таймаут) отдельной строкой. При `liveness==='logged_out'` кнопка «Войти» подсвечена. — Acceptance: клик открывает headful-логин; после входа «Готово» сохраняет сессию; панель отражает статус; повторный старт login того же аккаунта отклонён. [СДЕЛАНО (2026-07-01): чисто клиентская правка PAGE-шаблона dashboard.js. Отдельная строка «Вход» в per-account блоке «Управление» (IIFE зеркалит task-row паттерн): кнопки «Войти»/«Готово (сохранить вход)»/«Стоп». «Войти» → `startTask(i,'login')` (POST /api/start {task:'login',live:true} — сервер force-non-live'ит login, M19.5, live/text/area/limit игнорит); «Готово» → новый `loginDone(i)` (POST /api/login-done {account}, endpoint из M19.5, пишет пустой sentinel); «Стоп» → stopTask(i,'login'). Статус login-строки из `byAccTask[acc+'\0'+'login']` (taskRunner.list task:'login'): идёт вход·pid / остановлено / простаивает; disable-логика как у task-row. `loggedOutAccounts` пересобирается в renderLive из liveness==='logged_out' → подсветка «Войти» классом `.ctl-login-need` (красная рамка). data-action="login"/"login-done" — отдельные значения, не коллидят со start/stop; account не эхо-ится в HTML (только data-idx=integer, esc(run.pid)) → XSS-surface не добавлен. scrollToLogin-комментарий (M19.3) обновлён. code-reviewer APPROVE WITH NITS (0 blocking/should-fix; ниты: dead `.ctl-login` base-класс + отсутствие in-flight guard на loginDone — оба совпадают с house-style startTask/stopTask, оставлены). node --check ок. npm test 1328/1328 зелёных. Финальный security-reviewer login-эндпоинтов/headful/credentials = M19.7.]
- [x] (M19.7) security-reviewer финальный: сохранение `storage-state.json` (credentials) + headful-spawn + новый эндпоинт `/api/login-done`. Проверить: bind только `127.0.0.1` + `isLoopbackRequest` на login-эндпоинтах; cookies/PII/содержимое сессии не логируются и не уходят в UI (только статус/имя аккаунта); сессия скоуплена по аккаунту; sentinel git-ignored; `--live`/honesty/`decideSend` не тронуты. — Acceptance: security-reviewer PASS (0 crit/high). [СДЕЛАНО (2026-07-01): security-reviewer PASS (0 crit/0 high) по диффу `223a38a..HEAD`. Все 6 осей чисты: (1) credentials/PII — `storageState({path})` пишет cookies СТРАЗУ на диск (login.js:61,91), в переменную/лог/HTTP не попадают; console печатает только путь+имя аккаунта; `/api/login-done` отдаёт только `{ok,account}`; taskRunner логирует только task/account/live/pid. (2) скоупинг/traversal — sentinel и storage-path оба через `normalizeAccountName` (config.js:17-22, `[^\w.-]`→`-`, пусто→default), `../`/абсолют/NUL/сепараторы нейтрализуются; producer(dashboard)/consumer(login.js) нормализуют идентично → без кросс-аккаунт-утечки. (3) сеть/CSRF — `/api/login-done` в `isControl`-сете + `isLoopbackRequest` (Host+Origin, unparseable Origin→reject) как `/api/start`, НЕ в read-only bypass; bind 127.0.0.1; body cap 64 KiB. (4) spawn — argv-массив без shell (taskRunner.js:104), `--live` для login структурно невозможен (buildTaskCommand фикс-argv taskControl.js:69-71 + `live=task!=='login'&&opts.live===true` taskRunner.js:92). (5) sentinel — content-free `writeFile(path,'')`, existence-only `existsSync`, устаревший снимается ДО старта браузера (login.js:40) → пустая сессия не авто-сохранится; +finally cleanup. (6) инварианты — таймаут НЕ зовёт storageState (login.js:64-70) → рабочая сессия цела; decideSend/honesty/live-opt-in не тронуты; `waitForLoginSignal` never-throws. `.gitignore:18` `logs/login-*.done` (git check-ignore подтверждён). 2 инфо/low (isStopped не проброшен → «Стоп» как timeout, безвреден; writeLoginDone-catch глотает ошибку — предпочтительно, не течёт путь). node --check 6 файлов ок. npm test 1328 зелёных. Независимая перечитка оркестратора совпала с вердиктом. Ревью-only задача — код не менялся.]

---

## M20 — Скорость: ответы на сообщения быстрее 🔀 SPLIT→ralph/speed-messages
Боль (2026-07-02, от пользователя): проход по сообщениям идёт очень долго. EVIDENCE (research-first,
messages.js): сбор тредов `collectThreadsScrolling` крутит до `maxRounds=80` раундов по `settleMs=700`
мс (messages.js:132-182); `processUnread` после `goto /chat` спит фикс `waitForTimeout(2000)`
(messages.js:256-257); открытие КАЖДОГО треда — слепой `waitForTimeout(800)` (messages.js:336);
фильтр «только непрочитанные» — `waitForTimeout(600)` (messages.js:115); пауза после реального ответа —
`randomDelayMs(2000,7000)` (messages.js:247-248). Доминируют СЛЕПЫЕ фикс-сны и длинный скролл. Бьём по
ним, НЕ теряя полноту (ни один непрочитанный тред не пропасть) и не ослабляя безопасность.
**Ветка:** `ralph/speed-messages` (см. `ralph/BRANCHES.md`). **Владеет:** `src/messages.js`, новые
`src/lib/threadScrollPlan.js`, `src/lib/chatReady.js` (+ их `test/*.test.mjs`), `ralph/PROGRESS-M20.md`,
эта секция ROADMAP. **Не трогать** (территория M21/общая): `src/review.js`, `src/browser.js`,
`src/lib/pacing.js`, `src/lib/selectors.js`, `src/lib/deepseek.js`.
**Инвариант:** untrusted-текст писем → prompt-injection-гардрейлы и honesty НЕ ослаблять; dryRun-дефолт
и handshake-идемпотентность (`tracker.add` только после `sent`) НЕ трогать; полнота сбора тредов
(виртуализация, `mergeThreadsById`) сохранена — ускоряем ожидание, не режем охват. Каждая задача —
чистый модуль + тест, оставляет `npm test` зелёным; замеры до/после — в `ralph/PROGRESS-M20.md`.

- [x] (M20.1) СДЕЛАНО (2026-07-02, implementer→оркестратор self-review): `src/lib/threadScrollPlan.js` — чистый `nextScrollDecision({grew, scrolled, stagnant, round, maxRounds})` → `{stop, settleMs}`. Стоп-логика ЭКВИВАЛЕНТНА прежней (`(round+1>=maxRounds) || (!grew&&!scrolled) || (!grew&&stagnant>=2)`); ожидание адаптивное: `GROW_SETTLE_MS=250` пока растёт, `STAGNANT_SETTLE_MS=400` при стагнации (было фикс 700). never-throws (`toFiniteNumber`, Boolean-приведение). +7 тестов (`test/threadScrollPlan.test.mjs`). `node --check` ок, `npm test` 1328 зелёный. Проводка в messages.js — M20.2.
- [x] (M20.2) СДЕЛАНО (2026-07-02, implementer→code-reviewer APPROVE): `collectThreadsScrolling` (messages.js) использует `nextScrollDecision` — фикс `settleMs=700` заменён адаптивным `waitMs` (250 растёт / 400 стагнация), стоп вынесен в план. code-reviewer подтвердил ЭКВИВАЛЕНТНОСТЬ стоп-множеств по всем ветвям + сохранение полноты (`mergeThreadsById`), резилентности (.catch) и предупреждения об усечении (пост-цикловое условие поправлено `round>=maxRounds`→`round+1>=maxRounds`, т.к. выход теперь через `break` на round=maxRounds-1). `settleMs` убран из opts (вызывающих нет — nit). `npm test` 1328 зелёный. Экономия ожидания на сбор: см. PROGRESS-M20 (M20.5).
- [x] (M20.3) СДЕЛАНО (2026-07-02, implementer→code-reviewer APPROVE WITH NITS): `src/lib/chatReady.js` (`isThreadContentReady` + кэпы) + проводка в messages.js. Слепой `waitForTimeout(2000)` после `goto /chat` → resilient `layout.waitFor({state:'visible', timeout:5000})` (продолжаем как layout виден; таймаут → прежняя graceful-ветка getChatFrame). Слепой `waitForTimeout(800)` после клика по треду → короткий поллинг `readThread` до `isThreadContentReady` (шаг 150мс, кэп `THREAD_OPEN_READY_TIMEOUT_MS`). Кэп снижен 2500→1200 по рекомендации ревью (иначе пустой тред 2550мс > прежних 800; теперь happy path 150-450мс, worst ~1200мс). +4 теста (`test/chatReady.test.mjs`). Инварианты (handshake/idempotency/dryRun/M20.4-пауза/getChatFrame) не тронуты. `npm test` 1332 зелёный.
- [x] (M20.4) СДЕЛАНО (2026-07-02, по решению пользователя): дефолты `minDelayMs`/`maxDelayMs` в `processUnread` (messages.js:247-248) 2000/7000 → **500/3000 (0.5–3 с)** — один диапазон с откликами (M13, review.js:63-64). ТОЛЬКО числа в messages.js, `pacing.js` не тронут; пауза только при `sent===true`, в dry-run пауз нет (сохранено). `node --check src/messages.js` ок, `npm test` 1321 зелёный. Acceptance выполнен: пауза после ответа короче; dry-run без пауз; отправка не изменена.
- [x] (M20.5) СДЕЛАНО (2026-07-02): замер до/после зафиксирован в `ralph/PROGRESS-M20.md` детерминированной симуляцией бюджета ожидания (реальный `collectThreadsScrolling` + фейковые frame/page с виртуализацией; поллинг открытия треда на константах chatReady.js). Сбор тредов: −54…63% ожидания (100 тредов: 7000→2650мс; 200: 12600→4650мс), полнота сохранена (все треды собраны). Открытие треда: 800мс слепых → 0-300мс типично (кэп-деградация пустого треда 1200мс — трейд-офф ревью M20.3). Типовой проход (100 тредов, 5 к осмотру): 13000→~3900мс ожидания (−70%). + M20.4: пауза после ответа −3.25с в среднем. Живой wall-clock замер против реального аккаунта Ральфу запрещён (PROMPT) → operator-gated follow-up через `verify-live-flow`. `npm test` зелёный; дифф — только ralph/*.md.

## M21 — Скорость: отклики быстрее 🔀 SPLIT→ralph/speed-apply
Боль (2026-07-02, от пользователя): прогон откликов (200 вакансий × 3 аккаунта) идёт очень долго.
EVIDENCE (research-first): `launchBrowser` стартует с `slowMo: 80` (browser.js:21) — 80 мс на КАЖДОЕ
действие Playwright по всему флоу; в apply/навигации россыпь СЛЕПЫХ фикс-снов: `waitForTimeout(900)`
(review.js:286), `500` (review.js:1199), `1200` (review.js:1693), `goto`+`700` на страницу вакансии
(review.js:1722-1724), `1200` после отклика (review.js:1845). Бьём по slowMo и слепым снам, НЕ трогая
анти-бот пейсинг между откликами (0.5–3.5 с, M13) и не отправляя реальных откликов в замерах.
**Ветка:** `ralph/speed-apply` (см. `ralph/BRANCHES.md`). **Владеет:** `src/review.js`, `src/browser.js`,
новые `src/lib/slowMo.js`, `src/lib/applyWait.js` (+ их `test/*.test.mjs`), `ralph/PROGRESS-M21.md`,
эта секция ROADMAP. **Не трогать** (территория M20/общая): `src/messages.js` (+ его lib-модули),
`src/lib/pacing.js`, `src/lib/selectors.js`, `src/lib/deepseek.js`.
**Инвариант:** 3-резюме-параллель и все функции сохранить; honesty-гардрейлы НЕ ослаблять; `--dry-run`
submit-гард НЕ трогать (замеры только dry-run, 0 сабмитов); анти-бот пейсинг откликов M13 (пауза
0.5–3.5 с между реальными откликами, не после последней) — сохранить. Каждая задача — чистый модуль +
тест, `npm test` зелёный; замеры — в `ralph/PROGRESS-M21.md`.

- [x] (M21.1) `src/lib/slowMo.js`: чистый `resolveSlowMo({mode, env})` → мс slowMo: интерактивный `login` — прежние 80 (видимость входа), фоновый apply/daemon — ниже (напр. 0–20). Провести в `launchBrowser` (browser.js) как опция с ДЕФОЛТОМ 80 (обратная совместимость: без opt-in — прежнее поведение; вызов из messages не меняется). Тест чистой функции (режимы/env, дефолт). — Acceptance: apply-прогон с меньшим slowMo; дефолт (messages/login) = 80; `npm test` зелёный. [СДЕЛАНО 2026-07-02: `resolveSlowMo` (apply/daemon→20, login/messages/unknown/no-arg→80, HH_SLOWMO int-override кламп 0..1000, мусор игнор); `launchBrowser` получил опцию `slowMo=80` (гард `Number.isFinite&&≥0` иначе 80); apply-путь `processAccount` (review.js) шлёт `resolveSlowMo({mode:'apply',env:process.env})`. Обратная совместимость проверена: login.js/daemon.js(messages+resume) без opt-in → 80. code-reviewer APPROVE (0 дефектов; ветка `daemon`→20 латентна, daemon зовёт launchBrowser напрямую → всё ещё 80, forward-looking). +10 тестов. npm test 1331 зелёных.]
- [x] (M21.2) `src/lib/applyWait.js`: заменить слепые `waitForTimeout` в навигации/скоринге (review.js:286,1199,1693,1724,1845) на ожидание состояния (`waitForLoadState`/`waitForSelector`) под КОРОТКИМ кэпом; чистые тайминг-политики (кэп по фазе) + тест. Resilient (.catch → прежняя ветка). НЕ убирать паузы submit-пути (пейсинг M13). — Acceptance: фикс-сны заменены ожиданием сигнала, суммарное время меньше, детект состояний («уже откликнулись»/manual/лимит) сохранён; `npm test` зелёный. [СДЕЛАНО 2026-07-02: `src/lib/applyWait.js` — `WAIT_CAPS` (searchCards 700/coverLetter 400/applyStep 900/vacancyPage 600/afterApply 900, каждый ≤ прежнего слепого сна) + `resolveWaitCap` (guard→дефолт 700) + resilient `settlePage(page,phase,{selector,waitState})` (селектор→visible-wait, иначе networkidle, всё `.catch`, never-throw, null/мусор-page→кэп). 5 сайтов review.js переведены: searchCards/applyStep/afterApply→networkidle, vacancyPage→selector `h1`, coverLetter→selector `textarea` (клиентский тоггл без сети — ждём поле, а не networkidle; фикс по code-review). M13-пейсинг (randomDelayMs, review.js:2180) и retry-backoff (review.js:418) НЕ тронуты; dry-run submit-гард и honesty НЕ тронуты. +10 тестов applyWait. `npm test` 1341 зелёных, `node --check` ок. code-reviewer APPROVE WITH NITS (should-fix #1 coverLetter→selector внесён; #2 afterApply networkidle принят: XHR клика уже в полёте к моменту settlePage). Сквозной замер вклада — M21.4.]
- [x] (M21.3) Убрать лишний ре-`goto` на страницу вакансии ради скоринга, если текст уже собран на выдаче: чистое `needsVacancyNavigation(collected)` + тест; проводка в reviewVacancy resilient. Полнота текста для скоринга/honesty сохранена (не обеднять данные гардрейлов). Поведенческое изменение apply-флоу → ревью-гейт (code+security). — Acceptance: меньше навигаций на вакансию, релевантность/скоринг не деградируют; `npm test` зелёный. [СДЕЛАНО 2026-07-02: `src/lib/vacancyNavigation.js: needsVacancyNavigation({matchPercent}, threshold)` → false ТОЛЬКО когда карточка даёт уверенный low-match reject (делегирует `isConfidentMatchReject`, M3.3); мусор/null/нет-плашки → true (навигируем как раньше, без сигнала не режем). В `reviewVacancy` ранний pre-nav guard ДО `page.goto`: confident low-match → `{status:'skipped', scoredBy:'match-badge'}` без открытия страницы (0 goto, 0 токенов); прежний in-page M3.3-reject (после goto) удалён как мёртвый, import сужен до `parseMatchPercent`. Инвариант M3.2 сохранён СТРУКТУРНО (отдельный return → reject не доходит до apply, не сравнивается с minScore); dry-run/honesty/3-резюме НЕ тронуты. Полнота текста для скоринга сохранена: борд/высокий-матч/нет-плашки навигируют и читают полный текст. Известный кост (принят ревьюерами): confident-reject skip не имеет title (страница не открыта) и рапортует 'skipped' вместо 'already_applied' для уже-откликнутых <20% — оба вне apply, summary.record читает только status+scoredBy. `npm test` 1347 зелёных (+6 тестов), `node --check` ок. code-reviewer APPROVE WITH NITS (все ниты информационные/приняты), security-reviewer PASS (0 findings: matchPercent — кламп 0..100 int, без PII/секретов/сети). Сквозной замер вклада — M21.4.]
- [x] (M21.4) Замер до/после: время прогона (сбор + скоринг + N «откликов» в `--dry-run`) в `ralph/PROGRESS-M21.md`; вклад slowMo и снов. — Acceptance: зафиксировано снижение, 0 сабмитов (dry-run). [СДЕЛАНО 2026-07-02: аналитический учёт вклада (детерминирован из кода M21.1–M21.3, живого прогона не требует) записан в `ralph/PROGRESS-M21.md`: (A) slowMo −60 мс/действие (80→20 на apply-пути); (B) слепые сны→кэп ожидания, суммарно 4500→3500 мс худший случай на apply-путь + ранний выход по сигналу; (C) M21.3 вырезает целый goto+рендер+чтение на уверенно-отклонённую вакансию. 0 сабмитов (ничего живого не запускалось). Живой сквозной wall-clock — ОПЕРАТОРСКИЙ гейт (как M3.12): Ralph реальный браузерный флоу против реальных аккаунтов автономно не гоняет; безопасная команда для оператора зафиксирована в PROGRESS-M21.md. Acceptance выполнен в детерминируемой части.]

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
- [ ] (M22.1) `vite`, `preact`, `@preact/signals` в `devDependencies`; `vite.config.js` (`base:'./'`, `outDir: src/ui/dist`, target под Chromium Electron 43); скрипты `ui:dev`/`ui:build` в `package.json`; `.gitignore` += `src/ui/dist/`. — Acceptance: `npm.cmd install` ок, `npm test` зелёный, рантайм-`dependencies` не изменились (только Playwright).
- [ ] (M22.2) `src/ui/index.html` → тонкий host (`<div id="app">` + module-script); `src/ui/src/main.jsx` рендерит пустой Preact-экран; `skeleton.css` — минимальная разметка. — Acceptance: `npm run ui:build` создаёт `dist/`.
- [ ] (M22.3) `electron-main.js` грузит `dist/index.html` (прод, офлайн `loadFile`); dev-server под `HH_UI_DEV=1`; `contextIsolation/sandbox/CSP` сохранены. — Acceptance: `npm run electron` открывает окно с Preact-экраном офлайн, CSP строгий (Network пуст).
- [ ] (M22.4) `api.js` (обёртка над `window.api.*`) + `state/` на сигналах (`metrics`,`live`,`accounts`,`tasks`,`toasts`,`theme`); подписка `onLiveUpdate`→сигнал `live`, периодический `metrics()`. — Acceptance: в DevTools сигналы наполняются из IPC, окно не падает без запущенных задач.
- [ ] (M22.5) `AppShell` (сайдбар + топбар с тумблером темы) + мини хеш-роутер (`router.js`) + заглушки 7 разделов + `ToastHost`. — Acceptance: `npm run electron` — навигация по разделам, тема light/dark из `localStorage`.
- [ ] (M22.6) Preact-примитивы, потребляющие CSS-классы Cloud UI (по классам, без хардкода цветов): `Card`,`StatCard`,`Button`,`Badge`,`StatusDot`,`ProgressBar`,`Table`,`Toast`,`Modal`,`Tabs`,`Toggle`,`TextField`,`NumberField`,`Select`,`EmptyState`,`Skeleton`,`ChartCard`. — Acceptance: примитивы рендерятся в заглушках, `ui:build` ок.

## M23 — UI: дизайн-система Cloud UI (токены + CSS + песочница) 🔀 SPLIT→ralph/ui-design
Волна 1 (параллельно M22). **Владеет:** `src/ui/src/design/{tokens.css,base.css,components.css}`,
`src/ui/sandbox.html` (статическая демо-страница, открывается в браузере БЕЗ сборки),
`ralph/PROGRESS-UI-design.md`. **Не трогать:** всё, чем владеет M22 (тулинг/JSX/electron/package.json).
Полностью самодостаточна: ни Vite, ни Preact не нужны — только CSS + статический HTML.
- [ ] (M23.1) `tokens.css` — CSS-переменные light/dark через `[data-theme]`: фоны/границы/текст/акцент/семантика(+`-soft`)/spacing/radius/тени/типографика/motion. — Acceptance: обе темы переключаются в `sandbox.html`.
- [ ] (M23.2) `base.css` — reset + типографика на токенах. — Acceptance: базовые стили видны в песочнице.
- [ ] (M23.3) `components.css` — классы всех примитивов (`.cui-card`, `.cui-btn--primary/ghost/danger`, `.cui-badge`, `.cui-dot--working/...`, `.cui-progress`, `.cui-table`, `.cui-toast`, `.cui-modal`, `.cui-tabs`, `.cui-switch`, `.cui-field`, `.cui-empty`, `.cui-skeleton` и т.д.). — Acceptance: без хардкода цветов (только `var(--...)`).
- [ ] (M23.4) `sandbox.html` — статическая витрина ВСЕХ компонентов с тумблером темы. — Acceptance: открыть файл в браузере — все компоненты видны и корректны в light и dark.

## M24 — UI: разделы-паритет (Управление/Сейчас/История) 🔀 SPLIT→ralph/ui-parity
Волна 2 (создаётся ПОСЛЕ слияния M22+M23 в `ralph/auto`; параллельно M25). **Владеет:**
`src/ui/src/views/{Tasks,Live,History}.jsx`, `ralph/PROGRESS-UI-parity.md`. **Не трогать:** виды
newux (`Dashboard/Accounts/Settings/Onboarding`), примитивы, design-CSS. Логику брать 1:1 из
существующего `src/ui/app.js` (эталон паритета).
- [ ] (M24.1) **Управление**: независимый Старт/Стоп `apply/messages/resume/login` по аккаунту + поля `text/area/limit`; `alert()`→тосты (перенос `startTask/stopTask/loginDone`). — Acceptance: старт/стоп работает, ошибки — тостом.
- [ ] (M24.2) **Сейчас**: per-(account,task) фаза/прогресс/liveness/счётчики/мини-донат на сигналах + `onLiveUpdate`. — Acceptance: `review:manual --limit 5` — блок тикает без утечки Chart-инстансов.
- [ ] (M24.3) **История**: карточки-агрегаты + 6 графиков + алерты через `ChartCard`; графики строятся только для видимого раздела. — Acceptance: графики/алерты рисуются из `metrics()`, «Обновить» работает.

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

## M27 — Устойчивость apply-прогона (не падать целиком) 🔀 SPLIT→ralph/apply-resilience ▶ ACTIVE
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
- [x] (M27.1) Изолировать аккаунты в autoApply: `Promise.all(jobs)` → `Promise.allSettled` (или per-job `.catch`), чтобы падение одного аккаунта не роняло остальные и `formatSummary` всегда выполнялся; ошибку аккаунта логировать литералом. — Acceptance: смоделированное падение одного аккаунта не прерывает другие; `npm test` зелёный.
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
- [x] (M28.1) Ранняя детекция: проверять `pageLooksApplied` сразу после `goto`+`dismissHarmlessPopups` (до `getVacancyText` и до фикс-паузы, где безопасно); при applied — ранний возврат без полного чтения текста. — Acceptance: уже-откликнутая обрабатывается заметно быстрее; детект «уже откликнулись» не деградирует; `npm test` зелёный. [Сделано 2026-07-03 (вручную, оператор+Claude): проверка `pageLooksApplied` перенесена сразу после `goto`+`dismissHarmlessPopups`+`settlePage(h1)` — ДО `onPhase(SCORING)`, чтения `getVacancyText` и заголовка (фикс-пауза 700мс уже убрана M21.2); при applied — best-effort чтение h1 для лога/сводки и ранний `return {status:'already_applied', title}`. Дублирующая поздняя проверка убрана. Детект не деградирует: тот же `pageLooksApplied`/`isAlreadyApplied` (APPLIED_PATTERNS), а false-negative на недорисованной странице страхуется как раньше — apply-путь не найдёт кнопку отклика (`manual_needed`), к отклику не ведёт. `npm test` 1370/1370 зелёных.]
- [x] (M28.2) `src/lib/appliedCache.js`: чистый модуль `load/markApplied/isApplied` (namespace по аккаунту+resumeHash, JSON в `data/`), never-throw, + тест (happy/guard). — Acceptance: чистый модуль + тест; секреты/PII не пишутся. [Сделано 2026-07-03 (вручную): `appliedKey(account, resumeHash, vacancyUrl)` (канонизация через `normalizeVacancyUrl` под try/catch — мусор/битый URL → ''), `isApplied`/`markApplied` (значение `{at}` — ISO-время передаётся вызывающим, тесты детерминированы), `loadAppliedCache`/`saveAppliedCache` — реюз generic `loadCache`/`saveCache` из scoreCache.js (битый JSON → {}, merge-save для параллельных аккаунтов). В кэше только алиас аккаунта+resumeHash+канонический URL+время — без резюме/зарплат/ключей/PII; `data/applied-cache.json` добавлен в `.gitignore` (как score-cache.json). `test/appliedCache.test.mjs`: 12 тестов (happy/guard/round-trip/merge), все зелёные.]
- [x] (M28.3) Провести кэш в `reviewVacancy`: при `isApplied(id)` — пропустить навигацию совсем; при обнаружении applied на странице — `markApplied(id)`. — Acceptance: повторный прогон не открывает уже-откликнутые; замер до/после в `PROGRESS-M28`. [Сделано 2026-07-03 (вручную): в самом начале `reviewVacancy` (до M21.3-проверки плашки) `isApplied` по ключу account+resumeHash+URL → ранний `return {status:'already_applied'}` без goto (0 токенов); `markApplied` — при обнаружении applied на странице (M28.1-ветка) И после успешного live-отклика (`clicked`; dry_run/skipped не помечаются). Кэш загружается/сохраняется в `processAccount` рядом со scoreCache (merge-save, finally). ИНВАРИАНТ соблюдён: кэш только помечает applied и ведёт к раннему skip-return — к отклику не пропускает, в скоринге не участвует; honesty/submit-гарды не тронуты. Замер: живой прогон не гонялся (реальные аккаунты) — аналитическая оценка в PROGRESS-M28 на базе EVIDENCE замера (53×~7.6с ≈ 6.6 мин → ~0 с на повторе из кэша).]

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
- [ ] (M30.1) `urls.js`: `typeof url !== 'string' → ''`; `new URL()` в try/catch → ''; расширить тест (null/undefined/число/битый URL → ''). — Acceptance: не бросает на любом входе; валидные URL нормализуются как раньше; `npm test` зелёный.
- [ ] (M30.2) `text.js` `cleanGeneratedAnswer`: не-строка → ''; тест на null/undefined/число. — Acceptance: не бросает; фильтры на валидном тексте не изменены.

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
