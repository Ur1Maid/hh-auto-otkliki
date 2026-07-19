import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTaskCommand, canStart, buildDaemonCommand, daemonStatus } from '../src/lib/taskControl.js';
import { parseDaemonArgs } from '../src/lib/daemonArgs.js';

// Все тесты детерминированы: без IO, сети, Date.now().

// ============================================================
// buildTaskCommand — happy paths
// ============================================================

test('buildTaskCommand: apply с text/area/limit → корректный argv', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'myacc', text: 'DevOps', area: '1', limit: 50 });
  assert.ok(argv.includes('--task'), '--task должен присутствовать');
  assert.equal(argv[argv.indexOf('--task') + 1], 'apply');
  assert.equal(argv[argv.indexOf('--account') + 1], 'myacc');
  assert.equal(argv[argv.indexOf('--text') + 1], 'DevOps');
  assert.equal(argv[argv.indexOf('--area') + 1], '1');
  assert.equal(argv[argv.indexOf('--limit') + 1], '50');
});

test('buildTaskCommand: messages → корректный argv без text/area/limit', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc2' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'messages');
  assert.equal(argv[argv.indexOf('--account') + 1], 'acc2');
  assert.ok(!argv.includes('--text'), '--text не должен быть для messages');
  assert.ok(!argv.includes('--area'), '--area не должен быть для messages');
  assert.ok(!argv.includes('--limit'), '--limit не должен быть для messages');
});

test('buildTaskCommand: resume → корректный argv без text/area/limit', () => {
  const argv = buildTaskCommand({ task: 'resume', account: 'acc3' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'resume');
  assert.ok(!argv.includes('--text'));
  assert.ok(!argv.includes('--area'));
  assert.ok(!argv.includes('--limit'));
});

// ============================================================
// buildTaskCommand — инвариант безопасности live (КРИТИЧНО)
// ============================================================

test('buildTaskCommand: live по умолчанию → --live ОТСУТСТВУЕТ (КРИТИЧНО)', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc' });
  assert.ok(!argv.includes('--live'), 'live-режим требует явного live:true');
});

test('buildTaskCommand: live=false → --live ОТСУТСТВУЕТ (КРИТИЧНО)', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', live: false });
  assert.ok(!argv.includes('--live'), 'live:false не должен давать --live');
});

test('buildTaskCommand: live=true → --live ПРИСУТСТВУЕТ (явный opt-in)', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', live: true });
  assert.ok(argv.includes('--live'), 'live:true ДОЛЖЕН давать --live');
});

test('buildTaskCommand: live=true для messages → --live присутствует', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc', live: true });
  assert.ok(argv.includes('--live'));
});

test('buildTaskCommand: live=true для resume → --live присутствует', () => {
  const argv = buildTaskCommand({ task: 'resume', account: 'acc', live: true });
  assert.ok(argv.includes('--live'));
});

test('buildTaskCommand: live truthy-но-не-true (1) → --live ОТСУТСТВУЕТ (строгий === true)', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', live: 1 });
  assert.ok(!argv.includes('--live'), 'только явный live===true даёт --live');
});

test('buildTaskCommand: live="yes" (строка) → --live ОТСУТСТВУЕТ', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', live: 'yes' });
  assert.ok(!argv.includes('--live'));
});

// ============================================================
// buildTaskCommand — --reply-auto для messages ТОЛЬКО при live (M16.3)
// ============================================================

test('buildTaskCommand: messages live=true → --reply-auto ПРИСУТСТВУЕТ (авто-отправка ответов)', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc', live: true });
  assert.ok(argv.includes('--reply-auto'), 'live messages должны нести --reply-auto');
});

test('buildTaskCommand: messages live=false → --reply-auto ОТСУТСТВУЕТ (dry-run preview)', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc', live: false });
  assert.ok(!argv.includes('--reply-auto'), 'dry-run messages не авто-отправляют');
});

