---
name: hh-captcha-pauses-in-place
confidence: 0.9
created: 2026-08-05
tags: [playwright, hh-ru, captcha, control-flow, security]
---

# Action

При CAPTCHA на trusted URL hh.ru `/account/captcha` ставь автоматизацию на бессрочную пассивную паузу в той же странице или popup: не делай reload/goto/click/fill. После двух стабильных clear samples продолжай с новым DOM и проверкой vacancy. Завершить паузу может только Stop или закрытие браузера; `backurl` не логируй.

# Evidence

`src/lib/captchaPause.js:13-31` не имеет внутреннего таймаута и требует два стабильных clear samples; `src/review.js:2394-2431` сохраняет heartbeat во время паузы и после решения, затем обновляет DOM; `src/browser.js:88-95` оставляет только allowlisted apply-flow или trusted CAPTCHA popup; `test/captchaPause.test.mjs:34-78` проверяет ожидание, сброс streak и отсутствие таймаута.

# Examples

- Пауза: `https://hh.ru/account/captcha` или `https://m.hh.ru/account/captcha/`.
- Не CAPTCHA: `https://hh.ru/vacancy/123?backurl=%2Faccount%2Fcaptcha` — внешний query вакансии, не trusted CAPTCHA URL.
