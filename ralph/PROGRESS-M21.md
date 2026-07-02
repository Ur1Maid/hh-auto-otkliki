# PROGRESS — M21 (Скорость: отклики) · ветка ralph/speed-apply

> Прогресс и замеры до/после ТОЛЬКО по майлстоуну M21. Отдельный файл (не общий
> `ralph/PROGRESS.md`), чтобы не конфликтовать с параллельной веткой `ralph/speed-messages`.
> Формат строки: `YYYY-MM-DD (M21.x) что сделано — что прогнал — результат`.

<!-- Ralph дописывает строки ниже. -->

2026-07-02 (M21.1) `src/lib/slowMo.js` (resolveSlowMo: apply/daemon→20, login/messages/unknown→80, HH_SLOWMO int-override кламп 0..1000) + опция `slowMo=80` в launchBrowser (обратно-совместима, гард на нечисло) + проводка в apply-путь processAccount (review.js) — прогнал `node --check` (browser/review/slowMo ок), `npm test` → 1331 pass / 0 fail (+10 тестов slowMo), code-reviewer APPROVE (0 дефектов). Результат: фоновый apply-прогон стартует браузер со slowMo 20 мс вместо 80 (−60 мс на каждое действие Playwright); login/messages/resume не изменены (80). Сквозной замер вклада — в M21.4.