test('buildTaskCommand: messages по умолчанию (без live) → --reply-auto ОТСУТСТВУЕТ', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc' });
  assert.ok(!argv.includes('--reply-auto'));
});

test('buildTaskCommand: messages live truthy-но-не-true (1) → --reply-auto ОТСУТСТВУЕТ (строгий ===)', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc', live: 1 });
  assert.ok(!argv.includes('--reply-auto'), 'только явный live===true даёт --reply-auto');
});

test('buildTaskCommand: apply live=true → --reply-auto ОТСУТСТВУЕТ (флаг только для messages)', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', live: true });
  assert.ok(!argv.includes('--reply-auto'), 'apply не использует --reply-auto');
});

test('buildTaskCommand: resume live=true → --reply-auto ОТСУТСТВУЕТ (флаг только для messages)', () => {
  const argv = buildTaskCommand({ task: 'resume', account: 'acc', live: true });
  assert.ok(!argv.includes('--reply-auto'), 'resume не использует --reply-auto');
});

test('buildTaskCommand: алиас poll live=true → --reply-auto ПРИСУТСТВУЕТ (нормализуется в messages)', () => {
  const argv = buildTaskCommand({ task: 'poll', account: 'acc', live: true });
  assert.ok(argv.includes('--reply-auto'), 'poll→messages live должен нести --reply-auto');
});

// Инвариант безопасности: --reply-auto НИКОГДА не появляется без --live (иначе авто-отправка
// могла бы быть включена в dry-run-режиме). Локаем связку против будущих правок.
test('buildTaskCommand: --reply-auto ⇒ --live (никогда не разъединены)', () => {
  for (const task of ['apply', 'messages', 'resume', 'poll']) {
    for (const live of [true, false, 1, 'yes', undefined]) {
      const argv = buildTaskCommand({ task, account: 'acc', live });
      if (argv.includes('--reply-auto')) {
        assert.ok(argv.includes('--live'), `--reply-auto без --live для task=${task}, live=${String(live)}`);
      }
    }
  }
});

// Round-trip: argv live messages → parseDaemonArgs → replyAuto:true, dryRun:false.
test('buildTaskCommand → parseDaemonArgs: live messages даёт replyAuto:true и dryRun:false', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc', live: true });
  const opts = parseDaemonArgs(argv);
  assert.equal(opts.task, 'messages');
  assert.equal(opts.replyAuto, true, 'live messages → авто-отправка включена');
  assert.equal(opts.dryRun, false, 'live → dry-run выключен');
});

test('buildTaskCommand → parseDaemonArgs: dry-run messages даёт replyAuto:false и dryRun:true', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc' });
  const opts = parseDaemonArgs(argv);
  assert.equal(opts.task, 'messages');
  assert.equal(opts.replyAuto, false, 'dry-run messages → авто-отправка выключена');
  assert.equal(opts.dryRun, true, 'дефолт dry-run');
});

// ============================================================
// buildTaskCommand — нормализация алиасов task
// ============================================================

