// Чистый модуль управления задачами демона hh-auto-otkliki (M11.7, обновлён M12.5, M19.5).
// Без IO, сети, Date.now() — только сборка argv и проверка занятости аккаунта.
//
// Безопасные дефолты:
//   live: false — live-режим требует явного live:true (opt-in).
//
// buildTaskCommand(opts) → string[]   — argv для node src/daemon.js (или login.js для login)
// canStart(runningTasks, account, task) → boolean — одна задача данного ТИПА на аккаунт;
//   разные задачи на одном аккаунте разрешены (M12.5)

export const ALLOWED_TASKS = ['apply', 'messages', 'resume', 'login'];

/**
 * Нормализует значение task: алиасы, trim, lowercase.
 * Возвращает нормализованную строку или null при неизвестном значении.
 *
 * Алиасы: poll→messages, bump/micro-edit→resume.
 *
 * @param {string} raw
 * @returns {string|null}
 */
export function normalizeTask(raw) {
  if (typeof raw !== 'string') return null;
  const t = raw.trim().toLowerCase();
  if (t === 'poll') return 'messages';
  if (t === 'bump' || t === 'micro-edit') return 'resume';
  if (ALLOWED_TASKS.includes(t)) return t;
  return null;
}

/**
 * Строит argv для запуска `node src/daemon.js ...argv`.
 *
 * Безопасность:
 *   live: false (дефолт) → флаг --live НЕ добавляется (dry-run по умолчанию на стороне демона).
 *   live: true  → добавляет '--live' (явный opt-in).
 *
 * limit/text/area добавляются ТОЛЬКО для задачи apply; для messages/resume игнорируются.
 *
 * @param {{
 *   task: string,
 *   account: string,
 *   live?: boolean,
 *   limit?: number|string,
 *   text?: string,
 *   area?: number|string,
 * }} opts
 * @returns {string[]}
 * @throws {Error} если task или account невалидны.
 */
export function buildTaskCommand({ task, account, live = false, limit, text, area } = {}) {
  // Валидация task.
  const normalizedTask = normalizeTask(task == null ? '' : String(task));
  if (normalizedTask === null) {
    const raw = (task == null ? '' : String(task)).trim().toLowerCase() || '<пусто>';
    throw new Error(
      `Параметр task должен быть одним из: apply, messages, resume, login (получено: ${raw})`
    );
  }

  // Валидация account.
  const trimmedAccount = typeof account === 'string' ? account.trim() : '';
  if (!trimmedAccount) {
    throw new Error('Параметр account обязателен');
  }

  // login (M19.5): отдельный скрипт src/login.js --panel (headful), НЕ daemon.js.
  // --live НЕ применяется (сохранение сессии ≠ отправка наружу); limit/text/area не нужны.
  if (normalizedTask === 'login') {
    return ['--panel', '--account', trimmedAccount];
  }

  const argv = [];

  // Порядок: --task, --account, затем apply-only поля, затем --reply-auto, --live последним.
  argv.push('--task', normalizedTask);
  argv.push('--account', trimmedAccount);

  // apply-only: limit, text, area.
  if (normalizedTask === 'apply') {
    // --text: только непустая строка.
    if (typeof text === 'string' && text.trim()) {
      argv.push('--text', text.trim());
    }

    // --area: только непустое значение после String()/trim().
    if (area != null) {
      const areaStr = String(area).trim();
      if (areaStr) {
        argv.push('--area', areaStr);
      }
    }

    // --limit: только если целое положительное число (count). Дробное → floor.
    if (limit != null) {
      const n = Math.floor(Number(limit));
      if (Number.isFinite(n) && n >= 1) {
        argv.push('--limit', String(n));
      }
    }
  }

  // --reply-auto: ТОЛЬКО для messages в live-режиме. Оператор уже подтвердил Live
  // в панели (тумблер Dry-run→Live + confirm-диалог) — это и есть подтверждение
  // авто-отправки ответов. Dry-run → флаг НЕ добавляется (preview без отправки);
  // apply/resume его не используют. decideSend-гейт остаётся load-bearing на стороне
  // отправки (replyAuto===true строго, dry-run не шлёт) — флаг лишь разрешает.
  if (normalizedTask === 'messages' && live === true) {
    argv.push('--reply-auto');
  }

  // --live: ТОЛЬКО при явном live === true (ключевой инвариант безопасности).
  if (live === true) {
    argv.push('--live');
  }

  return argv;
}

