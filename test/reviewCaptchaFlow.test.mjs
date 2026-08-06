import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const reviewSource = await readFile(new URL('../src/review.js', import.meta.url), 'utf8');
const pauseSource = await readFile(new URL('../src/lib/captchaPause.js', import.meta.url), 'utf8');

function sectionBetween(source, startAnchor, endAnchor) {
  const start = source.indexOf(startAnchor);
  assert.notEqual(start, -1, `Не найден start anchor: ${startAnchor}`);
  const end = source.indexOf(endAnchor, start + startAnchor.length);
  assert.notEqual(end, -1, `Не найден end anchor: ${endAnchor}`);
  return source.slice(start, end);
}

function patternIndex(source, pattern, label, from = 0) {
  const match = source.slice(from).match(pattern);
  assert.ok(match, `Не найден contract anchor: ${label}`);
  return from + match.index;
}

test('review импортирует detectCaptchaOnPage из captchaPause', () => {
  assert.match(
    reviewSource,
    /import\s*\{[^}]*\bdetectCaptchaOnPage\b[^}]*\}\s*from\s*'\.\/lib\/captchaPause\.js';/s,
  );
  assert.doesNotMatch(
    reviewSource,
    /import\s*\{[^}]*\bdetectCaptchaOnPage\b[^}]*\}\s*from\s*'\.\/lib\/runState\.js';/s,
  );
});

test('pause helper: блокирующий loop не содержит navigation/action APIs', () => {
  assert.match(pauseSource, /while\s*\(true\)/);
  assert.doesNotMatch(pauseSource, /\.(?:goto|reload|click|fill|check)\s*\(/);
  assert.doesNotMatch(pauseSource, /withTimeout|setTimeout|timeout\s*:/);
});

test('reviewVacancy: CAPTCHA URL навигируется один раз, затем проверяется живая page', () => {
  const section = sectionBetween(reviewSource, 'async function reviewVacancy(', 'await ensureAppDirs();');
  const goto = patternIndex(section, /\.goto\s*\(\s*url\s*,/, 'initial vacancy goto');
  const pause = patternIndex(section, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'live page pause', goto);
  const liveUrl = patternIndex(section, /const\s+currentUrl\s*=\s*page\.url\s*\(\s*\)/, 'live page URL', pause);
  const liveVacancy = patternIndex(section, /const\s+currentVacancyId\s*=\s*hhVacancyId\s*\(\s*currentUrl\s*\)/, 'live vacancy binding', liveUrl);
  const mismatch = patternIndex(section, /currentVacancyId\s*!==\s*expectedVacancyId/, 'vacancy mismatch guard', liveVacancy);
  const safeSkip = patternIndex(section, /return\s*\{\s*status:\s*'skipped',\s*reason:\s*'vacancy_mismatch'\s*\}/, 'safe mismatch skip', mismatch);

  assert.equal(section.match(/\.goto\s*\(\s*url\s*,/g)?.length, 1);
  assert.ok(goto < pause && pause < liveUrl && liveUrl < liveVacancy && liveVacancy < mismatch && mismatch < safeSkip);
  assert.doesNotMatch(section.slice(0, goto), /return\s*\{\s*status:\s*RUN_STATE_CAPTCHA/);
});

test('completeApplicationFlow: CAPTCHA gates стоят до и после page-changing действий', () => {
  const section = sectionBetween(
    reviewSource,
    'async function completeApplicationFlow(',
    'async function pageLooksLikeManualStep(',
  );
  const firstGate = patternIndex(section, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'pre-action gate');
  const dismiss = patternIndex(section, /await\s+dismissHarmlessPopups\s*\(\s*page\s*\)/, 'dismiss');
  const postDismiss = patternIndex(section, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'post-dismiss gate', dismiss);
  const openEditor = patternIndex(section, /await\s+openCoverLetterEditor\s*\(\s*page\s*\)/, 'cover-letter action');
  const postEditor = patternIndex(section, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'post-editor gate', openEditor);

  assert.ok(firstGate < dismiss && dismiss < postDismiss);
  assert.ok(openEditor < postEditor);
  assert.match(section, /fillResult\s*===\s*FORM_RETRY_AFTER_CAPTCHA/);
});

test('processAccount: CAPTCHA не terminal, pacing и DONE защищены pause gates', () => {
  const section = sectionBetween(reviewSource, 'async function processAccount(', 'if (args.autoApply) {');
  assert.doesNotMatch(section, /writeCaptchaTerminal|isCaptchaRunState|return\s+RUN_STATE_CAPTCHA/);
  assert.doesNotMatch(reviewSource, /\{\s*status:\s*RUN_STATE_CAPTCHA\s*\}/);

  const pacing = sectionBetween(section, 'if (isFlowFatal(error)) {', 'await finishResumeUpgradeReport({');
  const preGate = patternIndex(pacing, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'pre-pacing gate');
  const wait = patternIndex(pacing, /page\.waitForTimeout\s*\(\s*waitMs\s*\)/, 'pacing wait');
  const postGate = patternIndex(pacing, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'post-pacing gate', wait);
  assert.ok(preGate < wait && wait < postGate);

  const final = sectionBetween(section, 'await finishResumeUpgradeReport({', '} finally {');
  const finalGate = patternIndex(final, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'before DONE gate');
  const done = patternIndex(final, /phase:\s*RUN_PHASES\.DONE/, 'DONE heartbeat');
  assert.ok(finalGate < done);
});

test('collection pause не обёрнута общим timeout и после clear читает текущий DOM', () => {
  const section = sectionBetween(reviewSource, 'async function collectFromSearch(', 'async function findResponseButton(');
  assert.doesNotMatch(section, /COLLECT_VACANCIES_TIMEOUT_MS|collectVacanciesForAccount/);
  const pause = patternIndex(section, /await\s+waitForCaptcha\s*\(\s*page\s*\)/, 'collection pause');
  const currentRead = patternIndex(section, /await\s+extractSearchPageItems\s*\(\s*page\s*\)/, 'current DOM read', pause);
  assert.ok(pause < currentRead);
});
