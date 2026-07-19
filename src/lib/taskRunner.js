// src/lib/taskRunner.js — реестр запущенных задач панели управления (M11.8, обновлён M12.5, M19.5, M29.2).
//
// Тонкая управляющая обёртка над чистым taskControl.js (buildTaskCommand/canStart):
// спавнит `node src/daemon.js --task … --account … [--live]` (или src/login.js для login),
// трекает дочерний процесс по паре (account, task), останавливает его kill-ом.
// Spawn/kill инъектируются — тесты не трогают реальный process (см. .claude/rules/testing.md).
//
// БЕЗОПАСНОСТЬ (инвариант M12.5/M19.5):
//   - dry-run по умолчанию: '--live' добавляется ТОЛЬКО при live === true (через buildTaskCommand).
//   - login никогда не live (сохранение сессии ≠ отправка наружу).
//   - argv передаётся МАССИВОМ в spawn (без shell) — untrusted text/area не становятся
//     shell-командой.
//   - одна задача данного ТИПА на аккаунт (account+task); apply+messages+resume+login могут идти
//     параллельно по разным типам (M12.5) — повторная пара отклоняется (409).
//   - в лог/ответ идут только account/task/pid — ни ключа, ни PII, ни текста писем.

import { spawn as nodeSpawn, spawnSync as nodeSpawnSync } from 'node:child_process';
import path from 'node:path';

import { normalizeAccountName, rootDir } from '../config.js';
import { buildTaskCommand, buildDaemonCommand, canStart, normalizeTask } from './taskControl.js';
import { nodeSpawnEnv } from './spawnEnv.js';

const DAEMON_JS = path.join(rootDir, 'src', 'daemon.js');
const LOGIN_JS = path.join(rootDir, 'src', 'login.js');
const GROUP_POLL_MS = 100;
const GROUP_TERM_GRACE_MS = 2_000;
const GROUP_STOP_TIMEOUT_MS = 10_000;

/** Windows: синхронно завершает процесс и всё созданное им дерево. */
function defaultKillProcessTree(pid) {
  const result = nodeSpawnSync(
    'taskkill.exe',
    ['/PID', String(pid), '/T', '/F'],
    { stdio: 'ignore', windowsHide: true }
  );
  return !result.error && result.status === 0;
}

function defaultSignalProcessGroup(pid, signal) {
  process.kill(-pid, signal);
}

function defaultProcessGroupState(pid) {
  try {
    process.kill(-pid, 0);
    return 'alive';
  } catch (err) {
    return err && err.code === 'ESRCH' ? 'gone' : 'error';
  }
}