test('buildTaskCommand: алиас poll → task=messages', () => {
  const argv = buildTaskCommand({ task: 'poll', account: 'acc' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'messages');
});

test('buildTaskCommand: алиас bump → task=resume', () => {
  const argv = buildTaskCommand({ task: 'bump', account: 'acc' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'resume');
});

test('buildTaskCommand: алиас micro-edit → task=resume', () => {
  const argv = buildTaskCommand({ task: 'micro-edit', account: 'acc' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'resume');
});

test('buildTaskCommand: task в верхнем регистре (APPLY) → нормализуется в apply', () => {
  const argv = buildTaskCommand({ task: 'APPLY', account: 'acc' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'apply');
});

test('buildTaskCommand: task POLL → нормализуется в messages', () => {
  const argv = buildTaskCommand({ task: 'POLL', account: 'acc' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'messages');
});

test('buildTaskCommand: task BUMP → нормализуется в resume', () => {
  const argv = buildTaskCommand({ task: 'BUMP', account: 'acc' });
  assert.equal(argv[argv.indexOf('--task') + 1], 'resume');
});

// ============================================================
// buildTaskCommand — ошибки валидации
// ============================================================

test('buildTaskCommand: неизвестный task → бросает с Russian-сообщением', () => {
  assert.throws(
    () => buildTaskCommand({ task: 'wat', account: 'acc' }),
    /Параметр task должен быть одним из/,
  );
});

test('buildTaskCommand: пустой task → бросает', () => {
  assert.throws(
    () => buildTaskCommand({ task: '', account: 'acc' }),
    /Параметр task должен быть одним из/,
  );
});

test('buildTaskCommand: task=null → бросает', () => {
  assert.throws(
    () => buildTaskCommand({ task: null, account: 'acc' }),
    /Параметр task должен быть одним из/,
  );
});

test('buildTaskCommand: task=undefined → бросает', () => {
  assert.throws(
    () => buildTaskCommand({ task: undefined, account: 'acc' }),
    /Параметр task должен быть одним из/,
  );
});

test('buildTaskCommand: пустой account → бросает с Russian-сообщением', () => {
  assert.throws(
    () => buildTaskCommand({ task: 'apply', account: '' }),
    /Параметр account обязателен/,
  );
});

test('buildTaskCommand: account=null → бросает', () => {
  assert.throws(
    () => buildTaskCommand({ task: 'apply', account: null }),
    /Параметр account обязателен/,
  );
});

test('buildTaskCommand: account=undefined → бросает', () => {
  assert.throws(
    () => buildTaskCommand({ task: 'apply', account: undefined }),
    /Параметр account обязателен/,
  );
});

test('buildTaskCommand: account только пробелы → бросает', () => {
  assert.throws(
    () => buildTaskCommand({ task: 'apply', account: '   ' }),
    /Параметр account обязателен/,
  );
});

// ============================================================
// buildTaskCommand — limit/text/area игнорируются для messages/resume
// ============================================================

test('buildTaskCommand: messages с limit/text/area → игнорируются', () => {
  const argv = buildTaskCommand({ task: 'messages', account: 'acc', limit: 50, text: 'Go', area: '2' });
  assert.ok(!argv.includes('--limit'));
  assert.ok(!argv.includes('--text'));
  assert.ok(!argv.includes('--area'));
});

test('buildTaskCommand: resume с limit/text/area → игнорируются', () => {
  const argv = buildTaskCommand({ task: 'resume', account: 'acc', limit: 100, text: 'Java', area: '3' });
  assert.ok(!argv.includes('--limit'));
  assert.ok(!argv.includes('--text'));
  assert.ok(!argv.includes('--area'));
});

test('buildTaskCommand: apply limit=0 → --limit не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', limit: 0 });
  assert.ok(!argv.includes('--limit'), 'limit=0 не является положительным — не добавляется');
});

test('buildTaskCommand: apply limit отрицательный → --limit не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', limit: -5 });
  assert.ok(!argv.includes('--limit'));
});

test('buildTaskCommand: apply limit="abc" (мусор) → --limit не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', limit: 'abc' });
  assert.ok(!argv.includes('--limit'));
});

test('buildTaskCommand: apply limit=null → --limit не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', limit: null });
  assert.ok(!argv.includes('--limit'));
});

test('buildTaskCommand: apply text пустой → --text не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', text: '' });
  assert.ok(!argv.includes('--text'));
});

test('buildTaskCommand: apply text только пробелы → --text не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', text: '   ' });
  assert.ok(!argv.includes('--text'));
});

test('buildTaskCommand: apply area пустой → --area не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', area: '' });
  assert.ok(!argv.includes('--area'));
});

test('buildTaskCommand: apply area=null → --area не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', area: null });
  assert.ok(!argv.includes('--area'));
});

