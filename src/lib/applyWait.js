// Короткие ожидания состояния вместо слепых waitForTimeout в apply/навигации (M21.2).
// Слепой сон ждёт фикс-время независимо от готовности страницы. Здесь — ожидание СИГНАЛА
// (появление селектора или networkidle) под КОРОТКИМ кэпом по фазе: пришёл сигнал раньше —
// идём дальше сразу; не пришёл — кэп ограничивает потерю времени (короче прежнего слепого сна).
// Все ожидания resilient (.catch → продолжаем), чтобы капча/детач узла/медленный SPA не роняли
// прогон и не меняли ветку детекта («уже откликнулись»/manual/лимит).
//
// Анти-бот-пейсинг между откликами (M13, randomDelayMs) сюда НЕ входит — он остаётся слепым
// по замыслу (человекоподобная пауза), здесь не трогается.

// Кэп ожидания по фазе (мс). Каждый ≤ прежнего слепого сна на этом месте, чтобы суммарно
// время не росло даже в худшем случае, когда сигнал так и не пришёл.
export const WAIT_CAPS = Object.freeze({
  searchCards: 700,   // выдача: карточки уже дождались по selector — короткий добор рендера (было 900)
  coverLetter: 400,   // поле сопроводительного: добор появления после клика «Добавить» (было 500)
  applyStep: 900,     // шаг формы отклика: перерисовка следующего шага (было 1200)
  vacancyPage: 600,   // страница вакансии: добор до h1/описания после goto (было 700)
  afterApply: 900,    // после клика отклика: форма/баннер лимита (было 1200)
});

const DEFAULT_CAP_MS = 700;

/**
 * Кэп ожидания (мс) для фазы. Неизвестная/не-строковая фаза → безопасный дефолт.
 * @param {string} phase
 * @returns {number} целое число мс ≥ 0
 */
export function resolveWaitCap(phase) {
  if (typeof phase !== 'string') return DEFAULT_CAP_MS;
  const cap = WAIT_CAPS[phase];
  return Number.isFinite(cap) && cap >= 0 ? cap : DEFAULT_CAP_MS;
}

/**
 * Resilient ожидание готовности страницы под коротким кэпом фазы — замена слепого
 * waitForTimeout. Если задан `selector` — ждём его появления (видимого); иначе ждём
 * состояния загрузки (`waitState`, дефолт 'networkidle'). Оба best-effort (.catch → идём
 * дальше). Никогда не бросает; на не-page/без методов просто возвращает кэп.
 *
 * @param {import('playwright').Page|any} page
 * @param {string} phase — ключ WAIT_CAPS
 * @param {{selector?: string|null, waitState?: string}} [opts]
 * @returns {Promise<number>} использованный кэп (мс) — для наблюдаемости/тестов
 */
export async function settlePage(page, phase, { selector = null, waitState = 'networkidle' } = {}) {
  const cap = resolveWaitCap(phase);
  if (!page) return cap;
  if (selector && typeof page.waitForSelector === 'function') {
    await page.waitForSelector(selector, { state: 'visible', timeout: cap }).catch(() => {});
    return cap;
  }
  if (typeof page.waitForLoadState === 'function') {
    await page.waitForLoadState(waitState, { timeout: cap }).catch(() => {});
  }
  return cap;
}
