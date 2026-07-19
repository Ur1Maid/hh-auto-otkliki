// Политика всплывающих вкладок прогона (запрос владельца 2026-07-06).
//
// hh.ru часто открывает ссылки в НОВОЙ вкладке (target="_blank"): заголовки вакансий
// serp-item__title в блоке «Похожие вакансии», внешние ссылки и т.п. Автоматизация работает
// в ОДНОЙ рабочей вкладке (browser.js создаёт единственный page). Без обработки такие вкладки
// копятся и «забываются» — за долгий прогон демона это десятки осиротевших вкладок и рост памяти.
//
// Правило: посторонние всплывающие вкладки закрываем; вкладку ФОРМЫ ОТКЛИКА hh.ru оставляем —
// её подхватывает apply-флоу (review.js «адаптирует» её как рабочую страницу и завершает отклик
// в ней). Внешние сайты работодателя НЕ адаптируем (чужой домен — вслепую сабмитить нельзя),
// поэтому они попадают под закрытие, а вакансия просто пропускается.
//
// Чистый предикат, без Playwright/сайд-эффектов и импорта DOM — только сопоставление строки URL.
// URL страницы — untrusted (prompt-injection вектор): здесь он лишь разбирается через URL и
// сопоставляется с фиксированным allowlist, НИКОГДА не становится селектором/командой.

// URL-пути формы отклика hh.ru (внутренняя подача). Скоуп строго `/applicant/...` —
// это путь именно hh.ru; без широкого catch-all `/vacancy_response`, который мог бы удержать
// открытой стороннюю ATS-вкладку с таким сегментом (ложное «оставить» = осиротевшая вкладка).
const APPLY_FLOW_PATHNAMES = new Set([
  '/applicant/vacancy_response',
  '/applicant/vacancy_response/',
  '/applicant/response',
  '/applicant/response/',
]);

/**
 * Является ли URL страницей формы отклика hh.ru (её оставляем/адаптируем, а не закрываем).
 *
 * Никогда не бросает: не-строка / пустое / мусор → false (консервативно — трактуем как
 * постороннюю вкладку, подлежащую закрытию).
 *
 * @param {unknown} url
 * @returns {boolean}
 */
export function isApplyFlowUrl(url) {
  if (typeof url !== 'string' || url.length === 0) return false;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;

  const hostname = parsed.hostname;
  if (hostname.endsWith('.') || hostname.split('.').some((label) => label.startsWith('xn--'))) return false;
  if (hostname !== 'hh.ru' && !hostname.endsWith('.hh.ru')) return false;

  return APPLY_FLOW_PATHNAMES.has(parsed.pathname);
}
