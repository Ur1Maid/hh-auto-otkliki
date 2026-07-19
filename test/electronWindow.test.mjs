import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { focusExistingWindow } from '../src/lib/electronWindow.js';

test('focusExistingWindow: восстанавливает, показывает и фокусирует существующее окно', () => {
  const calls = [];
  const win = {
    isDestroyed: () => false,
    isMinimized: () => true,
    restore: () => calls.push('restore'),
    show: () => calls.push('show'),
    focus: () => calls.push('focus'),
  };

  assert.equal(focusExistingWindow(win), true);
  assert.deepEqual(calls, ['restore', 'show', 'focus']);
});

test('focusExistingWindow: null и уничтоженное окно безопасно игнорирует', () => {
  assert.equal(focusExistingWindow(null), false);
  assert.equal(focusExistingWindow({ isDestroyed: () => true }), false);
});

test('electron-main: single-instance lock берётся до runner и whenReady', async () => {
  const source = await readFile(new URL('../src/electron-main.js', import.meta.url), 'utf8');
  const lockAt = source.indexOf('app.requestSingleInstanceLock()');
  assert.ok(lockAt >= 0);
  assert.ok(lockAt < source.indexOf('createTaskRunner({'));
  assert.ok(lockAt < source.indexOf("app.whenReady()"));
  assert.match(source, /if \(!hasSingleInstanceLock\) app\.quit\(\)/);
  assert.match(source, /if \(hasSingleInstanceLock\) app\.on\('second-instance'/);
});
