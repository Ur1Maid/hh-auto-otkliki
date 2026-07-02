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

async function refreshMetrics() {
  const m = await api.metrics().catch(() => null);
  if (m) metrics.value = m;
}

async function refreshControl() {
  const [accRes, taskRes] = await Promise.all([
    api.accounts().catch(() => null),
    api.tasks().catch(() => null),
  ]);
  if (accRes) accounts.value = Array.isArray(accRes.accounts) ? accRes.accounts : [];
  if (taskRes) tasks.value = Array.isArray(taskRes.tasks) ? taskRes.tasks : [];
}

let started = false;

/** Запускает наполнение сигналов (идемпотентно): подписка на live-пуш + интервалы опроса. */
export function startDataLayer() {
  if (started) return;
  started = true;
  api.onLiveUpdate((data) => {
    if (data && typeof data === 'object') live.value = data;
  });
  // Начальный снимок «Сейчас» — пуш приходит только при изменении status-файлов.
  api.live().then((v) => { if (v && typeof v === 'object') live.value = v; }).catch(() => {});
  refreshMetrics();
  refreshControl();
  setInterval(refreshMetrics, METRICS_INTERVAL_MS);
  setInterval(refreshControl, CONTROL_INTERVAL_MS);
}
