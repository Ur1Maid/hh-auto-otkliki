// Кэш обработанных тредов сообщений: message-threads-cache.json в data/ (git-ignored, как
// score-cache.json / applied-cache.json). Ключ = аккаунт + chatId → { at } (когда довели до
// терминала). Даёт ПЕРЕЖИВАЮЩУЮ прогоны идемпотентность: тред, уже доведённый до терминального
// состояния (skip / manual / отвечено), на следующем прогоне НЕ переоткрывается заново.
//
// ИНВАРИАНТ БЕЗОПАСНОСТИ (не ослаблять): скип разрешён ТОЛЬКО когда список тредов показывает
// отсутствие новой активности (unread=false, unreadCount=0). Любое новое сообщение работодателя
// делает тред непрочитанным → shouldSkipCachedThread вернёт false → тред откроется как обычно.
// Пропустить реальное письмо работодателя нельзя — это дороже, чем лишний повторный осмотр.
//
// В кэш НЕ попадают тексты писем/резюме/ключи/PII — только локальный алиас аккаунта и chatId.

import { loadCache, saveCache } from './scoreCache.js';

/**
 * Ключ кэша для пары аккаунт+тред. '' на мусорном входе (не кэшируем). Никогда не бросает.
 * chatId приводится к строке (в списке он строковый id чата hh.ru — не PII).
 * @param {string} account — локальный алиас аккаунта
 * @param {string|number} chatId
 * @returns {string}
 */
export function threadKey(account, chatId) {
  if (typeof account !== 'string' || account.trim() === '') return '';
  const id = chatId == null ? '' : String(chatId).trim();
  if (id === '') return '';
  return `${account.trim()}|${id}`;
}

/**
 * true, если по ключу есть отметка «уже доведён до терминала».
 * Плохой кэш/ключ/запись → false (промах, не ошибка). Никогда не бросает.
 * @param {object|null} cache
 * @param {string} key
 * @returns {boolean}
 */
export function isThreadSeen(cache, key) {
  if (!key || !cache || typeof cache !== 'object') return false;
  const entry = cache[key];
  return Boolean(entry && typeof entry === 'object');
}

/**
 * Помечает тред как доведённый до терминала (мутирует кэш-объект).
 * Пустой ключ / не-объектный кэш — no-op. Никогда не бросает.
 * @param {object} cache
 * @param {string} key
 * @param {string} [at] — ISO-время отметки (передаётся вызывающим — тесты детерминированы)
 * @returns {object} тот же cache
 */
export function markThreadSeen(cache, key, at = '') {
  if (!key || !cache || typeof cache !== 'object') return cache;
  cache[key] = { at: typeof at === 'string' ? at : '' };
  return cache;
}

/**
 * ЕДИНСТВЕННЫЙ гейт безопасности: можно ли пропустить тред без открытия.
 * true ТОЛЬКО если тред уже в кэше И карточка списка НЕ показывает новой активности
 * (unread !== true И unreadCount не > 0). Любой признак непрочитанного → false (открыть).
 * На любом мусорном входе не бросает и по умолчанию НЕ пропускает.
 * @param {object|null} cache
 * @param {string} key
 * @param {{ unread?: boolean, unreadCount?: number }} thread — карточка из parseThreadList
 * @returns {boolean}
 */
export function shouldSkipCachedThread(cache, key, thread) {
  if (!isThreadSeen(cache, key)) return false;
  const t = thread && typeof thread === 'object' ? thread : {};
  if (t.unread === true) return false;
  if (Number(t.unreadCount) > 0) return false;
  return true;
}

/**
 * Загружает кэш из JSON-файла. Нет файла / битый JSON → {}. Никогда не бросает.
 * @param {string} filePath
 * @returns {Promise<object>}
 */
export function loadThreadCache(filePath) {
  return loadCache(filePath);
}

/**
 * Сохраняет кэш со слиянием с диском (параллельный аккаунт не теряется — записи
 * неймспейснуты по account+chatId). Ошибки записи заглушаются.
 * @param {string} filePath
 * @param {object} cache
 * @returns {Promise<void>}
 */
export function saveThreadCache(filePath, cache) {
  return saveCache(filePath, cache);
}
