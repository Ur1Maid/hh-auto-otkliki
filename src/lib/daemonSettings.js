// src/lib/daemonSettings.js — чистые настройки демона расписания панели (M37.2).
//
// Персист: data/daemon-settings.json (git-ignored). Хранит только параметры прогона демона
// (аккаунты/текст/регион/лимит/интервалы/replyAuto) — НИКАКИХ ключей/PII/сессий.
//
// БЕЗОПАСНОСТЬ: настройки НЕ содержат поля `live`. live — строго из start-команды панели
// (handleDaemonStart: body.live === true), чтобы гейт live-режима не размывался хранимым файлом.
//
// Чистый модуль без Date.now/сети: только нормализация + load/save (реюз loadCache/saveCache).

import { loadCache, saveCache } from './scoreCache.js';

// accounts по умолчанию пуст — оператор выбирает явно.
// replyAuto по умолчанию TRUE (агрессивный режим панели, санкция владельца 2026-07-06): свежая
// панель авто-отправляет чат-ответы. ОТЛИЧАЕТСЯ от parseDaemonArgs (CLI-дефолт остаётся false —
// safe для терминала/тестов). Инвариант safety сохранён: buildDaemonCommand добавляет
// --reply-auto только при replyAuto && live; в dry-run сообщения не уходят никогда.
export const DEFAULT_DAEMON_SETTINGS = Object.freeze({
  accounts: [],
  text: '',
  area: '1',
  limit: 200,
  messagesPollMinutes: 15,
  microEditMinutes: 30,
  replyAuto: true,
  workFrom: 9,
  workTo: 18,
});

/** Массив/строка-через-запятую → список непустых trimmed-алиасов. */
function normAccounts(v) {
  const rawList = Array.isArray(v) ? v : (typeof v === 'string' ? v.split(',') : []);
  return rawList
    .map((a) => (typeof a === 'string' ? a.trim() : ''))
    .filter(Boolean);
}

/** Целое ≥1 (дробное → floor); иначе дефолт. */
function posInt(v, dflt) {
  if (v == null) return dflt;
  const n = Math.floor(Number(v));
  return (Number.isFinite(n) && n >= 1) ? n : dflt;
}

/** Положительное число (минуты); иначе дефолт. */
function posNum(v, dflt) {
  if (v == null) return dflt;
  const n = Number(v);
  return (Number.isFinite(n) && n > 0) ? n : dflt;
}

/**
 * Целое в диапазоне [lo, hi]; нецелое → floor; вне диапазона или невалидное → dflt.
 *
 * @param {*} v
 * @param {number} lo  — минимальное допустимое значение (включительно)
 * @param {number} hi  — максимальное допустимое значение (включительно)
 * @param {number} dflt
 * @returns {number}
 */
function clampedInt(v, lo, hi, dflt) {
  if (v == null) return dflt;
  const n = Math.floor(Number(v));
  return (Number.isFinite(n) && n >= lo && n <= hi) ? n : dflt;
}

/**
 * Нормализует произвольный объект в валидные настройки демона: мёрдж с дефолтами,
 * валидация чисел (limit — целое ≥1; интервалы — >0), accounts → массив непустых.
 * Возвращает объект РОВНО с известными ключами (лишние отбрасываются). Никогда не бросает.
 *
 * @param {object} raw
 * @returns {typeof DEFAULT_DAEMON_SETTINGS}
 */
export function normalizeDaemonSettings(raw) {
  const s = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  return {
    accounts: normAccounts(s.accounts),
    text: typeof s.text === 'string' ? s.text : '',
    area: (s.area != null && String(s.area).trim())
      ? String(s.area).trim()
      : DEFAULT_DAEMON_SETTINGS.area,
    limit: posInt(s.limit, DEFAULT_DAEMON_SETTINGS.limit),
    messagesPollMinutes: posNum(s.messagesPollMinutes, DEFAULT_DAEMON_SETTINGS.messagesPollMinutes),
    microEditMinutes: posNum(s.microEditMinutes, DEFAULT_DAEMON_SETTINGS.microEditMinutes),
    // Ключ отсутствует → дефолт true (агрессивный режим). Ключ присутствует → строгий boolean:
    // только буквальный true включает; false/'true'/1/мусор → false (не даём truthy-мусору
    // молча включить авто-отправку — safety сохранён).
    replyAuto: ('replyAuto' in s) ? s.replyAuto === true : DEFAULT_DAEMON_SETTINGS.replyAuto,
    // Рабочие часы МСК: workFrom ∈ [0,23], workTo ∈ [1,24].
    // Если workTo <= workFrom — инвертированное/пустое окно, оба сбрасываются в дефолты 9/18.
    ...(() => {
      const wf = clampedInt(s.workFrom, 0, 23, DEFAULT_DAEMON_SETTINGS.workFrom);
      const wt = clampedInt(s.workTo, 1, 24, DEFAULT_DAEMON_SETTINGS.workTo);
      return (wt <= wf)
        ? { workFrom: DEFAULT_DAEMON_SETTINGS.workFrom, workTo: DEFAULT_DAEMON_SETTINGS.workTo }
        : { workFrom: wf, workTo: wt };
    })(),
  };
}

/**
 * Загружает настройки из JSON-файла и нормализует. Нет файла / битый JSON → дефолты.
 * Никогда не бросает.
 * @param {string} filePath
 * @returns {Promise<typeof DEFAULT_DAEMON_SETTINGS>}
 */
export async function loadDaemonSettings(filePath) {
  return normalizeDaemonSettings(await loadCache(filePath));
}

/**
 * Нормализует и сохраняет настройки в JSON-файл. Ошибки записи заглушаются (best-effort).
 * Реюз saveCache: merge с диском для одного документа безвреден (пишем полный набор
 * известных ключей; лишние ключи на диске отбрасываются при следующем чтении).
 * @param {string} filePath
 * @param {object} settings
 * @returns {Promise<void>}
 */
export async function saveDaemonSettings(filePath, settings) {
  await saveCache(filePath, normalizeDaemonSettings(settings));
}
