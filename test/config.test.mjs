import { test } from 'node:test';
import assert from 'node:assert/strict';

import { resolveStateRoot } from '../src/config.js';

// resolveStateRoot: HH_STATE_DIR (упаковка) переопределяет корень; иначе — fallback (rootDir).
// Never-throw на мусоре — конвенция хелперов репо (scoreCache.js:32).

test('resolveStateRoot: непустой env-путь побеждает', () => {
  assert.equal(resolveStateRoot('/data/userData', '/root'), '/data/userData');
});

test('resolveStateRoot: env обрезается по краям', () => {
  assert.equal(resolveStateRoot('  C:\\Users\\me\\AppData  ', '/root'), 'C:\\Users\\me\\AppData');
});

test('resolveStateRoot: пустой/пробельный env → fallback', () => {
  assert.equal(resolveStateRoot('', '/root'), '/root');
  assert.equal(resolveStateRoot('   ', '/root'), '/root');
});

test('resolveStateRoot: не-строка (undefined/null/число) → fallback, не бросает', () => {
  assert.equal(resolveStateRoot(undefined, '/root'), '/root');
  assert.equal(resolveStateRoot(null, '/root'), '/root');
  assert.equal(resolveStateRoot(42, '/root'), '/root');
});
