import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTaskRunner } from '../src/lib/taskRunner.js';

// --- Фейковый дочерний процесс (без реального process) ---
function makeFakeChild(pid = 4242) {
  const handlers = {};
  return {
    pid,
    killed: false,
    killSignal: null,
    on(event, cb) {
      (handlers[event] || (handlers[event] = [])).push(cb);
      return this;
    },
    kill(signal) {
      this.killed = true;
      this.killSignal = signal;
      return true;
    },
    emit(event, ...args) {
      for (const cb of handlers[event] || []) cb(...args);
    },
  };
}

/** Фабрика runner с фейковым spawn, фиксированным временем и захватом spawn-вызовов. */
function makeRunner(overrides = {}) {
  const spawnCalls = [];
  const children = [];
  const spawn = overrides.spawn || ((execPath, args, opts) => {
    const child = makeFakeChild(overrides.pid ?? (5000 + children.length));
    spawnCalls.push({ execPath, args, opts });
    children.push(child);
    return child;
  });
  const runner = createTaskRunner({
    spawn,
    execPath: 'node-stub',
    daemonPath: '/repo/src/daemon.js',
    loginPath: '/repo/src/login.js',
    now: () => 1000,
    platform: 'linux',
    useProcessGroups: false,
    ...overrides.deps,
  });
  return { runner, spawnCalls, children };
}

// --- start: успешный запуск (dry-run по умолчанию) ---
test('start: dry-run по умолчанию — без --live, трекает pid', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.start({ task: 'messages', account: 'acc1' });

  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.equal(r.account, 'acc1');
  assert.equal(r.task, 'messages');
  assert.equal(r.live, false);
  assert.equal(typeof r.pid, 'number');

  assert.equal(spawnCalls.length, 1);
  assert.equal(spawnCalls[0].execPath, 'node-stub');
  assert.deepEqual(spawnCalls[0].args, [
    '/repo/src/daemon.js', '--task', 'messages', '--account', 'acc1',
  ]);
  // Без shell — массив аргументов.
  assert.equal(spawnCalls[0].opts.shell, undefined);
});

// --- start: live только по явному флагу ---
test('start: live === true добавляет --live', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.start({ task: 'apply', account: 'acc1', live: true });
  assert.equal(r.ok, true);
  assert.equal(r.live, true);
  assert.ok(spawnCalls[0].args.includes('--live'));
});

test('start: live !== true (truthy не-true) НЕ добавляет --live', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.start({ task: 'apply', account: 'acc1', live: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.live, false);
  assert.ok(!spawnCalls[0].args.includes('--live'));
});

// --- start: apply-поля прокидываются ---
test('start: apply пробрасывает limit/text/area', () => {
  const { runner, spawnCalls } = makeRunner();
  runner.start({ task: 'apply', account: 'acc1', limit: 50, text: 'DevOps', area: 1 });
  const args = spawnCalls[0].args;
  assert.ok(args.includes('--text') && args.includes('DevOps'));
  assert.ok(args.includes('--area') && args.includes('1'));
  assert.ok(args.includes('--limit') && args.includes('50'));
});

// --- start: та же пара (account, task) → 409 ---
test('start: повторный старт той же задачи на том же аккаунте → 409 (M12.5)', () => {
  const { runner, spawnCalls } = makeRunner();
  const r1 = runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(r1.ok, true);
  // Та же пара (acc1, messages) — должна вернуть 409.
  const r2 = runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(r2.ok, false);
  assert.equal(r2.status, 409);
  // Второй спавн не произошёл.
  assert.equal(spawnCalls.length, 1);
});

test('start: регистр имени аккаунта не обходит duplicate guard', () => {
  const { runner, spawnCalls } = makeRunner();
  assert.equal(runner.start({ task: 'messages', account: 'Ivan' }).ok, true);
  assert.equal(runner.start({ task: 'messages', account: 'ivan' }).status, 409);
  assert.equal(spawnCalls.length, 1);
});

