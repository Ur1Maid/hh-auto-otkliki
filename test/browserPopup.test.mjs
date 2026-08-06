import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldKeepApplyFlowPopup } from '../src/browser.js';

function createPopup(initialUrl, navigations = [], heading = '') {
  let currentUrl = initialUrl;
  let waitTimeout;

  return {
    popup: {
      url() {
        return currentUrl;
      },
      async waitForURL(predicate, options) {
        waitTimeout = options.timeout;
        for (const nextUrl of navigations) {
          currentUrl = nextUrl;
          if (predicate(new URL(nextUrl))) return;
        }
        throw new Error('Timeout');
      },
      getByRole() {
        return {
          first() {
            return {
              async isVisible() {
                return Boolean(heading);
              },
              async innerText() {
                return heading;
              },
            };
          },
        };
      },
    },
    getWaitTimeout() {
      return waitTimeout;
    },
  };
}

test('shouldKeepApplyFlowPopup: about:blank → разрешённая форма сохраняется', async () => {
  const fixture = createPopup('about:blank', ['https://hh.ru/applicant/response?vacancyId=1']);

  assert.equal(await shouldKeepApplyFlowPopup(fixture.popup, 25), true);
  assert.equal(fixture.getWaitTimeout(), 25);
});

test('shouldKeepApplyFlowPopup: внешний переход не сохраняется', async () => {
  const fixture = createPopup('about:blank', ['https://evil.example/applicant/response']);

  assert.equal(await shouldKeepApplyFlowPopup(fixture.popup, 25), false);
});

test('shouldKeepApplyFlowPopup: немедленная CAPTCHA сохраняется', async () => {
  const fixture = createPopup('https://hh.ru/account/captcha?backurl=%2Fapplicant%2Fresponse');

  assert.equal(await shouldKeepApplyFlowPopup(fixture.popup, 25), true);
});

test('shouldKeepApplyFlowPopup: about:blank → CAPTCHA сохраняется', async () => {
  const fixture = createPopup('about:blank', [
    'https://hh.ru/account/captcha?backurl=%2Fapplicant%2Fresponse',
  ]);

  assert.equal(await shouldKeepApplyFlowPopup(fixture.popup, 25), true);
  assert.equal(fixture.getWaitTimeout(), 25);
});

test('shouldKeepApplyFlowPopup: внешний exact CAPTCHA heading не сохраняется', async () => {
  const fixture = createPopup('https://evil.example/', [], 'Подтвердите, что вы не робот');

  assert.equal(await shouldKeepApplyFlowPopup(fixture.popup, 25), false);
});

test('shouldKeepApplyFlowPopup: таймаут about:blank не сохраняется', async () => {
  const fixture = createPopup('about:blank');

  assert.equal(await shouldKeepApplyFlowPopup(fixture.popup, 25), false);
});
