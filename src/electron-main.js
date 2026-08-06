// src/electron-main.js — Electron-обёртка панели hh-auto-otkliki: единственный UI (M20).
//
// Что делает:
//   - НЕ поднимает HTTP-сервер и не открывает порт: рендерер грузит собранный
//     src/ui/dist/index.html через loadFile (офлайн; сборка — npm run ui:build), а
//     данные/команды идут по IPC (contextIsolation + preload-мост src/preload.cjs, canal 'dash:*').
//   - Разработка UI: HH_UI_DEV=1 грузит Vite dev-server (127.0.0.1:5173, поднимается отдельно
//     через npm run ui:dev) вместо dist — строго loopback, прод-путь не затрагивает.
//   - Собирает метрики/живой снимок напрямую в main-процессе (lib/dashboardData.js) и
//     выполняет команды старт/стоп/логин через lib/dashboardActions.js поверх общего
//     lib/taskRunner.js (тот же реестр задач, что был у HTTP-панели).
//   - Периодически (раз в ~400 мс) проверяет mtime файлов статуса/ресурсов и при изменении
//     пушит свежий снимок «Сейчас» в рендерер (замена SSE-стрима dashboard.js).
//   - Создаёт Tray-иконку: меню «Показать панель», «Стоп всех задач», «Запускать при старте», «Выйти».
//   - Закрытие окна сворачивает в трей, приложение живёт до «Выйти».
//
// Electron — только devDependency: production-поведение CLI (review/daemon) не меняется.
// Нет открытого порта — управление доступно только из этого приложения.

// ПЕРВЫМ: в упаковке направляет HH_STATE_DIR на userData ДО загрузки config.js (Mp1).
import './lib/packagedPaths.js';

import { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createTaskRunner } from './lib/taskRunner.js';
import { ensureAppDirs, dataDir, envPath } from './config.js';
import { collectMetrics, collectLive, collectStreamMtimes, listAccounts } from './lib/dashboardData.js';
import {
  handleStart,
  handleStop,
  handleLoginDone,
  handleTasks,
  handleAccounts,
  handleAddAccount,
  handleReadAccount,
  handleUpdateAccount,
  handleDeleteAccount,
  handleDaemonSettings,
  handleDaemonStart,
  handleDaemonStop,
  handleAccountSearch,
  defaultWriteLoginDone,
  defaultCreateAccount,
  defaultReadAccount,
  defaultUpdateAccount,
  defaultDeleteAccount,
} from './lib/dashboardActions.js';
import { loadDaemonSettings, saveDaemonSettings } from './lib/daemonSettings.js';
import { loadAccountSearchMap, saveAccountSearchOne } from './lib/accountSearchSettings.js';
import { accountSearchPath } from './config.js';
import { buildMtimeSignature, signatureChanged } from './lib/streamWatcher.js';
import { focusExistingWindow } from './lib/electronWindow.js';
import { createManualAssistIpcHandler, loadAssistEnv } from './lib/manualAssist.js';

const here = dirname(fileURLToPath(import.meta.url));
const handleAssistIpc = createManualAssistIpcHandler();

// Настройки долгоживущего демона расписания (M37.2): data/daemon-settings.json (git-ignored).
// Только параметры прогона (аккаунты/текст/регион/лимит/интервалы/replyAuto) — без live/секретов.
const DAEMON_SETTINGS_PATH = join(dataDir, 'daemon-settings.json');
const daemonSettingsDeps = {
  loadSettings: () => loadDaemonSettings(DAEMON_SETTINGS_PATH),
  saveSettings: (s) => saveDaemonSettings(DAEMON_SETTINGS_PATH, s),
};

// Поисковые параметры (text/area/limit) на аккаунт: data/account-search.json (git-ignored).
// Только параметры поиска — без live/секретов/PII.
const accountSearchDeps = {
  loadMap: () => loadAccountSearchMap(accountSearchPath),
  saveOne: (account, search) => saveAccountSearchOne(accountSearchPath, account, search),
};

// Период опроса mtime файлов статуса/ресурсов для живого пуша «Сейчас» (было SSE, M13.3).
const STREAM_POLL_MS = 400;

// Dev-режим рендерера (M22.3): HH_UI_DEV=1 → окно грузит Vite dev-server (npm run ui:dev)
// вместо собранного dist. Только loopback — как и весь остальной серфейс панели.
const UI_DEV = process.env.HH_UI_DEV === '1';
const UI_DEV_URL = 'http://127.0.0.1:5173/';