// --- start: разные задачи на одном аккаунте идут параллельно (M12.5) ---
test('start: apply+messages+resume на одном аккаунте — все стартуют (M12.5)', () => {
  const { runner, spawnCalls } = makeRunner();
  const r1 = runner.start({ task: 'apply', account: 'acc1' });
  const r2 = runner.start({ task: 'messages', account: 'acc1' });
  const r3 = runner.start({ task: 'resume', account: 'acc1' });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(r3.ok, true);
  assert.equal(spawnCalls.length, 3);
  assert.equal(runner.list().length, 3);
});

test('start: разные аккаунты не блокируют друг друга', () => {
  const { runner, spawnCalls } = makeRunner();
  assert.equal(runner.start({ task: 'messages', account: 'acc1' }).ok, true);
  assert.equal(runner.start({ task: 'messages', account: 'acc2' }).ok, true);
  assert.equal(spawnCalls.length, 2);
});

// --- start: невалидный ввод → 400 (без спавна) ---
test('start: невалидный task → 400, спавна нет', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.start({ task: 'nope', account: 'acc1' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
  assert.equal(spawnCalls.length, 0);
});

test('start: пустой account → 400, спавна нет', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.start({ task: 'apply', account: '   ' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
  assert.equal(spawnCalls.length, 0);
});

// --- start: сбой spawn → 500 ---
test('start: spawn бросает → 500, аккаунт не занят', () => {
  const { runner } = makeRunner({
    spawn: () => { throw new Error('spawn failed'); },
  });
  const r = runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 500);
  // Аккаунт свободен — можно пробовать снова.
  assert.equal(runner.list().length, 0);
});

test('start: после сбоя spawn слот освобождён — повторный старт той же пары успешен (M29.2)', () => {
  let failFirst = true;
  const { runner } = makeRunner({
    spawn: () => {
      if (failFirst) {
        failFirst = false;
        throw new Error('spawn failed');
      }
      return makeFakeChild(6001);
    },
  });
  assert.equal(runner.start({ task: 'messages', account: 'acc1' }).status, 500);
  // Зарезервированный до spawn слот снят — та же пара стартует со второй попытки.
  const r2 = runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(r2.ok, true);
  assert.equal(r2.status, 200);
  assert.equal(runner.list().length, 1);
});

// --- start: гонка двойного старта — слот резервируется ДО spawn (M29.2) ---
test('start: повторный start той же пары ИЗНУТРИ spawn → 409, один процесс (M29.2)', () => {
  // Модель гонки check→spawn: пока первый start ещё не вернулся (мы «внутри» его spawn),
  // прилетает второй dash:start той же пары. Слот уже зарезервирован → 409, дубля нет.
  let runnerRef = null;
  let innerResult = null;
  const spawnCalls = [];
  const spawn = (execPath, args, opts) => {
    spawnCalls.push({ execPath, args, opts });
    if (!innerResult) {
      innerResult = runnerRef.start({ task: 'messages', account: 'acc1' });
    }
    return makeFakeChild(7001);
  };
  const { runner } = makeRunner({ spawn });
  runnerRef = runner;

  const outer = runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(outer.ok, true);
  assert.equal(outer.status, 200);
  // Вложенный (гоночный) старт отклонён ещё до спавна.
  assert.equal(innerResult.ok, false);
  assert.equal(innerResult.status, 409);
  // Процесс заспавнен ровно один раз, в реестре одна запись.
  assert.equal(spawnCalls.length, 1);
  assert.equal(runner.list().length, 1);
});

// --- list: снимок без child ---
test('list: возвращает account/task/pid/live/startedAt без child', () => {
  const { runner } = makeRunner();
  runner.start({ task: 'apply', account: 'acc1', live: true });
  const list = runner.list();
  assert.equal(list.length, 1);
  assert.deepEqual(Object.keys(list[0]).sort(), ['account', 'live', 'pid', 'startedAt', 'task']);
  assert.equal(list[0].startedAt, 1000);
  assert.equal(list[0].account, 'acc1');
});

// --- exit освобождает аккаунт ---
test('exit/close дочернего процесса освобождает аккаунт', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(runner.list().length, 1);
  children[0].emit('exit', 0);
  assert.equal(runner.list().length, 0);
  // После выхода аккаунт снова можно занять.
  assert.equal(runner.start({ task: 'resume', account: 'acc1' }).ok, true);
});