/**
 * Строит argv для запуска долгоживущего демона расписания
 * `node src/daemon.js ...argv` БЕЗ `--task` (режим цикла: POLL_MESSAGES / MICRO_EDIT / APPLY_RUN).
 *
 * В отличие от buildTaskCommand (один шаг, один аккаунт) — демон многоаккаунтный
 * (`--accounts acc1,acc2`) и принимает интервалы опроса. Флаги — из parseDaemonArgs:
 *   --accounts, --text, --area, --limit, --messages-interval, --micro-edit-interval,
 *   --reply-auto, --live.
 *
 * Безопасность (тот же инвариант, что buildTaskCommand):
 *   live: false (дефолт) → ни --live, ни --reply-auto не добавляются (dry-run на стороне демона).
 *   live: true → добавляет '--live'; '--reply-auto' — только при replyAuto === true И live === true
 *   (авто-отправка ответов имеет смысл лишь в live; decideSend-гейт остаётся load-bearing).
 *
 * Мусорные/пустые значения отбрасываются (демон применит свои дефолты). Никогда не бросает.
 *
 * @param {{
 *   accounts?: string[]|string,
 *   text?: string,
 *   area?: number|string,
 *   limit?: number|string,
 *   messagesPollMinutes?: number|string,
 *   microEditMinutes?: number|string,
 *   replyAuto?: boolean,
 *   live?: boolean,
 *   workFrom?: number,
 *   workTo?: number,
 * }} [settings]
 * @returns {string[]}
 */
export function buildDaemonCommand(settings) {
  const {
    accounts,
    text,
    area,
    limit,
    messagesPollMinutes,
    microEditMinutes,
    replyAuto = false,
    live = false,
    workFrom,
    workTo,
  } = (settings && typeof settings === 'object') ? settings : {};

  const argv = [];

  // --accounts: массив или строка через запятую → нормализованный список непустых алиасов.
  // Пусто → флаг не добавляется (демон применит дефолт 'default').
  const rawList = Array.isArray(accounts)
    ? accounts
    : (typeof accounts === 'string' ? accounts.split(',') : []);
  const list = rawList
    .map((a) => (typeof a === 'string' ? a.trim() : ''))
    .filter(Boolean);
  if (list.length > 0) {
    argv.push('--accounts', list.join(','));
  }

  // --text: только непустая строка.
  if (typeof text === 'string' && text.trim()) {
    argv.push('--text', text.trim());
  }

  // --area: только непустое значение после String()/trim().
  if (area != null) {
    const areaStr = String(area).trim();
    if (areaStr) {
      argv.push('--area', areaStr);
    }
  }

  // --limit: только целое положительное (count). Дробное → floor.
  if (limit != null) {
    const n = Math.floor(Number(limit));
    if (Number.isFinite(n) && n >= 1) {
      argv.push('--limit', String(n));
    }
  }

  // --messages-interval: только положительное число минут.
  if (messagesPollMinutes != null) {
    const n = Number(messagesPollMinutes);
    if (Number.isFinite(n) && n > 0) {
      argv.push('--messages-interval', String(n));
    }
  }

  // --micro-edit-interval: только положительное число минут.
  if (microEditMinutes != null) {
    const n = Number(microEditMinutes);
    if (Number.isFinite(n) && n > 0) {
      argv.push('--micro-edit-interval', String(n));
    }
  }

  // --reply-auto: ТОЛЬКО при replyAuto === true И live === true (авто-отправка имеет смысл
  // лишь в live; decideSend-гейт остаётся строгим на стороне отправки).
  if (replyAuto === true && live === true) {
    argv.push('--reply-auto');
  }

  // --work-from / --work-to: только конечные числа (иначе демон применит дефолты).
  if (Number.isFinite(workFrom)) {
    argv.push('--work-from', String(Math.floor(workFrom)));
  }
  if (Number.isFinite(workTo)) {
    argv.push('--work-to', String(Math.floor(workTo)));
  }

  // --stay-alive: панель-запускаемый демон должен оставаться живым вне рабочих часов.
  // Добавляется ВСЕГДА (buildDaemonCommand используется только панелью, не CLI/тестами).
  argv.push('--stay-alive');

  // --live: ТОЛЬКО при явном live === true (ключевой инвариант безопасности).
  if (live === true) {
    argv.push('--live');
  }

  return argv;
}

