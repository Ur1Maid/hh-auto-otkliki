import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFlowFatal } from '../src/lib/flowFatal.js';

// --- Фатальные: браузер/контекст/страница закрыты ---

test('isFlowFatal: основной текст Playwright «Target page, context or browser has been closed»', () => {
  assert.equal(isFlowFatal(new Error('page.goto: Target page, context or browser has been closed')), true);
  assert.equal(isFlowFatal(new Error('locator.click: Target page, context or browser has been closed')), true);
});

test('isFlowFatal: старый текст «Target closed» (в т.ч. Protocol error)', () => {
  assert.equal(isFlowFatal(new Error('Protocol error (Runtime.callFunctionOn): Target closed')), true);
  assert.equal(isFlowFatal(new Error('Target closed')), true);
});

test('isFlowFatal: «Browser has been closed» / «context or browser has been closed»', () => {
  assert.equal(isFlowFatal(new Error('browser.newContext: Browser has been closed')), true);
  assert.equal(isFlowFatal(new Error('Target context or browser has been closed')), true);
});

test('isFlowFatal: закрытая страница — navigation failed / page closed', () => {
  assert.equal(isFlowFatal(new Error('Navigation failed because page was closed!')), true);
  assert.equal(isFlowFatal(new Error('page.waitForEvent: Page closed')), true);
  assert.equal(isFlowFatal(new Error('The page has been closed.')), true);
});

test('isFlowFatal: строка и объект с message тоже распознаются', () => {
  assert.equal(isFlowFatal('Target page, context or browser has been closed'), true);
  assert.equal(isFlowFatal({ message: 'Browser has been closed' }), true);
});

// --- НЕ фатальные: восстановимые ошибки одной вакансии ---

test('isFlowFatal: timeout/сеть/detached/навигация → false', () => {
  assert.equal(isFlowFatal(new Error('Timeout 30000ms exceeded.')), false);
  assert.equal(isFlowFatal(new Error('net::ERR_CONNECTION_RESET at https://hh.ru')), false);
  assert.equal(isFlowFatal(new Error('element is not attached to the DOM')), false);
  assert.equal(isFlowFatal(new Error('Execution context was destroyed, most likely because of a navigation')), false);
});

test('isFlowFatal: «closed» в постороннем контексте не срабатывает', () => {
  assert.equal(isFlowFatal(new Error('dialog was closed by user')), false);
  assert.equal(isFlowFatal(new Error('connection closed')), false);
});

// --- Гарды: никогда не бросает на мусоре ---

test('isFlowFatal: null/undefined/не-Error → false, не бросает', () => {
  assert.equal(isFlowFatal(null), false);
  assert.equal(isFlowFatal(undefined), false);
  assert.equal(isFlowFatal(42), false);
  assert.equal(isFlowFatal(NaN), false);
  assert.equal(isFlowFatal(''), false);
  assert.equal(isFlowFatal({}), false);
  assert.equal(isFlowFatal({ message: 123 }), false);
  assert.equal(isFlowFatal([]), false);
});
