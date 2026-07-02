import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsVacancyNavigation } from '../src/lib/vacancyNavigation.js';
import { DEFAULT_MATCH_REJECT_THRESHOLD } from '../src/lib/matchBadge.js';

test('уверенный low-match reject из карточки → навигация НЕ нужна', () => {
  assert.equal(needsVacancyNavigation({ matchPercent: 0 }), false);
  assert.equal(needsVacancyNavigation({ matchPercent: 10 }), false);
  assert.equal(needsVacancyNavigation({ matchPercent: DEFAULT_MATCH_REJECT_THRESHOLD - 1 }), false);
});

test('матч на пороге или выше → навигация НУЖНА', () => {
  assert.equal(needsVacancyNavigation({ matchPercent: DEFAULT_MATCH_REJECT_THRESHOLD }), true);
  assert.equal(needsVacancyNavigation({ matchPercent: 71 }), true);
  assert.equal(needsVacancyNavigation({ matchPercent: 100 }), true);
});

test('нет плашки (null) → навигация НУЖНА (без сигнала не режем)', () => {
  assert.equal(needsVacancyNavigation({ matchPercent: null }), true);
  assert.equal(needsVacancyNavigation({}), true);
  assert.equal(needsVacancyNavigation(), true);
});

test('нечисловой/мусорный matchPercent → навигация НУЖНА', () => {
  assert.equal(needsVacancyNavigation({ matchPercent: 'низкий' }), true);
  assert.equal(needsVacancyNavigation({ matchPercent: NaN }), true);
  assert.equal(needsVacancyNavigation({ matchPercent: undefined }), true);
});

test('не-объект/массив/null на входе → навигация НУЖНА, без throw', () => {
  assert.equal(needsVacancyNavigation(null), true);
  assert.equal(needsVacancyNavigation(undefined), true);
  assert.equal(needsVacancyNavigation('12'), true);
  assert.equal(needsVacancyNavigation(15), true);
  assert.equal(needsVacancyNavigation([15]), true);
});

test('кастомный порог пробрасывается в isConfidentMatchReject', () => {
  // При пороге 50 матч 40 → уверенный reject → навигация не нужна.
  assert.equal(needsVacancyNavigation({ matchPercent: 40 }, 50), false);
  // При пороге по умолчанию тот же матч 40 (≥20) → навигация нужна.
  assert.equal(needsVacancyNavigation({ matchPercent: 40 }), true);
});
