// src/preload.cjs — контекстно-изолированный мост рендерера панели к main-процессу (IPC).
//
// CommonJS (не ESM) — Electron preload-скрипты грузятся через require() до включения
// contextIsolation-совместимого ESM-раннера. window.api — единственный канал рендерера
// наружу; сам preload не трогает fs/сеть напрямую.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  metrics: () => ipcRenderer.invoke('dash:metrics'),
  live: () => ipcRenderer.invoke('dash:live'),
  accounts: () => ipcRenderer.invoke('dash:accounts'),
  tasks: () => ipcRenderer.invoke('dash:tasks'),
  start: (payload) => ipcRenderer.invoke('dash:start', payload),
  stop: (payload) => ipcRenderer.invoke('dash:stop', payload),
  loginDone: (payload) => ipcRenderer.invoke('dash:login-done', payload),
  addAccount: (payload) => ipcRenderer.invoke('dash:add-account', payload),
  // Управление существующим аккаунтом: чтение профиля для формы правки, сохранение, удаление.
  // readAccount/updateAccount возят resume/salary (PII) по явному запросу владельца открыть
  // редактор — санкция 2026-07-06 (security.md «Account-management channel»).
  readAccount: (payload) => ipcRenderer.invoke('dash:read-account', payload),
  updateAccount: (payload) => ipcRenderer.invoke('dash:update-account', payload),
  deleteAccount: (payload) => ipcRenderer.invoke('dash:delete-account', payload),
  assist: (payload) => ipcRenderer.invoke('dash:assist', payload),
  // Демон расписания (M37.2): чтение/запись настроек + старт/стоп долгоживущего процесса.
  daemonSettings: (payload) => ipcRenderer.invoke('dash:daemon-settings', payload),
  daemonStart: (payload) => ipcRenderer.invoke('dash:daemon-start', payload),
  daemonStop: () => ipcRenderer.invoke('dash:daemon-stop'),
  // Поисковые параметры на аккаунт (text/area/limit), персист data/account-search.json.
  accountSearch: (payload) => ipcRenderer.invoke('dash:account-search', payload),
  // Управление frameless-окном (M33.1) — кнопки кастомного титлбара (Titlebar.jsx, M33.2).
  win: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('win:maximize-toggle'),
    close: () => ipcRenderer.invoke('win:close'),
  },
  onLiveUpdate: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on('dash:live-update', handler);
    return () => ipcRenderer.removeListener('dash:live-update', handler);
  },
});
