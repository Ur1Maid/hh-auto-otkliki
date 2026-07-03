// Предикат фатальной для всего прогона ошибки Playwright (M27.2).
// «Фатальная» = страница/контекст/браузер уже закрыты: каждый следующий шаг цикла
// вакансий упадёт той же ошибкой (наблюдалось вживую: 99 одинаковых
// `Target page … has been closed` за 4 с). Такой прогон надо прервать одной записью,
// а не продолжать каскад. Решение (break) принимает вызывающий (review.js) — здесь
// только распознавание по тексту исключения.
//
// Чистый модуль: без IO/времени/DOM; никогда не бросает на любом входе.

/**
 * Паттерны «браузер/контекст/страница закрыты», которые реально бросает Playwright:
 *   - `Target page, context or browser has been closed` — основной текст современных версий
 *     (покрыт двумя последними паттернами);
 *   - `Target closed` — старые версии / `Protocol error (...): Target closed`;
 *   - `Browser has been closed` — вызовы на закрытом browser (например, newContext);
 *   - `Navigation failed because page was closed!` — goto по закрытой странице;
 *   - `Page closed` / `page has been closed` — waitForEvent и др. на закрытой странице.
 * Намеренно НЕ включены восстановимые ошибки: timeout, detached-узлы,
 * `Execution context was destroyed` (навигация) — они касаются одной вакансии.
 */
const FATAL_CLOSED_PATTERNS = [
  /target closed/i,
  /browser has been closed/i,
  /context or browser has been closed/i,
  /page has been closed/i,
  /navigation failed because page was closed/i,
  /\bpage closed\b/i,
];

/**
 * Извлекает строку для матчинга из исключения: Error → `${name} ${message}`,
 * строка → она сама, объект со строковым `message` → message, иначе ''.
 * Прочие объекты намеренно не строкуются целиком (см. errorText в runPhase.js).
 */
function errorText(error) {
  if (error instanceof Error) {
    const name = typeof error.name === 'string' ? error.name : '';
    const message = typeof error.message === 'string' ? error.message : '';
    return `${name} ${message}`;
  }
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && typeof error.message === 'string') return error.message;
  return '';
}

/**
 * Фатальна ли ошибка для всего прогона аккаунта (страница/контекст/браузер закрыты).
 * Никогда не бросает: null/undefined/не-Error/объект без message → false.
 *
 * @param {Error|string|*} error — исключение из живого флоу
 * @returns {boolean} true — прерывать цикл вакансий; false — обычная ошибка одной вакансии
 */
export function isFlowFatal(error) {
  const text = errorText(error);
  if (!text.trim()) return false;
  return FATAL_CLOSED_PATTERNS.some((re) => re.test(text));
}
