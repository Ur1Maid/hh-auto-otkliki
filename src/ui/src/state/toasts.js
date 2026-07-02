// src/ui/src/state/toasts.js — сигнал очереди тостов (замена alert() старой панели, M24.1).
//
// Тост: {id, message, kind}. kind ∈ 'info' | 'success' | 'error'. Сообщения — только строки
// статусов/ошибок (без PII/секретов — как и весь UI). Рендерит их ToastHost (M22.5).

import { signal } from '@preact/signals';

/** Активные тосты в порядке добавления. */
export const toasts = signal([]);

let nextId = 1;
const DEFAULT_TTL_MS = 5000;

/**
 * Добавляет тост; по истечении ttlMs (>0) убирается сам.
 * @returns {number} id тоста (для ручного removeToast)
 */
export function pushToast(message, kind = 'info', ttlMs = DEFAULT_TTL_MS) {
  const id = nextId++;
  toasts.value = [...toasts.value, { id, message: String(message == null ? '' : message), kind }];
  if (ttlMs > 0) setTimeout(() => removeToast(id), ttlMs);
  return id;
}

/** Убирает тост по id (крестик в ToastHost / авто-таймер). */
export function removeToast(id) {
  toasts.value = toasts.value.filter((t) => t.id !== id);
}
