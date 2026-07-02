# PROGRESS — M27 (ralph/apply-resilience): устойчивость apply-прогона (не падать целиком)

Ветка от свежего `ralph/auto` ПОСЛЕ слияния скорости (M20+M21 влиты — Gate 1 сделан 2026-07-02).
Задачи и правила — в `ralph/ROADMAP.md` (M27). **Владеет:** `src/review.js`, новые
`src/lib/flowFatal.js`, `src/lib/fieldIndex.js` (+ их `test/*.test.mjs`), этот файл. **Не трогать:**
`src/messages.js` (+ его lib), `pacing.js`, `selectors.js`, `deepseek.js`.

## Инвариант
- honesty-гарды и `--dry-run` submit-гард НЕ трогать; анти-бот пейсинг M13 сохранить.
- Поведение УСПЕШНОГО прогона не менять — только устойчивость к сбоям.
- Каждая задача — чистый модуль + тест, `npm test` зелёный.

## Журнал
- (пусто — Ralph заполняет по мере M27.1…M27.4)
