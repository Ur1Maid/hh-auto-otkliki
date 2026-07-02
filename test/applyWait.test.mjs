import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WAIT_CAPS, resolveWaitCap, settlePage } from '../src/lib/applyWait.js';

// Мок page: пишет вызовы, при желании бросает из ожиданий (проверка resilience).
function makePage({ throwOn = [] } = {}) {
  const calls = [];
  const maybeThrow = (name) =>
    throwOn.includes(name) ? Promise.reject(new Error(`boom:${name}`)) : Promise.resolve();
  return {
    calls,
    waitForSelector(selector, opts) {
      calls.push({ fn: 'waitForSelector', selector, opts });
      return maybeThrow('waitForSelector');
    },
    waitForLoadState(state, opts) {
      calls.push({ fn: 'waitForLoadState', state, opts });
      return maybeThrow('waitForLoadState');
    },
  };
}

test('resolveWaitCap: известные фазы возвращают свой кэп', () => {
  for (const [phase, cap] of Object.entries(WAIT_CAPS)) {
    assert.equal(resolveWaitCap(phase), cap);
  }
});

test('resolveWaitCap: все кэпы — целые ≥ 0', () => {
  for (const cap of Object.values(WAIT_CAPS)) {
    assert.ok(Number.isFinite(cap) && cap >= 0, `cap=${cap}`);
  }
});

test('resolveWaitCap: неизвестная/не-строковая фаза → безопасный дефолт', () => {
  const def = resolveWaitCap('__нет_такой__');
  assert.ok(Number.isFinite(def) && def >= 0);
  assert.equal(resolveWaitCap(undefined), def);
  assert.equal(resolveWaitCap(null), def);
  assert.equal(resolveWaitCap(123), def);
  assert.equal(resolveWaitCap({}), def);
});

test('settlePage с selector: ждёт видимости селектора под кэпом, без waitForLoadState', async () => {
  const page = makePage();
  const cap = await settlePage(page, 'vacancyPage', { selector: 'h1' });
  assert.equal(cap, WAIT_CAPS.vacancyPage);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].fn, 'waitForSelector');
  assert.equal(page.calls[0].selector, 'h1');
  assert.equal(page.calls[0].opts.state, 'visible');
  assert.equal(page.calls[0].opts.timeout, WAIT_CAPS.vacancyPage);
});

test('settlePage без selector: ждёт networkidle под кэпом', async () => {
  const page = makePage();
  const cap = await settlePage(page, 'afterApply');
  assert.equal(cap, WAIT_CAPS.afterApply);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].fn, 'waitForLoadState');
  assert.equal(page.calls[0].state, 'networkidle');
  assert.equal(page.calls[0].opts.timeout, WAIT_CAPS.afterApply);
});

test('settlePage: waitState можно переопределить', async () => {
  const page = makePage();
  await settlePage(page, 'applyStep', { waitState: 'load' });
  assert.equal(page.calls[0].state, 'load');
});

test('settlePage resilient: бросок из waitForSelector не пробрасывается', async () => {
  const page = makePage({ throwOn: ['waitForSelector'] });
  const cap = await settlePage(page, 'vacancyPage', { selector: 'h1' });
  assert.equal(cap, WAIT_CAPS.vacancyPage);
});

test('settlePage resilient: бросок из waitForLoadState не пробрасывается', async () => {
  const page = makePage({ throwOn: ['waitForLoadState'] });
  const cap = await settlePage(page, 'searchCards');
  assert.equal(cap, WAIT_CAPS.searchCards);
});

test('settlePage guard: null/мусорный page не бросает, возвращает кэп', async () => {
  assert.equal(await settlePage(null, 'applyStep'), WAIT_CAPS.applyStep);
  assert.equal(await settlePage(undefined, 'coverLetter'), WAIT_CAPS.coverLetter);
  // page без методов — не бросает
  assert.equal(await settlePage({}, 'searchCards'), WAIT_CAPS.searchCards);
});

test('settlePage: неизвестная фаза → дефолтный кэп, всё равно ждёт', async () => {
  const page = makePage();
  const cap = await settlePage(page, '__нет__');
  assert.equal(cap, resolveWaitCap('__нет__'));
  assert.equal(page.calls[0].opts.timeout, cap);
});