// ============================================================
// buildTaskCommand — порядок argv и trim аккаунта
// ============================================================

test('buildTaskCommand: --task идёт первым в argv', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc' });
  assert.equal(argv[0], '--task');
});

test('buildTaskCommand: --account идёт вторым в argv', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc' });
  assert.equal(argv[2], '--account');
});

test('buildTaskCommand: --live идёт последним при live:true', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', live: true, limit: 10 });
  assert.equal(argv[argv.length - 1], '--live');
});

test('buildTaskCommand: account с пробелами обрезается', () => {
  const argv = buildTaskCommand({ task: 'apply', account: '  myacc  ' });
  assert.equal(argv[argv.indexOf('--account') + 1], 'myacc');
});

test('buildTaskCommand: apply limit="25" (строка) → --limit 25', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', limit: '25' });
  assert.equal(argv[argv.indexOf('--limit') + 1], '25');
});

test('buildTaskCommand: apply limit=25.7 (дробное) → --limit 25 (floor до целого)', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', limit: 25.7 });
  assert.equal(argv[argv.indexOf('--limit') + 1], '25');
});

test('buildTaskCommand: apply limit=0.5 → floor 0 < 1 → --limit не добавляется', () => {
  const argv = buildTaskCommand({ task: 'apply', account: 'acc', limit: 0.5 });
  assert.ok(!argv.includes('--limit'));
});

// ============================================================
// canStart — базовые случаи
// ============================================================

test('canStart: пустой список задач → true (аккаунт свободен)', () => {
  assert.equal(canStart([], 'myacc', 'apply'), true);
});

test('canStart: аккаунт занят той же задачей → false', () => {
  const running = [{ account: 'myacc', task: 'apply' }];
  assert.equal(canStart(running, 'myacc', 'apply'), false);
});

test('canStart: аккаунт занят другой задачей → true (разные задачи на одном аккаунте разрешены, M12.5)', () => {
  const running = [{ account: 'myacc', task: 'messages' }];
  assert.equal(canStart(running, 'myacc', 'apply'), true);
});

test('canStart: другой аккаунт занят → true (наш свободен)', () => {
  const running = [{ account: 'otheracc', task: 'apply' }];
  assert.equal(canStart(running, 'myacc', 'apply'), true);
});

test('canStart: несколько задач, наш аккаунт не занят → true', () => {
  const running = [
    { account: 'acc1', task: 'apply' },
    { account: 'acc2', task: 'messages' },
  ];
  assert.equal(canStart(running, 'acc3', 'resume'), true);
});

test('canStart: несколько задач, наш аккаунт занят другой задачей → true (разные задачи разрешены, M12.5)', () => {
  const running = [
    { account: 'acc1', task: 'apply' },
    { account: 'acc2', task: 'messages' },
  ];
  assert.equal(canStart(running, 'acc2', 'resume'), true);
});

// ============================================================
// canStart — защитные случаи для account
// ============================================================

test('canStart: account пустой → false', () => {
  assert.equal(canStart([], '', 'apply'), false);
});

test('canStart: account только пробелы → false', () => {
  assert.equal(canStart([], '   ', 'apply'), false);
});

test('canStart: account=null → false', () => {
  assert.equal(canStart([], null, 'apply'), false);
});

test('canStart: account=undefined → false', () => {
  assert.equal(canStart([], undefined, 'apply'), false);
});

// ============================================================
// canStart — защитные случаи для task
// ============================================================

test('canStart: неизвестный task → false', () => {
  assert.equal(canStart([], 'myacc', 'wat'), false);
});

test('canStart: task=null → false', () => {
  assert.equal(canStart([], 'myacc', null), false);
});

test('canStart: task пустой → false', () => {
  assert.equal(canStart([], 'myacc', ''), false);
});

test('canStart: task алиас poll → нормализуется, возвращает true если свободен', () => {
  assert.equal(canStart([], 'myacc', 'poll'), true);
});

