import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  createManualAssistIpcHandler,
  handleManualAssist,
  loadAssistEnv,
  validateManualAssistInput,
} from '../src/lib/manualAssist.js';

const validPayload = {
  source: 'linkedin',
  account: 'alice',
  vacancyText: 'Нужен инженер с опытом Node.js',
};

function profileDeps(extra = {}) {
  return {
    listAccounts: async () => ['alice'],
    loadAccountProfile: async () => ({
      resumeProfile: '# Backend Engineer\nNode.js Docker',
      salary: 'не передавать',
      preferences: 'Удалённая работа',
    }),
    env: {
      DEEPSEEK_API_KEY: 'key',
      DEEPSEEK_API_URL: 'https://example.invalid',
      DEEPSEEK_MODEL: 'model',
    },
    writeAssistEvent: async () => {},
    ...extra,
  };
}

test('handleManualAssist: LinkedIn/GetMatch проходят один score и один draft call', async () => {
  for (const [source, label] of [['linkedin', 'LinkedIn'], ['getmatch', 'GetMatch']]) {
    const calls = [];
    const events = [];
    const deps = profileDeps({
      writeAssistEvent: async (entry) => { events.push(entry); },
      callDeepSeek: async (args) => {
        calls.push(args);
        if (calls.length === 1) {
          return {
            ok: true,
            content: '```json\n{"results":[{"id":"assist","score":87,"reason":"подходит"}]}\n```',
          };
        }
        return { ok: true, content: 'Здравствуйте! Есть близкий опыт и готов быстро включиться.' };
      },
    });

    const { status, body } = await handleManualAssist({ ...validPayload, source }, deps);
    assert.equal(status, 200);
    assert.deepEqual(body, {
      ok: true,
      source,
      account: 'alice',
      score: 87,
      draft: 'Есть близкий опыт и готов быстро включиться.',
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].temperature, 0);
    assert.equal(calls[0].maxTokens, 60);
    assert.ok(calls[0].messages[1].content.includes(label));
    assert.equal(calls[1].temperature, 0.2);
    assert.equal(calls[1].maxTokens, 180);
    assert.ok(calls[1].messages[1].content.includes(label));
    assert.deepEqual(Object.keys(body).sort(), ['account', 'draft', 'ok', 'score', 'source']);
    assert.deepEqual(events, [{ source, account: 'alice', score: 87 }]);
  }
});

test('validateManualAssistInput: отклоняет invalid source, account и vacancy input', () => {
  const cases = [
    [null, 'invalid_input'],
    [{ ...validPayload, source: 'hh' }, 'invalid_source'],
    [{ ...validPayload, source: 'LinkedIn' }, 'invalid_source'],
    [{ ...validPayload, source: null }, 'invalid_source'],
    [{ ...validPayload, account: '' }, 'invalid_input'],
    [{ ...validPayload, account: ' alice ' }, 'invalid_input'],
    [{ ...validPayload, account: 'alice.' }, 'invalid_input'],
    [{ ...validPayload, vacancyText: null }, 'invalid_input'],
    [{ ...validPayload, vacancyText: ' \r\n\t ' }, 'invalid_input'],
    [{ ...validPayload, vacancyText: 'x'.repeat(30001) }, 'invalid_input'],
    [{ ...validPayload, vacancyText: 'abc\u0000def' }, 'invalid_input'],
    [{ ...validPayload, vacancyText: 'abc\u000bdef' }, 'invalid_input'],
    [{ ...validPayload, vacancyText: 'abc\u0085def' }, 'invalid_input'],
  ];
  for (const [payload, code] of cases) {
    assert.deepEqual(validateManualAssistInput(payload), { ok: false, code });
  }
});

test('validateManualAssistInput: trim, CR/LF/TAB и предел 30000 разрешены', () => {
  const normalized = validateManualAssistInput({
    ...validPayload,
    vacancyText: ' \tстрока 1\r\nстрока 2\t ',
  });
  assert.equal(normalized.ok, true);
  assert.equal(normalized.vacancyText, 'строка 1\r\nстрока 2');
  assert.equal(validateManualAssistInput({
    ...validPayload,
    vacancyText: ` ${'x'.repeat(30000)} `,
  }).ok, true);
});

