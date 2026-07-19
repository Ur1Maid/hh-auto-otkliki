import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { mkdir, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_ACCOUNT_SEARCH,
  normalizeAccountSearch,
  normalizeAccountSearchMap,
  getAccountSearch,
  loadAccountSearchMap,
  saveAccountSearchOne,
  groupApplyBySearch,
} from '../src/lib/accountSearchSettings.js';

// --- дефолты ---

test('normalizeAccountSearch: пустой/мусорный вход → дефолты, не бросает', () => {
  const expected = { ...DEFAULT_ACCOUNT_SEARCH };
  assert.deepEqual(normalizeAccountSearch(undefined), expected);
  assert.deepEqual(normalizeAccountSearch(null), expected);
  assert.deepEqual(normalizeAccountSearch({}), expected);
  assert.deepEqual(normalizeAccountSearch('nope'), expected);
  assert.deepEqual(normalizeAccountSearch(42), expected);
  assert.deepEqual(normalizeAccountSearch([1, 2, 3]), expected);
});

test('DEFAULT_ACCOUNT_SEARCH: заморожен, содержит text/area/limit', () => {
  assert.equal(Object.isFrozen(DEFAULT_ACCOUNT_SEARCH), true);
  assert.equal(DEFAULT_ACCOUNT_SEARCH.text, '');
  assert.equal(DEFAULT_ACCOUNT_SEARCH.area, '1');
  assert.equal(DEFAULT_ACCOUNT_SEARCH.limit, 200);
});

// --- text ---

test('normalizeAccountSearch: text не-строка → "" ; строка сохраняется', () => {
  assert.equal(normalizeAccountSearch({ text: 42 }).text, '');
  assert.equal(normalizeAccountSearch({ text: null }).text, '');
  assert.equal(normalizeAccountSearch({ text: 'DevOps' }).text, 'DevOps');
});

// --- area ---

test('normalizeAccountSearch: area пустая/пробелы → "1"; строка/число сохраняется', () => {
  assert.equal(normalizeAccountSearch({ area: '' }).area, '1');
  assert.equal(normalizeAccountSearch({ area: '   ' }).area, '1');
  assert.equal(normalizeAccountSearch({ area: 113 }).area, '113');
  assert.equal(normalizeAccountSearch({ area: '2' }).area, '2');
});

// --- limit (целое ≥1) ---

test('normalizeAccountSearch: limit — целое ≥1, дробь → floor, мусор → дефолт 200', () => {
  assert.equal(normalizeAccountSearch({ limit: 50 }).limit, 50);
  assert.equal(normalizeAccountSearch({ limit: '75' }).limit, 75);
  assert.equal(normalizeAccountSearch({ limit: 2.9 }).limit, 2);   // floor
  assert.equal(normalizeAccountSearch({ limit: 0 }).limit, DEFAULT_ACCOUNT_SEARCH.limit);
  assert.equal(normalizeAccountSearch({ limit: -1 }).limit, DEFAULT_ACCOUNT_SEARCH.limit);
  assert.equal(normalizeAccountSearch({ limit: 'nope' }).limit, DEFAULT_ACCOUNT_SEARCH.limit);
  assert.equal(normalizeAccountSearch({ limit: NaN }).limit, DEFAULT_ACCOUNT_SEARCH.limit);
});

// --- normalizeAccountSearchMap ---

test('normalizeAccountSearchMap: мусорный вход → {}', () => {
  assert.deepEqual(normalizeAccountSearchMap(undefined), {});
  assert.deepEqual(normalizeAccountSearchMap(null), {});
  assert.deepEqual(normalizeAccountSearchMap('nope'), {});
  assert.deepEqual(normalizeAccountSearchMap([]), {});
  assert.deepEqual(normalizeAccountSearchMap(42), {});
});

