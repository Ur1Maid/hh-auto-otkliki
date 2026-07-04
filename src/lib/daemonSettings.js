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

// Дефолты совпадают с parseDaemonArgs (daemonArgs.js:44-57), чтобы панель показывала то же,
// что демон применил бы без флагов. accounts по умолчанию пуст — оператор выбирает явно.
export const DEFAULT_DAEMON_SETTINGS = Object.freeze({
  accounts: [],
  text: '',
  area: '1',
  limit: 200,
  messagesPollMinutes: 15,
  microEditMinutes: 30,
  replyAuto: false,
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
    replyAuto: s.replyAuto === true,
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