test('handleManualAssist: account должен exact match существующего alias', async () => {
  let loaded = null;
  const deps = profileDeps({
    loadAccountProfile: async (account) => {
      loaded = account;
      return { resumeProfile: 'Backend Node.js', preferences: '' };
    },
    scoreVacanciesBatch: async () => [{ id: 'assist', score: 50, reason: 'ok' }],
    generateCoverLetter: async () => ({ ok: true, draft: 'Черновик.' }),
  });

  const missing = await handleManualAssist({ ...validPayload, account: 'Alice' }, deps);
  assert.deepEqual(missing, {
    status: 404,
    body: { ok: false, code: 'account_not_found' },
  });
  assert.equal(loaded, null);

  const found = await handleManualAssist(validPayload, deps);
  assert.equal(found.status, 200);
  assert.equal(loaded, 'alice');
});

test('handleManualAssist: отсутствующее резюме останавливает AI pipeline', async () => {
  let calls = 0;
  const result = await handleManualAssist(validPayload, profileDeps({
    loadAccountProfile: async () => ({ resumeProfile: '', preferences: 'Удалёнка' }),
    callDeepSeek: async () => { calls++; return { ok: true, content: '' }; },
  }));
  assert.deepEqual(result, {
    status: 422,
    body: { ok: false, code: 'resume_missing' },
  });
  assert.equal(calls, 0);
});

test('handleManualAssist: без API key останавливается до scoring', async () => {
  let calls = 0;
  let events = 0;
  const result = await handleManualAssist(validPayload, profileDeps({
    env: {},
    callDeepSeek: async () => { calls++; return { ok: true, content: '' }; },
    writeAssistEvent: async () => { events++; },
  }));
  assert.deepEqual(result, {
    status: 503,
    body: { ok: false, code: 'no_api_key' },
  });
  assert.equal(calls, 0);
  assert.equal(events, 0);
});

test('handleManualAssist: scoring 402 не запускает draft call', async () => {
  let calls = 0;
  const result = await handleManualAssist(validPayload, profileDeps({
    callDeepSeek: async () => {
      calls++;
      return { ok: false, status: 402, body: 'не отдавать renderer' };
    },
  }));
  assert.deepEqual(result, {
    status: 402,
    body: { ok: false, code: 'insufficient_balance' },
  });
  assert.equal(calls, 1);
});

test('handleManualAssist: network failure при scoring не запускает draft call', async () => {
  let calls = 0;
  const result = await handleManualAssist(validPayload, profileDeps({
    callDeepSeek: async () => {
      calls++;
      return { ok: false, status: 0, body: 'private' };
    },
  }));
  assert.deepEqual(result, {
    status: 502,
    body: { ok: false, code: 'ai_unavailable' },
  });
  assert.equal(calls, 1);
});

test('handleManualAssist: malformed score → ai_invalid_response без draft call', async () => {
  let calls = 0;
  const result = await handleManualAssist(validPayload, profileDeps({
    callDeepSeek: async () => {
      calls++;
      return { ok: true, content: 'это не JSON' };
    },
  }));
  assert.deepEqual(result, {
    status: 502,
    body: { ok: false, code: 'ai_invalid_response' },
  });
  assert.equal(calls, 1);
});

test('handleManualAssist: non-numeric score → ai_invalid_response без draft call', async () => {
  let calls = 0;
  const result = await handleManualAssist(validPayload, profileDeps({
    callDeepSeek: async () => {
      calls++;
      return { ok: true, content: '{"results":[{"id":"assist","score":"много","reason":"x"}]}' };
    },
  }));
  assert.deepEqual(result, {
    status: 502,
    body: { ok: false, code: 'ai_invalid_response' },
  });
  assert.equal(calls, 1);
});

test('handleManualAssist: draft errors сохраняют узкий response whitelist', async () => {
  let events = 0;
  const result = await handleManualAssist(validPayload, profileDeps({
    scoreVacanciesBatch: async () => [{ id: 'assist', score: 60, reason: 'private reason' }],
    writeAssistEvent: async () => { events++; },
    generateCoverLetter: async () => ({
      ok: false,
      code: 'ai_invalid_response',
      resume: 'private resume',
      body: 'private api body',
    }),
  }));
  assert.equal(result.status, 502);
  assert.deepEqual(result.body, { ok: false, code: 'ai_invalid_response' });
  assert.deepEqual(Object.keys(result.body).sort(), ['code', 'ok']);
  assert.equal(events, 0);
});

