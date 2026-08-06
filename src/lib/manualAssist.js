// Assist-only обработчик ручной вакансии: скоринг и черновик без browser/site-действий.

import { normalizeAccountName } from '../config.js';
import { loadAccountProfile as realLoadAccountProfile } from './accountProfile.js';
import { writeAssistEvent as realWriteAssistEvent } from './assistEvents.js';
import { scoreVacanciesBatch as realScoreVacanciesBatch } from './batchScore.js';
import { generateCoverLetter as realGenerateCoverLetter } from './coverLetterGenerate.js';
import { listAccounts as realListAccounts } from './dashboardData.js';
import { callDeepSeek as realCallDeepSeek } from './deepseek.js';
import { buildResumeProfile as realBuildResumeProfile } from './resumeProfile.js';

const DEFAULT_DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';
const SOURCES = new Set(['linkedin', 'getmatch']);
const SOURCE_LABELS = { linkedin: 'LinkedIn', getmatch: 'GetMatch' };
const ERROR_STATUS = {
  invalid_input: 400,
  invalid_source: 400,
  account_not_found: 404,
  resume_missing: 422,
  no_api_key: 503,
  insufficient_balance: 402,
  ai_unavailable: 502,
  ai_invalid_response: 502,
};
const AI_ERROR_CODES = new Set([
  'no_api_key',
  'insufficient_balance',
  'ai_unavailable',
  'ai_invalid_response',
]);

function errorResponse(code) {
  return { status: ERROR_STATUS[code], body: { ok: false, code } };
}

function hasDisallowedControlChars(text) {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || (code >= 127 && code <= 159)) {
      return true;
    }
  }
  return false;
}

/** Валидирует и нормализует renderer DTO, не исправляя неканонический account/source. */
export function validateManualAssistInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, code: 'invalid_input' };
  }

  if (typeof payload.source !== 'string' || !SOURCES.has(payload.source)) {
    return { ok: false, code: 'invalid_source' };
  }

  if (typeof payload.account !== 'string' || !payload.account || normalizeAccountName(payload.account) !== payload.account) {
    return { ok: false, code: 'invalid_input' };
  }

  if (typeof payload.vacancyText !== 'string' || hasDisallowedControlChars(payload.vacancyText)) {
    return { ok: false, code: 'invalid_input' };
  }
  const vacancyText = payload.vacancyText.trim();
  if (!vacancyText || vacancyText.length > 30000) {
    return { ok: false, code: 'invalid_input' };
  }

  return {
    ok: true,
    source: payload.source,
    account: payload.account,
    vacancyText,
  };
}

/**
 * Best-effort загружает .env для DeepSeek при каждом старте.
 * Уже заданные значения окружения не перезаписывает и ничего не логирует.
 */
export async function loadAssistEnv(filePath, deps = {}) {
  const loadEnvFile = deps.loadEnvFile ?? process.loadEnvFile;
  if (typeof loadEnvFile !== 'function') return;
  try {
    loadEnvFile(filePath);
  } catch {
    // best-effort: отсутствие .env не должно ронять Electron startup
  }
}