// --- stop: kill трекаемого процесса ---
test('stop: killит процесс и держит запись до его exit', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'messages', account: 'acc1' });
  const r = runner.stop({ account: 'acc1' });
  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.equal(r.task, 'messages');
  assert.equal(children[0].killed, true);
  assert.equal(runner.list().length, 1, 'до exit процесс всё ещё считается активным');
  children[0].emit('exit', 0);
  assert.equal(runner.list().length, 0);
});

test('beginAccountDelete: stopping-задача блокирует удаление до exit', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'messages', account: 'acc1' });
  runner.stop({ account: 'acc1' });

  assert.equal(runner.beginAccountDelete('acc1').status, 409);
  children[0].emit('exit', 0);
  assert.equal(runner.beginAccountDelete('acc1').ok, true);
  runner.endAccountDelete('acc1');
});

test('beginAccountDelete: reservation и active task сравнивают account без учёта регистра', () => {
  const { runner } = makeRunner();
  assert.equal(runner.beginAccountDelete('Ivan').ok, true);
  assert.equal(runner.start({ task: 'messages', account: 'ivan' }).status, 409);
  runner.endAccountDelete('IVAN');

  assert.equal(runner.start({ task: 'messages', account: 'Ivan' }).ok, true);
  assert.equal(runner.beginAccountDelete('ivan').status, 409);
  assert.equal(runner.beginAccountDelete('DEFAULT').status, 400);
});

