import { randomUUID } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

import { logsDir, normalizeAccountName } from '../config.js';

const SOURCES = ['linkedin', 'getmatch'];
const SOURCE_SET = new Set(SOURCES);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validAccount(account) {
  return typeof account === 'string'
    && account.length > 0
    && account.length <= 255
    && normalizeAccountName(account) === account;
}

function validIso(at) {
  if (typeof at !== 'string') return false;
  try {
    return new Date(at).toISOString() === at;
  } catch {
    return false;
  }
}

function emptyAggregate() {
  return {
    total: 0,
    averageScore: null,
    bySource: {
      linkedin: { total: 0, averageScore: null },
      getmatch: { total: 0, averageScore: null },
    },
    byAccount: [],
    recent: [],
  };
}

function average(total, count) {
  return count > 0 ? Math.round(total / count) : null;
}

/** Пишет только privacy-safe метаданные; ошибки IO не влияют на готовый Assist-результат. */
export async function writeAssistEvent(input, deps = {}) {
  if (!input || typeof input !== 'object'
    || !SOURCE_SET.has(input.source)
    || !validAccount(input.account)
    || !Number.isFinite(input.score)) {
    return null;
  }

  const score = Math.round(Math.max(0, Math.min(100, input.score)));
  const now = deps.now ?? (() => new Date());
  const randomUUIDFn = deps.randomUUIDFn ?? randomUUID;
  const mkdirFn = deps.mkdirFn ?? mkdir;
  const appendFileFn = deps.appendFileFn ?? appendFile;
  const filePath = deps.filePath ?? path.join(logsDir, 'assist-events.jsonl');

  try {
    const event = {
      schemaVersion: 1,
      applicationId: randomUUIDFn(),
      source: input.source,
      account: input.account,
      stage: 'prepared',
      score,
      at: new Date(now()).toISOString(),
    };
    if (!UUID_PATTERN.test(event.applicationId)) return null;
    await mkdirFn(path.dirname(filePath), { recursive: true });
    await appendFileFn(filePath, `${JSON.stringify(event)}\n`, 'utf8');
    return event;
  } catch {
    return null;
  }
}

/** Возвращает renderer-safe агрегат, полностью отбрасывая битые и неизвестные записи. */
export function aggregateAssistEvents(entries) {
  if (!Array.isArray(entries)) return emptyAggregate();

  const valid = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object'
      || entry.schemaVersion !== 1
      || !UUID_PATTERN.test(entry.applicationId)
      || !SOURCE_SET.has(entry.source)
      || !validAccount(entry.account)
      || entry.stage !== 'prepared'
      || !Number.isInteger(entry.score)
      || entry.score < 0
      || entry.score > 100
      || !validIso(entry.at)) {
      continue;
    }
    valid.push({
      applicationId: entry.applicationId,
      source: entry.source,
      account: entry.account,
      stage: 'prepared',
      score: entry.score,
      at: entry.at,
    });
  }

  if (valid.length === 0) return emptyAggregate();

  const sourceTotals = {
    linkedin: { total: 0, score: 0 },
    getmatch: { total: 0, score: 0 },
  };
  const accountTotals = new Map();
  let scoreTotal = 0;

  for (const event of valid) {
    scoreTotal += event.score;
    sourceTotals[event.source].total++;
    sourceTotals[event.source].score += event.score;
    const account = accountTotals.get(event.account) ?? { total: 0, score: 0 };
    account.total++;
    account.score += event.score;
    accountTotals.set(event.account, account);
  }

  return {
    total: valid.length,
    averageScore: average(scoreTotal, valid.length),
    bySource: Object.fromEntries(SOURCES.map((source) => [
      source,
      {
        total: sourceTotals[source].total,
        averageScore: average(sourceTotals[source].score, sourceTotals[source].total),
      },
    ])),
    byAccount: [...accountTotals]
      .map(([account, values]) => ({
        account,
        total: values.total,
        averageScore: average(values.score, values.total),
      }))
      .sort((a, b) => b.total - a.total || (a.account < b.account ? -1 : a.account > b.account ? 1 : 0)),
    recent: valid
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)
        || (a.applicationId < b.applicationId ? -1 : a.applicationId > b.applicationId ? 1 : 0))
      .slice(0, 20),
  };
}