test('canStart: task алиас bump → нормализуется, возвращает true если свободен', () => {
  assert.equal(canStart([], 'myacc', 'bump'), true);
});

test('canStart: task алиас micro-edit → нормализуется, возвращает true', () => {
  assert.equal(canStart([], 'myacc', 'micro-edit'), true);
});

// ============================================================
// canStart — защитные случаи для runningTasks
// ============================================================

test('canStart: runningTasks не массив (null) → как пустой → true', () => {
  assert.equal(canStart(null, 'myacc', 'apply'), true);
});

test('canStart: runningTasks не массив (объект) → как пустой → true', () => {
  assert.equal(canStart({}, 'myacc', 'apply'), true);
});

test('canStart: runningTasks не массив (строка) → как пустой → true', () => {
  assert.equal(canStart('задачи', 'myacc', 'apply'), true);
});

test('canStart: runningTasks с некорректными записями → пропускаются', () => {
  const running = [null, undefined, 42, 'строка', {}, { task: 'apply' }];
  assert.equal(canStart(running, 'myacc', 'apply'), true, 'некорректные записи пропускаются');
});

test('canStart: runningTasks с некорректными и корректными записями — корректная та же пара → false', () => {
  // Запись с той же парой (myacc, apply) → false; malformed записи пропускаются.
  const running = [null, { task: 'apply' }, { account: 'myacc', task: 'apply' }];
  assert.equal(canStart(running, 'myacc', 'apply'), false);
});

test('canStart: совпадение account case-sensitive (myacc vs MyAcc → разные)', () => {
  const running = [{ account: 'MyAcc', task: 'apply' }];
  assert.equal(canStart(running, 'myacc', 'apply'), true, 'сравнение аккаунтов case-sensitive');
});

// ============================================================
// canStart — M12.5: пара (account, task)
// ============================================================

test('canStart: та же пара (account, task) → false', () => {
  const running = [{ account: 'myacc', task: 'apply' }];
  assert.equal(canStart(running, 'myacc', 'apply'), false);
});

test('canStart: тот же аккаунт, другая задача → true (M12.5)', () => {
  const running = [{ account: 'myacc', task: 'apply' }];
  assert.equal(canStart(running, 'myacc', 'messages'), true);
});

test('canStart: алиасное совпадение → false (running messages, want poll → оба нормализуются в messages)', () => {
  const running = [{ account: 'myacc', task: 'messages' }];
  assert.equal(canStart(running, 'myacc', 'poll'), false);
});

// ============================================================
// login (M19.5): buildTaskCommand + canStart
// ============================================================

test('buildTaskCommand: login → argv [--panel, --account, acc]', () => {
  assert.deepEqual(
    buildTaskCommand({ task: 'login', account: 'acc' }),
    ['--panel', '--account', 'acc'],
  );
});

test('buildTaskCommand: login с live:true → НЕ содержит --live (login не live)', () => {
  const argv = buildTaskCommand({ task: 'login', account: 'acc', live: true });
  assert.ok(!argv.includes('--live'), 'login никогда не добавляет --live');
  assert.deepEqual(argv, ['--panel', '--account', 'acc']);
});

test('buildTaskCommand: login игнорирует limit/text/area', () => {
  assert.deepEqual(
    buildTaskCommand({ task: 'login', account: 'acc', limit: 50, text: 'DevOps', area: 1 }),
    ['--panel', '--account', 'acc'],
  );
});

test('canStart: login на свободном аккаунте → true', () => {
  assert.equal(canStart([], 'acc', 'login'), true);
});

test('canStart: дубль login на том же аккаунте → false (409)', () => {
  assert.equal(canStart([{ account: 'acc', task: 'login' }], 'acc', 'login'), false);
});

test('canStart: login независим от apply на том же аккаунте → true', () => {
  assert.equal(canStart([{ account: 'acc', task: 'apply' }], 'acc', 'login'), true);
});