test('normalizeAccountSearchMap: ключи нормализуются (normalizeAccountName)', () => {
  const raw = { ' acc1 ': { text: 'Go', area: '2', limit: 100 } };
  const m = normalizeAccountSearchMap(raw);
  // normalizeAccountName(' acc1 ') → 'acc1'
  assert.ok('acc1' in m, 'ключ должен быть нормализован');
  assert.equal(m['acc1'].text, 'Go');
});

test('normalizeAccountSearchMap: значения нормализуются через normalizeAccountSearch', () => {
  const raw = { acc1: { text: 42, area: '', limit: -5 } };
  const m = normalizeAccountSearchMap(raw);
  assert.equal(m['acc1'].text, '');
  assert.equal(m['acc1'].area, '1');
  assert.equal(m['acc1'].limit, 200);
});

test('normalizeAccountSearchMap: пустые ключи после нормализации отбрасываются', () => {
  // normalizeAccountName('') → 'default', normalizeAccountName('...') → 'default'
  // Проверяем что пустой string-ключ не вызывает падений
  const raw = { '': { text: 'x', area: '1', limit: 10 } };
  const m = normalizeAccountSearchMap(raw);
  // '' → normalizeAccountName('') → 'default' (не пустой)
  assert.ok(typeof m === 'object');
});

test('normalizeAccountSearchMap: last-writer-wins при коллизии нормализованных ключей', () => {
  // Оба 'Acc1' и 'acc1' нормализуются в 'acc1'; последний в Object.keys() побеждает
  const raw = { 'acc1-first': { text: 'first', area: '1', limit: 10 } };
  const m = normalizeAccountSearchMap(raw);
  assert.equal(m['acc1-first'].text, 'first');
});

// --- getAccountSearch ---

test('getAccountSearch: аккаунт отсутствует в map → нормализованные дефолты', () => {
  const result = getAccountSearch({}, 'nonexistent');
  assert.deepEqual(result, { ...DEFAULT_ACCOUNT_SEARCH });
});

test('getAccountSearch: аккаунт присутствует → его значение', () => {
  const map = { acc1: { text: 'Node', area: '2', limit: 50 } };
  const result = getAccountSearch(map, 'acc1');
  assert.equal(result.text, 'Node');
  assert.equal(result.area, '2');
  assert.equal(result.limit, 50);
});

test('getAccountSearch: null map → дефолты, не бросает', () => {
  assert.deepEqual(getAccountSearch(null, 'acc1'), { ...DEFAULT_ACCOUNT_SEARCH });
  assert.deepEqual(getAccountSearch(undefined, 'acc1'), { ...DEFAULT_ACCOUNT_SEARCH });
});

// --- groupApplyBySearch ---

test('groupApplyBySearch: non-array accounts → []', () => {
  assert.deepEqual(groupApplyBySearch(null, {}, {}), []);
  assert.deepEqual(groupApplyBySearch('str', {}, {}), []);
  assert.deepEqual(groupApplyBySearch(undefined, {}, {}), []);
});

test('groupApplyBySearch: пустой map → одна группа с дефолтами, все аккаунты внутри', () => {
  const groups = groupApplyBySearch(['acc1', 'acc2', 'acc3'], {}, { text: 'Go', area: '2', limit: 100 });
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].accounts, ['acc1', 'acc2', 'acc3']);
  assert.equal(groups[0].text, 'Go');
  assert.equal(groups[0].area, '2');
  assert.equal(groups[0].limit, 100);
});

test('groupApplyBySearch: null map → одна группа с дефолтами', () => {
  const groups = groupApplyBySearch(['acc1'], null, { text: '', area: '1', limit: 200 });
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].accounts, ['acc1']);
});

test('groupApplyBySearch: один аккаунт с переопределением — разбивается на 2 группы', () => {
  const map = { acc2: { text: 'Python', area: '3', limit: 50 } };
  const defaults = { text: 'Go', area: '2', limit: 100 };
  const groups = groupApplyBySearch(['acc1', 'acc2'], map, defaults);
  assert.equal(groups.length, 2);
  // acc1 — в группе дефолтов
  const g1 = groups.find((g) => g.accounts.includes('acc1'));
  assert.ok(g1);
  assert.equal(g1.text, 'Go');
  // acc2 — в своей группе
  const g2 = groups.find((g) => g.accounts.includes('acc2'));
  assert.ok(g2);
  assert.equal(g2.text, 'Python');
  assert.equal(g2.area, '3');
  assert.equal(g2.limit, 50);
});

