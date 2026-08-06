import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectMetrics, collectLive, listAccounts } from '../src/lib/dashboardData.js';
import { defaultDeleteAccount, handleStart, handleStop, handleLoginDone, handleTasks, handleAddAccount, handleReadAccount, handleUpdateAccount, handleDeleteAccount, handleDaemonSettings, handleDaemonStart, handleDaemonStop } from '../src/lib/dashboardActions.js';
import { DEFAULT_DAEMON_SETTINGS } from '../src/lib/daemonSettings.js';
import { normalizeAccountName } from '../src/config.js';
import { createTaskRunner } from '../src/lib/taskRunner.js';

// --- collectMetrics (smoke: читает реальный logs/, не должен бросать) ---
test('collectMetrics: возвращает агрегаты с нужными ключами, не бросает', async () => {
  const m = await collectMetrics();
  for (const key of ['responses', 'summary', 'daily', 'tokenTotals', 'estCostUsd', 'funnel', 'assist', 'generatedAt']) {
    assert.ok(key in m, `нет ключа ${key}`);
  }
  assert.ok(Array.isArray(m.funnel.stages));
  assert.equal(typeof m.estCostUsd, 'number');
});

test('collectMetrics: отсутствующий/битый assist JSONL возвращает нулевой whitelist', async () => {
  const expected = {
    total: 0,
    averageScore: null,
    bySource: {
      linkedin: { total: 0, averageScore: null },
      getmatch: { total: 0, averageScore: null },
    },
    byAccount: [],
    recent: [],
  };

  const missing = await collectMetrics({
    readAssistFile: async () => { throw new Error('ENOENT'); },
  });
  assert.deepEqual(missing.assist, expected);

  const broken = await collectMetrics({
    readAssistFile: async () => '{broken}\n{"schemaVersion":99}\n',
  });
  assert.deepEqual(broken.assist, expected);
});

// --- collectLive (smoke: читает реальный logs/, не бросает) ---
test('collectLive: возвращает живой снимок с нужными ключами, не бросает', async () => {
  const v = await collectLive();
  for (const key of ['accounts', 'resources', 'generatedAt']) {
    assert.ok(key in v, `нет ключа ${key}`);
  }
  assert.ok(Array.isArray(v.accounts));
  assert.ok('latest' in v.resources && 'recent' in v.resources);
  assert.ok(Array.isArray(v.resources.recent));
});

// --- listAccounts (источник аккаунтов для блока «Управление» M11.10) ---
const dirent = (name, isDir = true) => ({ name, isDirectory: () => isDir });

test('listAccounts: только каталоги, без example/default/скрытых, отсортировано', async () => {
  const readdirFn = async () => [
    dirent('startsev'), dirent('belonogov'), dirent('example'), dirent('default'),
    dirent('.keep'), dirent('readme.txt', false),
  ];
  assert.deepEqual(await listAccounts({ readdirFn }), ['belonogov', 'startsev']);
});

test('listAccounts: readdir бросает → []', async () => {
  const readdirFn = async () => { throw new Error('ENOENT'); };
  assert.deepEqual(await listAccounts({ readdirFn }), []);
});

test('listAccounts: не-массив → []', async () => {
  const readdirFn = async () => null;
  assert.deepEqual(await listAccounts({ readdirFn }), []);
});

// ============================================================
// handleStart / handleStop / handleTasks (было POST /api/start и /api/stop, GET /api/tasks) —
// теперь чистые обработчики поверх инъецированного runner-стаба, без HTTP/сервера.
// ============================================================

test('handleStart: проксирует в runner.start и возвращает status/тело', () => {
  const calls = [];
  const runner = {
    start: (opts) => { calls.push(opts); return { ok: true, status: 200, account: opts.account, task: opts.task, pid: 1, live: opts.live }; },
    stop: () => ({ ok: false, status: 404 }),
    list: () => [],
  };
  const { status, body } = handleStart(runner, { task: 'messages', account: 'acc1' });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.account, 'acc1');
  // status не дублируется в тело.
  assert.equal('status' in body, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].live, false); // дефолт dry-run
});

test('handleStart: live прокидывается только как строгий true', () => {
  const seen = [];
  const runner = { start: (o) => { seen.push(o.live); return { ok: true, status: 200 }; }, stop: () => ({}), list: () => [] };
  handleStart(runner, { task: 'apply', account: 'a', live: 'yes' });
  handleStart(runner, { task: 'apply', account: 'a', live: true });
  assert.deepEqual(seen, [false, true]);
});