// ============================================================
// buildDaemonCommand — сборка argv долгоживущего демона (M37.1)
// ============================================================

test('buildDaemonCommand: полные настройки → корректный loop-argv (без --task)', () => {
  const argv = buildDaemonCommand({
    accounts: ['acc1', 'acc2'],
    text: 'DevOps',
    area: '1',
    limit: 200,
    messagesPollMinutes: 15,
    microEditMinutes: 30,
  });
  assert.ok(!argv.includes('--task'), 'демон-цикл не должен получать --task');
  assert.equal(argv[argv.indexOf('--accounts') + 1], 'acc1,acc2');
  assert.equal(argv[argv.indexOf('--text') + 1], 'DevOps');
  assert.equal(argv[argv.indexOf('--area') + 1], '1');
  assert.equal(argv[argv.indexOf('--limit') + 1], '200');
  assert.equal(argv[argv.indexOf('--messages-interval') + 1], '15');
  assert.equal(argv[argv.indexOf('--micro-edit-interval') + 1], '30');
});

test('buildDaemonCommand: accounts как строка через запятую → нормализуется', () => {
  const argv = buildDaemonCommand({ accounts: ' acc1 , , acc2 ' });
  assert.equal(argv[argv.indexOf('--accounts') + 1], 'acc1,acc2');
});

test('buildDaemonCommand: пустой вход → только --stay-alive (демон применит свои дефолты)', () => {
  // --stay-alive добавляется всегда; остальные поля пусты → дефолты демона.
  assert.deepEqual(buildDaemonCommand(), ['--stay-alive']);
  assert.deepEqual(buildDaemonCommand({}), ['--stay-alive']);
  assert.deepEqual(buildDaemonCommand({ accounts: [] }), ['--stay-alive']);
});

test('buildDaemonCommand: dry-run по умолчанию — ни --live, ни --reply-auto', () => {
  const argv = buildDaemonCommand({ accounts: ['acc1'], replyAuto: true });
  assert.ok(!argv.includes('--live'), 'без live не должно быть --live');
  assert.ok(!argv.includes('--reply-auto'), 'без live не должно быть --reply-auto');
});

test('buildDaemonCommand: live === true → добавляет --live', () => {
  const argv = buildDaemonCommand({ accounts: ['acc1'], live: true });
  assert.ok(argv.includes('--live'));
  assert.ok(!argv.includes('--reply-auto'), 'replyAuto=false → без --reply-auto даже в live');
});

test('buildDaemonCommand: --reply-auto только при replyAuto && live', () => {
  assert.ok(buildDaemonCommand({ accounts: ['a'], replyAuto: true, live: true }).includes('--reply-auto'));
  assert.ok(!buildDaemonCommand({ accounts: ['a'], replyAuto: true, live: false }).includes('--reply-auto'));
  assert.ok(!buildDaemonCommand({ accounts: ['a'], replyAuto: false, live: true }).includes('--reply-auto'));
});

test('buildDaemonCommand: мусорные limit/интервалы отбрасываются', () => {
  const argv = buildDaemonCommand({
    accounts: ['a'],
    limit: 0,
    messagesPollMinutes: -5,
    microEditMinutes: 'abc',
    area: '   ',
    text: '   ',
  });
  assert.ok(!argv.includes('--limit'));
  assert.ok(!argv.includes('--messages-interval'));
  assert.ok(!argv.includes('--micro-edit-interval'));
  assert.ok(!argv.includes('--area'));
  assert.ok(!argv.includes('--text'));
});

test('buildDaemonCommand: дробный limit → floor', () => {
  const argv = buildDaemonCommand({ accounts: ['a'], limit: 12.9 });
  assert.equal(argv[argv.indexOf('--limit') + 1], '12');
});

test('buildDaemonCommand: never-throws на мусорном входе', () => {
  assert.doesNotThrow(() => buildDaemonCommand(null));
  assert.doesNotThrow(() => buildDaemonCommand({ accounts: [null, 42, {}] }));
});

