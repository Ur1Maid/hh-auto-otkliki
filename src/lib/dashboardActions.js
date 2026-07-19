/**
 * src/lib/dashboardActions.js — чистые, dependency-injected обработчики команд панели
 * (вынесены из dashboard.js /api/* при переходе на Electron+IPC, без http req/res).
 *
 * Каждый handle* — чистая функция от (зависимости, тело запроса) к { status, body }.
 * status — исторический артефакт HTTP-эндпоинтов, сохранён для обратной совместимости
 * тестов/семантики (409 дубль, 400 валидация, 500 ошибка записи); IPC-обёртка в
 * electron-main.js отдаёт рендереру только body.
 */

import { writeFile, mkdir, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

import {
  getLoginSentinelPath,
  getAccountConfigDir,
  getAccountResumePath,
  getAccountSalaryPath,
  getAccountPreferencesPath,
  getAccountSessionDir,
  normalizeAccountName,
} from '../config.js';
import { normalizeDaemonSettings } from './daemonSettings.js';
import { getAccountSearch } from './accountSearchSettings.js';

/**
 * Пишет sentinel завершения панельного логина (M19.5): пустой файл logs/login-<account>.done.
 * login.js --panel проверяет только СУЩЕСТВОВАНИЕ файла (content не читается/не парсится →
 * нет инъекции). Путь скоуплен по аккаунту через getLoginSentinelPath (traversal-safe).
 */
export async function defaultWriteLoginDone(account) {
  await writeFile(getLoginSentinelPath(account), '');
}

/**
 * Дефолтная реализация создания аккаунта для handleAddAccount: пишет файлы профиля в
 * config/accounts/<нормализованное-имя>/. Нормализация имени (normalizeAccountName внутри
 * getAccountConfigDir) страхует path-traversal — запись всегда внутри accounts-каталога.
 * Существующий аккаунт НЕ затираем (возвращаем null → 409).
 *
 * @param {string} rawName
 * @param {{resume: string, salary: string, preferences: string}} content
 * @returns {Promise<string|null>} нормализованное имя, либо null если уже существует
 */
export async function defaultCreateAccount(rawName, { resume, salary, preferences }) {
  const account = normalizeAccountName(rawName);
  const dir = getAccountConfigDir(account);
  if (existsSync(dir)) return null;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'resume.md'), resume, 'utf8');
  await writeFile(path.join(dir, 'salary.md'), salary, 'utf8');
  await writeFile(path.join(dir, 'preferences.txt'), preferences, 'utf8');
  return account;
}

/**
 * Дефолтное чтение профиля аккаунта для handleReadAccount: возвращает содержимое
 * resume.md/salary.md/preferences.txt для предзаполнения формы редактирования в панели.
 * Имя нормализуется (path-traversal-safe). Несуществующий аккаунт → null (404 в хендлере);
 * отсутствующий файл внутри существующей папки → пустая строка (не бросаем).
 *
 * ВНИМАНИЕ (PII): резюме/зарплата — приватные данные. Они пересекают IPC в рендерер ТОЛЬКО
 * по явному запросу владельца открыть редактор (санкция 2026-07-06, см. security.md
 * «Account-management channel»). Никогда не логируем это содержимое.
 *
 * @param {string} rawName
 * @returns {Promise<{resume: string, salary: string, preferences: string}|null>}
 */
export async function defaultReadAccount(rawName) {
  const account = normalizeAccountName(rawName);
  if (!existsSync(getAccountConfigDir(account))) return null;
  const readOrEmpty = async (filePath) => {
    try {
      return await readFile(filePath, 'utf8');
    } catch {
      return '';
    }
  };
  return {
    resume: await readOrEmpty(getAccountResumePath(account)),
    salary: await readOrEmpty(getAccountSalaryPath(account)),
    preferences: await readOrEmpty(getAccountPreferencesPath(account)),
  };
}

/**
 * Дефолтное обновление профиля существующего аккаунта для handleUpdateAccount: перезаписывает
 * resume.md/salary.md/preferences.txt. В ОТЛИЧИЕ от defaultCreateAccount — требует, чтобы папка
 * уже существовала (редактирование не создаёт аккаунт): нет папки → null (404 в хендлере).
 * Имя нормализуется (path-traversal-safe).
 *
 * @param {string} rawName
 * @param {{resume: string, salary: string, preferences: string}} content
 * @returns {Promise<string|null>} нормализованное имя, либо null если аккаунта нет
 */