test('stop: нет задачи для аккаунта → 404', () => {
  const { runner } = makeRunner();
  const r = runner.stop({ account: 'ghost' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 404);
});

test('stop: пустой account → 400', () => {
  const { runner } = makeRunner();
  const r = runner.stop({ account: '' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
});

test('stop: kill бросает — не падает, запись остаётся до exit', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'messages', account: 'acc1' });
  children[0].kill = () => { throw new Error('already dead'); };
  const r = runner.stop({ account: 'acc1' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 500);
  assert.equal(runner.list().length, 1);
  children[0].emit('exit', 0);
  assert.equal(runner.list().length, 0);
});

test('stop: Windows освобождает запись только после успешного taskkill дерева', () => {
  const killedPids = [];
  const { runner, children } = makeRunner({
    deps: {
      platform: 'win32',
      killProcessTree: (pid) => {
        killedPids.push(pid);
        return true;
      },
    },
  });
  runner.start({ task: 'apply', account: 'acc1' });

  const result = runner.stop({ account: 'acc1' });

  assert.equal(result.ok, true);
  assert.deepEqual(killedPids, [5000]);
  assert.equal(runner.list().length, 1, 'taskkill подтверждён, но ждём exit parent');
  children[0].emit('exit', null, 'SIGTERM');
  assert.equal(runner.list().length, 0, 'taskkill /T подтвердил завершение всего дерева');
});

test('stop: ошибка Windows taskkill возвращает 500 и fail-closed сохраняет запись', () => {
  const { runner } = makeRunner({
    deps: { platform: 'win32', killProcessTree: () => false },
  });
  runner.start({ task: 'apply', account: 'acc1' });

  const result = runner.stop({ account: 'acc1' });

  assert.equal(result.ok, false);
  assert.equal(result.status, 500);
  assert.equal(runner.list().length, 1);
  assert.equal(runner.beginAccountDelete('acc1').status, 409);
});

test('stop: POSIX process group ждёт ESRCH, затем после grace посылает SIGKILL', () => {
  let groupState = 'alive';
  const signals = [];
  const timers = [];
  const schedule = (fn, delay) => {
    const timer = { fn, delay, cancelled: false };
    timers.push(timer);
    return timer;
  };
  const { runner, children, spawnCalls } = makeRunner({
    deps: {
      platform: 'darwin',
      useProcessGroups: true,
      signalProcessGroup: (pid, signal) => signals.push([pid, signal]),
      processGroupState: () => groupState,
      schedule,
      cancelSchedule: (timer) => { timer.cancelled = true; },
    },
  });
  runner.start({ task: 'apply', account: 'acc1' });
  assert.equal(spawnCalls[0].opts.detached, true);

  assert.equal(runner.stop({ account: 'acc1' }).ok, true);
  assert.deepEqual(signals, [[5000, 'SIGTERM']]);
  assert.equal(runner.stop({ account: 'acc1' }).ok, true, 'повторный stop идемпотентен');
  assert.deepEqual(signals, [[5000, 'SIGTERM']], 'повторный stop не дублирует сигнал');
  children[0].emit('exit', null, 'SIGTERM');
  assert.equal(runner.list().length, 1, 'parent exit недостаточен, пока PGID существует');

  timers.find((timer) => timer.delay === 2_000).fn();
  assert.deepEqual(signals.at(-1), [5000, 'SIGKILL']);
  groupState = 'gone';
  timers.find((timer) => timer.delay === 100 && !timer.cancelled).fn();
  assert.equal(runner.list().length, 0);
});

test('stop: ESRCH при POSIX SIGTERM подтверждает исчезновение группы без залипания', () => {
  const { runner, children } = makeRunner({
    deps: {
      platform: 'darwin',
      useProcessGroups: true,
      signalProcessGroup: () => {
        const error = new Error('no such process group');
        error.code = 'ESRCH';
        throw error;
      },
      processGroupState: () => { throw new Error('probe не нужен после ESRCH'); },
    },
  });
  runner.start({ task: 'apply', account: 'acc1' });

  assert.equal(runner.stop({ account: 'acc1' }).ok, true);
  assert.equal(runner.list().length, 1, 'до parent exit запись сохраняется');
  children[0].emit('exit', null, 'SIGTERM');
  assert.equal(runner.list().length, 0);
});

test('stop: ESRCH при grace SIGKILL подтверждает исчезновение группы', () => {
  let signalCount = 0;
  const timers = [];
  const { runner, children } = makeRunner({
    deps: {
      platform: 'darwin',
      useProcessGroups: true,
      signalProcessGroup: () => {
        signalCount++;
        if (signalCount === 1) return;
        const error = new Error('no such process group');
        error.code = 'ESRCH';
        throw error;
      },
      processGroupState: () => 'alive',
      schedule: (fn, delay) => {
        const timer = { fn, delay, cancelled: false };
        timers.push(timer);
        return timer;
      },
      cancelSchedule: (timer) => { timer.cancelled = true; },
    },
  });
  runner.start({ task: 'apply', account: 'acc1' });
  assert.equal(runner.stop({ account: 'acc1' }).ok, true);

  timers.find((timer) => timer.delay === 2_000).fn();

  assert.equal(signalCount, 2);
  assert.equal(runner.list().length, 1, 'после ESRCH ждём parent exit');
  children[0].emit('exit', null, 'SIGKILL');
  assert.equal(runner.list().length, 0);
});

test('stop: ошибка проверки POSIX process group возвращает 500 и блокирует удаление', () => {
  const { runner } = makeRunner({
    deps: {
      platform: 'darwin',
      useProcessGroups: true,
      signalProcessGroup: () => {},
      processGroupState: () => 'error',
    },
  });
  runner.start({ task: 'apply', account: 'acc1' });

  const result = runner.stop({ account: 'acc1' });

  assert.equal(result.ok, false);
  assert.equal(result.status, 500);
  assert.equal(runner.list().length, 1);
  assert.equal(runner.beginAccountDelete('acc1').status, 409);
});

test('stop: timeout ожидания POSIX process group остаётся fail-closed', () => {
  const timers = [];
  const { runner } = makeRunner({
    deps: {
      platform: 'darwin',
      useProcessGroups: true,
      signalProcessGroup: () => {},
      processGroupState: () => 'alive',
      schedule: (fn, delay) => {
        const timer = { fn, delay, cancelled: false };
        timers.push(timer);
        return timer;
      },
      cancelSchedule: (timer) => { timer.cancelled = true; },
    },
  });
  runner.start({ task: 'apply', account: 'acc1' });
  assert.equal(runner.stop({ account: 'acc1' }).ok, true);

  timers.find((timer) => timer.delay === 10_000).fn();

  assert.equal(runner.list().length, 1);
  assert.equal(runner.stop({ account: 'acc1' }).status, 500);
  assert.equal(runner.beginAccountDelete('acc1').status, 409);
});

test('natural POSIX parent exit держит запись до исчезновения process group', () => {
  let groupState = 'alive';
  let poll;
  const { runner, children } = makeRunner({
    deps: {
      platform: 'darwin',
      useProcessGroups: true,
      processGroupState: () => groupState,
      schedule: (fn) => { poll = fn; return {}; },
      cancelSchedule: () => {},
    },
  });
  runner.start({ task: 'apply', account: 'acc1' });

  children[0].emit('exit', 1);
  assert.equal(runner.list().length, 1);
  groupState = 'gone';
  poll();
  assert.equal(runner.list().length, 0);
});

// --- stop: специфичная задача (M12.5) ---
test('stop: с task-фильтром останавливает только указанную задачу, другие остаются', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'apply', account: 'acc1' });
  runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(runner.list().length, 2);

  const r = runner.stop({ account: 'acc1', task: 'apply' });
  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.equal(r.task, 'apply');
  // apply-child убит, messages — нет.
  assert.equal(children[0].killed, true);
  assert.equal(children[1].killed, false);
  // До exit обе записи остаются: удаление аккаунта не должно пройти, пока apply жив.
  assert.equal(runner.list().length, 2);
  children[0].emit('exit', 0);
  // После exit apply в реестре остался только messages.
  assert.equal(runner.list().length, 1);
  assert.equal(runner.list()[0].task, 'messages');
});

