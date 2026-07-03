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
- 2026-07-04 (M33.3) Иконка приложения без зависимостей. `build/gen-icon.mjs` (новый) — чистый Node:
  `node:zlib` `deflateSync` + ручная сборка PNG-чанков (IHDR/IDAT/IEND, свой CRC32), без пакетов и
  webfonts (инвариант блока). Рисует RGBA с суперсэмплингом SS=4 (гладкие края скруглений/букв):
  плита `inPlate` — rounded-rect SDF, радиус 0.18, цвет `--bg-inset #101216` (TURA почти-чёрный);
  знак «HH» `inMark` — две жирные «H» прямоугольниками (stem 0.085, кроссбар по центру), белым.
  Генерит `build/icon.png` 256², `build/tray-32.png`, `build/tray-16.png` (последние два — под трей
  M33.4). Встроенный `verify()` на каждом прогоне парсит PNG-сигнатуру + размеры из IHDR (acceptance
  «валидность парсом IHDR» выполняется самим скриптом). Идемпотентность подтверждена: sha1 всех трёх
  PNG совпал на повторном прогоне (`deflateSync` детерминирован при том же входе). `electron-builder.yml`
  → `win.icon: build/icon.png` (electron-builder принимает PNG ≥256² и сам конвертит в .ico).
  `electron-main.js` `createWindow`: `icon: build/icon.png` под `existsSync`-гардом — `build/` не входит
  в `files` упаковки (в exe иконку зашивает electron-builder), в упакованном приложении файла нет →
  гард молча пропускает, dev-таскбар получает иконку. Верификация: `node build/gen-icon.mjs` → 3
  валидных PNG (256²/32²/16², 1809/232/174 байт); `npm run dist:dir` собрал `HH-Auto-Otkliki.exe` и
  electron-builder сгенерил `dist_electron/.icon-ico/icon.ico` из нашего PNG (иконка принята и вшита);
  `resources/app/build` в дистрибутиве отсутствует (build/ не пакуется — гард корректен). Визуалка
  `icon.png` (Read-как-изображение): белый «HH» на скруглённой почти-чёрной плите, монохром TURA.
  `node --check` main+gen — ок; `npm test` 1415/1415 зелёных. CSP/IPC/preload/sandbox не тронуты,
  рантайм-deps не выросли. Дифф мелкий (офлайн-генератор + guard-иконка + конфиг, без секретов/PII/
  сети) → Opus code/security-ревью не гонялись, самопроверка orchestrator. ГРАНИЦА ЧЕСТНОСТИ: живой
  вид иконки в таскбаре/трее/exe — при ручном smoke M33.5 (Electron-GUI не стартует из job-object
  сессии ралфа, урок M22.4).
