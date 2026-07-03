# PROGRESS — M33 ui-chrome (оконный хром)

Ветка `ralph/ui-chrome` (SPLIT). Прогресс майлстоуна M33 (кастомный титлбар + иконка + трей).

- 2026-07-04 (M33.1) Frameless-окно + IPC управления окном. `BrowserWindow({ frame: false })`
  (electron-main.js) — системную рамку/титлбар теперь рисует рендерер (Titlebar.jsx — M33.2).
  `Menu.setApplicationMenu(null)` в `whenReady` — дефолтное меню File/Edit/View/Window убрано.
  Три узких IPC-хендлера `win:minimize`/`win:maximize-toggle`/`win:close` в `registerIpc`
  (действуют на окно-отправитель через `BrowserWindow.fromWebContents(e.sender)`; `maximize-toggle`
  возвращает новое состояние `isMaximized` для смены иконки кнопки); preload — сгруппированные
  именованные методы `api.win.{minimize,maximizeToggle,close}` (без raw `ipcRenderer`).
  ИНВАРИАНТ M29 сохранён: `win:close` → штатный `win.close()` → существующий `close`-обработчик
  прячет окно в трей (не завершает приложение); настоящий выход по-прежнему только через меню трея
  «Выйти» (before-quit стопит задачи). CSP/`contextIsolation`/`sandbox`/`setWindowOpenHandler`/
  `will-navigate` не тронуты; открытого порта не добавлено; рантайм-deps не выросли.
  Верификация: `node --check` main+preload — ок; `npm test` 1415/1415 зелёных.
  ГРАНИЦА ЧЕСТНОСТИ: живой GUI-smoke (`npm run electron` открывает окно без рамки/меню) из этой
  сессии не выполнен — Electron-GUI не стартует из job-object сессии ралфа (урок M22.4). Проверено
  структурно (parse-check + логика поверх штатных Electron-API). Визуальную проверку окна без рамки
  и работу кнопок закрыть при ручном smoke в M33.5.
