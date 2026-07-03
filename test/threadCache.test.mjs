import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import {
  threadKey,
  isThreadSeen,
  markThreadSeen,
  shouldSkipCachedThread,
  loadThreadCache,
  saveThreadCache,
} from '../src/lib/threadCache.js';

// --- threadKey ---

test('threadKey: собирает account|chatId', () => {
  assert.equal(threadKey('acc1', 'chat-42'), 'acc1|chat-42');
});

test('threadKey: chatId приводится к строке', () => {
  assert.equal(threadKey('acc1', 42), 'acc1|42');
});

test('threadKey: разный аккаунт/тред → разный ключ (namespace)', () => {
  const base = threadKey('acc1', 'c1');
  assert.notEqual(threadKey('acc2', 'c1'), base);
  assert.notEqual(threadKey('acc1', 'c2'), base);
});

test('threadKey: мусорный вход → "" и не бросает', () => {
  assert.equal(threadKey('', 'c1'), '');
  assert.equal(threadKey('   ', 'c1'), '');
  assert.equal(threadKey('acc1', null), '');
  assert.equal(threadKey('acc1', undefined), '');
  assert.equal(threadKey('acc1', '  '), '');
  assert.equal(threadKey(null, 'c1'), '');
});

// --- isThreadSeen / markThreadSeen ---

test('markThreadSeen + isThreadSeen: round-trip', () => {
  const cache = {};
  const key = threadKey('acc1', 'c1');
  assert.equal(isThreadSeen(cache, key), false);
  markThreadSeen(cache, key, '2026-07-03T10:00:00.000Z');
  assert.equal(isThreadSeen(cache, key), true);
  assert.equal(cache[key].at, '2026-07-03T10:00:00.000Z');
});

test('isThreadSeen: плохой кэш/ключ → false, не бросает', () => {
  assert.equal(isThreadSeen(null, 'acc1|c1'), false);
  assert.equal(isThreadSeen({}, ''), false);
  assert.equal(isThreadSeen('nope', 'acc1|c1'), false);
  assert.equal(isThreadSeen({ 'acc1|c1': 'not-object' }, 'acc1|c1'), false);
});

test('markThreadSeen: пустой ключ / не-объектный кэш → no-op, не бросает', () => {
  assert.doesNotThrow(() => markThreadSeen({}, '', 'x'));
  assert.doesNotThrow(() => markThreadSeen(null, 'acc1|c1', 'x'));
  const cache = {};
  markThreadSeen(cache, '', 'x');
  assert.deepEqual(cache, {});
});

// --- shouldSkipCachedThread (ГЕЙТ БЕЗОПАСНОСТИ) ---

test('shouldSkipCachedThread: seen + прочитан → true (пропускаем)', () => {
  const cache = markThreadSeen({}, 'acc1|c1', 't');
  assert.equal(shouldSkipCachedThread(cache, 'acc1|c1', { unread: false, unreadCount: 0 }), true);
});

test('shouldSkipCachedThread: seen, но unread=true → false (открываем — новое письмо)', () => {
  const cache = markThreadSeen({}, 'acc1|c1', 't');
  assert.equal(shouldSkipCachedThread(cache, 'acc1|c1', { unread: true, unreadCount: 0 }), false);
});

test('shouldSkipCachedThread: seen, но unreadCount>0 → false (открываем)', () => {
  const cache = markThreadSeen({}, 'acc1|c1', 't');
  assert.equal(shouldSkipCachedThread(cache, 'acc1|c1', { unread: false, unreadCount: 3 }), false);
});

test('shouldSkipCachedThread: НЕ seen → false (даже если прочитан)', () => {
  assert.equal(shouldSkipCachedThread({}, 'acc1|c1', { unread: false, unreadCount: 0 }), false);
});

test('shouldSkipCachedThread: мусорный thread → seen+нет признаков непрочитанного → true', () => {
  const cache = markThreadSeen({}, 'acc1|c1', 't');
  // отсутствие полей трактуем как «нет новой активности» (unread !== true) — тред уже в кэше
  assert.equal(shouldSkipCachedThread(cache, 'acc1|c1', {}), true);
  assert.equal(shouldSkipCachedThread(cache, 'acc1|c1', null), true);
});

test('shouldSkipCachedThread: не бросает на любом входе', () => {
  assert.doesNotThrow(() => shouldSkipCachedThread(null, '', undefined));
  assert.equal(shouldSkipCachedThread(null, '', undefined), false);
});

// --- load/save round-trip (реюз loadCache/saveCache) ---

test('saveThreadCache + loadThreadCache: round-trip через файл', async () => {
  const file = path.join(tmpdir(), `threadcache-test-${process.pid}.json`);
  try {
    const cache = markThreadSeen({}, threadKey('acc1', 'c1'), '2026-07-03T10:00:00.000Z');
    await saveThreadCache(file, cache);
    const loaded = await loadThreadCache(file);
    assert.equal(isThreadSeen(loaded, threadKey('acc1', 'c1')), true);
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('loadThreadCache: нет файла → {} , не бросает', async () => {
  const missing = path.join(tmpdir(), `threadcache-missing-${process.pid}.json`);
  const loaded = await loadThreadCache(missing);
  assert.deepEqual(loaded, {});
});
