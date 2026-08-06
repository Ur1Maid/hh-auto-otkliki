import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectCaptchaOnPage,
  hhVacancyId,
  pageMatchesVacancy,
  pauseWhileCaptcha,
  runAfterCaptchaGate,
} from '../src/lib/captchaPause.js';

function sequence(values, events) {
  let index = 0;
  return async () => {
    events.push('detect');
    const value = values[Math.min(index, values.length - 1)];
    index += 1;
    return value;
  };
}

test('pauseWhileCaptcha: без CAPTCHA возвращает false без ожидания и callbacks', async () => {
  const events = [];
  const paused = await pauseWhileCaptcha({
    detect: sequence([false], events),
    wait: async () => events.push('wait'),
    onCaptcha: async () => events.push('captcha'),
    onClear: async () => events.push('clear'),
  });

  assert.equal(paused, false);
  assert.deepEqual(events, ['detect']);
});

test('pauseWhileCaptcha: true,true,false,false ждёт два стабильных clear samples', async () => {
  const events = [];
  const paused = await pauseWhileCaptcha({
    detect: sequence([true, true, false, false], events),
    wait: async () => events.push('wait'),
    onCaptcha: async () => events.push('captcha'),
    onClear: async () => events.push('clear'),
  });

  assert.equal(paused, true);
  assert.deepEqual(events, [
    'detect', 'captcha', 'wait',
    'detect', 'captcha', 'wait',
    'detect', 'wait',
    'detect', 'clear',
  ]);
});

test('pauseWhileCaptcha: повторная CAPTCHA сбрасывает clear streak', async () => {
  const events = [];
  await pauseWhileCaptcha({
    detect: sequence([true, false, true, false, false], events),
    wait: async () => events.push('wait'),
    onCaptcha: async () => events.push('captcha'),
    onClear: async () => events.push('clear'),
  });

  assert.equal(events.filter((event) => event === 'captcha').length, 2);
  assert.equal(events.filter((event) => event === 'wait').length, 4);
  assert.equal(events.filter((event) => event === 'clear').length, 1);
});

test('pauseWhileCaptcha: не имеет внутреннего таймаута и ждёт до стабильного clear', async () => {
  const events = [];
  const samples = [true, ...Array(50).fill(true), false, false];
  const paused = await pauseWhileCaptcha({
    detect: sequence(samples, events),
    wait: async () => events.push('wait'),
  });

  assert.equal(paused, true);
  assert.equal(events.filter((event) => event === 'wait').length, samples.length - 1);
});

test('pauseWhileCaptcha: ошибка detect пробрасывается', async () => {
  const error = new Error('detect failed');
  await assert.rejects(
    pauseWhileCaptcha({
      detect: async () => { throw error; },
      wait: async () => {},
    }),
    error,
  );
});

test('pauseWhileCaptcha: ошибка wait пробрасывается', async () => {
  const error = new Error('wait failed');
  await assert.rejects(
    pauseWhileCaptcha({
      detect: async () => true,
      wait: async () => { throw error; },
    }),
    error,
  );
});

test('hhVacancyId/pageMatchesVacancy: binding только к strict hh vacancy/apply URL', () => {
  assert.equal(hhVacancyId('https://hh.ru/vacancy/123?from=search'), '123');
  assert.equal(hhVacancyId('https://evil.example/vacancy/123'), '');
  assert.equal(pageMatchesVacancy('https://hh.ru/vacancy/123', '123'), true);
  assert.equal(pageMatchesVacancy('https://hh.ru/applicant/response?vacancyId=123', '123'), true);
  assert.equal(pageMatchesVacancy('https://hh.ru/applicant/response?vacancyId=999', '123'), false);
  assert.equal(pageMatchesVacancy('https://hh.ru/applicant/response', '123'), false);
  assert.equal(pageMatchesVacancy('https://evil.example/applicant/response?vacancyId=123', '123'), false);
});

test('runAfterCaptchaGate: pre-gate завершается до navigation и не оставляет detached action', async () => {
  const events = [];
  let markStarted;
  const started = new Promise((resolve) => { markStarted = resolve; });
  let releaseLoad;
  const load = new Promise((resolve) => { releaseLoad = resolve; });
  const run = runAfterCaptchaGate({
    page: {},
    waitForCaptcha: async () => events.push('gate'),
    action: async () => {
      events.push('goto');
      markStarted();
      await load;
      events.push('loaded');
      return 'done';
    },
  });

  await started;
  assert.deepEqual(Array.from(events), ['gate', 'goto']);
  let settled = false;
  run.finally(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  releaseLoad();
  assert.deepEqual(await run, { status: 'ok', paused: 1, value: 'done' });
  assert.deepEqual(Array.from(events), ['gate', 'goto', 'loaded']);
});

test('runAfterCaptchaGate: mismatched vacancy после pause не запускает action', async () => {
  const page = { url: () => 'https://hh.ru/vacancy/999' };
  let actions = 0;
  const result = await runAfterCaptchaGate({
    page,
    waitForCaptcha: async () => true,
    canContinue: (currentPage) => pageMatchesVacancy(currentPage.url(), '123'),
    action: async () => { actions += 1; },
  });

  assert.deepEqual(result, { status: 'mismatch', paused: true });
  assert.equal(actions, 0);
});

test('runAfterCaptchaGate: adopted popup не закрывается во время active pause', async () => {
  let releasePause;
  const pause = new Promise((resolve) => { releasePause = resolve; });
  let closed = false;
  const run = runAfterCaptchaGate({
    page: {},
    waitForCaptcha: async () => pause,
    canContinue: () => false,
    onMismatch: async () => { closed = true; },
    action: async () => {},
  });

  await Promise.resolve();
  assert.equal(closed, false);
  releasePause(true);
  assert.deepEqual(await run, { status: 'mismatch', paused: true });
  assert.equal(closed, true);
});

test('detectCaptchaOnPage: detached heading на vacancy считается clear, close остаётся fatal', async () => {
  const page = {
    isClosed: () => false,
    url: () => 'https://hh.ru/vacancy/123',
    getByRole: () => { throw new Error('heading detached'); },
  };
  assert.equal(await detectCaptchaOnPage(page), false);
  await assert.rejects(
    detectCaptchaOnPage({ isClosed: () => true }),
    /Page has been closed/,
  );
});
