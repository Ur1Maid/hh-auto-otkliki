// Разрешение slowMo для Playwright по режиму запуска.
// slowMo добавляет фикс-паузу на КАЖДОЕ действие Playwright по всему флоу.
// Интерактивный вход (login) требует видимости — прежние 80 мс. Фоновый прогон
// откликов (apply/daemon) человеку смотреть не нужно — там slowMo можно сильно
// снизить, ускоряя весь проход. Чистая функция; сам launch делает вызывающий.

export const DEFAULT_SLOWMO_MS = 80;
export const APPLY_SLOWMO_MS = 20;
const MAX_SLOWMO_MS = 1000;

/**
 * Миллисекунды slowMo для запуска браузера по режиму.
 * - `login` / `messages` / неизвестный режим → 80 (видимость, обратная совместимость).
 * - `apply` / `daemon` → пониженный slowMo (фоновый прогон).
 * - `env.HH_SLOWMO` (целое ≥ 0) переопределяет всё, кламп 0..1000. Мусорный env игнорируется.
 *
 * @param {{mode?: string, env?: Record<string, string|undefined>}} [opts]
 * @returns {number} целое число мс slowMo
 */
export function resolveSlowMo({ mode, env } = {}) {
  const raw = env?.HH_SLOWMO;
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const n = Number(String(raw).trim());
    if (Number.isFinite(n) && n >= 0) {
      return Math.min(Math.floor(n), MAX_SLOWMO_MS);
    }
  }
  if (mode === 'apply' || mode === 'daemon') return APPLY_SLOWMO_MS;
  return DEFAULT_SLOWMO_MS;
}