/** Возвращает только whitelist body, пригодный для передачи renderer через IPC. */
export async function handleManualAssist(payload, deps = {}) {
  const input = validateManualAssistInput(payload);
  if (!input.ok) return errorResponse(input.code);

  const listAccounts = deps.listAccounts ?? realListAccounts;
  let accounts;
  try {
    accounts = await listAccounts();
  } catch {
    accounts = [];
  }
  if (!Array.isArray(accounts) || !accounts.includes(input.account)) {
    return errorResponse('account_not_found');
  }

  const loadAccountProfile = deps.loadAccountProfile ?? realLoadAccountProfile;
  let profile;
  try {
    profile = await loadAccountProfile(input.account);
  } catch {
    return errorResponse('resume_missing');
  }
  const resume = typeof profile?.resumeProfile === 'string' ? profile.resumeProfile.trim() : '';
  const preferences = typeof profile?.preferences === 'string' ? profile.preferences.trim() : '';
  if (!resume) return errorResponse('resume_missing');

  const env = deps.env && typeof deps.env === 'object' ? deps.env : process.env;
  const apiKey = typeof env.DEEPSEEK_API_KEY === 'string' ? env.DEEPSEEK_API_KEY.trim() : '';
  if (!apiKey) return errorResponse('no_api_key');
  const apiUrl = typeof env.DEEPSEEK_API_URL === 'string' && env.DEEPSEEK_API_URL.trim()
    ? env.DEEPSEEK_API_URL.trim()
    : DEFAULT_DEEPSEEK_API_URL;
  const model = typeof env.DEEPSEEK_MODEL === 'string' && env.DEEPSEEK_MODEL.trim()
    ? env.DEEPSEEK_MODEL.trim()
    : DEFAULT_DEEPSEEK_MODEL;

  const buildResumeProfile = deps.buildResumeProfile ?? realBuildResumeProfile;
  const resumeProfile = buildResumeProfile(resume);
  if (!resumeProfile) return errorResponse('resume_missing');

  const callDeepSeek = deps.callDeepSeek ?? realCallDeepSeek;
  const scoreVacanciesBatch = deps.scoreVacanciesBatch ?? realScoreVacanciesBatch;
  let scored;
  try {
    [scored] = await scoreVacanciesBatch([
      {
        id: 'assist',
        title: SOURCE_LABELS[input.source],
        text: input.vacancyText,
      },
    ], {
      resumeProfile,
      apiKey,
      apiUrl,
      model,
    }, { callDeepSeek });
  } catch {
    return errorResponse('ai_unavailable');
  }

  if (scored?.aiFailed) {
    return errorResponse(
      Number(scored.aiStatus) === 402 || scored.reason === 'deepseek_insufficient_balance'
        ? 'insufficient_balance'
        : 'ai_unavailable',
    );
  }
  if (!scored || scored.reason === 'missing_in_batch' || scored.invalidScore || !Number.isFinite(scored.score)) {
    return errorResponse('ai_invalid_response');
  }

  const generateCoverLetter = deps.generateCoverLetter ?? realGenerateCoverLetter;
  let generated;
  try {
    generated = await generateCoverLetter({
      source: input.source,
      vacancyText: input.vacancyText,
      resume,
      preferences,
      apiKey,
      apiUrl,
      model,
    }, { callDeepSeek });
  } catch {
    return errorResponse('ai_unavailable');
  }
  if (!generated?.ok) {
    const code = AI_ERROR_CODES.has(generated?.code) ? generated.code : 'ai_invalid_response';
    return errorResponse(code);
  }
  if (typeof generated.draft !== 'string' || !generated.draft.trim()) {
    return errorResponse('ai_invalid_response');
  }

  const score = Math.round(Math.max(0, Math.min(100, scored.score)));
  const writeAssistEvent = deps.writeAssistEvent ?? realWriteAssistEvent;
  try {
    await writeAssistEvent({
      source: input.source,
      account: input.account,
      score,
    });
  } catch {
    // best-effort: ошибка локальной метрики не отменяет готовый черновик
  }

  return {
    status: 200,
    body: {
      ok: true,
      source: input.source,
      account: input.account,
      score,
      draft: generated.draft,
    },
  };
}

/** Один assist-запрос за раз: конкурентный IPC получает стабильную временную ошибку. */
export function createManualAssistIpcHandler(handle = handleManualAssist) {
  let inFlight = false;
  return async (payload) => {
    if (inFlight) return { ok: false, code: 'ai_unavailable' };
    inFlight = true;
    try {
      return (await handle(payload || {})).body;
    } catch {
      return { ok: false, code: 'ai_unavailable' };
    } finally {
      inFlight = false;
    }
  };
}