// --- stop: без task-фильтра останавливает все задачи аккаунта (M12.5) ---
test('stop: без task останавливает все задачи аккаунта, возвращает stopped[]', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'apply', account: 'acc1' });
  runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(runner.list().length, 2);

  const r = runner.stop({ account: 'acc1' });
  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.stopped), 'stopped должен быть массивом при нескольких задачах');
  assert.equal(r.stopped.length, 2);
  assert.ok(r.stopped.includes('apply'));
  assert.ok(r.stopped.includes('messages'));
  // Оба ребёнка убиты.
  assert.equal(children[0].killed, true);
  assert.equal(children[1].killed, true);
  assert.equal(runner.list().length, 2);
  children[0].emit('exit', 0);
  children[1].emit('close', 0);
  assert.equal(runner.list().length, 0);
});

// --- лог не содержит секретов (получает только task/account/pid/live) ---
test('start/stop: лог получает только task/account, без секретов/PII', () => {
  const logs = [];
  const { runner } = makeRunner({ deps: { log: (m) => logs.push(m) } });
  runner.start({ task: 'apply', account: 'acc1', live: true, text: 'секретный-поиск' });
  runner.stop({ account: 'acc1' });
  assert.ok(logs.length >= 2);
  // В логах нет текста поиска/писем — только идентификаторы задачи.
  for (const line of logs) {
    assert.ok(!line.includes('секретный-поиск'));
  }
});

// --- M11.9: live-запуск даёт аудит-строку «LIVE запущен оператором», dry-run — нет ---
test('start: live даёт аудит-строку «LIVE запущен оператором: <task>/<account>»', () => {
  const logs = [];
  const { runner } = makeRunner({ deps: { log: (m) => logs.push(m) } });
  runner.start({ task: 'apply', account: 'acc1', live: true });
  const audit = logs.find((l) => l.includes('LIVE запущен оператором'));
  assert.ok(audit, 'нет аудит-строки live-запуска');
  assert.ok(audit.includes('apply/acc1'));
});

test('start: dry-run НЕ помечается как LIVE в аудит-логе', () => {
  const logs = [];
  const { runner } = makeRunner({ deps: { log: (m) => logs.push(m) } });
  runner.start({ task: 'apply', account: 'acc1' });
  assert.ok(!logs.some((l) => l.includes('LIVE запущен оператором')));
  assert.ok(logs.some((l) => l.includes('dry-run запущен')));
});