/**
 * Статус долгоживущего демона расписания по снимку запущенных задач панели.
 *
 * Демон — одна ГЛОБАЛЬНАЯ задача (`task === 'daemon'`), не привязанная к аккаунту:
 * один процесс обслуживает все аккаунты. Реестр задач сам снимает запись при выходе
 * процесса, поэтому наличие записи `daemon` = процесс жив.
 *
 * Never-throws: не-массив / битые записи → `{ running: false, pid: null }`.
 *
 * @param {Array<{task: string, pid?: number}>} runningTasks — снимок из taskRunner.list().
 * @returns {{ running: boolean, pid: number|null }}
 */
export function daemonStatus(runningTasks) {
  const tasks = Array.isArray(runningTasks) ? runningTasks : [];
  for (const entry of tasks) {
    if (entry == null || typeof entry !== 'object') continue;
    if (entry.task === 'daemon') {
      const pid = typeof entry.pid === 'number' ? entry.pid : null;
      return { running: true, pid };
    }
  }
  return { running: false, pid: null };
}

/**
 * Проверяет, можно ли запустить задачу для аккаунта.
 *
 * Инвариант M12.5: одна задача данного ТИПА на аккаунт одновременно;
 * разные задачи на одном аккаунте разрешены (apply+messages+resume могут идти параллельно).
 * (Ранее M11: одна задача на аккаунт — изменено в M12.5.)
 *
 * Возвращает false если пара (account, task) уже запущена, task неизвестен,
 * или account невалиден.
 *
 * @param {Array<{account: string, task: string}>} runningTasks — текущие задачи.
 * @param {string} account — имя аккаунта.
 * @param {string} task — задача (с поддержкой алиасов).
 * @returns {boolean}
 */
export function canStart(runningTasks, account, task) {
  // Защита: account должен быть непустой строкой.
  const trimmedAccount = typeof account === 'string' ? account.trim() : '';
  if (!trimmedAccount) return false;

  // Защита: task должен нормализоваться в известное значение.
  const normalizedTask = normalizeTask(task == null ? '' : String(task));
  if (normalizedTask === null) return false;

  // Защита: runningTasks должен быть массивом.
  const tasks = Array.isArray(runningTasks) ? runningTasks : [];

  // Проверяем, занята ли конкретная пара (account, task) — case-sensitive для account.
  for (const entry of tasks) {
    // Пропускаем некорректные записи.
    if (entry == null || typeof entry !== 'object') continue;
    if (typeof entry.account !== 'string' || !entry.account) continue;

    // Пропускаем записи с ненормализуемым task.
    const entryTask = normalizeTask(entry.task == null ? '' : String(entry.task));
    if (entryTask === null) continue;

    if (entry.account === trimmedAccount && entryTask === normalizedTask) {
      // Эта пара (аккаунт, задача) уже запущена — запуск невозможен.
      return false;
    }
  }

  return true;
}