test('handleStart: дубль возвращает 409 из runner', () => {
  const runner = { start: () => ({ ok: false, status: 409, reason: 'занят' }), stop: () => ({}), list: () => [] };
  const { status, body } = handleStart(runner, { task: 'messages', account: 'acc1' });
  assert.equal(status, 409);
  assert.equal(body.ok, false);
});

test('handleStop: проксирует в runner.stop', () => {
  const calls = [];
  const runner = { start: () => ({}), stop: (o) => { calls.push(o); return { ok: true, status: 200, account: o.account, task: 'messages' }; }, list: () => [] };
  const { status, body } = handleStop(runner, { account: 'acc1' });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.deepEqual(calls, [{ account: 'acc1' }]);
});

test('handleStop: с task-фильтром проксирует task в runner.stop (M12.7)', () => {
  const calls = [];
  const runner = { start: () => ({}), stop: (o) => { calls.push(o); return { ok: true, status: 200, account: o.account, task: o.task }; }, list: () => [] };
  const { status } = handleStop(runner, { account: 'acc1', task: 'apply' });
  assert.equal(status, 200);
  assert.deepEqual(calls, [{ account: 'acc1', task: 'apply' }]);
});

test('handleTasks: отдаёт снимок runner.list', () => {
  const runner = { start: () => ({}), stop: () => ({}), list: () => [{ account: 'acc1', task: 'messages', pid: 9, live: false, startedAt: 1 }] };
  const { status, body } = handleTasks(runner);
  assert.equal(status, 200);
  assert.equal(body.tasks.length, 1);
  assert.equal(body.tasks[0].account, 'acc1');
});

// ============================================================
// handleLoginDone (M19.5): sentinel завершения панельного логина
// ============================================================

test('handleLoginDone: с account → 200, вызывает writeLoginDone(account)', async () => {
  const called = [];
  const writeLoginDone = async (acc) => { called.push(acc); };
  const { status, body } = await handleLoginDone(writeLoginDone, { account: 'acc1' });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.account, 'acc1');
  assert.deepEqual(called, ['acc1'], 'writeLoginDone должен быть вызван с acc1');
});

