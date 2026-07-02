// src/ui/src/state/theme.js — сигнал темы light/dark + персист в localStorage.
//
// Тема применяется через [data-theme] на <html> — под токены design-CSS (M23; интеграция M26).
// localStorage под try/catch: при недоступном хранилище тема просто не переживает перезапуск.

import { signal, effect } from '@preact/signals';

const STORAGE_KEY = 'hh-theme';

function readStoredTheme() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

/** Текущая тема: 'dark' (дефолт — палитра старой панели тёмная) или 'light'. */
export const theme = signal(readStoredTheme() || 'dark');

let initialized = false;

/** Применяет тему к документу и включает персист (идемпотентно). */
export function initTheme() {
  if (initialized) return;
  initialized = true;
  effect(() => {
    document.documentElement.dataset.theme = theme.value;
    try { localStorage.setItem(STORAGE_KEY, theme.value); } catch {}
  });
}

/** Переключает light↔dark (тумблер в топбаре — M22.5). */
export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
}