export async function defaultUpdateAccount(rawName, { resume, salary, preferences }) {
  const account = normalizeAccountName(rawName);
  const dir = getAccountConfigDir(account);
  if (!existsSync(dir)) return null;
  await writeFile(path.join(dir, 'resume.md'), resume, 'utf8');
  await writeFile(path.join(dir, 'salary.md'), salary, 'utf8');
  await writeFile(path.join(dir, 'preferences.txt'), preferences, 'utf8');
  return account;
}

/**
 * Дефолтное удаление аккаунта для handleDeleteAccount: сносит папку профиля
 * config/accounts/<имя>/ и сессию .hh-session/accounts/<имя>/. Логи НЕ трогаем (история).
 * Имя нормализуется (path-traversal-safe). Несуществующий аккаунт → null (404 в хендлере).
 * Отказ для 'default' — на уровне хендлера (defense-in-depth ещё и здесь).
 *
 * @param {string} rawName
 * @param {{exists?: Function, remove?: Function}} [deps] — инъекция файловых операций для тестов
 * @returns {Promise<string|null>} нормализованное имя, либо null если аккаунта нет
 */
export async function defaultDeleteAccount(rawName, deps = {}) {
  const account = normalizeAccountName(rawName);
  if (account.toLowerCase() === 'default') return null;
  const dir = getAccountConfigDir(account);
  const exists = typeof deps.exists === 'function' ? deps.exists : existsSync;
  const remove = typeof deps.remove === 'function' ? deps.remove : rm;
  if (!exists(dir)) return null;
  await remove(getAccountSessionDir(account), { recursive: true, force: true });
  await remove(dir, { recursive: true, force: true });
  return account;
}

/**
 * Запуск задачи (было POST /api/start). live — строго булев opt-in; дефолт dry-run.
 * limit/text/area только для apply.
 *
 * @param {{start: Function}} runner
 * @param {object} body
 * @returns {{status: number, body: object}}
 */
export function handleStart(runner, body) {
  const result = runner.start({
    task: body.task,
    account: body.account,
    live: body.live === true,
    limit: body.limit,
    text: body.text,
    area: body.area,
  });
  const { status, ...rest } = result;
  return { status: status || (result.ok ? 200 : 400), body: rest };
}

/**
 * Остановка задачи(-й) аккаунта (было POST /api/stop). task — опциональный фильтр (M12.7):
 * при указании останавливает только эту задачу аккаунта.
 *
 * @param {{stop: Function}} runner
 * @param {object} body
 * @returns {{status: number, body: object}}
 */
export function handleStop(runner, body) {
  const stopOpts = { account: body.account };
  if (body.task !== undefined) stopOpts.task = body.task;
  const result = runner.stop(stopOpts);
  const { status, ...rest } = result;
  return { status: status || (result.ok ? 200 : 400), body: rest };
}

