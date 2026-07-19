// src/lib/accountSearchSettings.js — персистентные поисковые параметры поиска (text/area/limit)
// на аккаунт для панели и демона расписания.
//
// Персист: data/account-search.json (git-ignored). Хранит MAP { [account]: { text, area, limit } }.
// Без PII/ключей — только параметры поиска вакансий. Никогда не бросает.
//
// Чтение переиспользует loadCache; запись атомарная через temp-файл в том же каталоге.

import { randomUUID } from 'node:crypto';
import { rename, unlink, writeFile } from 'node:fs/promises';
import { loadCache } from './scoreCache.js';
import { normalizeAccountName } from '../config.js';

const saveQueues = new Map();

async function enqueueFileSave(filePath, save) {
  const previous = saveQueues.get(filePath);
  const current = (async () => {
    await previous?.catch(() => {});
    await save();
  })();
  saveQueues.set(filePath, current);
  try {
    await current;
  } finally {
    if (saveQueues.get(filePath) === current) saveQueues.delete(filePath);
  }
}

async function saveAccountSearchMap(filePath, map) {
  const tempPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  const backupPath = `${filePath}.bak`;
  try {
    await writeFile(tempPath, JSON.stringify(map), 'utf8');
    try {
      await rename(tempPath, filePath);
    } catch {
      await unlink(backupPath).catch(() => {});
      await rename(filePath, backupPath);
      try {
        await rename(tempPath, filePath);
      } catch (error) {
        await rename(backupPath, filePath).catch(() => {});
        throw error;
      }
    }
    await unlink(backupPath).catch(() => {});
  } catch {
    // Best-effort persistence: старая полная версия файла остаётся доступной читателям.
  } finally {
    await unlink(tempPath).catch(() => {});
  }
}

/** Дефолтные параметры поиска для одного аккаунта. */
export const DEFAULT_ACCOUNT_SEARCH = Object.freeze({ text: '', area: '1', limit: 200 });

/** Целое ≥1 (дробное → floor); иначе дефолт. */
function posInt(v, dflt) {
  if (v == null) return dflt;
  const n = Math.floor(Number(v));
  return (Number.isFinite(n) && n >= 1) ? n : dflt;
}

/**
 * Нормализует произвольный объект в валидные параметры поиска одного аккаунта.
 * text: строка, иначе ''. area: непустая строка, иначе '1'. limit: целое ≥1, иначе 200.
 * Никогда не бросает.
 *
 * @param {*} raw
 * @returns {{ text: string, area: string, limit: number }}
 */
export function normalizeAccountSearch(raw) {
  const s = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  return {
    text: typeof s.text === 'string' ? s.text : '',
    area: (s.area != null && String(s.area).trim())
      ? String(s.area).trim()
      : DEFAULT_ACCOUNT_SEARCH.area,
    limit: posInt(s.limit, DEFAULT_ACCOUNT_SEARCH.limit),
  };
}

/**
 * Нормализует map { [account]: searchObj } из произвольного значения.
 * Ключи прогоняются через normalizeAccountName (path-traversal-safe), значения —
 * через normalizeAccountSearch. Пустые ключи отбрасываются. Last-writer-wins
 * при коллизии ключей. Не-объект / массив → {}.
 *
 * @param {*} raw
 * @returns {{ [account: string]: { text: string, area: string, limit: number } }}
 */
export function normalizeAccountSearchMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const key of Object.keys(raw)) {
    const normKey = normalizeAccountName(key);
    if (!normKey) continue;
    result[normKey] = normalizeAccountSearch(raw[key]);
  }
  return result;
}

/**
 * Возвращает нормализованные параметры поиска для конкретного аккаунта из map.
 * Если аккаунт отсутствует в map — возвращает нормализованные дефолты.
 * Никогда не бросает.
 *
 * @param {{ [account: string]: object }|null|undefined} map
 * @param {string} account
 * @returns {{ text: string, area: string, limit: number }}
 */
export function getAccountSearch(map, account) {
  const key = normalizeAccountName(account);
  return normalizeAccountSearch((map || {})[key]);
}

/**
 * Загружает map из JSON-файла и нормализует через normalizeAccountSearchMap.
 * Нет файла / битый JSON → {}. Никогда не бросает.
 *
 * @param {string} filePath
 * @returns {Promise<{ [account: string]: { text: string, area: string, limit: number } }>}
 */
export async function loadAccountSearchMap(filePath) {
  const map = await loadCache(filePath);
  if (Object.keys(map).length > 0) return normalizeAccountSearchMap(map);
  const backup = await loadCache(`${filePath}.bak`);
  if (Object.keys(backup).length > 0) return normalizeAccountSearchMap(backup);
  return normalizeAccountSearchMap(await loadCache(filePath));
}

/**
 * Загружает текущий map, устанавливает запись одного аккаунта и сохраняет.
 * Best-effort: ошибки атомарной записи глотаются. Никогда не бросает.
 *
 * @param {string} filePath
 * @param {string} account
 * @param {object} search
 * @returns {Promise<void>}
 */
export async function saveAccountSearchOne(filePath, account, search) {
  await enqueueFileSave(filePath, async () => {
    const map = await loadAccountSearchMap(filePath);
    map[normalizeAccountName(account)] = normalizeAccountSearch(search);
    await saveAccountSearchMap(filePath, map);
  });
}

/**
 * Группирует аккаунты по эффективным параметрам поиска (text+area+limit) для
 * батч-запуска демона: аккаунты с одинаковыми параметрами объединяются в одну группу →
 * один спавн review.js. Аккаунт без явной записи в map использует defaults.
 *
 * Порядок: groups — первый-встреченный; аккаунты внутри группы — порядок из accounts.
 * Чистая функция (без IO). Non-array accounts → [].
 *
 * @param {string[]} accounts — список аккаунтов
 * @param {{ [account: string]: object }|null|undefined} map — нормализованный map (или null)
 * @param {object} defaults — { text, area, limit } (дефолты при отсутствии в map)
 * @returns {Array<{ accounts: string[], text: string, area: string, limit: number }>}
 */
export function groupApplyBySearch(accounts, map, defaults) {
  if (!Array.isArray(accounts)) return [];
  const normDefaults = normalizeAccountSearch(defaults);
  // Порядок групп: Map сохраняет порядок вставки (первый-встреченный).
  const groups = new Map(); // signature → { accounts, text, area, limit }
  for (const account of accounts) {
    const key = normalizeAccountName(account);
    const safeMap = map && typeof map === 'object' ? map : {};
    // Если в map есть запись для этого аккаунта — используем её, иначе дефолты.
    const effective = Object.prototype.hasOwnProperty.call(safeMap, key)
      ? normalizeAccountSearch(safeMap[key])
      : normDefaults;
    const sig = `${effective.text}\x00${effective.area}\x00${effective.limit}`;
    if (!groups.has(sig)) {
      groups.set(sig, { accounts: [], text: effective.text, area: effective.area, limit: effective.limit });
    }
    groups.get(sig).accounts.push(account);
  }
  return Array.from(groups.values());
}