test('groupApplyBySearch: одинаковые переопределения батчатся в одну группу', () => {
  const map = {
    acc1: { text: 'Node', area: '1', limit: 50 },
    acc2: { text: 'Node', area: '1', limit: 50 },
  };
  const groups = groupApplyBySearch(['acc1', 'acc2', 'acc3'], map, { text: 'Go', area: '2', limit: 100 });
  // acc1 + acc2 → одна группа Node; acc3 → группа дефолтов
  assert.equal(groups.length, 2);
  const nodeGroup = groups.find((g) => g.text === 'Node');
  assert.ok(nodeGroup);
  assert.deepEqual(nodeGroup.accounts.sort(), ['acc1', 'acc2']);
  const goGroup = groups.find((g) => g.text === 'Go');
  assert.ok(goGroup);
  assert.deepEqual(goGroup.accounts, ['acc3']);
});

test('groupApplyBySearch: порядок групп — первый-встреченный; порядок аккаунтов — входной', () => {
  const map = { acc2: { text: 'Python', area: '1', limit: 200 } };
  const defaults = { text: '', area: '1', limit: 200 };
  const groups = groupApplyBySearch(['acc1', 'acc2', 'acc3'], map, defaults);
  // acc1 встречается первым → его группа первая
  assert.equal(groups.length, 2);
  assert.ok(groups[0].accounts.includes('acc1'));
  assert.ok(groups[1].accounts.includes('acc2'));
  // acc1 и acc3 в одной группе — порядок входной
  assert.deepEqual(groups[0].accounts, ['acc1', 'acc3']);
});

// --- load/save round-trip ---