function defaultSchedule(fn, delay) {
  const timer = setTimeout(fn, delay);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

/**
 * Создаёт реестр задач с инъекцией spawn/kill (для тестов — без реального process).
 *
 * @param {{
 *   spawn?: Function,        // (execPath, args, opts) → child-подобный объект {pid, on, kill}
 *   execPath?: string,       // путь к node (по умолчанию process.execPath)
 *   daemonPath?: string,     // путь к daemon.js (по умолчанию src/daemon.js)
 *   loginPath?: string,      // путь к login.js (по умолчанию src/login.js) — для задачи login (M19.5)
 *   now?: () => number,      // источник времени для startedAt (по умолчанию Date.now)
 *   log?: (msg: string) => void, // best-effort логгер (без секретов/PII)
 *   platform?: string,       // process.platform; инъекция для тестов
 *   killProcessTree?: (pid: number) => boolean, // Windows taskkill /T; инъекция для тестов
 *   useProcessGroups?: boolean, // detached POSIX process group; false только в legacy-тестах
 *   signalProcessGroup?: (pid: number, signal: string) => void,
 *   processGroupState?: (pid: number) => 'alive'|'gone'|'error',
 *   schedule?: (fn: Function, delay: number) => object,
 *   cancelSchedule?: (timer: object) => void,
 * }} [deps]
 * @returns {{ start: Function, stop: Function, list: Function }}
 */
export function createTaskRunner(deps = {}) {
  const spawnFn = typeof deps.spawn === 'function' ? deps.spawn : nodeSpawn;
  const execPath = typeof deps.execPath === 'string' && deps.execPath ? deps.execPath : process.execPath;
  const daemonPath = typeof deps.daemonPath === 'string' && deps.daemonPath ? deps.daemonPath : DAEMON_JS;
  const loginPath = typeof deps.loginPath === 'string' && deps.loginPath ? deps.loginPath : LOGIN_JS;
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  const log = typeof deps.log === 'function' ? deps.log : () => {};
  const platform = typeof deps.platform === 'string' ? deps.platform : process.platform;
  const killProcessTree = typeof deps.killProcessTree === 'function'
    ? deps.killProcessTree
    : defaultKillProcessTree;
  const useProcessGroups = typeof deps.useProcessGroups === 'boolean'
    ? deps.useProcessGroups
    : platform !== 'win32';
  const signalProcessGroup = typeof deps.signalProcessGroup === 'function'
    ? deps.signalProcessGroup
    : defaultSignalProcessGroup;
  const processGroupState = typeof deps.processGroupState === 'function'
    ? deps.processGroupState
    : defaultProcessGroupState;
  const schedule = typeof deps.schedule === 'function' ? deps.schedule : defaultSchedule;
  const cancelSchedule = typeof deps.cancelSchedule === 'function'
    ? deps.cancelSchedule
    : (timer) => clearTimeout(timer);

  // Составной ключ реестра: "account\0task" — NUL-разделитель исключает коллизии имён.
  const keyOf = (account, task) => `${account}\0${task}`;
  const accountKey = (account) => normalizeAccountName(account).toLowerCase();

  // (account\0task) → { account, task, live, pid, startedAt, child }
  const running = new Map();

  // Аккаунты, чьи файлы удаляются: reservation ставится синхронно до первого await.
  const deletingAccounts = new Set();

  const DAEMON_TASK = 'daemon';
  const DAEMON_KEY = keyOf('', DAEMON_TASK);

  /** Текущие задачи в форме, понятной canStart. */
  function runningEntries() {
    return [...running.values()].map((e) => ({ account: e.account, task: e.task }));
  }

  /** Публичный снимок запущенных задач (без child/секретов). */
  function list() {
    return [...running.values()].map((e) => ({
      account: e.account,
      task: e.task,
      pid: e.pid,
      live: e.live,
      startedAt: e.startedAt,
    }));
  }

  const validPid = (pid) => Number.isInteger(pid) && pid > 0;

  function cancelTimer(entry, field) {
    if (!entry[field]) return;
    cancelSchedule(entry[field]);
    entry[field] = null;
  }

  function removeEntry(entry) {
    cancelTimer(entry, 'pollTimer');
    cancelTimer(entry, 'graceTimer');
    cancelTimer(entry, 'timeoutTimer');
    const key = keyOf(entry.account, entry.task);
    if (running.get(key) === entry) running.delete(key);
  }

  function confirmGroupGone(entry) {
    entry.groupGone = true;
    cancelTimer(entry, 'pollTimer');
    cancelTimer(entry, 'graceTimer');
    cancelTimer(entry, 'timeoutTimer');
    if (entry.parentExited) removeEntry(entry);
  }

  function signalGroupOrConfirmGone(entry, signal) {
    try {
      signalProcessGroup(entry.pid, signal);
      return true;
    } catch (err) {
      if (err && err.code === 'ESRCH') {
        confirmGroupGone(entry);
        return true;
      }
      return false;
    }
  }

  function watchProcessGroup(entry) {
    if (entry.groupGone || entry.groupCheckFailed || entry.pollTimer) return;
    const state = processGroupState(entry.pid);
    if (state === 'gone') {
      confirmGroupGone(entry);
      return;
    }
    if (state !== 'alive') {
      entry.groupCheckFailed = true;
      cancelTimer(entry, 'graceTimer');
      cancelTimer(entry, 'timeoutTimer');
      return;
    }
    entry.pollTimer = schedule(() => {
      entry.pollTimer = null;
      watchProcessGroup(entry);
    }, GROUP_POLL_MS);
  }

  function handleParentExit(entry) {
    entry.parentExited = true;
    if (platform === 'win32') {
      if (!entry.stopping || entry.treeConfirmed) removeEntry(entry);
      return;
    }
    if (!useProcessGroups) {
      removeEntry(entry);
      return;
    }
    if (!validPid(entry.pid)) {
      removeEntry(entry);
      return;
    }
    if (entry.groupGone) {
      removeEntry(entry);
      return;
    }
    watchProcessGroup(entry);
  }

  function requestStop(entry) {
    if (entry.stopping) return !entry.stopFailed && !entry.groupCheckFailed;
    entry.stopping = true;

    if (platform === 'win32') {
      if (!validPid(entry.pid)) {
        entry.stopFailed = true;
        return false;
      }
      try {
        entry.treeConfirmed = killProcessTree(entry.pid) === true;
      } catch {
        entry.treeConfirmed = false;
      }
      if (!entry.treeConfirmed) {
        entry.stopFailed = true;
        return false;
      }
      if (entry.parentExited) removeEntry(entry);
      return true;
    }

    if (useProcessGroups) {
      if (!validPid(entry.pid)) {
        entry.stopFailed = true;
        return false;
      }
      try {
        if (!signalGroupOrConfirmGone(entry, 'SIGTERM')) {
          throw new Error('process group signal failed');
        }
        if (entry.groupGone) return true;
        watchProcessGroup(entry);
        if (entry.groupCheckFailed) throw new Error('process group state unavailable');
        entry.graceTimer = schedule(() => {
          entry.graceTimer = null;
          if (entry.groupGone || entry.groupCheckFailed) return;
          if (!signalGroupOrConfirmGone(entry, 'SIGKILL')) {
            entry.groupCheckFailed = true;
            cancelTimer(entry, 'pollTimer');
            cancelTimer(entry, 'timeoutTimer');
          }
        }, GROUP_TERM_GRACE_MS);
        entry.timeoutTimer = schedule(() => {
          entry.timeoutTimer = null;
          if (entry.groupGone) return;
          entry.groupCheckFailed = true;
          cancelTimer(entry, 'pollTimer');
          cancelTimer(entry, 'graceTimer');
        }, GROUP_STOP_TIMEOUT_MS);
        return true;
      } catch {
        entry.stopFailed = true;
        entry.groupCheckFailed = true;
        cancelTimer(entry, 'pollTimer');
        cancelTimer(entry, 'graceTimer');
        cancelTimer(entry, 'timeoutTimer');
        return false;
      }
    }

    try {
      if (!entry.child || typeof entry.child.kill !== 'function') throw new Error('child.kill unavailable');
      if (entry.child.kill('SIGTERM') === false) throw new Error('signal delivery failed');
      return true;
    } catch {
      entry.stopFailed = true;
      return false;
    }
  }

  /**
   * Запускает задачу для аккаунта.
   *
   * @param {{task: string, account: string, live?: boolean, limit?: number|string,
   *          text?: string, area?: number|string}} opts
   * @returns {{ok: boolean, status: number, account?: string, task?: string,
   *            pid?: number, live?: boolean, reason?: string}}
   */
  function start(opts = {}) {
    // 1. Сборка argv (валидирует task/account, бросает на мусоре) → 400 при невалидном.
    let argv;
    try {
      argv = buildTaskCommand(opts);
    } catch (err) {
      return { ok: false, status: 400, reason: err.message };
    }

    // task/account берём из нормализованных opts (buildTaskCommand уже провалидировал их);
    // из argv позиционно нельзя — login-argv не daemon-argv (['--panel','--account',name]).
    const task = normalizeTask(opts.task == null ? '' : String(opts.task));
    const account = typeof opts.account === 'string' ? opts.account.trim() : '';
    // login никогда не live (сохранение сессии ≠ отправка); прочие — по явному opt-in.
    const live = task !== 'login' && opts.live === true;

    const canonicalAccount = accountKey(account);
    if (deletingAccounts.has(canonicalAccount)) {
      return { ok: false, status: 409, account, task, reason: 'Аккаунт удаляется' };
    }
    if (running.has(DAEMON_KEY)) {
      return { ok: false, status: 409, account, task, reason: 'Демон расписания уже запущен' };
    }

    // 2. Инвариант: одна задача данного типа на аккаунт. Та же пара → 409.
    // M29.2: слот (account, task) резервируется СИНХРОННО до spawn — атомарная
    // проверка-и-вставка в Map закрывает гонку check→spawn: второй быстрый `dash:start`
    // той же пары видит занятый слот ещё до того, как первый успел заспавнить процесс.
    const key = keyOf(account, task);
    const sameCanonicalTask = runningEntries().some((entry) =>
      accountKey(entry.account) === canonicalAccount && normalizeTask(entry.task) === task);
    if (running.has(key) || sameCanonicalTask || !canStart(runningEntries(), account, task)) {
      return { ok: false, status: 409, account, task, reason: 'Эта задача для аккаунта уже запущена' };
    }
    const entry = {
      account,
      task,
      live,
      pid: null,
      startedAt: now(),
      child: null,
      stopping: false,
      stopFailed: false,
      parentExited: false,
      treeConfirmed: false,
      groupGone: false,
      groupCheckFailed: false,
      pollTimer: null,
      graceTimer: null,
      timeoutTimer: null,
    };
    running.set(key, entry);

    // 3. Спавн дочернего процесса. argv — массивом, без shell.
    // Выбираем скрипт: login → login.js (headful), остальные → daemon.js.
    const scriptPath = task === 'login' ? loginPath : daemonPath;
    let child;
    try {
      child = spawnFn(execPath, [scriptPath, ...argv], {
        stdio: 'inherit',
        env: nodeSpawnEnv(),
        detached: useProcessGroups,
      });
    } catch (err) {
      running.delete(key); // спавн не удался — освобождаем зарезервированный слот
      return { ok: false, status: 500, account, task, reason: err.message };
    }

    const pid = child && typeof child.pid === 'number' ? child.pid : null;
    entry.pid = pid;
    entry.child = child;

    // Снимаем запись из реестра, когда процесс завершится (чтобы пара account+task освободилась).
    if (child && typeof child.on === 'function') {
      child.on('exit', () => handleParentExit(entry));
      child.on('close', () => handleParentExit(entry));
      child.on('error', () => {
        if (!validPid(entry.pid)) handleParentExit(entry);
      });
    }

    // Лог без секретов/PII: только task/account/live/pid. Префикс различает login/live/dry-run,
    // чтобы аудит логов отделял реальные отправки наружу от прогонов вхолостую и от логинов.
    const prefix = task === 'login'
      ? 'Логин запущен оператором'
      : (live ? 'LIVE запущен оператором' : 'dry-run запущен');
    log(`[control] ${prefix}: ${task}/${account} (live=${live}, pid=${pid})`);
    return { ok: true, status: 200, account, task, pid, live };
  }

  /**
   * Останавливает задачу(-и) аккаунта: kill трекаемого процесса.
   * Windows завершает всё дерево через taskkill /T; POSIX-задачи запускаются отдельной process
   * group, получают групповой SIGTERM/SIGKILL и остаются в реестре до исчезновения PGID.
   *
   * opts.task (опционально): если указан — нормализуется через normalizeTask (алиасы
   *   разрешаются: poll→messages, bump/micro-edit→resume). Неизвестное значение → 400.
   *   Если не указан — останавливает ВСЕ задачи аккаунта.
   *
   * Возвращает:
   *   ровно одна задача → { ok, status:200, account, task }   (обратная совместимость).
   *   несколько задач   → { ok, status:200, account, stopped: string[] }.
   *
   * @param {{account: string, task?: string}} opts
   * @returns {{ok: boolean, status: number, account?: string, task?: string,
   *            stopped?: string[], reason?: string}}
   */
  function stop(opts = {}) {
    const account = typeof opts.account === 'string' ? opts.account.trim() : '';
    if (!account) return { ok: false, status: 400, reason: 'Параметр account обязателен' };

    // Фильтр по task (опциональный): нормализуем через normalizeTask — алиасы разрешаются,
    // неизвестное значение возвращает null → 400. Если opts.task не указан — wantTask=null,
    // останавливаем все задачи аккаунта.
    let wantTask = null;
    if (typeof opts.task === 'string' && opts.task.trim()) {
      const rawTask = opts.task.trim();
      wantTask = normalizeTask(rawTask);
      if (wantTask === null) {
        return { ok: false, status: 400, account, reason: 'Неизвестная задача: ' + rawTask };
      }
    }

    // Собираем все совпадающие записи.
    const matches = [];
    for (const e of running.values()) {
      if (e.account !== account) continue;
      if (wantTask !== null && e.task !== wantTask) continue;
      matches.push(e);
    }

    if (matches.length === 0) {
      return { ok: false, status: 404, account, reason: 'Нет запущенной задачи для аккаунта' };
    }

    const failed = [];
    for (const entry of matches) {
      if (!requestStop(entry)) {
        failed.push(entry.task);
        continue;
      }
      log(`[control] Остановка запрошена оператором: ${entry.task}/${entry.account}`);
    }

    if (failed.length > 0) {
      return {
        ok: false,
        status: 500,
        account,
        reason: 'Не удалось подтвердить остановку дерева процессов',
      };
    }

    // Обратная совместимость: одна задача → task-поле; несколько → stopped-массив.
    if (matches.length === 1) {
      return { ok: true, status: 200, account, task: matches[0].task };
    }
    return { ok: true, status: 200, account, stopped: matches.map((e) => e.task) };
  }

  // --- Долгоживущий демон расписания (M37.2) ---
  // Одна ГЛОБАЛЬНАЯ задача (task === 'daemon', account === ''): один процесс `node src/daemon.js`
  // в режиме цикла (без --task) обслуживает все аккаунты. Живёт в том же реестре, что и
  // остальные задачи, — значит stopAllTasks/before-quit (M29) его тоже остановят (не сиротить).
  /**
   * Запускает демон расписания. argv — из buildDaemonCommand (dry-run по умолчанию; --live
   * только при settings.live === true; --reply-auto только при replyAuto && live — инвариант safety).
   * Повторный запуск при живом демоне → 409.
   *
   * @param {object} [settings] — параметры прогона (см. buildDaemonCommand) + live.
   * @returns {{ok: boolean, status: number, task?: string, pid?: number, live?: boolean, reason?: string}}
   */
  function startDaemon(settings = {}) {
    if (deletingAccounts.size > 0) {
      return { ok: false, status: 409, task: DAEMON_TASK, reason: 'Идёт удаление аккаунта' };
    }
    if (running.has(DAEMON_KEY)) {
      return { ok: false, status: 409, task: DAEMON_TASK, reason: 'Демон расписания уже запущен' };
    }
    if ([...running.values()].some((entry) => entry.task !== DAEMON_TASK)) {
      return { ok: false, status: 409, task: DAEMON_TASK, reason: 'Сначала остановите запущенные задачи' };
    }
    const live = settings && settings.live === true;
    const argv = buildDaemonCommand(settings);

    // Резервируем слот СИНХРОННО до spawn (как в start, M29.2) — второй быстрый старт видит занято.
    const entry = {
      account: '',
      task: DAEMON_TASK,
      live,
      pid: null,
      startedAt: now(),
      child: null,
      stopping: false,
      stopFailed: false,
      parentExited: false,
      treeConfirmed: false,
      groupGone: false,
      groupCheckFailed: false,
      pollTimer: null,
      graceTimer: null,
      timeoutTimer: null,
    };
    running.set(DAEMON_KEY, entry);

    let child;
    try {
      child = spawnFn(execPath, [daemonPath, ...argv], {
        stdio: 'inherit',
        env: nodeSpawnEnv(),
        detached: useProcessGroups,
      });
    } catch (err) {
      running.delete(DAEMON_KEY); // спавн не удался — освобождаем слот
      return { ok: false, status: 500, task: DAEMON_TASK, reason: err.message };
    }

    const pid = child && typeof child.pid === 'number' ? child.pid : null;
    entry.pid = pid;
    entry.child = child;

    if (child && typeof child.on === 'function') {
      child.on('exit', () => handleParentExit(entry));
      child.on('close', () => handleParentExit(entry));
      child.on('error', () => {
        if (!validPid(entry.pid)) handleParentExit(entry);
      });
    }

    // Лог без секретов/PII: только флаг live и pid (аргументы прогона в лог не пишем).
    log(`[control] Демон расписания ${live ? 'LIVE' : 'dry-run'} запущен оператором (pid=${pid})`);
    return { ok: true, status: 200, task: DAEMON_TASK, pid, live };
  }

  /**
   * Останавливает демон расписания (graceful SIGTERM, как stop — не сиротить, M29).
   * Демон не запущен → 404. Never-throws.
   *
   * @returns {{ok: boolean, status: number, task: string, reason?: string}}
   */
  function stopDaemon() {
    const entry = running.get(DAEMON_KEY);
    if (!entry) {
      return { ok: false, status: 404, task: DAEMON_TASK, reason: 'Демон расписания не запущен' };
    }
    if (!requestStop(entry)) {
      return {
        ok: false,
        status: 500,
        task: DAEMON_TASK,
        reason: 'Не удалось подтвердить остановку дерева процессов',
      };
    }
    log('[control] Остановка демона расписания запрошена оператором');
    return { ok: true, status: 200, task: DAEMON_TASK };
  }

  /**
   * Атомарно резервирует аккаунт для удаления. Пока reservation активен, запуск задач этого
   * аккаунта и глобального демона запрещён. Активные/останавливающиеся процессы блокируют удаление.
   *
   * @param {string} rawAccount
   * @returns {{ok: boolean, status: number, reason?: string}}
   */
  function beginAccountDelete(rawAccount) {
    const account = normalizeAccountName(rawAccount);
    const canonicalAccount = accountKey(account);
    if (!account || canonicalAccount === 'default') {
      return { ok: false, status: 400, reason: 'Нельзя удалить аккаунт default' };
    }
    if (running.has(DAEMON_KEY)) {
      return { ok: false, status: 409, reason: 'daemon' };
    }
    if (deletingAccounts.has(canonicalAccount)) {
      return { ok: false, status: 409, reason: 'account' };
    }
    for (const entry of running.values()) {
      if (accountKey(entry.account) === canonicalAccount) {
        return { ok: false, status: 409, reason: 'account' };
      }
    }
    deletingAccounts.add(canonicalAccount);
    return { ok: true, status: 200 };
  }

  /** Освобождает reservation удаления (вызывается handleDeleteAccount в finally). */
  function endAccountDelete(rawAccount) {
    deletingAccounts.delete(accountKey(rawAccount));
  }

  return {
    start,
    stop,
    list,
    startDaemon,
    stopDaemon,
    beginAccountDelete,
    endAccountDelete,
  };
}