// Свой реестр задач: одна задача данного типа на аккаунт, трекинг PID (M11.8).
// Аудит-лог запусков/остановок (M11.9) — только task/account/live/pid, без ключа/PII.
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
const runner = hasSingleInstanceLock
  ? createTaskRunner({ log: (msg) => console.log(msg) })
  : null;

let mainWindow = null;
let tray = null;
let livePushTimer = null;

// true только при реальном выходе (через «Выйти» в меню трея), чтобы отличить
// закрытие окна (→ скрыть в трей) от настоящего завершения приложения.
let isQuitting = false;

/** Создаёт главное окно: прод — собранный dist офлайн; HH_UI_DEV=1 — Vite dev-server (loopback). */
async function createWindow() {
  // Иконка окна/таскбара в dev (M33.3): build/icon.png не попадает в упаковку
  // (в exe иконку зашивает electron-builder win.icon), поэтому — только если файл на месте.
  const iconPath = join(here, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'hh-auto-otkliki — панель',
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    // Frameless (M33.1): системную рамку/титлбар рисует сам рендерер (Titlebar.jsx, M33.2).
    // Управление окном идёт через IPC 'win:*' (registerIpc) — открытого порта не добавляем.
    frame: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: join(here, 'preload.cjs'),
    },
  });
  // Защита привилегированного окна (defense-in-depth, security-review): панель — локальный
  // UI, ей незачем куда-либо навигировать или открывать новые окна. Блокируем и то и другое,
  // чтобы внедрённый/CDN-скрипт не увёл окно на внешний origin.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // В dev-режиме разрешаем только перезагрузки внутри dev-server'а (HMR full-reload),
  // всё остальное (и любую навигацию в проде) — блокируем.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!(UI_DEV && url.startsWith(UI_DEV_URL))) event.preventDefault();
  });
  if (UI_DEV) {
    // Понятная подсказка вместо сырого ERR_CONNECTION_REFUSED, если dev-server не поднят.
    await mainWindow.loadURL(UI_DEV_URL).catch((err) => {
      throw new Error(`Vite dev-server не отвечает на ${UI_DEV_URL} — запустите npm.cmd run ui:dev (${err.message})`);
    });
  } else {
    const distIndex = join(here, 'ui', 'dist', 'index.html');
    if (!existsSync(distIndex)) {
      throw new Error('src/ui/dist/index.html не найден — соберите UI: npm.cmd run ui:build');
    }
    await mainWindow.loadFile(distIndex);
  }
  // Закрытие окна → скрыть в трей (не завершать приложение).
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * Tray-иконка: сгенерированный монохром TURA (build/tray-16.png, retina — 32 через
 * addRepresentation), см. build/gen-icon.mjs (M33.3). Файлы кладутся в упаковку
 * (electron-builder.yml → files); если их вдруг нет — фолбэк на встроенный base64,
 * чтобы трей всегда получил валидную иконку и не падал.
 */
function buildTrayIcon() {
  const png16 = join(here, '..', 'build', 'tray-16.png');
  const png32 = join(here, '..', 'build', 'tray-32.png');
  if (existsSync(png16)) {
    const icon = nativeImage.createFromPath(png16);
    if (!icon.isEmpty()) {
      if (existsSync(png32)) icon.addRepresentation({ scaleFactor: 2, buffer: readFileSync(png32) });
      return icon;
    }
  }
  // Фолбэк: минимальный валидный 16×16 PNG (однотонный синий квадрат), никаких внешних файлов.
  const TRAY_ICON_B64 =
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAHklEQVQ4y2NgGAWk' +
    'AH////9nIEMzqIFhYAABAAD//wMABQAB/1U/pQAAAABJRU5ErkJggg==';
  return nativeImage.createFromDataURL(`data:image/png;base64,${TRAY_ICON_B64}`);
}

/**
 * Останавливает все запущенные задачи: берёт список аккаунтов напрямую (listAccounts)
 * и стопит каждый через runner.stop — без HTTP, без fetch. Best-effort: одна упавшая
 * остановка не мешает остальным, наружу никогда не бросает.
 */
