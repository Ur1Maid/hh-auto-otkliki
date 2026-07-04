import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  markLimitHit,
  isLimitActive,
  limitResetAt,
  partitionByLimit,
  loadLimitState,
  saveLimitState,
} from '../src/lib/limitState.js';

const HIT = '2026-07-04T09:00:00.000Z';
const RESET = '2026-07-05T09:00:00.000Z'; // +24ч

// --- markLimitHit ---

test('markLimitHit: пишет hitAt + resetAt (=hitAt+24ч)', () => {
  const state = {};
  markLimitHit(state, 'acc1', HIT);
  assert.deepEqual(state.acc1, { hitAt: HIT, resetAt: RESET });
});

test('markLimitHit: принимает миллисекунды и Date', () => {
  const ms = Date.parse(HIT);
  assert.deepEqual(markLimitHit({}, 'a', ms).a, { hitAt: HIT, resetAt: RESET });
  assert.deepEqual(markLimitHit({}, 'a', new Date(ms)).a, { hitAt: HIT, resetAt: RESET });
});

test('markLimitHit: тримит алиас аккаунта (ключ без пробелов)', () => {
  const state = markLimitHit({}, '  acc1  ', HIT);
  assert.ok(state.acc1);
  assert.ok(!state['  acc1  ']);
});

test('markLimitHit: мусорный вход — no-op, не бросает', () => {
  assert.deepEqual(markLimitHit({}, '', HIT), {});
  assert.deepEqual(markLimitHit({}, '   ', HIT), {});
  assert.deepEqual(markLimitHit({}, 'acc1', 'не-дата'), {});
  assert.deepEqual(markLimitHit({}, 'acc1', null), {});
  assert.deepEqual(markLimitHit({}, null, HIT), {});
  assert.doesNotThrow(() => markLimitHit(null, 'acc1', HIT));
  assert.doesNotThrow(() => markLimitHit('строка', 'acc1', HIT));
});

// --- limitResetAt ---

test('limitResetAt: возвращает resetAt или null', () => {
  const state = markLimitHit({}, 'acc1', HIT);
  assert.equal(limitResetAt(state, 'acc1'), RESET);
  assert.equal(limitResetAt(state, 'acc2'), null);
  assert.equal(limitResetAt({}, 'acc1'), null);
  assert.equal(limitResetAt(null, 'acc1'), null);
  assert.equal(limitResetAt({ acc1: 'мусор' }, 'acc1'), null);
  assert.equal(limitResetAt({ acc1: {} }, 'acc1'), null);
  assert.equal(limitResetAt(state, ''), null);
});

// --- isLimitActive ---

test('isLimitActive: активен до resetAt, неактивен после/на границе', () => {
  const state = markLimitHit({}, 'acc1', HIT);
  assert.equal(isLimitActive(state, 'acc1', '2026-07-04T10:00:00.000Z'), true); // спустя час
  assert.equal(isLimitActive(state, 'acc1', '2026-07-05T08:59:59.000Z'), true); // за секунду до
  assert.equal(isLimitActive(state, 'acc1', RESET), false); // ровно на сбросе
  assert.equal(isLimitActive(state, 'acc1', '2026-07-06T00:00:00.000Z'), false); // после
});

test('isLimitActive: нет отметки / мусор → false, не бросает', () => {
  const state = markLimitHit({}, 'acc1', HIT);
  assert.equal(isLimitActive(state, 'acc2', '2026-07-04T10:00:00.000Z'), false);
  assert.equal(isLimitActive({}, 'acc1', '2026-07-04T10:00:00.000Z'), false);
  assert.equal(isLimitActive(null, 'acc1', '2026-07-04T10:00:00.000Z'), false);
  assert.equal(isLimitActive(state, 'acc1', 'не-дата'), false);
  assert.equal(isLimitActive(state, 'acc1', null), false);
  assert.doesNotThrow(() => isLimitActive(state, 'acc1', {}));
});

// --- partitionByLimit ---

test('partitionByLimit: делит на runnable/skipped, порядок сохраняется', () => {
  const state = markLimitHit({}, 'acc2', HIT);
  const now = '2026-07-04T10:00:00.000Z'; // acc2 под лимитом
  const { runnable, skipped } = partitionByLimit(state, ['acc1', 'acc2', 'acc3'], now);
  assert.deepEqual(runnable, ['acc1', 'acc3']);
  assert.deepEqual(skipped, [{ account: 'acc2', resetAt: RESET }]);
});

test('partitionByLimit: все под лимитом → runnable пуст', () => {
  let state = markLimitHit({}, 'a', HIT);
  state = markLimitHit(state, 'b', HIT);
  const { runnable, skipped } = partitionByLimit(state, ['a', 'b'], '2026-07-04T10:00:00.000Z');
  assert.deepEqual(runnable, []);
  assert.equal(skipped.length, 2);
});

test('partitionByLimit: истёкший лимит → аккаунт снова runnable', () => {
  const state = markLimitHit({}, 'a', HIT);
  const { runnable, skipped } = partitionByLimit(state, ['a'], '2026-07-06T00:00:00.000Z'); // после сброса
  assert.deepEqual(runnable, ['a']);
  assert.deepEqual(skipped, []);
});

test('partitionByLimit: мусорный вход — не бросает, пустые списки', () => {
  assert.deepEqual(partitionByLimit(null, ['a'], HIT), { runnable: ['a'], skipped: [] });
  assert.deepEqual(partitionByLimit({}, null, HIT), { runnable: [], skipped: [] });
  assert.deepEqual(partitionByLimit({}, 'не-массив', HIT), { runnable: [], skipped: [] });
  assert.doesNotThrow(() => partitionByLimit({}, ['a'], {}));
});

// --- load/save ---

test('saveLimitState → loadLimitState: круговая запись/чтение', async () => {
  const file = path.join(tmpdir(), `limit-state-test-${process.pid}.json`);
  try {
    const state = markLimitHit({}, 'acc1', HIT);
    await saveLimitState(file, state);
    const loaded = await loadLimitState(file);
    assert.equal(limitResetAt(loaded, 'acc1'), RESET);
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('loadLimitState: нет файла / битый JSON → {}', async () => {
  const missing = await loadLimitState(path.join(tmpdir(), 'no-such-limit-state.json'));
  assert.deepEqual(missing, {});

  const broken = path.join(tmpdir(), `limit-state-broken-${process.pid}.json`);
  try {
    await writeFile(broken, '{битый json', 'utf8');
    assert.deepEqual(await loadLimitState(broken), {});
  } finally {
    await unlink(broken).catch(() => {});
  }
});

test('saveLimitState: сливает с диском — запись параллельного аккаунта не теряется', async () => {
  const file = path.join(tmpdir(), `limit-state-merge-${process.pid}.json`);
  try {
    await saveLimitState(file, markLimitHit({}, 'acc2', HIT));
    await saveLimitState(file, markLimitHit({}, 'acc1', HIT));
    const merged = await loadLimitState(file);
    assert.equal(limitResetAt(merged, 'acc1'), RESET);
    assert.equal(limitResetAt(merged, 'acc2'), RESET);
  } finally {
    await unlink(file).catch(() => {});
  }
});
