import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { aggregateAssistEvents, writeAssistEvent } from '../src/lib/assistEvents.js';

const uuid = (index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const at = (index) => new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString();
const event = (index, extra = {}) => ({
  schemaVersion: 1,
  applicationId: uuid(index),
  source: 'linkedin',
  account: 'alice',
  stage: 'prepared',
  score: 80,
  at: at(index),
  ...extra,
});

const emptyAssist = {
  total: 0,
  averageScore: null,
  bySource: {
    linkedin: { total: 0, averageScore: null },
    getmatch: { total: 0, averageScore: null },
  },
  byAccount: [],
  recent: [],
};

test('writeAssistEvent: mkdir + append JSONL с exact privacy-safe keys, UUID и ISO', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hh-assist-events-'));
  const filePath = path.join(dir, 'nested', 'assist-events.jsonl');
  t.after(() => rm(dir, { recursive: true, force: true }));

  const written = await writeAssistEvent({
    source: 'linkedin',
    account: 'alice',
    score: 101.6,
    vacancyText: 'FORBIDDEN VACANCY',
    draft: 'FORBIDDEN DRAFT',
    resume: 'FORBIDDEN RESUME',
    preferences: 'FORBIDDEN PREFERENCES',
    title: 'FORBIDDEN TITLE',
    url: 'FORBIDDEN URL',
    reason: 'FORBIDDEN REASON',
    message: 'FORBIDDEN MESSAGE',
    payload: 'FORBIDDEN PAYLOAD',
    key: 'FORBIDDEN KEY',
    apiKey: 'FORBIDDEN KEY',
  }, {
    filePath,
    randomUUIDFn: () => uuid(1),
    now: () => new Date('2026-01-02T03:04:05.000Z'),
  });

  assert.deepEqual(Object.keys(written), [
    'schemaVersion',
    'applicationId',
    'source',
    'account',
    'stage',
    'score',
    'at',
  ]);
  assert.deepEqual(written, {
    schemaVersion: 1,
    applicationId: uuid(1),
    source: 'linkedin',
    account: 'alice',
    stage: 'prepared',
    score: 100,
    at: '2026-01-02T03:04:05.000Z',
  });

  const text = await readFile(filePath, 'utf8');
  assert.equal(text.endsWith('\n'), true);
  assert.deepEqual(JSON.parse(text.trim()), written);
  for (const sentinel of [
    'FORBIDDEN VACANCY',
    'FORBIDDEN DRAFT',
    'FORBIDDEN RESUME',
    'FORBIDDEN PREFERENCES',
    'FORBIDDEN TITLE',
    'FORBIDDEN URL',
    'FORBIDDEN REASON',
    'FORBIDDEN MESSAGE',
    'FORBIDDEN PAYLOAD',
    'FORBIDDEN KEY',
  ]) {
    assert.equal(text.includes(sentinel), false);
  }
});

test('writeAssistEvent: IO/invalid input best-effort возвращают null и не бросают', async () => {
  const valid = { source: 'getmatch', account: 'bob', score: 50 };
  assert.equal(await writeAssistEvent(valid, {
    mkdirFn: async () => {},
    appendFileFn: async () => { throw new Error('disk full'); },
    randomUUIDFn: () => uuid(2),
    now: () => new Date('2026-01-01T00:00:00.000Z'),
  }), null);

  let touched = false;
  assert.equal(await writeAssistEvent({ ...valid, score: Number.NaN }, {
    mkdirFn: async () => { touched = true; },
  }), null);
  assert.equal(touched, false);
});

test('aggregateAssistEvents: считает rounded averages, source/account и recent whitelist', () => {
  const result = aggregateAssistEvents([
    event(1, { score: 80 }),
    event(2, { source: 'getmatch', account: 'bob', score: 70 }),
    event(3, { account: 'alice', score: 91, title: 'FORBIDDEN', draft: 'FORBIDDEN' }),
  ]);

  assert.equal(result.total, 3);
  assert.equal(result.averageScore, 80);
  assert.deepEqual(result.bySource, {
    linkedin: { total: 2, averageScore: 86 },
    getmatch: { total: 1, averageScore: 70 },
  });
  assert.deepEqual(result.byAccount, [
    { account: 'alice', total: 2, averageScore: 86 },
    { account: 'bob', total: 1, averageScore: 70 },
  ]);
  assert.deepEqual(result.recent.map((item) => item.applicationId), [uuid(3), uuid(2), uuid(1)]);
  assert.deepEqual(Object.keys(result.recent[0]), [
    'applicationId',
    'source',
    'account',
    'stage',
    'score',
    'at',
  ]);
  assert.equal(JSON.stringify(result).includes('FORBIDDEN'), false);
});

test('aggregateAssistEvents: игнорирует malformed/version/source/stage/score/at/account/id', () => {
  const rows = [
    null,
    event(1, { schemaVersion: 2 }),
    event(2, { applicationId: 'private-message' }),
    event(3, { source: 'hh' }),
    event(4, { account: '../alice' }),
    event(5, { stage: 'submitted' }),
    event(6, { score: 50.5 }),
    event(7, { score: 101 }),
    event(8, { at: 'yesterday' }),
    event(9, { at: '2026-01-01' }),
  ];
  assert.deepEqual(aggregateAssistEvents(rows), emptyAssist);
  assert.deepEqual(aggregateAssistEvents(null), emptyAssist);
});

test('aggregateAssistEvents: recent ограничен 20 и сортируется newest-first', () => {
  const rows = Array.from({ length: 25 }, (_, index) => event(index + 1));
  const result = aggregateAssistEvents(rows.reverse());
  assert.equal(result.total, 25);
  assert.equal(result.recent.length, 20);
  assert.equal(result.recent[0].applicationId, uuid(25));
  assert.equal(result.recent[19].applicationId, uuid(6));
});
