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
- 2026-07-04 (M33.2) Кастомный титлбар. `components/Titlebar.jsx` (новый) — полоса 38px: слева бренд
  «HH-AUTO-OTKLIKI» (TURA: жирный uppercase, `--ls-wider`), справа кнопки − □ × как inline-SVG 12px
  `currentColor` (без внешних иконок — CSP `default-src 'none'`). Клики идут в оконный мост
  `window.api.win.{minimize,maximizeToggle,close}` (M33.1) через `callWin()` — never-throw, если
  моста нет (dev/браузер/стаб). `titlebar.css` (новый): вся полоса `-webkit-app-region: drag`,
  `.titlebar__controls` — `no-drag` (кнопки кликаются, окно таскается за остальную полосу); hover
  ×-кнопки → `--danger`/`--danger-soft`; цвета только токены. Каркас окна: главный `main.jsx` обёрнут
  в `.app-frame` (100vh, flex-column, overflow hidden) → `Titlebar` + `.app-body` (flex:1, скролл);
  `.app-body .shell { min-height:100% }` переопределяет `min-height:100vh` из app.css (сам app.css/
  AppShell не тронуты — территория M34), чтобы скролл жил под фиксированным титлбаром. Кнопки — с
  `aria-label`/`title` (Свернуть/Развернуть/Закрыть). Обе темы работают через существующие токены.
  Верификация: `npm run ui:build` зелёный (31 модуль, Titlebar+titlebar.css в бандле — JSX-ошибка
  завалила бы сборку); `npm test` 1415/1415 зелёных. ГРАНИЦА ЧЕСТНОСТИ: живой визуальный smoke
  (перетаскивание окна за титлбар, клики кнопок, обе темы в `npm run electron`) из сессии ралфа не
  выполнен — Electron-GUI не стартует из job-object (урок M22.4); dist git-ignored и закрыт от Read,
  поэтому grep бандла не проводился. Ручная визуалка обеих тем — в M33.5.
