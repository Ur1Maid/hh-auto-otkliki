/** Показывает существующее Electron-окно; null/уничтоженное окно игнорирует. */
export function focusExistingWindow(win) {
  if (!win || typeof win.isDestroyed !== 'function' || win.isDestroyed()) return false;
  if (typeof win.isMinimized === 'function' && win.isMinimized()) win.restore();
  win.show();
  win.focus();
  return true;
}