/**
 * Сигнал завершения панельного логина (было POST /api/login-done, M19.5).
 *
 * @param {(account: string) => Promise<void>} writeLoginDone
 * @param {object} body
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleLoginDone(writeLoginDone, body) {
  const account = typeof body.account === 'string' ? body.account.trim() : '';
  if (!account) {
    return { status: 400, body: { ok: false, error: 'Параметр account обязателен' } };
  }
  try {
    await writeLoginDone(account);
  } catch {
    return { status: 500, body: { ok: false, error: 'Не удалось записать сигнал завершения логина' } };
  }
  // В ответ — только имя аккаунта (без cookies/PII/содержимого сессии).
  return { status: 200, body: { ok: true, account } };
}

/**
 * Создать новый аккаунт панели (онбординг на чистой машине): пишет
 * config/accounts/<имя>/{resume.md,salary.md,preferences.txt}. Без этого на компьютере, где
 * нет config/accounts/, панель показывала «Аккаунтов нет» и войти было нельзя (нет кнопок).
 *
 * Чистая: вся запись/нормализация/проверка существования — в инжектируемом createAccount
 * (в electron-main через getAccountConfigDir → нормализация имени страхует path-traversal).
 * Резюме обязательно (без него DeepSeek нечем кормить); зарплата/preferences опциональны.
 *
 * @param {(rawName: string, content: {resume: string, salary: string, preferences: string})
 *   => Promise<string|null>} createAccount — создаёт файлы, возвращает нормализованное имя,
 *   либо null если аккаунт уже есть (не затираем).
 * @param {object} body — { name, resume, salary?, preferences? }
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleAddAccount(createAccount, body) {
  const rawName = typeof body.name === 'string' ? body.name.trim() : '';
  if (!rawName) {
    return { status: 400, body: { ok: false, error: 'Укажите имя аккаунта' } };
  }
  const resume = typeof body.resume === 'string' ? body.resume.trim() : '';
  if (!resume) {
    return { status: 400, body: { ok: false, error: 'Резюме обязательно' } };
  }
  try {
    const account = await createAccount(rawName, {
      resume,
      salary: typeof body.salary === 'string' ? body.salary : '',
      preferences: typeof body.preferences === 'string' ? body.preferences : '',
    });
    if (!account) {
      return { status: 409, body: { ok: false, error: 'Аккаунт с таким именем уже есть' } };
    }
    return { status: 200, body: { ok: true, account } };
  } catch {
    return { status: 500, body: { ok: false, error: 'Не удалось создать аккаунт' } };
  }
}

/**
 * Прочитать профиль аккаунта для формы редактирования (resume/salary/preferences).
 * Содержимое (PII) возвращается в рендерер по явному запросу владельца — санкция 2026-07-06
 * (security.md «Account-management channel»). Не логируем содержимое.
 *
 * @param {(rawName: string) => Promise<{resume: string, salary: string, preferences: string}|null>} readAccount
 * @param {object} body — { account }
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleReadAccount(readAccount, body) {
  const rawName = typeof body.account === 'string' ? body.account.trim() : '';
  if (!rawName) {
    return { status: 400, body: { ok: false, error: 'Укажите аккаунт' } };
  }
  try {
    const content = await readAccount(rawName);
    if (!content) {
      return { status: 404, body: { ok: false, error: 'Аккаунт не найден' } };
    }
    return {
      status: 200,
      body: {
        ok: true,
        account: normalizeAccountName(rawName),
        resume: content.resume,
        salary: content.salary,
        preferences: content.preferences,
      },
    };
  } catch {
    return { status: 500, body: { ok: false, error: 'Не удалось прочитать аккаунт' } };
  }
}

/**
 * Обновить профиль существующего аккаунта (редактирование из панели). Резюме обязательно
 * (без него DeepSeek нечем кормить), как при создании. Не создаёт аккаунт — только правит
 * существующий (updateAccount → null если папки нет → 404).
 *
 * @param {(rawName: string, content: {resume: string, salary: string, preferences: string})
 *   => Promise<string|null>} updateAccount
 * @param {object} body — { account, resume, salary?, preferences? }
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleUpdateAccount(updateAccount, body) {
  const rawName = typeof body.account === 'string' ? body.account.trim() : '';
  if (!rawName) {
    return { status: 400, body: { ok: false, error: 'Укажите аккаунт' } };
  }
  const resume = typeof body.resume === 'string' ? body.resume.trim() : '';
  if (!resume) {
    return { status: 400, body: { ok: false, error: 'Резюме обязательно' } };
  }
  try {
    const account = await updateAccount(rawName, {
      resume,
      salary: typeof body.salary === 'string' ? body.salary : '',
      preferences: typeof body.preferences === 'string' ? body.preferences : '',
    });
    if (!account) {
      return { status: 404, body: { ok: false, error: 'Аккаунт не найден' } };
    }
    return { status: 200, body: { ok: true, account } };
  } catch {
    return { status: 500, body: { ok: false, error: 'Не удалось сохранить аккаунт' } };
  }
}

/**
 * Удалить аккаунт (папка профиля + сессия; логи сохраняются). Отказ для 'default'.
 * Пока работает задача аккаунта или глобальный демон, удаление запрещено. Reservation в runner
 * атомарно блокирует конкурентный старт задачи/демона до завершения файловой операции.
 *
 * @param {(rawName: string) => Promise<string|null>} deleteAccount — null если аккаунта нет/'default'
 * @param {{beginAccountDelete: Function, endAccountDelete: Function}} runner
 * @param {object} body — { account }
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleDeleteAccount(deleteAccount, runner, body) {
  const rawName = typeof body.account === 'string' ? body.account.trim() : '';
  if (!rawName) {
    return { status: 400, body: { ok: false, error: 'Укажите аккаунт' } };
  }
  const account = normalizeAccountName(rawName);
  if (account.toLowerCase() === 'default') {
    return { status: 400, body: { ok: false, error: 'Нельзя удалить аккаунт default' } };
  }

  let reservation;
  try {
    if (!runner || typeof runner.beginAccountDelete !== 'function' ||
        typeof runner.endAccountDelete !== 'function') {
      throw new Error('runner does not support account deletion reservation');
    }
    reservation = runner.beginAccountDelete(account);
  } catch {
    return { status: 500, body: { ok: false, error: 'Не удалось проверить запущенные задачи' } };
  }
  if (!reservation || typeof reservation !== 'object') {
    return { status: 500, body: { ok: false, error: 'Не удалось проверить запущенные задачи' } };
  }
  if (!reservation.ok && reservation.reason === 'daemon') {
    return { status: 409, body: { ok: false, error: 'Сначала остановите демон расписания и дождитесь его завершения' } };
  }
  if (!reservation.ok) {
    return { status: 409, body: { ok: false, error: 'Сначала остановите задачи аккаунта и дождитесь их завершения' } };
  }

  try {
    const deletedAccount = await deleteAccount(rawName);
    if (!deletedAccount) {
      return { status: 404, body: { ok: false, error: 'Аккаунт не найден' } };
    }
    return { status: 200, body: { ok: true, account: deletedAccount } };
  } catch {
    return { status: 500, body: { ok: false, error: 'Не удалось удалить аккаунт' } };
  } finally {
    runner.endAccountDelete(account);
  }
}

/**
 * Снимок запущенных задач (было GET /api/tasks).
 *
 * @param {{list: Function}} runner
 * @returns {{status: number, body: object}}
 */