test('handleLoginDone: пустой account → 400, writeLoginDone не вызывается', async () => {
  const called = [];
  const writeLoginDone = async (acc) => { called.push(acc); };
  const { status, body } = await handleLoginDone(writeLoginDone, { account: '' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(called.length, 0, 'writeLoginDone не должен вызываться при пустом account');
});

test('handleLoginDone: отсутствующий account → 400, writeLoginDone не вызывается', async () => {
  const called = [];
  const writeLoginDone = async (acc) => { called.push(acc); };
  const { status, body } = await handleLoginDone(writeLoginDone, {});
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(called.length, 0);
});

test('handleLoginDone: writeLoginDone бросает → 500', async () => {
  const writeLoginDone = async () => { throw new Error('диск заполнен'); };
  const { status, body } = await handleLoginDone(writeLoginDone, { account: 'acc1' });
  assert.equal(status, 500);
  assert.equal(body.ok, false);
});

// ============================================================
// handleAddAccount: онбординг — создание аккаунта из панели
// ============================================================

test('handleAddAccount: имя+резюме → 200, createAccount вызван с trim/контентом', async () => {
  const calls = [];
  const createAccount = async (name, content) => { calls.push([name, content]); return 'ivan'; };
  const { status, body } = await handleAddAccount(createAccount, {
    name: '  ivan  ', resume: '  моё резюме  ', salary: 'от 200k', preferences: 'удалёнка',
  });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.account, 'ivan');
  assert.equal(calls[0][0], 'ivan'); // имя обрезано
  assert.equal(calls[0][1].resume, 'моё резюме'); // резюме обрезано
  assert.equal(calls[0][1].salary, 'от 200k');
  assert.equal(calls[0][1].preferences, 'удалёнка');
});

test('handleAddAccount: пустое имя → 400, createAccount не вызван', async () => {
  const calls = [];
  const createAccount = async (n) => { calls.push(n); return n; };
  const { status, body } = await handleAddAccount(createAccount, { name: '   ', resume: 'x' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0);
});

test('handleAddAccount: пустое резюме → 400 (DeepSeek нечем кормить)', async () => {
  const calls = [];
  const createAccount = async (n) => { calls.push(n); return n; };
  const { status, body } = await handleAddAccount(createAccount, { name: 'ivan', resume: '   ' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0);
});

test('handleAddAccount: аккаунт уже есть (createAccount → null) → 409', async () => {
  const createAccount = async () => null;
  const { status, body } = await handleAddAccount(createAccount, { name: 'ivan', resume: 'x' });
  assert.equal(status, 409);
  assert.equal(body.ok, false);
});

test('handleAddAccount: createAccount бросает → 500', async () => {
  const createAccount = async () => { throw new Error('нет прав на запись'); };
  const { status, body } = await handleAddAccount(createAccount, { name: 'ivan', resume: 'x' });
  assert.equal(status, 500);
  assert.equal(body.ok, false);
});

// ============================================================
// handleReadAccount: чтение профиля для формы правки
// ============================================================

test('handleReadAccount: аккаунт есть → 200, отдаёт resume/salary/preferences', async () => {
  const readAccount = async () => ({ resume: 'резюме', salary: 'от 200k', preferences: 'удалёнка' });
  const { status, body } = await handleReadAccount(readAccount, { account: '  ivan  ' });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.account, 'ivan'); // нормализовано
  assert.equal(body.resume, 'резюме');
  assert.equal(body.salary, 'от 200k');
  assert.equal(body.preferences, 'удалёнка');
});

test('handleReadAccount: пустое имя → 400, readAccount не вызван', async () => {
  const calls = [];
  const readAccount = async (n) => { calls.push(n); return null; };
  const { status, body } = await handleReadAccount(readAccount, { account: '   ' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0);
});

test('handleReadAccount: аккаунта нет (readAccount → null) → 404', async () => {
  const readAccount = async () => null;
  const { status, body } = await handleReadAccount(readAccount, { account: 'ivan' });
  assert.equal(status, 404);
  assert.equal(body.ok, false);
});

test('handleReadAccount: readAccount бросает → 500', async () => {
  const readAccount = async () => { throw new Error('io'); };
  const { status, body } = await handleReadAccount(readAccount, { account: 'ivan' });
  assert.equal(status, 500);
  assert.equal(body.ok, false);
});

// ============================================================
// handleUpdateAccount: правка существующего аккаунта
// ============================================================

test('handleUpdateAccount: имя+резюме → 200, updateAccount вызван с trim/контентом', async () => {
  const calls = [];
  const updateAccount = async (name, content) => { calls.push([name, content]); return 'ivan'; };
  const { status, body } = await handleUpdateAccount(updateAccount, {
    account: '  ivan  ', resume: '  новое  ', salary: 'от 300k', preferences: 'офис',
  });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.account, 'ivan');
  assert.equal(calls[0][1].resume, 'новое'); // резюме обрезано
  assert.equal(calls[0][1].salary, 'от 300k');
  assert.equal(calls[0][1].preferences, 'офис');
});

test('handleUpdateAccount: пустое резюме → 400, updateAccount не вызван', async () => {
  const calls = [];
  const updateAccount = async (n) => { calls.push(n); return n; };
  const { status, body } = await handleUpdateAccount(updateAccount, { account: 'ivan', resume: '   ' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0);
});

test('handleUpdateAccount: аккаунта нет (updateAccount → null) → 404', async () => {
  const updateAccount = async () => null;
  const { status, body } = await handleUpdateAccount(updateAccount, { account: 'ivan', resume: 'x' });
  assert.equal(status, 404);
  assert.equal(body.ok, false);
});

test('handleUpdateAccount: updateAccount бросает → 500', async () => {
  const updateAccount = async () => { throw new Error('io'); };
  const { status, body } = await handleUpdateAccount(updateAccount, { account: 'ivan', resume: 'x' });
  assert.equal(status, 500);
  assert.equal(body.ok, false);
});

// ============================================================
// handleDeleteAccount: удаление аккаунта
// ============================================================

const idleRunner = {
  beginAccountDelete: () => ({ ok: true, status: 200 }),
  endAccountDelete: () => {},
};

test('defaultDeleteAccount: без профиля всё равно очищает exact session/status scope', async () => {
  const removed = [];
  const result = await defaultDeleteAccount('ivan', {
    remove: async (filePath, options) => { removed.push({ filePath, options }); },
  });

  assert.equal(result, 'ivan');
  assert.equal(removed.length, 7);
  assert.match(removed[0].filePath, /\.hh-session[\\/]accounts[\\/]ivan$/);
  assert.match(removed[1].filePath, /config[\\/]accounts[\\/]ivan$/);
  assert.match(removed[2].filePath, /logs[\\/]status[\\/]ivan\.json$/);
  assert.match(removed[3].filePath, /logs[\\/]status[\\/]ivan__apply\.json$/);
  assert.match(removed[4].filePath, /logs[\\/]status[\\/]ivan__messages\.json$/);
  assert.match(removed[5].filePath, /logs[\\/]status[\\/]ivan__resume\.json$/);
  assert.match(removed[6].filePath, /logs[\\/]status[\\/]ivan__login\.json$/);
  assert.ok(removed.every(({ options }) => options.recursive === true && options.force === true));
  assert.ok(removed.every(({ filePath }) => !/responses|summary|history/.test(filePath)));
});

test('defaultDeleteAccount: отсутствующие пути и повторное удаление успешны', async () => {
  const removed = [];
  const remove = async (filePath, options) => { removed.push({ filePath, options }); };

  assert.equal(await defaultDeleteAccount('ivan', { remove }), 'ivan');
  assert.equal(await defaultDeleteAccount('ivan', { remove }), 'ivan');
  assert.equal(removed.length, 14);
  assert.ok(removed.every(({ options }) => options.force === true));
});

test('defaultDeleteAccount: DEFAULT запрещён defense-in-depth без файловых операций', async () => {
  let touched = false;
  const result = await defaultDeleteAccount('DEFAULT', {
    remove: async () => { touched = true; },
  });

  assert.equal(result, null);
  assert.equal(touched, false);
});

test('defaultDeleteAccount: session failure stops sequential cleanup', async () => {
  const removed = [];
  const deleteAccount = (account) => defaultDeleteAccount(account, {
    remove: async (filePath) => {
      removed.push(filePath);
      if (/\.hh-session[\\/]accounts[\\/]ivan$/.test(filePath)) {
        const error = new Error('session EPERM');
        error.code = 'EPERM';
        throw error;
      }
    },
  });

  const result = await handleDeleteAccount(deleteAccount, idleRunner, { account: 'ivan' });

  assert.equal(result.status, 500);
  assert.equal(removed.length, 1);
  assert.match(removed[0], /\.hh-session[\\/]accounts[\\/]ivan$/);
});

test('defaultDeleteAccount: profile failure leaves status files retry-visible', async () => {
  const removed = [];
  const deleteAccount = (account) => defaultDeleteAccount(account, {
    remove: async (filePath) => {
      removed.push(filePath);
      if (/config[\\/]accounts[\\/]ivan$/.test(filePath)) throw new Error('profile EPERM');
    },
  });

  const result = await handleDeleteAccount(deleteAccount, idleRunner, { account: 'ivan' });

  assert.equal(result.status, 500);
  assert.equal(removed.length, 2);
  assert.match(removed[0], /\.hh-session[\\/]accounts[\\/]ivan$/);
  assert.match(removed[1], /config[\\/]accounts[\\/]ivan$/);
  assert.ok(removed.every((filePath) => !/logs[\\/]status/.test(filePath)));
});

test('handleDeleteAccount: аккаунт есть → 200, deleteAccount вызван', async () => {
  const calls = [];
  const deleteAccount = async (n) => { calls.push(n); return 'ivan'; };
  const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account: '  ivan  ' });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.account, 'ivan');
  assert.equal(calls[0], 'ivan'); // имя обрезано хендлером; нормализация — внутри deleteAccount
});

