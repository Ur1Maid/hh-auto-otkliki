import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { unlink, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_DAEMON_SETTINGS,
  normalizeDaemonSettings,
  loadDaemonSettings,
  saveDaemonSettings,
} from '../src/lib/daemonSettings.js';

// --- дефолты ---

test('normalizeDaemonSettings: пустой/мусорный вход → дефолты, не бросает', () => {
  const expected = { ...DEFAULT_DAEMON_SETTINGS };
  assert.deepEqual(normalizeDaemonSettings(undefined), expected);
  assert.deepEqual(normalizeDaemonSettings(null), expected);
  assert.deepEqual(normalizeDaemonSettings({}), expected);
  assert.deepEqual(normalizeDaemonSettings('nope'), expected);
  assert.deepEqual(normalizeDaemonSettings(42), expected);
  assert.deepEqual(normalizeDaemonSettings([1, 2, 3]), expected);
});

test('DEFAULT_DAEMON_SETTINGS: заморожен и без поля live (safety)', () => {
  assert.equal(Object.isFrozen(DEFAULT_DAEMON_SETTINGS), true);
  assert.equal('live' in DEFAULT_DAEMON_SETTINGS, false);
});

// --- accounts ---

test('normalizeDaemonSettings: accounts из массива — trimmed, без пустых', () => {
  const r = normalizeDaemonSettings({ accounts: [' acc1 ', '', 'acc2', null, 3] });
  assert.deepEqual(r.accounts, ['acc1', 'acc2']);
});

test('normalizeDaemonSettings: accounts из строки-через-запятую', () => {
  const r = normalizeDaemonSettings({ accounts: 'acc1, acc2 ,,acc3' });
  assert.deepEqual(r.accounts, ['acc1', 'acc2', 'acc3']);
});

// --- text / area ---

test('normalizeDaemonSettings: text не-строка → "" ; строка сохраняется', () => {
  assert.equal(normalizeDaemonSettings({ text: 42 }).text, '');
  assert.equal(normalizeDaemonSettings({ text: 'DevOps' }).text, 'DevOps');
});

test('normalizeDaemonSettings: area пустая/пробелы → дефолт "1"; число → строка', () => {
  assert.equal(normalizeDaemonSettings({ area: '   ' }).area, '1');
  assert.equal(normalizeDaemonSettings({ area: '' }).area, '1');
  assert.equal(normalizeDaemonSettings({ area: 113 }).area, '113');
  assert.equal(normalizeDaemonSettings({ area: '2' }).area, '2');
});

// --- limit (целое ≥1) ---

test('normalizeDaemonSettings: limit — целое ≥1, дробь → floor, мусор → дефолт', () => {
  assert.equal(normalizeDaemonSettings({ limit: 50 }).limit, 50);
  assert.equal(normalizeDaemonSettings({ limit: '75' }).limit, 75);
  assert.equal(normalizeDaemonSettings({ limit: 12.9 }).limit, 12);
  assert.equal(normalizeDaemonSettings({ limit: 0 }).limit, DEFAULT_DAEMON_SETTINGS.limit);
  assert.equal(normalizeDaemonSettings({ limit: -5 }).limit, DEFAULT_DAEMON_SETTINGS.limit);
  assert.equal(normalizeDaemonSettings({ limit: 'nope' }).limit, DEFAULT_DAEMON_SETTINGS.limit);
  assert.equal(normalizeDaemonSettings({ limit: NaN }).limit, DEFAULT_DAEMON_SETTINGS.limit);
});

// --- интервалы (>0) ---

test('normalizeDaemonSettings: интервалы >0, иначе дефолт', () => {
  assert.equal(normalizeDaemonSettings({ messagesPollMinutes: 5 }).messagesPollMinutes, 5);
  assert.equal(normalizeDaemonSettings({ messagesPollMinutes: 0.5 }).messagesPollMinutes, 0.5);
  assert.equal(normalizeDaemonSettings({ messagesPollMinutes: 0 }).messagesPollMinutes, 15);
  assert.equal(normalizeDaemonSettings({ messagesPollMinutes: -3 }).messagesPollMinutes, 15);
  assert.equal(normalizeDaemonSettings({ microEditMinutes: 45 }).microEditMinutes, 45);
  assert.equal(normalizeDaemonSettings({ microEditMinutes: 'x' }).microEditMinutes, 30);
});

// --- replyAuto (дефолт true; при наличии ключа — строгий boolean) ---

test('normalizeDaemonSettings: replyAuto — дефолт true, при наличии ключа строгий true', () => {
  // Ключ отсутствует → дефолт true (агрессивный режим панели, санкция владельца 2026-07-06).
  assert.equal(normalizeDaemonSettings({}).replyAuto, true);
  assert.equal(normalizeDaemonSettings({ accounts: ['a'] }).replyAuto, true);
  // Ключ присутствует → включает только буквальный true; мусор/строка/число → false (safety).
  assert.equal(normalizeDaemonSettings({ replyAuto: true }).replyAuto, true);
  assert.equal(normalizeDaemonSettings({ replyAuto: 'true' }).replyAuto, false);
  assert.equal(normalizeDaemonSettings({ replyAuto: 1 }).replyAuto, false);
  assert.equal(normalizeDaemonSettings({ replyAuto: false }).replyAuto, false);
});

// --- лишние ключи отбрасываются ---

test('normalizeDaemonSettings: неизвестные ключи (secret) не проходят', () => {
  const r = normalizeDaemonSettings({ accounts: ['a'], secret: 'x', live: true });
  assert.equal('secret' in r, false);
  assert.equal('live' in r, false);
  assert.deepEqual(Object.keys(r).sort(), Object.keys(DEFAULT_DAEMON_SETTINGS).sort());
});