test('handleManualAssist: ошибка записи события не отменяет готовый draft', async () => {
  const result = await handleManualAssist(validPayload, profileDeps({
    scoreVacanciesBatch: async () => [{ id: 'assist', score: 87.6, reason: 'ok' }],
    generateCoverLetter: async () => ({ ok: true, draft: 'Черновик.' }),
    writeAssistEvent: async () => { throw new Error('disk full'); },
  }));

  assert.equal(result.status, 200);
  assert.equal(result.body.score, 88);
  assert.equal(result.body.draft, 'Черновик.');
});

test('loadAssistEnv: вызывает loader даже когда system key уже задан', async () => {
  const env = { DEEPSEEK_API_KEY: 'system-key', DEEPSEEK_API_URL: 'system-url' };
  const paths = [];
  await loadAssistEnv('fake.env', {
    loadEnvFile: (filePath) => {
      paths.push(filePath);
      env.DEEPSEEK_API_KEY ??= 'file-key';
      env.DEEPSEEK_API_URL ??= 'file-url';
      env.DEEPSEEK_MODEL ??= 'file-model';
    },
  });
  assert.deepEqual(paths, ['fake.env']);
  assert.deepEqual(env, {
    DEEPSEEK_API_KEY: 'system-key',
    DEEPSEEK_API_URL: 'system-url',
    DEEPSEEK_MODEL: 'file-model',
  });
});

test('loadAssistEnv: native loader не перезаписывает system env; read error best-effort', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hh-assist-env-'));
  const filePath = path.join(dir, '.env');
  const sentinelName = 'HH_ASSIST_ENV_TEST_SENTINEL';
  const previousKey = process.env.DEEPSEEK_API_KEY;
  const previousSentinel = process.env[sentinelName];
  t.after(async () => {
    if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = previousKey;
    if (previousSentinel === undefined) delete process.env[sentinelName];
    else process.env[sentinelName] = previousSentinel;
    await rm(dir, { recursive: true, force: true });
  });
  process.env.DEEPSEEK_API_KEY = 'system-key';
  delete process.env[sentinelName];
  await writeFile(filePath, `DEEPSEEK_API_KEY=file-key\n${sentinelName}=loaded\n`, 'utf8');

  await loadAssistEnv(filePath);
  assert.equal(process.env.DEEPSEEK_API_KEY, 'system-key');
  assert.equal(process.env[sentinelName], 'loaded', 'файл должен быть прочитан');
  await assert.doesNotReject(loadAssistEnv('missing.env', {
    loadEnvFile: () => { throw new Error('ENOENT'); },
  }));
});

test('createManualAssistIpcHandler: конкурентный IPC отклоняется и guard освобождается', async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  let calls = 0;
  const handler = createManualAssistIpcHandler(async () => {
    calls++;
    if (calls === 1) await pending;
    return { status: 200, body: { ok: true, source: 'linkedin', account: 'alice', score: 80, draft: 'x' } };
  });

  const first = handler(validPayload);
  assert.deepEqual(await handler(validPayload), { ok: false, code: 'ai_unavailable' });
  assert.equal(calls, 1);
  finish();
  assert.equal((await first).ok, true);
  assert.equal((await handler(validPayload)).ok, true);
  assert.equal(calls, 2);
});

test('createManualAssistIpcHandler: busy не пишет событие, успешный запрос пишет ровно одно', async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const events = [];
  const deps = profileDeps({
    scoreVacanciesBatch: async () => [{ id: 'assist', score: 80, reason: 'ok' }],
    generateCoverLetter: async () => {
      await pending;
      return { ok: true, draft: 'Черновик.' };
    },
    writeAssistEvent: async (entry) => { events.push(entry); },
  });
  const handler = createManualAssistIpcHandler((payload) => handleManualAssist(payload, deps));

  const first = handler(validPayload);
  assert.deepEqual(await handler(validPayload), { ok: false, code: 'ai_unavailable' });
  assert.equal(events.length, 0);
  finish();
  assert.equal((await first).ok, true);
  assert.deepEqual(events, [{ source: 'linkedin', account: 'alice', score: 80 }]);
});