test('handleDeleteAccount: активная задача аккаунта → 409, deleteAccount не вызван', async () => {
  const calls = [];
  const deleteAccount = async (n) => { calls.push(n); return n; };
  const runner = {
    beginAccountDelete: () => ({ ok: false, status: 409, reason: 'account' }),
    endAccountDelete: () => {},
  };
  const { status, body } = await handleDeleteAccount(deleteAccount, runner, { account: 'ivan' });
  assert.equal(status, 409);
  assert.equal(body.ok, false);
  assert.match(body.error, /остановите задачи аккаунта/);
  assert.equal(calls.length, 0);
});

test('handleDeleteAccount: активный глобальный daemon → 409, deleteAccount не вызван', async () => {
  const calls = [];
  const deleteAccount = async (n) => { calls.push(n); return n; };
  const runner = {
    beginAccountDelete: () => ({ ok: false, status: 409, reason: 'daemon' }),
    endAccountDelete: () => {},
  };
  const { status, body } = await handleDeleteAccount(deleteAccount, runner, { account: 'ivan' });
  assert.equal(status, 409);
  assert.equal(body.ok, false);
  assert.match(body.error, /остановите демон расписания/);
  assert.equal(calls.length, 0);
});

test('handleDeleteAccount: пустое имя → 400, deleteAccount не вызван', async () => {
  const calls = [];
  const deleteAccount = async (n) => { calls.push(n); return n; };
  const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account: '   ' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0);
});

