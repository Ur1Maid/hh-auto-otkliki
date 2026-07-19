import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isApplyFlowUrl } from '../src/lib/popupPolicy.js';

test('isApplyFlowUrl: разрешённые формы отклика hh.ru → true', () => {
  const urls = [
    'https://hh.ru/applicant/vacancy_response?vacancyId=134740527&employerId=67181',
    'https://perm.hh.ru/applicant/vacancy_response?vacancyId=1',
    'HTTPS://HH.RU/applicant/response',
    'https://hh.ru:443/applicant/response',
    'https://hh.ru/applicant/response/?vacancyId=1#form',
    'https://foo.bar.hh.ru/applicant/vacancy_response/',
  ];

  for (const url of urls) assert.equal(isApplyFlowUrl(url), true, url);
});

test('isApplyFlowUrl: недоверенные URL → false', () => {
  const urls = [
    'not a URL',
    '/applicant/vacancy_response?vacancyId=1',
    'http://hh.ru/applicant/response',
    'javascript:https://hh.ru/applicant/response',
    'https://user:password@hh.ru/applicant/response',
    'https://hh.ru:444/applicant/response',
    'https://evilhh.ru/applicant/response',
    'https://hh.ru.evil.example/applicant/response',
    'https://hh.ru/?next=/applicant/response',
    'https://hh.ru/prefix/applicant/response',
    'https://hh.ru/applicant/response/extra',
    'https://hh.ru/applicant/response-extra',
    'https://xn--e1afmkfd.hh.ru/applicant/response',
    'https://hh.ru./applicant/response',
    'https://hh.ru/applicant/response//',
    'https://hh.ru/applicant/Response',
    'about:blank',
  ];

  for (const url of urls) assert.equal(isApplyFlowUrl(url), false, url);
});

test('isApplyFlowUrl: некорректный ввод → false (не бросает)', () => {
  assert.equal(isApplyFlowUrl(''), false);
  assert.equal(isApplyFlowUrl(null), false);
  assert.equal(isApplyFlowUrl(undefined), false);
  assert.equal(isApplyFlowUrl(42), false);
  assert.equal(isApplyFlowUrl({}), false);
  assert.equal(isApplyFlowUrl(['/applicant/vacancy_response']), false);
});