// --- stop: алиас poll→messages (симметрия с canStart) ---
test('stop: алиас poll останавливает запущенную задачу messages', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'messages', account: 'acc1' });
  const r = runner.stop({ account: 'acc1', task: 'poll' });
  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.equal(r.task, 'messages');
  assert.equal(children[0].killed, true);
  assert.equal(runner.list().length, 1);
  children[0].emit('exit', 0);
  assert.equal(runner.list().length, 0);
});

// --- stop: неизвестный task → 400, запущенная задача не тронута ---
test('stop: неизвестная задача → 400, запущенные задачи не тронуты', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'messages', account: 'acc1' });
  const r = runner.stop({ account: 'acc1', task: 'wat' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
  assert.ok(r.reason.includes('wat'));
  // messages-child не тронут.
  assert.equal(children[0].killed, false);
  assert.equal(runner.list().length, 1);
});

// --- stop: задача не запущена, другие выживают → 404 ---
test('stop: незапущенная задача → 404, остальные задачи аккаунта выживают', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'apply', account: 'acc1' });
  const r = runner.stop({ account: 'acc1', task: 'messages' });
  assert.equal(r.ok, false);
  assert.equal(r.status, 404);
  // apply-child не тронут, остаётся в реестре.
  assert.equal(children[0].killed, false);
  assert.equal(runner.list().length, 1);
  assert.equal(runner.list()[0].task, 'apply');
});

// --- stop: cleanup-замыкание привязано к конкретному entry (составной ключ) ---
test('stop + restart: стale exit дочернего процесса не убирает повторно запущенную задачу', () => {
  const { runner, children } = makeRunner();
  // Запускаем первый child A (pid=5000).
  runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(runner.list().length, 1);

  // Останавливаем через stop — child A убит, но слот занят до exit.
  runner.stop({ account: 'acc1' });
  assert.equal(runner.list().length, 1);
  assert.equal(runner.start({ task: 'messages', account: 'acc1' }).status, 409);
  children[0].emit('exit', 0);
  assert.equal(runner.list().length, 0);

  // Запускаем второй child B (pid=5001).
  runner.start({ task: 'messages', account: 'acc1' });
  assert.equal(runner.list().length, 1);
  assert.equal(runner.list()[0].pid, 5001);

  // Stale close child A — не должен убрать child B из реестра.
  children[0].emit('close', 0);
  assert.equal(runner.list().length, 1, 'child B не должен удаляться от stale exit child A');
  assert.equal(runner.list()[0].task, 'messages');
  assert.equal(runner.list()[0].pid, 5001);
});

// ============================================================
// login (M19.5): запуск через login.js, не daemon.js; live никогда
// ============================================================

test('start: login запускается через login.js, а не daemon.js', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.start({ task: 'login', account: 'acc1' });
  assert.equal(r.ok, true);
  assert.equal(r.task, 'login');
  assert.equal(r.account, 'acc1');
  assert.deepEqual(spawnCalls[0].args, ['/repo/src/login.js', '--panel', '--account', 'acc1']);
});

test('start: login с live:true — всё равно live=false, args без --live', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.start({ task: 'login', account: 'acc1', live: true });
  assert.equal(r.ok, true);
  assert.equal(r.live, false, 'login никогда не live');
  assert.ok(!spawnCalls[0].args.includes('--live'), 'login не должен получать --live');
  assert.deepEqual(spawnCalls[0].args, ['/repo/src/login.js', '--panel', '--account', 'acc1']);
});

test('start: login и apply на одном аккаунте — оба запускаются параллельно', () => {
  const { runner, spawnCalls } = makeRunner();
  const r1 = runner.start({ task: 'login', account: 'acc1' });
  const r2 = runner.start({ task: 'apply', account: 'acc1' });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(spawnCalls.length, 2);
  assert.equal(runner.list().length, 2);
});

