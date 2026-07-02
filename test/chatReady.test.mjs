import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  isThreadContentReady,
  CHAT_LAYOUT_READY_TIMEOUT_MS,
  THREAD_OPEN_READY_TIMEOUT_MS,
  THREAD_OPEN_POLL_MS,
} from '../src/lib/chatReady.js';

test('isThreadContentReady: непустой массив → true', () => {
  assert.equal(isThreadContentReady([{ msgId: '1', author: 'employer', text: 'hi' }]), true);
  assert.equal(isThreadContentReady([1]), true);
});

test('isThreadContentReady: пустой массив → false', () => {
  assert.equal(isThreadContentReady([]), false);
});

test('isThreadContentReady: не-массивы → false и не бросает', () => {
  for (const bad of [null, undefined, 42, 'x', {}, true, () => {}]) {
    assert.doesNotThrow(() => isThreadContentReady(bad));
    assert.equal(isThreadContentReady(bad), false);
  }
});

test('константы кэпов — положительные числа', () => {
  for (const c of [CHAT_LAYOUT_READY_TIMEOUT_MS, THREAD_OPEN_READY_TIMEOUT_MS, THREAD_OPEN_POLL_MS]) {
    assert.equal(typeof c, 'number');
    assert.ok(Number.isFinite(c));
    assert.ok(c > 0);
  }
});
