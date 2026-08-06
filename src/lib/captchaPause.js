import { isApplyFlowUrl } from './popupPolicy.js';
import { detectPageAntiBot } from './runState.js';

export async function pauseWhileCaptcha({
  detect,
  wait,
  onCaptcha = async () => {},
  onClear = async () => {},
  stableClearSamples = 2,
}) {
  let captcha = await detect();
  if (!captcha) return false;

  let clearSamples = 0;
  while (true) {
    if (captcha) {
      clearSamples = 0;
      await onCaptcha();
    } else {
      clearSamples += 1;
      if (clearSamples >= stableClearSamples) {
        await onClear();
        return true;
      }
    }

    await wait();
    captcha = await detect();
  }
}

export function hhVacancyId(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      (hostname !== 'hh.ru' && !hostname.endsWith('.hh.ru'))
    ) {
      return '';
    }
    return url.pathname.match(/^\/vacancy\/(\d+)\/?$/)?.[1] || '';
  } catch {
    return '';
  }
}

export function pageMatchesVacancy(value, expectedVacancyId) {
  const expected = typeof expectedVacancyId === 'string' ? expectedVacancyId : '';
  if (!expected) return false;
  if (hhVacancyId(value) === expected) return true;
  if (!isApplyFlowUrl(value)) return false;

  try {
    return new URL(value).searchParams.get('vacancyId') === expected;
  } catch {
    return false;
  }
}

export async function runAfterCaptchaGate({
  page,
  waitForCaptcha,
  canContinue = () => true,
  onMismatch = async () => {},
  action,
}) {
  const paused = await waitForCaptcha(page);
  if (!(await canContinue(page))) {
    await onMismatch(page);
    return { status: 'mismatch', paused };
  }
  return { status: 'ok', paused, value: await action(page) };
}

export async function detectCaptchaOnPage(page) {
  if (!page || page.isClosed()) throw new Error('Page has been closed');
  return detectPageAntiBot({ url: page.url() });
}