export function handleTasks(runner) {
  return { status: 200, body: { tasks: runner.list() } };
}

/**
 * Список аккаунтов (было GET /api/accounts).
 *
 * @param {Function} listAccountsFn
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleAccounts(listAccountsFn) {
  return { status: 200, body: { accounts: await listAccountsFn() } };
}

/**
 * Настройки демона расписания (M37.2): чтение или запись data/daemon-settings.json.
 *   body.settings (объект) → мёрдж поверх текущих + нормализация + save, вернуть итог.
 *   без body.settings      → просто вернуть текущие нормализованные настройки.
 *
 * Запись best-effort (saveSettings через saveCache не бросает) — всегда 200. Настройки не
 * содержат `live`/секретов: только параметры прогона (см. daemonSettings.js).
 *
 * @param {{loadSettings: () => Promise<object>, saveSettings: (s: object) => Promise<void>}} deps
 * @param {object} body
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleDaemonSettings(deps, body) {
  const current = await deps.loadSettings();
  const patch = body && typeof body.settings === 'object' && body.settings ? body.settings : null;
  if (!patch) {
    return { status: 200, body: { settings: current } };
  }
  const merged = normalizeDaemonSettings({ ...current, ...patch });
  await deps.saveSettings(merged);
  return { status: 200, body: { ok: true, settings: merged } };
}

/**
 * Поисковые параметры аккаунта (text/area/limit): чтение или запись data/account-search.json.
 *   body.account + body.search (объект) → сохранить параметры аккаунта, вернуть { ok: true }.
 *   body.account (без search)           → вернуть { search } текущего аккаунта.
 *   без body.account                    → вернуть { map } всего хранилища.
 *
 * Best-effort: saveOne через saveCache не бросает. Всегда 200. Не содержит PII/ключей.
 *
 * @param {{
 *   loadMap: () => Promise<object>,
 *   saveOne: (account: string, search: object) => Promise<void>,
 * }} deps
 * @param {object} body
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleAccountSearch(deps, body) {
  const b = (body && typeof body === 'object') ? body : {};
  const account = typeof b.account === 'string' ? b.account.trim() : '';
  if (account && b.search && typeof b.search === 'object') {
    await deps.saveOne(account, b.search);
    return { status: 200, body: { ok: true } };
  }
  if (account) {
    const map = await deps.loadMap();
    return { status: 200, body: { search: getAccountSearch(map, account) } };
  }
  const map = await deps.loadMap();
  return { status: 200, body: { map } };
}

/**
 * Запуск демона расписания (M37.2). Параметры прогона — из сохранённых настроек; live —
 * строго из тела команды (body.live === true), как handleStart: панель live-by-default,
 * но гейт live не размывается хранимым файлом.
 *
 * @param {{runner: {startDaemon: Function}, loadSettings: () => Promise<object>}} deps
 * @param {object} body
 * @returns {Promise<{status: number, body: object}>}
 */
export async function handleDaemonStart(deps, body) {
  const settings = await deps.loadSettings();
  const live = body ? body.live === true : false;
  const result = deps.runner.startDaemon({ ...settings, live });
  const { status, ...rest } = result;
  return { status: status || (result.ok ? 200 : 400), body: rest };
}

/**
 * Остановка демона расписания (M37.2). Graceful SIGTERM через runner.stopDaemon (не сиротить, M29).
 *
 * @param {{runner: {stopDaemon: Function}}} deps
 * @returns {{status: number, body: object}}
 */
export function handleDaemonStop(deps) {
  const result = deps.runner.stopDaemon();
  const { status, ...rest } = result;
  return { status: status || (result.ok ? 200 : 400), body: rest };
}