async function stopAllTasks() {
  // Демон расписания (M37.2) — глобальная задача без аккаунта: цикл по listAccounts его не
  // тронет, поэтому останавливаем отдельно (иначе осиротеет на выходе — инвариант M29).
  try {
    const r = runner.stopDaemon();
    if (r && r.ok) console.log('[electron] стоп демона расписания');
  } catch (err) {
    console.error(`[electron] ошибка стопа демона: ${err.message}`);
  }
  let accounts = [];
  try {
    accounts = await listAccounts();
  } catch (err) {
    console.error(`[electron] ошибка получения аккаунтов: ${err.message}`);
    return;
  }
  if (!Array.isArray(accounts) || accounts.length === 0) {
    console.log('[electron] нет аккаунтов для остановки');
    return;
  }
  for (const account of accounts) {
    try {
      const result = runner.stop({ account });
      console.log(`[electron] стоп ${account}: ${result && result.status}`);
    } catch (err) {
      console.error(`[electron] ошибка стопа ${account}: ${err.message}`);
    }
  }
}

/** Показывает/восстанавливает главное окно (или пересоздаёт, если было закрыто). */
async function showWindow() {
  if (!focusExistingWindow(mainWindow)) {
    // Окно было закрыто полностью — создаём заново.
    await createWindow().catch((err) => {
      console.error(`[electron] не удалось открыть панель: ${err.message}`);
    });
  }
}

/**
 * Строит контекстное меню трея.
 * Вызывается при инициализации и при переключении «Запускать при старте»,
 * чтобы checkbox всегда отражал актуальное состояние.
 */
