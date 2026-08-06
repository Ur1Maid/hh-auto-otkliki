// src/ui/src/state/data.js — сигналы данных панели (metrics/live/accounts/tasks) + их наполнение.
//
// Источники: периодический опрос IPC (metrics — редко, accounts/tasks — каждую секунду, как
// loadControl в старой панели) и IPC-пуш onLiveUpdate → сигнал live (замена SSE, M13.3).
// Сбой любого вызова не роняет окно: `.catch(() => null)` — сигнал сохраняет прежнее значение,
// следующий тик обновит. Без запущенных задач приходят пустые снимки — это валидное состояние.

import { signal } from '@preact/signals';
import * as api from '../api.js';

/** Снимок collectMetrics() (история/токены/$) или null до первой загрузки. */
export const metrics = signal(null);
/** Живой снимок collectLive(): {accounts, resources, generatedAt} или null. */
export const live = signal(null);
/** Имена аккаунтов из config/accounts/. */
export const accounts = signal([]);
/** Запущенные задачи [{account, task, ...}]. */
export const tasks = signal([]);

// Метрики — агрегация всей истории логов: дороже и меняется медленно → раз в 5 с.
const METRICS_INTERVAL_MS = 5000;
// Управление (accounts/tasks) — каждую секунду, кадентность loadControl из app.js (M13.1).
const CONTROL_INTERVAL_MS = 1000;
const hiddenAccounts = new Set();
let controlRevision = 0;

function accountKey(name) {
  return typeof name === 'string' ? name.trim().toLowerCase() : '';
}

function withoutHiddenAccounts(list) {
  return list.filter((name) => !hiddenAccounts.has(accountKey(name)));
}

function withoutHiddenLive(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.accounts)) return snapshot;
  return {
    ...snapshot,
    accounts: snapshot.accounts.filter((item) => !hiddenAccounts.has(accountKey(item?.account))),
  };
}

/** Скрывает удалённый аккаунт до его явного повторного появления в authoritative accounts-снимке. */
export function hideAccount(name) {
  const key = accountKey(name);
  if (!key) return;
  hiddenAccounts.add(key);
  controlRevision += 1;
  accounts.value = withoutHiddenAccounts(Array.isArray(accounts.value) ? accounts.value : []);
  live.value = withoutHiddenLive(live.value);
}

async function refreshMetrics() {
  const m = await api.metrics().catch(() => null);
  if (m) metrics.value = m;
}

async function refreshControl() {
  const revision = controlRevision;
  const [accRes, taskRes] = await Promise.all([
    api.accounts().catch(() => null),
    api.tasks().catch(() => null),
  ]);
  if (revision !== controlRevision) return;
  if (accRes) {
    const nextAccounts = Array.isArray(accRes.accounts) ? accRes.accounts : [];
    const authoritative = new Set(nextAccounts.map(accountKey));
    for (const hidden of hiddenAccounts) {
      if (authoritative.has(hidden)) hiddenAccounts.delete(hidden);
    }
    accounts.value = withoutHiddenAccounts(nextAccounts);
  }
  if (taskRes) tasks.value = Array.isArray(taskRes.tasks) ? taskRes.tasks : [];
}

let started = false;

/** Запускает наполнение сигналов (идемпотентно): подписка на live-пуш + интервалы опроса. */
export function startDataLayer() {
  if (started) return;
  started = true;
  api.onLiveUpdate((data) => {
    if (data && typeof data === 'object') live.value = withoutHiddenLive(data);
  });
  // Начальный снимок «Сейчас» — пуш приходит только при изменении status-файлов.
  api.live().then((v) => { if (v && typeof v === 'object') live.value = withoutHiddenLive(v); }).catch(() => {});
  refreshMetrics();
  refreshControl();
  setInterval(refreshMetrics, METRICS_INTERVAL_MS);
  setInterval(refreshControl, CONTROL_INTERVAL_MS);
}
