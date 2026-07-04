// Персист «дневной лимит откликов hh.ru достигнут» по аккаунту: limit-state.json в logs/.
// Детект самого лимита — src/lib/limit.js (по тексту страницы). Этот модуль хранит КОГДА
// лимит был замечен и ДО КОГДА он активен, чтобы review.js/daemon.js не запускали прогон
// впустую до сброса (M36).
//
// Ключ = алиас аккаунта → { hitAt, resetAt } (обе — ISO-строки). resetAt = hitAt + 24ч.
// В файл НЕ попадают: текст резюме, зарплата, ключи API, PII — только алиас аккаунта и времена.
//
// Все функции never-throw на мусорном входе (конвенция хелперов, см. scoreCache.js:32).
// Без Date.now(): текущее время передаётся параметром → детерминированные тесты.

import { loadCache, saveCache } from './scoreCache.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Приводит вход (ISO-строка / миллисекунды / Date) к миллисекундам эпохи.
 * Возвращает NaN на всём, что не парсится (хелпер не должен бросать).
 * @param {string|number|Date} value
 * @returns {number}
 */
function toMs(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') return Date.parse(value);
  return NaN;
}

/**
 * Помечает, что аккаунт достиг дневного лимита в момент hitAtIso; выставляет
 * resetAt = hitAt + 24ч. Мутирует state-объект. Возвращает тот же state.
 * Пустой аккаунт / не-объектный state / непарсимое время — no-op. Никогда не бросает.
 * @param {object} state
 * @param {string} account — локальный алиас аккаунта
 * @param {string|number|Date} hitAtIso — момент, когда лимит замечен
 * @returns {object} — тот же state
 */
export function markLimitHit(state, account, hitAtIso) {
  if (!state || typeof state !== 'object') return state;
  if (typeof account !== 'string' || account.trim() === '') return state;
  const hitMs = toMs(hitAtIso);
  if (!Number.isFinite(hitMs)) return state;
  state[account.trim()] = {
    hitAt: new Date(hitMs).toISOString(),
    resetAt: new Date(hitMs + DAY_MS).toISOString(),
  };
  return state;
}

/**
 * Возвращает время сброса лимита (ISO-строка) для аккаунта или null,
 * если по нему нет отметки / запись порчена. Никогда не бросает.
 * @param {object|null} state
 * @param {string} account
 * @returns {string|null}
 */
export function limitResetAt(state, account) {
  if (!state || typeof state !== 'object') return null;
  if (typeof account !== 'string' || account.trim() === '') return null;
  const entry = state[account.trim()];
  if (!entry || typeof entry !== 'object') return null;
  return typeof entry.resetAt === 'string' && entry.resetAt ? entry.resetAt : null;
}

/**
 * true, если для аккаунта лимит ещё активен в момент now (now < resetAt).
 * Нет отметки / истёк / непарсимые времена → false. Никогда не бросает.
 * @param {object|null} state
 * @param {string} account
 * @param {string|number|Date} now — текущее время (передаётся вызывающим)
 * @returns {boolean}
 */
export function isLimitActive(state, account, now) {
  const resetAt = limitResetAt(state, account);
  if (!resetAt) return false;
  const resetMs = toMs(resetAt);
  const nowMs = toMs(now);
  if (!Number.isFinite(resetMs) || !Number.isFinite(nowMs)) return false;
  return nowMs < resetMs;
}

/**
 * Делит список аккаунтов на те, что можно запускать сейчас, и те, у кого лимит ещё активен
 * (порядок сохраняется). Нужно daemon.js APPLY_RUN, чтобы не спавнить review.js для аккаунтов
 * под активным лимитом (а при всех под лимитом — не спавнить вовсе). never-throw.
 * @param {object|null} state
 * @param {string[]} accounts
 * @param {string|number|Date} now — текущее время (передаётся вызывающим)
 * @returns {{ runnable: string[], skipped: Array<{account: string, resetAt: string|null}> }}
 */
export function partitionByLimit(state, accounts, now) {
  const runnable = [];
  const skipped = [];
  if (!Array.isArray(accounts)) return { runnable, skipped };
  for (const account of accounts) {
    if (isLimitActive(state, account, now)) {
      skipped.push({ account, resetAt: limitResetAt(state, account) });
    } else {
      runnable.push(account);
    }
  }
  return { runnable, skipped };
}

/**
 * Загружает состояние лимитов из JSON-файла. Нет файла / битый JSON → {}. Не бросает.
 * @param {string} filePath
 * @returns {Promise<object>}
 */
export function loadLimitState(filePath) {
  return loadCache(filePath);
}

/**
 * Сохраняет состояние лимитов со слиянием с диском (параллельный аккаунт не теряется —
 * записи неймспейснуты по алиасу аккаунта). Ошибки записи заглушаются.
 * @param {string} filePath
 * @param {object} state
 * @returns {Promise<void>}
 */
export function saveLimitState(filePath, state) {
  return saveCache(filePath, state);
}