- 2026-07-04 (M33.4) Трей на реальной TURA-иконке. Трей-инфраструктура уже была в `electron-main.js`
  (`createTray`/`buildTrayMenu`/`stopAllTasks`/`showWindow` — наследие панели, close уже прячет в трей)
  — переиспользована, не переписана. `buildTrayIcon()` теперь грузит сгенерированный монохром
  `build/tray-16.png` через `nativeImage.createFromPath` + retina-представление из `build/tray-32.png`
  (`addRepresentation({ scaleFactor: 2, buffer: readFileSync(png32) })`); при отсутствии/пустоте файла
  (`isEmpty()`-гард) — фолбэк на прежний встроенный base64, чтобы трей всегда получил валидную иконку.
  Под спецификацию M33.4: tooltip `'hh-auto-otkliki'` → `'HH Auto-Otkliki'`, пункт меню «Открыть
  панель» → «Показать панель» (show+focus, `showWindow`), реакция на `tray.on('click')` (одиночный,
  было `double-click`). Меню «Стоп всех задач»/«Запускать при старте»/«Выйти» сохранены; «Выйти» —
  прежний путь M29 (`isQuitting=true; app.quit()` → before-quit best-effort стопит задачи, процессы не
  сиротеет). Сворачивание в трей по close НЕ вводилось (оно уже было до M33 — поведение close не
  тронуто). `electron-builder.yml` → в `files` добавлены `build/tray-16.png`/`build/tray-32.png`: трей
  читает их на рантайме (`createFromPath`), поэтому в упаковке они должны реально лежать на диске
  (в отличие от `win.icon`, который electron-builder вшивает сам); `build/icon.png` остаётся вне пакета
  (window-icon-гард в `createWindow` по-прежнему корректно пропускает в упаковке). CSP/IPC/preload/
  sandbox/`setWindowOpenHandler`/`will-navigate` не тронуты; нового IPC/порта нет; рантайм-deps не
  выросли. Верификация: `node --check src/electron-main.js` — ок; `npm test` 1415/1415 зелёных; оба
  tray-PNG валидны (сигнатура + IHDR 16×16 / 32×32). Дифф мелкий (одна функция + labels/tooltip/click +
  конфиг упаковки, без секретов/PII/сети) → Opus code-ревью не гонялся, самопроверка orchestrator.
  ГРАНИЦА ЧЕСТНОСТИ: живой вид иконки в трее и работа меню/клика (`npm run electron`) из сессии ралфа
  не выполнены — Electron-GUI не стартует из job-object (урок M22.4); проверено структурно (parse-check
  + валидность PNG + логика поверх штатных Electron-API). Визуальный smoke трея — в M33.5.
- 2026-07-04 (M33.5) Приёмка M33. Прогнаны все acceptance-гейты майлстоуна:
  1. **`npm test` зелёный** — 1415/1415 (0 fail).
  2. **`npm run dist:dir` собирает exe с иконкой** — `ui:build` (31 модуль, Titlebar+titlebar.css в
     бандле), затем electron-builder: собран подписанный `dist_electron/win-unpacked/HH-Auto-Otkliki.exe`
     (235 МБ); electron-builder сгенерил `dist_electron/.icon-ico/icon.ico` (10 КБ) из нашего
     `build/icon.png` (иконка принята и вшита); `resources/app/build/{tray-16,tray-32}.png` реально
     лежат в упаковке (трей читает их на рантайме через `createFromPath` — в `files` из M33.4);
     `resources/app/build/icon.png` отсутствует (window-icon-гард `existsSync` в упаковке корректно
     пропускает — как задумано M33.3).
  3. **Визуальный smoke рендер-части — headless-Chromium по собранному `src/ui/dist` со стабом
     window.api** (Electron-GUI не стартует из job-object сессии ралфа — урок M22.4): 11/11 PASS —
     Titlebar монтируется, бренд «HH-AUTO-OTKLIKI», три оконные кнопки − □ × каждая с inline-SVG,
     вся полоса `-webkit-app-region: drag` / `.titlebar__controls` — `no-drag`, фон титлбара
     резолвится из токенов и РАЗЛИЧАЕТСЯ в dark vs light (обе темы живы), клики кнопок не бросают
     (мост-стаб no-op), 0 console/page-ошибок.
  ГРАНИЦА ЧЕСТНОСТИ (явно, по требованию acceptance): нативный оконный хром Electron — frameless-окно
  без системной рамки/меню, иконка в системном трее и таскбаре, реальный drag окна за титлбар, работа
  трей-меню/клика — из этой сессии НЕ проверен вживую: Electron-GUI не стартует из job-object сессии
  ралфа (урок M22.4). Проверено максимально возможным без GUI: сборка exe + раскладка иконок/трея на
  диске + `node --check` main/preload + headless-рендер титлбара обеих тем + `npm test`. Живой GUI-smoke
  (окно без рамки, трей, перетаскивание, обе темы) — за оператором при ручном запуске `npm run electron`
  / готового exe. Все структурно-проверяемые acceptance-пункты M33 выполнены; M33 завершён.