function buildTrayMenu() {
  const openAtLogin = app.getLoginItemSettings().openAtLogin;
  return Menu.buildFromTemplate([
    {
      label: 'Показать панель',
      click: () => {
        showWindow().catch(() => {});
      },
    },
    {
      label: 'Стоп всех задач',
      click: () => {
        stopAllTasks().catch(() => {});
      },
    },
    { type: 'separator' },
    {
      label: 'Запускать при старте',
      type: 'checkbox',
      checked: openAtLogin,
      click: (menuItem) => {
        const newValue = menuItem.checked;
        app.setLoginItemSettings({ openAtLogin: newValue });
        // Перестраиваем меню, чтобы checkbox отразил новое состояние.
        tray.setContextMenu(buildTrayMenu());
      },
    },
    { type: 'separator' },
    {
      label: 'Выйти',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

/** Создаёт Tray-иконку с меню. */
function createTray() {
  const icon = buildTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip('HH Auto-Otkliki');
  tray.setContextMenu(buildTrayMenu());
  // Клик по иконке — показать окно.
  tray.on('click', () => {
    showWindow().catch(() => {});
  });
}

/** Регистрирует IPC-обработчики 'dash:*' — единственный канал рендерера к данным/командам. */
function registerIpc() {
  // Управление frameless-окном (M33.1): узкие каналы для кнопок кастомного титлбара.
  // Действуют на окно-отправитель; 'win:close' идёт через штатный close (→ скрыть в трей,
  // жизненный цикл задач M29 не ломается — настоящий выход только через меню трея «Выйти»).
  ipcMain.handle('win:minimize', (e) => {
    BrowserWindow.fromWebContents(e.sender)?.minimize();
  });
  ipcMain.handle('win:maximize-toggle', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle('win:close', (e) => {
    BrowserWindow.fromWebContents(e.sender)?.close();
  });

  ipcMain.handle('dash:metrics', () => collectMetrics());
  ipcMain.handle('dash:live', () => collectLive());
  ipcMain.handle('dash:accounts', async () => (await handleAccounts(listAccounts)).body);
  ipcMain.handle('dash:tasks', () => handleTasks(runner).body);
  ipcMain.handle('dash:start', (_e, payload) => handleStart(runner, payload || {}).body);
  ipcMain.handle('dash:stop', (_e, payload) => handleStop(runner, payload || {}).body);
  ipcMain.handle('dash:login-done', async (_e, payload) => (await handleLoginDone(defaultWriteLoginDone, payload || {})).body);
  ipcMain.handle('dash:add-account', async (_e, payload) => (await handleAddAccount(defaultCreateAccount, payload || {})).body);
  ipcMain.handle('dash:read-account', async (_e, payload) => (await handleReadAccount(defaultReadAccount, payload || {})).body);
  ipcMain.handle('dash:update-account', async (_e, payload) => (await handleUpdateAccount(defaultUpdateAccount, payload || {})).body);
  ipcMain.handle('dash:delete-account', async (_e, payload) =>
    (await handleDeleteAccount(defaultDeleteAccount, runner, payload || {})).body);
  ipcMain.handle('dash:assist', (_e, payload) => handleAssistIpc(payload));

  // Демон расписания (M37.2): чтение/запись настроек + старт/стоп долгоживущего процесса.
  ipcMain.handle('dash:daemon-settings', async (_e, payload) => (await handleDaemonSettings(daemonSettingsDeps, payload || {})).body);
  ipcMain.handle('dash:daemon-start', async (_e, payload) =>
    (await handleDaemonStart({ runner, loadSettings: daemonSettingsDeps.loadSettings }, payload || {})).body);
  ipcMain.handle('dash:daemon-stop', () => handleDaemonStop({ runner }).body);

  // Поисковые параметры на аккаунт (text/area/limit): персист data/account-search.json.
  ipcMain.handle('dash:account-search', async (_e, payload) => (await handleAccountSearch(accountSearchDeps, payload || {})).body);
}

/**
 * Живой пуш блока «Сейчас» (было SSE в dashboard.js, M13.3): раз в ~400 мс сверяем mtime
 * статус/ресурс-файлов и при изменении отправляем свежий снимок в рендерер через
 * webContents.send. Best-effort — сбой чтения не роняет таймер (следующий тик повторит).
 */
function startLivePush() {
  let busy = false;
  let lastSig = null;

  const tick = async (force) => {
    if (busy) return; // не наслаиваем тики, если чтение/collectLive затянулось
    busy = true;
    try {
      const sig = buildMtimeSignature(await collectStreamMtimes());
      if (force || signatureChanged(lastSig, sig)) {
        lastSig = sig;
        const data = await collectLive();
        if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
          mainWindow.webContents.send('dash:live-update', data);
        }
      }
    } catch {
      // best-effort — сбой чтения не роняет пуш (следующий тик повторит)
    } finally {
      busy = false;
    }
  };

  tick(true);
  livePushTimer = setInterval(() => tick(false), STREAM_POLL_MS);
  if (typeof livePushTimer.unref === 'function') livePushTimer.unref(); // не держим event loop
}

if (hasSingleInstanceLock) app.on('second-instance', () => {
  focusExistingWindow(mainWindow);
});

if (hasSingleInstanceLock) app.whenReady().then(async () => {
  try {
    // Первый запуск упакованного приложения: userData пуст — создаём каталоги состояния,
    // чтобы панель могла писать (login-sentinel и т.п.). Идемпотентно (recursive mkdir).
    await ensureAppDirs();
    await loadAssistEnv(envPath);
    // Убираем дефолтное меню (File/Edit/View/Window) — у frameless-панели своего меню нет (M33.1).
    Menu.setApplicationMenu(null);
    registerIpc();
    createTray();
    await createWindow();
    startLivePush();
  } catch (err) {
    console.error(`[electron] не удалось открыть панель: ${err.message}`);
    isQuitting = true;
    app.quit();
  }
});

// На Windows закрытие последнего окна не должно завершать приложение —
// оно продолжает жить в трее. Поэтому window-all-closed НЕ вызывает app.quit().
if (hasSingleInstanceLock) app.on('window-all-closed', () => {
  // Намеренно ничего не делаем: приложение живёт в трее до «Выйти».
});

// M29.1: настоящий выход (меню трея «Выйти», app.quit из обработчика ошибок) обязан
// останавливать запущенные задачи — иначе node-процессы review/messages/daemon осиротеют
// и live-отклики продолжат идти без ведома пользователя. Первый before-quit с живыми
// задачами откладывается (preventDefault), best-effort стопит их через stopAllTasks()
// (аудит-лог — только task/account, без ключа/PII) и повторяет quit; повторный проходит насквозь.
let tasksStoppedOnQuit = false;
if (hasSingleInstanceLock) app.on('before-quit', (event) => {
  if (livePushTimer) clearInterval(livePushTimer);
  if (tasksStoppedOnQuit) return;
  tasksStoppedOnQuit = true;
  if (runner.list().length === 0) return; // нечего останавливать — выходим сразу
  event.preventDefault();
  isQuitting = true; // повторный quit не должен спрятать окно в трей вместо выхода
  console.log('[electron] выход: останавливаю запущенные задачи');
  stopAllTasks()
    .catch(() => {}) // stopAllTasks сам best-effort, страховка на всякий случай
    .finally(() => app.quit());
});