test('start: дубль login на том же аккаунте → 409, один спавн', () => {
  const { runner, spawnCalls } = makeRunner();
  const r1 = runner.start({ task: 'login', account: 'acc1' });
  assert.equal(r1.ok, true);
  const r2 = runner.start({ task: 'login', account: 'acc1' });
  assert.equal(r2.ok, false);
  assert.equal(r2.status, 409);
  assert.equal(spawnCalls.length, 1);
});

test('start: login — аудит-лог содержит «Логин запущен оператором» и «login/acc1», не «LIVE»', () => {
  const logs = [];
  const { runner } = makeRunner({ deps: { log: (m) => logs.push(m) } });
  runner.start({ task: 'login', account: 'acc1' });
  const audit = logs.find((l) => l.includes('login/acc1'));
  assert.ok(audit, 'нет аудит-строки для login/acc1');
  assert.ok(audit.includes('Логин запущен оператором'), 'аудит должен содержать «Логин запущен оператором»');
  assert.ok(!audit.includes('LIVE запущен оператором'), 'login не должен быть помечен как LIVE');
});

test('stop: login — killит процесс, возвращает task:login', () => {
  const { runner, children } = makeRunner();
  runner.start({ task: 'login', account: 'acc1' });
  const r = runner.stop({ account: 'acc1', task: 'login' });
  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.equal(r.task, 'login');
  assert.equal(children[0].killed, true);
  assert.equal(runner.list().length, 1);
  children[0].emit('exit', 0);
  assert.equal(runner.list().length, 0);
});

// --- Демон расписания (M37.2): startDaemon / stopDaemon ---

test('startDaemon: спавнит daemon.js в режиме цикла (без --task), трекает pid', () => {
  const { runner, spawnCalls } = makeRunner();
  const r = runner.startDaemon({ accounts: ['acc1', 'acc2'], limit: 50 });

  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.equal(r.task, 'daemon');
  assert.equal(r.live, false);
  assert.equal(typeof r.pid, 'number');

  assert.equal(spawnCalls.length, 1);
  assert.equal(spawnCalls[0].args[0], '/repo/src/daemon.js');
  assert.ok(!spawnCalls[0].args.includes('--task'), 'демон-цикл — без --task');
  assert.ok(spawnCalls[0].args.includes('--accounts'), 'должен передать --accounts');
  assert.ok(!spawnCalls[0].args.includes('--live'), 'dry-run по умолчанию — без --live');

  const snap = runner.list();
  assert.equal(snap.length, 1);
  assert.equal(snap[0].task, 'daemon');
  assert.equal(snap[0].account, '');
});

test('startDaemon: live===true добавляет --live; иное — dry-run', () => {
  const { runner, spawnCalls } = makeRunner();
  runner.startDaemon({ accounts: ['a'], live: true });
  assert.ok(spawnCalls[0].args.includes('--live'));

  const { runner: r2, spawnCalls: c2 } = makeRunner();
  r2.startDaemon({ accounts: ['a'], live: 'yes' });
  assert.ok(!c2[0].args.includes('--live'), 'строковый live не считается true');
});

test('startDaemon: --reply-auto только при replyAuto && live', () => {
  const { runner: r1, spawnCalls: c1 } = makeRunner();
  r1.startDaemon({ accounts: ['a'], replyAuto: true, live: false });
  assert.ok(!c1[0].args.includes('--reply-auto'), 'dry-run: без --reply-auto');

  const { runner: r2, spawnCalls: c2 } = makeRunner();
  r2.startDaemon({ accounts: ['a'], replyAuto: true, live: true });
  assert.ok(c2[0].args.includes('--reply-auto'), 'live+replyAuto: --reply-auto');
});

test('startDaemon: повторный запуск при живом демоне → 409, один процесс', () => {
  const { runner, spawnCalls } = makeRunner();
  const r1 = runner.startDaemon({ accounts: ['a'] });
  const r2 = runner.startDaemon({ accounts: ['b'] });
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, false);
  assert.equal(r2.status, 409);
  assert.equal(spawnCalls.length, 1);
});