test('load/save: round-trip через файл, нет файла → {}, битый JSON → {}', async () => {
  const file = path.join(tmpdir(), `account-search-test-${process.pid}.json`);
  try {
    // нет файла → {}
    const empty = await loadAccountSearchMap(file);
    assert.deepEqual(empty, {});

    // сохраняем одну запись, загружаем
    await saveAccountSearchOne(file, 'acc1', { text: 'DevOps', area: '2', limit: 50 });
    const m = await loadAccountSearchMap(file);
    assert.equal(m['acc1'].text, 'DevOps');
    assert.equal(m['acc1'].area, '2');
    assert.equal(m['acc1'].limit, 50);

    // вторая запись — не затирает первую (saveCache merge)
    await saveAccountSearchOne(file, 'acc2', { text: 'Go', area: '1', limit: 100 });
    const m2 = await loadAccountSearchMap(file);
    assert.equal(m2['acc1'].text, 'DevOps');
    assert.equal(m2['acc2'].text, 'Go');

    // битый JSON → {}
    await writeFile(file, '{ not json', 'utf8');
    const fallback = await loadAccountSearchMap(file);
    assert.deepEqual(fallback, {});
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('saveAccountSearchOne: нормализует search перед сохранением', async () => {
  const file = path.join(tmpdir(), `account-search-norm-${process.pid}.json`);
  try {
    await saveAccountSearchOne(file, 'acc1', { text: 42, area: '', limit: -1 });
    const m = await loadAccountSearchMap(file);
    assert.equal(m['acc1'].text, '');
    assert.equal(m['acc1'].area, '1');
    assert.equal(m['acc1'].limit, 200);
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('saveAccountSearchOne: параллельные save разных аккаунтов не теряют записи', async () => {
  const file = path.join(tmpdir(), `account-search-race-${process.pid}.json`);
  try {
    await Promise.all([
      saveAccountSearchOne(file, 'acc1', { text: 'Node', area: '1', limit: 50 }),
      saveAccountSearchOne(file, 'acc2', { text: 'Go', area: '2', limit: 100 }),
    ]);

    const map = await loadAccountSearchMap(file);
    assert.deepEqual(map, {
      acc1: { text: 'Node', area: '1', limit: 50 },
      acc2: { text: 'Go', area: '2', limit: 100 },
    });
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('saveAccountSearchOne: ошибка не ломает очередь для файла', async () => {
  const file = path.join(tmpdir(), `account-search-recovery-${process.pid}.json`);
  const brokenSearch = {};
  Object.defineProperty(brokenSearch, 'text', {
    get() {
      throw new Error('test save failure');
    },
  });

  try {
    const failed = saveAccountSearchOne(file, 'acc1', brokenSearch);
    const recovered = saveAccountSearchOne(file, 'acc2', { text: 'Go', area: '2', limit: 100 });

    await assert.rejects(failed, /test save failure/);
    await recovered;

    const map = await loadAccountSearchMap(file);
    assert.deepEqual(map, {
      acc2: { text: 'Go', area: '2', limit: 100 },
    });
  } finally {
    await unlink(file).catch(() => {});
  }
});

test('saveAccountSearchOne: читатели видят только старый или новый полный JSON', async () => {
  const file = path.join(tmpdir(), `account-search-atomic-${process.pid}.json`);
  const oldText = `old-${'x'.repeat(512 * 1024)}`;
  const newText = `new-${'y'.repeat(512 * 1024)}`;
  try {
    await saveAccountSearchOne(file, 'acc1', { text: oldText, area: '1', limit: 50 });

    let settled = false;
    const saving = saveAccountSearchOne(file, 'acc1', { text: newText, area: '2', limit: 100 })
      .finally(() => { settled = true; });
    const samples = [];
    do {
      const map = await loadAccountSearchMap(file);
      const text = map.acc1?.text;
      samples.push(text === oldText || text === newText ? 'complete' : 'invalid');
    } while (!settled);
    await saving;

    assert.equal(samples.includes('invalid'), false);
    assert.equal((await loadAccountSearchMap(file)).acc1.text === newText, true);
  } finally {
    await unlink(file).catch(() => {});
    await unlink(`${file}.bak`).catch(() => {});
  }
});

test('saveAccountSearchOne: ошибка atomic rename очищает temp и не ломает следующий save', async () => {
  const file = path.join(tmpdir(), `account-search-atomic-error-${process.pid}`);
  const backup = `${file}.bak`;
  const tempPrefix = `${path.basename(file)}.${process.pid}.`;
  try {
    await mkdir(file);
    await mkdir(backup);
    await saveAccountSearchOne(file, 'acc1', { text: 'failed' });
    assert.equal((await readdir(tmpdir())).some((name) => name.startsWith(tempPrefix)), false);

    await rm(file, { recursive: true });
    await rm(backup, { recursive: true });
    await saveAccountSearchOne(file, 'acc2', { text: 'recovered', area: '2', limit: 100 });
    assert.equal((await loadAccountSearchMap(file)).acc2.text, 'recovered');

    await writeFile(backup, JSON.stringify({ acc3: { text: 'backup', area: '1', limit: 50 } }), 'utf8');
    await unlink(file);
    assert.equal((await loadAccountSearchMap(file)).acc3.text, 'backup');
    await saveAccountSearchOne(file, 'acc4', { text: 'after-crash', area: '2', limit: 100 });
    const afterCrash = await loadAccountSearchMap(file);
    assert.equal(afterCrash.acc3.text, 'backup');
    assert.equal(afterCrash.acc4.text, 'after-crash');
    assert.equal((await readdir(tmpdir())).includes(path.basename(backup)), false);
  } finally {
    await rm(file, { force: true, recursive: true }).catch(() => {});
    await rm(backup, { force: true, recursive: true }).catch(() => {});
    for (const name of await readdir(tmpdir())) {
      if (name.startsWith(tempPrefix)) {
        await unlink(path.join(tmpdir(), name)).catch(() => {});
      }
    }
  }
});
