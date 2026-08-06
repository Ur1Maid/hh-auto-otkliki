// src/ui/src/api.js — тонкая обёртка над window.api.* (IPC-мост из src/preload.cjs).
//
// Единственная точка доступа рендерера к main-процессу: views/state импортируют этот модуль,
// а не трогают window.api напрямую. Если мост недоступен (страница открыта в обычном браузере
// без preload), обёртки не бросают: read-вызовы отдают null, отписка — no-op. Ошибки самих
// IPC-вызовов НЕ глотаются — их обрабатывает слой state (`.catch(() => null)`).

function bridge() {
  return typeof window !== 'undefined' && window.api ? window.api : null;
}

/** Есть ли IPC-мост (preload загружен). */
export function hasBridge() {
  return bridge() !== null;
}

/** Агрегированные метрики истории (числа/статусы, без PII). @returns {Promise<object|null>} */
export function metrics() {
  const b = bridge();
  return b ? b.metrics() : Promise.resolve(null);
}

/** Живой снимок «Сейчас»: {accounts, resources, generatedAt}. @returns {Promise<object|null>} */
export function live() {
  const b = bridge();
  return b ? b.live() : Promise.resolve(null);
}

/** Список аккаунтов: {accounts: string[]}. @returns {Promise<object|null>} */
export function accounts() {
  const b = bridge();
  return b ? b.accounts() : Promise.resolve(null);
}

/** Запущенные задачи: {tasks: [{account, task, live, pid, ...}]}. @returns {Promise<object|null>} */
export function tasks() {
  const b = bridge();
  return b ? b.tasks() : Promise.resolve(null);
}

/** Старт задачи (live ТОЛЬКО при payload.live === true — инвариант M11.9). */
export function start(payload) {
  const b = bridge();
  return b ? b.start(payload) : Promise.resolve(null);
}

/** Стоп задачи (или всех задач аккаунта, если task не передан). */
export function stop(payload) {
  const b = bridge();
  return b ? b.stop(payload) : Promise.resolve(null);
}

/** Завершение login-флоу: сохранить сессию аккаунта. */
export function loginDone(payload) {
  const b = bridge();
  return b ? b.loginDone(payload) : Promise.resolve(null);
}

/** Онбординг: создать новый аккаунт (config/accounts/<имя> + resume/salary). */
export function addAccount(payload) {
  const b = bridge();
  return b ? b.addAccount(payload) : Promise.resolve(null);
}

/**
 * Прочитать профиль аккаунта для формы правки: {ok, account, resume, salary, preferences}.
 * Содержимое — PII; приходит по явному запросу открыть редактор (санкция владельца).
 */
export function readAccount(payload) {
  const b = bridge();
  return b ? b.readAccount(payload) : Promise.resolve(null);
}

/** Сохранить правку профиля существующего аккаунта (resume/salary/preferences). */
export function updateAccount(payload) {
  const b = bridge();
  return b ? b.updateAccount(payload) : Promise.resolve(null);
}

/** Удалить аккаунт (папка профиля + сессия; логи сохраняются). */
export function deleteAccount(payload) {
  const b = bridge();
  return b ? b.deleteAccount(payload) : Promise.resolve(null);
}

/** Оценить вручную вставленную вакансию и подготовить черновик без отправки или browser automation. */
export function assist(payload) {
  const b = bridge();
  return b ? b.assist(payload) : Promise.resolve(null);
}

/**
 * Настройки демона расписания (M37.2): без payload → текущие `{settings}`;
 * с `{settings}` → мёрдж+сохранение, вернуть итог. Только параметры прогона (без live/PII).
 */
export function daemonSettings(payload) {
  const b = bridge();
  return b ? b.daemonSettings(payload) : Promise.resolve(null);
}

/** Старт демона расписания (long-running). live ТОЛЬКО при payload.live === true (как start). */
export function daemonStart(payload) {
  const b = bridge();
  return b ? b.daemonStart(payload) : Promise.resolve(null);
}

/** Стоп демона расписания (graceful, не сиротить — M29). */
export function daemonStop() {
  const b = bridge();
  return b ? b.daemonStop() : Promise.resolve(null);
}

/**
 * Поисковые параметры аккаунта (text/area/limit): без account → { map };
 * account без search → { search }; account + search → { ok: true } (сохранение).
 * Параметры поиска не являются PII.
 */
export function accountSearch(payload) {
  const b = bridge();
  return b ? b.accountSearch(payload) : Promise.resolve(null);
}

/**
 * Подписка на IPC-пуш живого снимка (main сам следит за mtime status-файлов).
 * @param {(data: object) => void} cb
 * @returns {() => void} отписка (no-op без моста)
 */
export function onLiveUpdate(cb) {
  const b = bridge();
  if (b && typeof b.onLiveUpdate === 'function') return b.onLiveUpdate(cb);
  return () => {};
}