test('handleDeleteAccount: default запрещён → 400, deleteAccount не вызван', async () => {
  const calls = [];
  const deleteAccount = async (n) => { calls.push(n); return n; };
  const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account: 'default' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0);
});

test('handleDeleteAccount: регистр DEFAULT не обходит запрет удаления', async () => {
  const calls = [];
  const deleteAccount = async (n) => { calls.push(n); return n; };
  const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account: 'Default' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0);
});

test('handleDeleteAccount: Windows aliases default./DEFAULT... не обходят запрет', async () => {
  const calls = [];
  const deleteAccount = async (name) => { calls.push(name); return name; };

  for (const account of ['default.', 'DEFAULT...']) {
    const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account });
    assert.equal(status, 400);
    assert.equal(body.ok, false);
  }
  assert.equal(calls.length, 0);
});

test('handleDeleteAccount: alice. uses one canonical name for reservation and deleteAccount', async () => {
  const reserved = [];
  const deleted = [];
  const ended = [];
  const runner = {
    beginAccountDelete: (name) => { reserved.push(name); return { ok: true, status: 200 }; },
    endAccountDelete: (name) => { ended.push(name); },
  };

  const { status, body } = await handleDeleteAccount(async (name) => {
    deleted.push(name);
    return name;
  }, runner, { account: 'alice.' });

  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true, account: 'alice' });
  assert.deepEqual(reserved, ['alice']);
  assert.deepEqual(deleted, ['alice']);
  assert.deepEqual(ended, ['alice']);
});

test('handleDeleteAccount: deleteAccount → null всё равно идемпотентно возвращает 200', async () => {
  const deleteAccount = async () => null;
  const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account: 'ivan' });
  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true, account: 'ivan' });
});

test('handleDeleteAccount: deleteAccount бросает → 500', async () => {
  const deleteAccount = async () => { throw new Error('rm failed'); };
  const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account: 'ivan' });
  assert.equal(status, 500);
  assert.equal(body.ok, false);
});

test('handleDeleteAccount: reservation блокирует конкурентный start/startDaemon до завершения удаления', async () => {
  let finishDelete;
  const pendingDelete = new Promise((resolve) => { finishDelete = resolve; });
  const child = { pid: 7001, on() { return this; }, kill() { return true; } };
  const runner = createTaskRunner({
    spawn: () => child,
    execPath: 'node-stub',
    daemonPath: '/repo/src/daemon.js',
    now: () => 1000,
  });

  const deletion = handleDeleteAccount(async () => {
    await pendingDelete;
    return 'ivan';
  }, runner, { account: 'ivan' });

  assert.equal(runner.start({ task: 'messages', account: 'ivan' }).status, 409);
  assert.equal(runner.startDaemon({ accounts: ['ivan'] }).status, 409);

  finishDelete();
  const result = await deletion;
  assert.equal(result.status, 200);
  assert.equal(runner.start({ task: 'messages', account: 'ivan' }).ok, true,
    'после удаления reservation должен освободиться');
});

test('handleDeleteAccount: ошибка удаления освобождает reservation', async () => {
  const child = { pid: 7002, on() { return this; }, kill() { return true; } };
  const runner = createTaskRunner({
    spawn: () => child,
    execPath: 'node-stub',
    daemonPath: '/repo/src/daemon.js',
    now: () => 1000,
  });

  const result = await handleDeleteAccount(async () => {
    throw new Error('rm failed');
  }, runner, { account: 'ivan' });

  assert.equal(result.status, 500);
  assert.equal(runner.start({ task: 'messages', account: 'ivan' }).ok, true);
});

// path-traversal: имя из одних точек не должно указывать ВЫШЕ каталога accounts.
test('normalizeAccountName: точки-only (.., ., ...) → default (не traversal)', () => {
  assert.equal(normalizeAccountName('..'), 'default');
  assert.equal(normalizeAccountName('.'), 'default');
  assert.equal(normalizeAccountName('...'), 'default');
  assert.equal(normalizeAccountName('../../etc'), '..-..-etc'); // слеши → дефисы, сегмент литеральный
  assert.equal(normalizeAccountName('.env'), '.env'); // имя с буквой не traversal — не трогаем
});

