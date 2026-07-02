// План скролла виртуализированного списка тредов: чистое решение «стоп / сколько ждать».
// Извлечено из цикла collectThreadsScrolling (src/messages.js). Сам скролл, чтение DOM
// и «сон» делает вызывающий; здесь — только детерминированный расчёт по итогам раунда.
// Стоп-логика точно повторяет прежнюю эвристику; ожидание сделано адаптивным (короче,
// пока список растёт), чтобы не платить фиксированные 700мс × до 80 раундов.

/** Короткая пауза, пока список растёт (grew === true), мс. */
export const GROW_SETTLE_MS = 250;
/** Пауза при стагнации (grew === false) — чуть больше, чтобы поздний контент дорендерился, мс. */
export const STAGNANT_SETTLE_MS = 400;
/** Дефолтный лимит раундов скролла (совпадает с opts.maxRounds по умолчанию). */
export const DEFAULT_MAX_ROUNDS = 80;

/**
 * Приводит вход к конечному числу; иначе — переданный дефолт.
 * @param {*} value — сырой вход
 * @param {number} fallback — значение при не-числе/undefined/null
 * @returns {number}
 */
function toFiniteNumber(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Решение по итогам очередного раунда скролла: остановиться ли и сколько ждать перед
 * следующим чтением DOM. Чистая функция, без сайд-эффектов и импортов; на любых мусорных
 * входах не бросает.
 *
 * Стоп-логика (эквивалент прежней в collectThreadsScrolling):
 *  - достигнут лимит раундов (round + 1 >= maxRounds), ИЛИ
 *  - список не растёт и не скроллится (!grew && !scrolled) — источник исчерпан, ИЛИ
 *  - два подряд раунда без роста (!grew && stagnant >= 2).
 *
 * Ожидание — адаптивное: пока grew === true → GROW_SETTLE_MS (коротко); при стагнации
 * (grew === false) → STAGNANT_SETTLE_MS (чуть больше, для дорендера позднего контента).
 *
 * @param {object} [input]
 * @param {boolean} [input.grew] — вырос ли список тредов в этом раунде
 * @param {boolean} [input.scrolled] — сдвинулся ли контейнер при скролле
 * @param {number} [input.stagnant] — счётчик подряд идущих раундов без роста
 * @param {number} [input.round] — индекс текущего раунда (с нуля)
 * @param {number} [input.maxRounds] — лимит раундов
 * @returns {{ stop: boolean, settleMs: number }}
 */
export function nextScrollDecision(input) {
  const opts = input && typeof input === 'object' ? input : {};
  const grew = Boolean(opts.grew);
  const scrolled = Boolean(opts.scrolled);
  const stagnant = toFiniteNumber(opts.stagnant, 0);
  const round = toFiniteNumber(opts.round, 0);
  const maxRounds = toFiniteNumber(opts.maxRounds, DEFAULT_MAX_ROUNDS);

  const reachedLimit = round + 1 >= maxRounds;
  const exhausted = !grew && !scrolled;
  const stagnatedTwice = !grew && stagnant >= 2;
  const stop = reachedLimit || exhausted || stagnatedTwice;

  const settleMs = grew ? GROW_SETTLE_MS : STAGNANT_SETTLE_MS;

  return { stop, settleMs };
}
