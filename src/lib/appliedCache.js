// Кэш «уже откликнулись»: applied-cache.json в data/ (git-ignored, как score-cache.json).
// Ключ = аккаунт + хэш резюме + нормализованный URL вакансии → { at } (когда заметили).
// ИНВАРИАНТ (M28): кэш ТОЛЬКО помечает «уже откликнулись» — ранний скип навигации на
// повторном прогоне. Он НИКОГДА не пропускает вакансию К отклику и не участвует в скоринге.
// В кэш НЕ попадают: текст резюме, зарплата, ключи API, PII — только локальный алиас
// аккаунта, resumeHash и канонический URL вакансии.

import { normalizeVacancyUrl } from './urls.js';
import { loadCache, saveCache } from './scoreCache.js';

/**
 * Строит ключ кэша «уже откликнулись» для тройки аккаунт+резюме+вакансия.
 * Возвращает '' на мусорном входе (не-строки, не-URL вакансии) — такие не кэшируем.
 * Никогда не бросает.
 * @param {string} account — локальный алиас аккаунта
 * @param {string} resumeHash — результат hashResume()
 * @param {string} vacancyUrl
 * @returns {string}
 */
export function appliedKey(account, resumeHash, vacancyUrl) {
  if (typeof account !== 'string' || account.trim() === '') return '';
  if (typeof resumeHash !== 'string' || resumeHash === '') return '';
  let normalized = '';
  try {
    normalized = normalizeVacancyUrl(vacancyUrl);
  } catch {
    return ''; // битый/не-строковый URL не кэшируем (хелпер не должен бросать)
  }
  if (!normalized) return '';
  return `${account.trim()}|${resumeHash}|${normalized}`;
}

/**
 * true, если по ключу в кэше есть отметка «уже откликнулись».
 * Плохой кэш/ключ/запись → false (промах, не ошибка). Никогда не бросает.
 * @param {object|null} cache
 * @param {string} key
 * @returns {boolean}
 */
export function isApplied(cache, key) {
  if (!key || !cache || typeof cache !== 'object') return false;
  const entry = cache[key];
  return Boolean(entry && typeof entry === 'object');
}

/**
 * Помечает ключ как «уже откликнулись» (мутирует кэш-объект).
 * Пустой ключ или не-объектный кэш — no-op. Никогда не бросает.
 * @param {object} cache
 * @param {string} key
 * @param {string} [at] — ISO-время отметки (передаётся вызывающим — тесты детерминированы)
 * @returns {object} — тот же cache
 */
export function markApplied(cache, key, at = '') {
  if (!key || !cache || typeof cache !== 'object') return cache;
  cache[key] = { at: typeof at === 'string' ? at : '' };
  return cache;
}

/**
 * Загружает кэш из JSON-файла. Нет файла / битый JSON → {}. Никогда не бросает.
 * @param {string} filePath
 * @returns {Promise<object>}
 */
export function loadAppliedCache(filePath) {
  return loadCache(filePath);
}

/**
 * Сохраняет кэш в JSON-файл со слиянием с диском (параллельный аккаунт не теряется —
 * записи неймспейснуты по account+resumeHash). Ошибки записи заглушаются.
 * @param {string} filePath
 * @param {object} cache
 * @returns {Promise<void>}
 */
export function saveAppliedCache(filePath, cache) {
  return saveCache(filePath, cache);
}
