import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampFieldIndex } from '../src/lib/fieldIndex.js';

// --- Валидные индексы: возвращаются как есть ---

test('clampFieldIndex: валидный индекс в [0, count) → как есть', () => {
  assert.equal(clampFieldIndex(0, 3), 0);
  assert.equal(clampFieldIndex(1, 3), 1);
  assert.equal(clampFieldIndex(2, 3), 2);
  assert.equal(clampFieldIndex(0, 1), 0);
});

// --- Вне диапазона: -1 («пропустить»), а не коррекция ---

test('clampFieldIndex: -1 от модели → -1 (не «последнее поле», как делает .nth(-1))', () => {
  assert.equal(clampFieldIndex(-1, 3), -1);
  assert.equal(clampFieldIndex(-5, 3), -1);
});

test('clampFieldIndex: индекс ≥ count → -1', () => {
  assert.equal(clampFieldIndex(999, 3), -1);
  assert.equal(clampFieldIndex(3, 3), -1);
  assert.equal(clampFieldIndex(1, 1), -1);
});

// --- Мусорный индекс: -1, не бросает ---

test('clampFieldIndex: NaN/Infinity/дробный индекс → -1', () => {
  assert.equal(clampFieldIndex(NaN, 3), -1);
  assert.equal(clampFieldIndex(Infinity, 3), -1);
  assert.equal(clampFieldIndex(-Infinity, 3), -1);
  assert.equal(clampFieldIndex(1.5, 3), -1);
});

test('clampFieldIndex: не-число (null/undefined/строка/объект) → -1, не бросает', () => {
  assert.equal(clampFieldIndex(null, 3), -1);
  assert.equal(clampFieldIndex(undefined, 3), -1);
  assert.equal(clampFieldIndex('1', 3), -1);
  assert.equal(clampFieldIndex({}, 3), -1);
  assert.equal(clampFieldIndex([], 3), -1);
  assert.equal(clampFieldIndex(true, 3), -1);
});

// --- Мусорный count: -1, не бросает ---

test('clampFieldIndex: count <= 0 / NaN / не-число → -1', () => {
  assert.equal(clampFieldIndex(0, 0), -1);
  assert.equal(clampFieldIndex(0, -2), -1);
  assert.equal(clampFieldIndex(0, NaN), -1);
  assert.equal(clampFieldIndex(0, Infinity), -1);
  assert.equal(clampFieldIndex(0, null), -1);
  assert.equal(clampFieldIndex(0, undefined), -1);
  assert.equal(clampFieldIndex(0, '3'), -1);
});
