import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  appliedKey,
  isApplied,
  loadAppliedCache,
  markApplied,
  saveAppliedCache,
} from '../src/lib/appliedCache.js';

const URL_A = 'https://hh.ru/vacancy/12345678';

// --- appliedKey ---

test('appliedKey: собирает account|resumeHash|канонический-URL', () => {
  const key = appliedKey('acc1', 'abc123', `${URL_A}?query=x&from=search`);
  assert.equal(key, `acc1|abc123|${URL_A}`);
});

test('appliedKey: детерминирован для эквивалентных URL', () => {
  const k1 = appliedKey('acc1', 'abc123', `${URL_A}?a=1`);
  const k2 = appliedKey('acc1', 'abc123', `${URL_A}?b=2`);
  assert.equal(k1, k2);
});

test('appliedKey: разный аккаунт/резюме → разный ключ (namespace)', () => {
  const base = appliedKey('acc1', 'abc123', URL_A);
  assert.notEqual(appliedKey('acc2', 'abc123', URL_A), base);
  assert.notEqual(appliedKey('acc1', 'def456', URL_A), base);
});

test('appliedKey: мусорный вход → "" и не бросает', () => {
  assert.equal(appliedKey('', 'abc123', URL_A), '');
  assert.equal(appliedKey('   ', 'abc123', URL_A), '');
  assert.equal(appliedKey('acc1', '', URL_A), '');
  assert.equal(appliedKey('acc1', 'abc123', 'not-a-url'), '');
  assert.equal(appliedKey('acc1', 'abc123', 'http://['), ''); // new URL бросает — ключ молча ''
  assert.equal(appliedKey(null, 'abc123', URL_A), '');
  assert.equal(appliedKey('acc1', null, URL_A), '');
  assert.equal(appliedKey('acc1', 'abc123', null), '');
  assert.equal(appliedKey('acc1', 'abc123', 42), '');
});

// --- isApplied / markApplied ---

test('markApplied → isApplied: happy path', () => {
  const cache = {};
  const key = appliedKey('acc1', 'abc123', URL_A);
  assert.equal(isApplied(cache, key), false);
  markApplied(cache, key, '2026-07-03T00:00:00.000Z');
  assert.equal(isApplied(cache, key), true);
  assert.deepEqual(cache[key], { at: '2026-07-03T00:00:00.000Z' });
});

test('markApplied: без at пишет пустую метку времени', () => {
  const cache = {};
  markApplied(cache, 'k');
  assert.deepEqual(cache.k, { at: '' });
});

test('markApplied: не-строковый at нормализуется в ""', () => {
  const cache = {};
  markApplied(cache, 'k', 12345);
  assert.deepEqual(cache.k, { at: '' });
});

test('markApplied: пустой ключ / плохой кэш — no-op, не бросает', () => {
  const cache = {};
  markApplied(cache, '');
  assert.deepEqual(cache, {});
  assert.doesNotThrow(() => markApplied(null, 'k'));
  assert.doesNotThrow(() => markApplied('строка', 'k'));
});

test('isApplied: плохой кэш/ключ/запись → false, не бросает', () => {
  assert.equal(isApplied(null, 'k'), false);
  assert.equal(isApplied({}, ''), false);
  assert.equal(isApplied({ k: 'мусор' }, 'k'), false);
  assert.equal(isApplied({ k: null }, 'k'), false);
  assert.equal(isApplied('не кэш', 'k'), false);
});

// --- load/save (через файл во временной директории) ---

test('saveAppliedCache → loadAppliedCache: круговая запись/чтение', async () => {
  const file = path.join(tmpdir(), `applied-cache-test-${process.pid}.json`);
  try {
    const cache = {};
    const key = appliedKey('acc1', 'abc123', URL_A);
    markApplied(cache, key, '2026-07-03T00:00:00.000Z');
    await saveAppliedCache(file, cache);
    const loaded = await loadAppliedCache(file);
    assert.equal(isApplied(loaded, key), true);
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('loadAppliedCache: нет файла / битый JSON → {}', async () => {
  const missing = await loadAppliedCache(path.join(tmpdir(), 'no-such-applied-cache.json'));
  assert.deepEqual(missing, {});

  const broken = path.join(tmpdir(), `applied-cache-broken-${process.pid}.json`);
  try {
    await writeFile(broken, '{битый json', 'utf8');
    assert.deepEqual(await loadAppliedCache(broken), {});
  } finally {
    await unlink(broken).catch(() => {});
  }
});

test('saveAppliedCache: сливает с диском — записи параллельного аккаунта не теряются', async () => {
  const file = path.join(tmpdir(), `applied-cache-merge-${process.pid}.json`);
  try {
    const other = markApplied({}, appliedKey('acc2', 'zzz', URL_A), '2026-07-02T00:00:00.000Z');
    await saveAppliedCache(file, other);
    const mine = markApplied({}, appliedKey('acc1', 'abc123', URL_A), '2026-07-03T00:00:00.000Z');
    await saveAppliedCache(file, mine);
    const merged = await loadAppliedCache(file);
    assert.equal(isApplied(merged, appliedKey('acc1', 'abc123', URL_A)), true);
    assert.equal(isApplied(merged, appliedKey('acc2', 'zzz', URL_A)), true);
  } finally {
    await unlink(file).catch(() => {});
  }
});
