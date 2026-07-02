import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextScrollDecision,
  GROW_SETTLE_MS,
  STAGNANT_SETTLE_MS,
  DEFAULT_MAX_ROUNDS,
} from '../src/lib/threadScrollPlan.js';

test('nextScrollDecision: список растёт → не стоп, короткое ожидание', () => {
  const d = nextScrollDecision({ grew: true, scrolled: true, stagnant: 0, round: 0, maxRounds: 80 });
  assert.equal(d.stop, false);
  assert.equal(d.settleMs, GROW_SETTLE_MS);
});

test('nextScrollDecision: стагнация без скролла → стоп (источник исчерпан)', () => {
  const d = nextScrollDecision({ grew: false, scrolled: false, stagnant: 0, round: 0, maxRounds: 80 });
  assert.equal(d.stop, true);
});

test('nextScrollDecision: стагнация со скроллом, stagnant>=2 → стоп', () => {
  const d = nextScrollDecision({ grew: false, scrolled: true, stagnant: 2, round: 5, maxRounds: 80 });
  assert.equal(d.stop, true);
});

test('nextScrollDecision: стагнация со скроллом, stagnant<2 → не стоп, ожидание стагнации', () => {
  const d = nextScrollDecision({ grew: false, scrolled: true, stagnant: 1, round: 5, maxRounds: 80 });
  assert.equal(d.stop, false);
  assert.equal(d.settleMs, STAGNANT_SETTLE_MS);
});

test('nextScrollDecision: достигнут лимит раундов → стоп', () => {
  const d = nextScrollDecision({ grew: true, scrolled: true, stagnant: 0, round: 79, maxRounds: 80 });
  assert.equal(d.stop, true);
});

test('nextScrollDecision: мусорные входы не бросают, возвращают валидный объект', () => {
  for (const bad of [null, undefined, {}, 42, 'nonsense', [], { grew: 'x', stagnant: NaN, round: null, maxRounds: undefined }]) {
    const d = nextScrollDecision(bad);
    assert.equal(typeof d.settleMs, 'number');
    assert.ok(Number.isFinite(d.settleMs));
    assert.equal(typeof d.stop, 'boolean');
  }
});

test('nextScrollDecision: дефолт maxRounds применяется, когда не задан', () => {
  // round = DEFAULT_MAX_ROUNDS - 1 → лимит достигнут даже без явного maxRounds.
  const d = nextScrollDecision({ grew: true, round: DEFAULT_MAX_ROUNDS - 1 });
  assert.equal(d.stop, true);
});
