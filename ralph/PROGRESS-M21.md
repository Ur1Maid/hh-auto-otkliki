# PROGRESS — M21 (Скорость: отклики) · ветка ralph/speed-apply

> Прогресс и замеры до/после ТОЛЬКО по майлстоуну M21. Отдельный файл (не общий
> `ralph/PROGRESS.md`), чтобы не конфликтовать с параллельной веткой `ralph/speed-messages`.
> Формат строки: `YYYY-MM-DD (M21.x) что сделано — что прогнал — результат`.

<!-- Ralph дописывает строки ниже. -->

2026-07-02 (M21.1) `src/lib/slowMo.js` (resolveSlowMo: apply/daemon→20, login/messages/unknown→80, HH_SLOWMO int-override кламп 0..1000) + опция `slowMo=80` в launchBrowser (обратно-совместима, гард на нечисло) + проводка в apply-путь processAccount (review.js) — прогнал `node --check` (browser/review/slowMo ок), `npm test` → 1331 pass / 0 fail (+10 тестов slowMo), code-reviewer APPROVE (0 дефектов). Результат: фоновый apply-прогон стартует браузер со slowMo 20 мс вместо 80 (−60 мс на каждое действие Playwright); login/messages/resume не изменены (80). Сквозной замер вклада — в M21.4.
2026-07-02 (M21.2) `src/lib/applyWait.js` (WAIT_CAPS по фазам + resolveWaitCap + resilient settlePage: селектор→visible-wait / иначе networkidle, всё `.catch`, never-throw) заменил 5 слепых `waitForTimeout` в review.js на ожидание сигнала под кэпом: searchCards 900→≤700(networkidle), coverLetter 500→≤400(selector `textarea`), applyStep 1200→≤900(networkidle), vacancyPage 700→≤600(selector `h1`), afterApply 1200→≤900(networkidle). M13-пейсинг (review.js:2180) и retry-backoff (review.js:418) НЕ тронуты; dry-run/honesty НЕ тронуты. Прогнал `node --check` (review/applyWait ок), `npm test` → 1341 pass / 0 fail (+10 тестов applyWait). code-reviewer APPROVE WITH NITS: should-fix #1 (coverLetter networkidle не даёт ожидания на клиентском тоггле) исправлен на selector-wait; #2 (afterApply networkidle) принят — XHR клика уже в полёте к моменту settlePage. Результат: худший случай суммарного ожидания на apply-путь 4500→3200 мс + ранний выход по сигналу (обычно намного меньше). Сквозной замер — M21.4.