test('buildDaemonCommand: --stay-alive всегда присутствует (панель-запускаемый демон)', () => {
  assert.ok(buildDaemonCommand({}).includes('--stay-alive'));
  assert.ok(buildDaemonCommand({ accounts: ['a'], live: true }).includes('--stay-alive'));
  assert.ok(buildDaemonCommand({ accounts: ['a'] }).includes('--stay-alive'));
});

test('buildDaemonCommand: workFrom/workTo → --work-from / --work-to эмитируются', () => {
  const argv = buildDaemonCommand({ accounts: ['a'], workFrom: 8, workTo: 20 });
  assert.equal(argv[argv.indexOf('--work-from') + 1], '8');
  assert.equal(argv[argv.indexOf('--work-to') + 1], '20');
});

test('buildDaemonCommand: 24/7 (workFrom=0, workTo=24) эмитируется', () => {
  const argv = buildDaemonCommand({ accounts: ['a'], workFrom: 0, workTo: 24 });
  assert.equal(argv[argv.indexOf('--work-from') + 1], '0');
  assert.equal(argv[argv.indexOf('--work-to') + 1], '24');
});

test('buildDaemonCommand: workFrom/workTo undefined → флаги не добавляются', () => {
  const argv = buildDaemonCommand({ accounts: ['a'] });
  assert.ok(!argv.includes('--work-from'));
  assert.ok(!argv.includes('--work-to'));
});

test('buildDaemonCommand: workFrom/workTo нечисловые → флаги не добавляются (NaN/Infinity)', () => {
  const argv = buildDaemonCommand({ accounts: ['a'], workFrom: NaN, workTo: Infinity });
  assert.ok(!argv.includes('--work-from'));
  assert.ok(!argv.includes('--work-to'));
});

test('buildDaemonCommand → parseDaemonArgs: stay-alive + work-from/to round-trip', () => {
  const argv = buildDaemonCommand({ accounts: ['a'], workFrom: 0, workTo: 24 });
  const opts = parseDaemonArgs(argv);
  assert.equal(opts.stayAlive, true, '--stay-alive должен парситься');
  assert.equal(opts.workFrom, 0);
  assert.equal(opts.workTo, 24);
});

test('buildDaemonCommand: --stay-alive идёт перед --live (порядок)', () => {
  const argv = buildDaemonCommand({ accounts: ['a'], live: true });
  const stayIdx = argv.indexOf('--stay-alive');
  const liveIdx = argv.indexOf('--live');
  assert.ok(stayIdx !== -1, '--stay-alive должен присутствовать');
  assert.ok(liveIdx !== -1, '--live должен присутствовать');
  assert.ok(stayIdx < liveIdx, '--stay-alive должен идти перед --live');
});

// ============================================================
// daemonStatus — статус демона по снимку задач (M37.1)
// ============================================================

test('daemonStatus: запись daemon в списке → running с pid', () => {
  assert.deepEqual(
    daemonStatus([{ account: '*', task: 'daemon', pid: 4242 }]),
    { running: true, pid: 4242 },
  );
});

test('daemonStatus: нет записи daemon → not running', () => {
  assert.deepEqual(
    daemonStatus([{ account: 'a', task: 'apply', pid: 1 }]),
    { running: false, pid: null },
  );
});

test('daemonStatus: daemon без числового pid → running с pid=null', () => {
  assert.deepEqual(daemonStatus([{ task: 'daemon' }]), { running: true, pid: null });
});

test('daemonStatus: never-throws на мусорном входе', () => {
  assert.deepEqual(daemonStatus(null), { running: false, pid: null });
  assert.deepEqual(daemonStatus(undefined), { running: false, pid: null });
  assert.deepEqual(daemonStatus([null, 'x', {}, { task: 'daemon', pid: 7 }]), { running: true, pid: 7 });
});