test('handleDeleteAccount: account=".." → 400 (схлопнулось в default, снос отклонён)', async () => {
  const calls = [];
  const deleteAccount = async (n) => { calls.push(n); return n; };
  const { status, body } = await handleDeleteAccount(deleteAccount, idleRunner, { account: '..' });
  assert.equal(status, 400);
  assert.equal(body.ok, false);
  assert.equal(calls.length, 0); // до файловой операции не дошли
});

// --- Демон расписания (M37.2): handleDaemonSettings / Start / Stop ---

test('handleDaemonSettings: без body.settings — возвращает текущие настройки', async () => {
  const current = { ...DEFAULT_DAEMON_SETTINGS, accounts: ['a'] };
  let saved = null;
  const deps = { loadSettings: async () => current, saveSettings: async (s) => { saved = s; } };
  const { status, body } = await handleDaemonSettings(deps, {});
  assert.equal(status, 200);
  assert.deepEqual(body.settings.accounts, ['a']);
  assert.equal(saved, null, 'чтение не должно писать');
});

test('handleDaemonSettings: с body.settings — мёрдж, нормализация, save', async () => {
  const current = { ...DEFAULT_DAEMON_SETTINGS, accounts: ['a'], limit: 200 };
  let saved = null;
  const deps = { loadSettings: async () => current, saveSettings: async (s) => { saved = s; } };
  const { status, body } = await handleDaemonSettings(deps, { settings: { limit: 10, secret: 'x' } });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.settings.limit, 10);
  assert.deepEqual(body.settings.accounts, ['a'], 'непереданные поля сохраняются');
  assert.equal('secret' in body.settings, false, 'лишние ключи отброшены');
  assert.ok(saved, 'должно сохранить');
  assert.equal(saved.limit, 10);
});

test('handleDaemonStart: параметры из настроек, live строго из body', async () => {
  const startCalls = [];
  const deps = {
    loadSettings: async () => ({ ...DEFAULT_DAEMON_SETTINGS, accounts: ['a'] }),
    runner: { startDaemon: (s) => { startCalls.push(s); return { ok: true, status: 200, task: 'daemon', pid: 7 }; } },
  };
  const { status, body } = await handleDaemonStart(deps, { live: true });
  assert.equal(status, 200);
  assert.equal(body.pid, 7);
  assert.deepEqual(startCalls[0].accounts, ['a']);
  assert.equal(startCalls[0].live, true);
});

test('handleDaemonStart: live не true → dry-run (live:false)', async () => {
  const startCalls = [];
  const deps = {
    loadSettings: async () => ({ ...DEFAULT_DAEMON_SETTINGS }),
    runner: { startDaemon: (s) => { startCalls.push(s); return { ok: true, status: 200, task: 'daemon' }; } },
  };
  await handleDaemonStart(deps, { live: 'yes' });
  await handleDaemonStart(deps, {});
  assert.equal(startCalls[0].live, false);
  assert.equal(startCalls[1].live, false);
});

test('handleDaemonStart: 409 из runner прокидывается', async () => {
  const deps = {
    loadSettings: async () => ({ ...DEFAULT_DAEMON_SETTINGS }),
    runner: { startDaemon: () => ({ ok: false, status: 409, task: 'daemon', reason: 'уже запущен' }) },
  };
  const { status, body } = await handleDaemonStart(deps, { live: true });
  assert.equal(status, 409);
  assert.equal(body.ok, false);
  assert.equal(body.reason, 'уже запущен');
});

test('handleDaemonStop: проксирует в runner.stopDaemon', () => {
  const deps = { runner: { stopDaemon: () => ({ ok: true, status: 200, task: 'daemon' }) } };
  const { status, body } = handleDaemonStop(deps);
  assert.equal(status, 200);
  assert.equal(body.task, 'daemon');
});

test('handleDaemonStop: 404 когда демон не запущен', () => {
  const deps = { runner: { stopDaemon: () => ({ ok: false, status: 404, task: 'daemon', reason: 'не запущен' }) } };
  const { status, body } = handleDaemonStop(deps);
  assert.equal(status, 404);
  assert.equal(body.ok, false);
});
