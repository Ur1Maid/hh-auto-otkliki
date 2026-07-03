// src/lib/packagedPaths.js — сайд-эффект: в УПАКОВАННОМ Electron направить записываемое
// состояние в app.getPath('userData') ДО первой загрузки config.js (Mp1).
//
// ПРОБЛЕМА: в упаковке исходники лежат в app.asar (read-only). config.js резолвит все
// записываемые пути (data/logs/.hh-session/config) от места исходника → запись падает,
// приложение не стартует на чужой машине.
//
// РЕШЕНИЕ: выставить HH_STATE_DIR=userData. config.js берёт его как stateRoot (иначе rootDir).
// Импортируется ПЕРВЫМ из electron-main.js — раньше модулей, тянущих config.js, чтобы const
// stateRoot вычислился уже с выставленной переменной (ESM выполняет импорты в порядке записи).
// Дочерние review/daemon наследуют HH_STATE_DIR через spawn-env (process.env) → тот же каталог.
//
// Гейт app.isPackaged: dev-запуск (npm run electron) НЕ трогаем — пишет в репозиторий, как
// раньше. Уважаем уже заданный HH_STATE_DIR (ручной override/тест). Модуль импортит electron —
// грузится только из панели; CLI под чистым node его не трогает и работает из rootDir.
import { app } from 'electron';

if (app.isPackaged) {
  // Writable state → userData (см. выше).
  if (!process.env.HH_STATE_DIR) {
    process.env.HH_STATE_DIR = app.getPath('userData');
  }
  // Playwright (Mp2): встроенный Chromium в дистрибутив не едет (он в кэше ms-playwright,
  // не в node_modules). По умолчанию гоним системный Chrome через уже поддержанный
  // HH_BROWSER_CHANNEL (browser.js). Дети (review/daemon) наследуют его из spawn-env.
  // Явно заданный канал (напр. 'msedge') уважаем. Требование: установленный Chrome/Edge.
  if (!process.env.HH_BROWSER_CHANNEL) {
    process.env.HH_BROWSER_CHANNEL = 'chrome';
  }
}