// --- мёрдж (нормализация поверх слитого объекта) ---

test('normalizeDaemonSettings: мёрдж патча поверх текущих', () => {
  const current = normalizeDaemonSettings({ accounts: ['a'], limit: 50, text: 'Go' });
  const merged = normalizeDaemonSettings({ ...current, limit: 10 });
  assert.equal(merged.limit, 10);
  assert.equal(merged.text, 'Go');
  assert.deepEqual(merged.accounts, ['a']);
});

// --- workFrom / workTo ---

test('normalizeDaemonSettings: workFrom/workTo счастливый путь — сохраняются', () => {
  const r = normalizeDaemonSettings({ workFrom: 8, workTo: 20 });
  assert.equal(r.workFrom, 8);
  assert.equal(r.workTo, 20);
});

test('normalizeDaemonSettings: 24/7 (workFrom=0, workTo=24) — сохраняется', () => {
  const r = normalizeDaemonSettings({ workFrom: 0, workTo: 24 });
  assert.equal(r.workFrom, 0);
  assert.equal(r.workTo, 24);
});

test('normalizeDaemonSettings: workFrom вне диапазона (отрицательный) → дефолт 9', () => {
  const r = normalizeDaemonSettings({ workFrom: -1, workTo: 18 });
  assert.equal(r.workFrom, DEFAULT_DAEMON_SETTINGS.workFrom);
});

test('normalizeDaemonSettings: workFrom вне диапазона (>23) → дефолт 9', () => {
  const r = normalizeDaemonSettings({ workFrom: 24, workTo: 18 });
  assert.equal(r.workFrom, DEFAULT_DAEMON_SETTINGS.workFrom);
});

test('normalizeDaemonSettings: workTo вне диапазона (0) → дефолт 18', () => {
  const r = normalizeDaemonSettings({ workFrom: 9, workTo: 0 });
  assert.equal(r.workTo, DEFAULT_DAEMON_SETTINGS.workTo);
});

test('normalizeDaemonSettings: workTo вне диапазона (>24) → дефолт 18', () => {
  const r = normalizeDaemonSettings({ workFrom: 9, workTo: 25 });
  assert.equal(r.workTo, DEFAULT_DAEMON_SETTINGS.workTo);
});

test('normalizeDaemonSettings: нечисловой workFrom → дефолт 9', () => {
  const r = normalizeDaemonSettings({ workFrom: 'нет', workTo: 18 });
  assert.equal(r.workFrom, DEFAULT_DAEMON_SETTINGS.workFrom);
});

test('normalizeDaemonSettings: нечисловой workTo → дефолт 18', () => {
  const r = normalizeDaemonSettings({ workFrom: 9, workTo: null });
  assert.equal(r.workTo, DEFAULT_DAEMON_SETTINGS.workTo);
});

test('normalizeDaemonSettings: workTo <= workFrom → оба сбрасываются в 9/18', () => {
  // workTo === workFrom
  const r1 = normalizeDaemonSettings({ workFrom: 10, workTo: 10 });
  assert.equal(r1.workFrom, DEFAULT_DAEMON_SETTINGS.workFrom, 'workFrom должен сброситься');
  assert.equal(r1.workTo, DEFAULT_DAEMON_SETTINGS.workTo, 'workTo должен сброситься');

  // workTo < workFrom
  const r2 = normalizeDaemonSettings({ workFrom: 18, workTo: 9 });
  assert.equal(r2.workFrom, DEFAULT_DAEMON_SETTINGS.workFrom);
  assert.equal(r2.workTo, DEFAULT_DAEMON_SETTINGS.workTo);
});

test('normalizeDaemonSettings: дробный workFrom → floor (9.9 → 9)', () => {
  const r = normalizeDaemonSettings({ workFrom: 9.9, workTo: 18 });
  assert.equal(r.workFrom, 9);
});

// --- load / save round-trip ---

test('load/save: round-trip через файл, битый JSON → дефолты', async () => {
  const file = path.join(tmpdir(), `daemon-settings-test-${process.pid}.json`);
  try {
    // нет файла → дефолты
    assert.deepEqual(await loadDaemonSettings(file), { ...DEFAULT_DAEMON_SETTINGS });

    await saveDaemonSettings(file, { accounts: ['acc1', 'acc2'], limit: 33, messagesPollMinutes: 7 });
    const loaded = await loadDaemonSettings(file);
    assert.deepEqual(loaded.accounts, ['acc1', 'acc2']);
    assert.equal(loaded.limit, 33);
    assert.equal(loaded.messagesPollMinutes, 7);

    // битый JSON → дефолты, не бросает
    await writeFile(file, '{ not json', 'utf8');
    assert.deepEqual(await loadDaemonSettings(file), { ...DEFAULT_DAEMON_SETTINGS });
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('save: live/secret никогда не попадают на диск (safety, defense-in-depth)', async () => {
  const file = path.join(tmpdir(), `daemon-settings-safety-${process.pid}.json`);
  try {
    await saveDaemonSettings(file, { accounts: ['a'], live: true, secret: 'x' });
    const raw = await readFile(file, 'utf8');
    const onDisk = JSON.parse(raw);
    assert.equal('live' in onDisk, false, 'live не должен персиститься в файле настроек');
    assert.equal('secret' in onDisk, false, 'лишние ключи не должны персиститься');
    assert.deepEqual(Object.keys(onDisk).sort(), Object.keys(DEFAULT_DAEMON_SETTINGS).sort());
  } finally {
    await unlink(file).catch(() => {});
  }
});
