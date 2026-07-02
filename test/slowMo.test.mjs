import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSlowMo, DEFAULT_SLOWMO_MS, APPLY_SLOWMO_MS } from '../src/lib/slowMo.js';

test('resolveSlowMo: apply → пониженный slowMo', () => {
  assert.equal(resolveSlowMo({ mode: 'apply' }), APPLY_SLOWMO_MS);
});

test('resolveSlowMo: daemon → пониженный slowMo', () => {
  assert.equal(resolveSlowMo({ mode: 'daemon' }), APPLY_SLOWMO_MS);
});

test('resolveSlowMo: login → дефолт 80 (видимость входа)', () => {
  assert.equal(resolveSlowMo({ mode: 'login' }), DEFAULT_SLOWMO_MS);
});

test('resolveSlowMo: messages → дефолт 80', () => {
  assert.equal(resolveSlowMo({ mode: 'messages' }), DEFAULT_SLOWMO_MS);
});

test('resolveSlowMo: неизвестный режим → дефолт 80', () => {
  assert.equal(resolveSlowMo({ mode: 'wat' }), DEFAULT_SLOWMO_MS);
});

test('resolveSlowMo: без аргументов → дефолт 80', () => {
  assert.equal(resolveSlowMo(), DEFAULT_SLOWMO_MS);
});

test('resolveSlowMo: HH_SLOWMO переопределяет режим (целое)', () => {
  assert.equal(resolveSlowMo({ mode: 'apply', env: { HH_SLOWMO: '5' } }), 5);
  assert.equal(resolveSlowMo({ mode: 'login', env: { HH_SLOWMO: '0' } }), 0);
});

test('resolveSlowMo: HH_SLOWMO кламп до 1000', () => {
  assert.equal(resolveSlowMo({ mode: 'apply', env: { HH_SLOWMO: '99999' } }), 1000);
});

test('resolveSlowMo: HH_SLOWMO дробное → floor', () => {
  assert.equal(resolveSlowMo({ mode: 'apply', env: { HH_SLOWMO: '12.9' } }), 12);
});

test('resolveSlowMo: мусорный/отрицательный HH_SLOWMO игнорируется → режим', () => {
  assert.equal(resolveSlowMo({ mode: 'apply', env: { HH_SLOWMO: 'abc' } }), APPLY_SLOWMO_MS);
  assert.equal(resolveSlowMo({ mode: 'apply', env: { HH_SLOWMO: '-5' } }), APPLY_SLOWMO_MS);
  assert.equal(resolveSlowMo({ mode: 'login', env: { HH_SLOWMO: '   ' } }), DEFAULT_SLOWMO_MS);
});