test('start: active/stopping global daemon блокирует direct task до exit', () => {
  const { runner, children, spawnCalls } = makeRunner();
  assert.equal(runner.startDaemon({ accounts: ['a'] }).ok, true);
  assert.equal(runner.start({ task: 'messages', account: 'a' }).status, 409);
  runner.stopDaemon();
  assert.equal(runner.start({ task: 'messages', account: 'a' }).status, 409);
  assert.equal(spawnCalls.length, 1);

  children[0].emit('exit', 0);
  assert.equal(runner.start({ task: 'messages', account: 'a' }).ok, true);
});

test('startDaemon: active/stopping direct task блокирует daemon до exit', () => {
  const { runner, children, spawnCalls } = makeRunner();
  assert.equal(runner.start({ task: 'messages', account: 'a' }).ok, true);
  assert.equal(runner.startDaemon({ accounts: ['a'] }).status, 409);
  runner.stop({ account: 'a' });
  assert.equal(runner.startDaemon({ accounts: ['a'] }).status, 409);
  assert.equal(spawnCalls.length, 1);

  children[0].emit('exit', 0);
  assert.equal(runner.startDaemon({ accounts: ['a'] }).ok, true);
});

test('startDaemon: сбой spawn → 500, слот свободен для повторного старта', () => {
  let calls = 0;
  const spawn = () => {
    calls++;
    if (calls === 1) throw new Error('spawn boom');
    return makeFakeChild(9001);
  };
  const { runner } = makeRunner({ spawn });
  const r1 = runner.startDaemon({ accounts: ['a'] });
  assert.equal(r1.ok, false);
  assert.equal(r1.status, 500);
  assert.equal(runner.list().length, 0, 'слот освобождён после сбоя');
  const r2 = runner.startDaemon({ accounts: ['a'] });
  assert.equal(r2.ok, true, 'повторный старт после сбоя проходит');
});

test('stopDaemon: killит процесс и держит запись до его exit', () => {
  const { runner, children } = makeRunner();
  runner.startDaemon({ accounts: ['a'] });
  const r = runner.stopDaemon();
  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.equal(r.task, 'daemon');
  assert.equal(children[0].killed, true);
  assert.equal(children[0].killSignal, 'SIGTERM');
  assert.equal(runner.list().length, 1, 'до exit демон всё ещё считается активным');
  children[0].emit('exit', 0);
  assert.equal(runner.list().length, 0);
});

test('stopDaemon: демон не запущен → 404, не бросает', () => {
  const { runner } = makeRunner();
  const r = runner.stopDaemon();
  assert.equal(r.ok, false);
  assert.equal(r.status, 404);
  assert.equal(r.task, 'daemon');
});

test('stopDaemon: ошибка Windows taskkill возвращает 500 и сохраняет блокирующую запись', () => {
  const { runner } = makeRunner({
    deps: { platform: 'win32', killProcessTree: () => false },
  });
  runner.startDaemon({ accounts: ['a'] });

  const result = runner.stopDaemon();

  assert.equal(result.ok, false);
  assert.equal(result.status, 500);
  assert.equal(runner.list().length, 1);
  assert.equal(runner.beginAccountDelete('acc1').status, 409);
});

test('startDaemon: exit-событие снимает запись из реестра', () => {
  const { runner, children } = makeRunner();
  runner.startDaemon({ accounts: ['a'] });
  assert.equal(runner.list().length, 1);
  children[0].emit('exit', 0, null);
  assert.equal(runner.list().length, 0, 'после exit слот демона свободен');
});

test('beginAccountDelete: активный и stopping-демон блокируют удаление до exit', () => {
  const { runner, children } = makeRunner();
  runner.startDaemon({ accounts: ['a'] });

  assert.equal(runner.beginAccountDelete('acc1').status, 409);
  runner.stopDaemon();
  assert.equal(runner.beginAccountDelete('acc1').status, 409);
  children[0].emit('exit', 0);
  assert.equal(runner.beginAccountDelete('acc1').ok, true);
  runner.endAccountDelete('acc1');
});
