---
name: playwright-click-needs-explicit-timeout
confidence: 0.9
created: 2026-07-04
tags: [playwright, hh-ru, timeouts, popups]
---

# Action
В best-effort Playwright-коде (закрытие попапов, необязательные клики) ВСЕГДА давай
`click({ timeout: <короткий> })` явно. Дефолтный таймаут click — 30 секунд ожидания
actionability; `.catch(() => {})` скрывает не сбой, а 30-секундное ЗАВИСАНИЕ. Паттерн
`isVisible() → click()` особенно коварен: isVisible не ждёт и возвращает true, а клик
перекрытого/нестабильного элемента ждёт полный дефолтный бюджет.

# Evidence
«Отклики не работают, сбор обрывается на 20» (2026-07-04): dismissHarmlessPopups в
src/browser.js кликал кнопки попапов без timeout. На страницах 2+ выдачи всплывал виджет
с перекрытой кнопкой из списка harmless-лейблов → каждый loadSearchPage висел 30с →
withTimeout(30с) срубал страницу → ретраи ×3 тоже висли → сбор возвращал только первые
20 вакансий (сплошь already_applied), прогон «закрывался без откликов». Изолированные
диаги НЕ воспроизводили (виджет не успевал всплыть за короткую сессию) — поймано только
пошаговым таймингом внутри prod-прогона: `goto=1201мс popups=32616мс`. Фикс:
`click({ timeout: 2000 })` — best-effort клик либо проходит быстро, либо быстро сдаётся.

# Examples
```js
// WRONG — .catch скрывает 30-секундное зависание, не только сбой:
if (await button.isVisible().catch(() => false)) {
  await button.click().catch(() => {});
}
// RIGHT — best-effort клик обязан быстро сдаваться:
if (await button.isVisible().catch(() => false)) {
  await button.click({ timeout: 2000 }).catch(() => {});
}
```
Диагностический приём: пошаговые тайминги внутри реального прогона (console.log
`step=NNмс`) находят виснущий шаг, который изолированный replay не воспроизводит.
См. [[hh-chatik-unread-filter-races-collection]] (гонки живого DOM), тот же вывод:
верить только замеру в prod-контексте.
