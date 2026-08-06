import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  dataDir,
  ensureAppDirs,
  getAccountConfigDir,
  getAccountLogPath,
  getAccountResumePath,
  getAccountSalaryPath,
  getAccountPreferencesPath,
  getAccountStorageStatePath,
  getAccountSummaryPath,
  inputDir,
  logsDir,
  normalizeAccountName,
  envPath
} from './config.js';
import { dismissHarmlessPopups, launchBrowser } from './browser.js';
import { resolveSlowMo } from './lib/slowMo.js';
import { settlePage } from './lib/applyWait.js';
import { ask } from './prompts.js';
import { cleanGeneratedAnswer, parseJsonObject, stripLeadingGreeting } from './lib/text.js';
import { extractRequirements } from './lib/vacancyExtract.js';
import { detectFieldKind, getMainQuestion, isSalaryContext } from './lib/fields.js';
import { extractResumeKeywords, pickKnowledgeChunks } from './lib/knowledge.js';
import { normalizeHhUrl, normalizeVacancyUrl } from './lib/urls.js';
import { prioritizeRemoteFirst, looksRemoteInText } from './lib/vacancyPriority.js';
import { parseMatchPercent } from './lib/matchBadge.js';
import { needsVacancyNavigation } from './lib/vacancyNavigation.js';
import { dedupeReposts } from './lib/vacancyDedup.js';
import { randomDelayMs } from './lib/pacing.js';
import { looksLikeEmployerVoice, matchesAnyPattern, optionMatches } from './lib/answers.js';
import { callDeepSeek, redactSecrets } from './lib/deepseek.js';
import { runUsageCounter } from './lib/usageCounter.js';
import { localRelevanceScore, needsModelScoring } from './lib/localScore.js';
import { appliedKey, loadAppliedCache, markApplied, saveAppliedCache } from './lib/appliedCache.js';
import { cacheKey, getCached, hashResume, loadCache, saveCache, setCached } from './lib/scoreCache.js';
import { isAlreadyApplied } from './lib/applied.js';
import { isLimitReached } from './lib/limit.js';
import { isLimitActive, limitResetAt, markLimitHit, loadLimitState, saveLimitState } from './lib/limitState.js';
import { isSubmitAllowed } from './lib/applyGuard.js';
import { REQUIRED_MANUAL_PATTERNS, RESPONSE_BUTTON_TEXTS, APPLICATION_FLOW_BUTTON_TEXTS } from './lib/selectors.js';
import { isApplyFlowUrl } from './lib/popupPolicy.js';
import { createRunSummary } from './lib/runSummary.js';
import { buildResumeSuggestions, summarizeSuggestions } from './lib/resumeSuggestions.js';
import { writeHeartbeatFile } from './lib/statusWriter.js';
import { RUN_PHASES, classifyErrorReason } from './lib/runPhase.js';
import {
  detectCollectProblem,
  collectProblemHeartbeat,
  COLLECT_LOGGED_OUT,
  COLLECT_EMPTY_SEARCH,
} from './lib/collectState.js';
import {
  detectPageAntiBot,
  RUN_STATE_CAPTCHA,
} from './lib/runState.js';
import {
  detectCaptchaOnPage,
  hhVacancyId,
  pageMatchesVacancy,
  pauseWhileCaptcha,
  runAfterCaptchaGate,
} from './lib/captchaPause.js';
import { buildRunCounters } from './lib/runCounters.js';
import { isFlowFatal } from './lib/flowFatal.js';
import { clampFieldIndex } from './lib/fieldIndex.js';


const DEFAULT_LIMIT = 200;
const DEFAULT_AREA = '1';
const DEFAULT_DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions';
const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';
const DEFAULT_RELEVANCE_MIN_SCORE = 65;
const DEFAULT_RESUME_SKILLS_LIMIT = 30;
// Анти-бот-пейсинг: рандомная пауза между откликами (сек). Применяется только
// в боевом режиме (не в --dry-run). Настраивается через --min-delay / --max-delay.
const DEFAULT_MIN_DELAY_SEC = 0.5;
const DEFAULT_MAX_DELAY_SEC = 3.5;
// Мягкий дедлайн самого сбора: прекращаем листать и работаем с тем, что собрано.
const COLLECT_SOFT_BUDGET_MS = 480000;
// Навигация имеет browser-level timeout; loadSearchPage полностью завершается до следующего шага,
// чтобы после срабатывания CAPTCHA не осталось фоновых DOM-операций.
const COLLECT_PAGE_FAILED = Symbol('collect-page-failed');
const COLLECT_CAPTCHA = Symbol('collect-captcha');
// Ретраи загрузки одной страницы выдачи (M18.5): страница выдачи hh.ru иногда транзиентно
// виснет/отдаёт пусто — один медленный ответ не должен убивать весь сбор.
const PAGE_LOAD_ATTEMPTS = 3;
// Базовая пауза между попытками (умножается на номер попытки).
const PAGE_RETRY_BACKOFF_MS = 3000;
const RESPONSE_POPUP_TIMEOUT_MS = 3000;
const APPLY_POPUP_URL_TIMEOUT_MS = 5000;
const CAPTCHA_POLL_MS = 1000;
const CAPTCHA_HEARTBEAT_INTERVAL_MS = 5000;
const FORM_RETRY_AFTER_CAPTCHA = Symbol('form-retry-after-captcha');
const deepSeekDebugPath = path.join(logsDir, 'deepseek-debug.jsonl');
const scoreCachePath = path.join(dataDir, 'score-cache.json');
const appliedCachePath = path.join(dataDir, 'applied-cache.json');
// M36.2: персист «дневной лимит откликов hh.ru достигнут» по аккаунту (limitState). В logs/, git-ignored.
const limitStatePath = path.join(logsDir, 'limit-state.json');

function parseArgs(argv) {
  const args = {
    file: path.join(inputDir, 'vacancies.txt'),
    search: '',
    text: '',
    area: DEFAULT_AREA,
    limit: DEFAULT_LIMIT,
    minScore: DEFAULT_RELEVANCE_MIN_SCORE,
    resumeSkillsLimit: DEFAULT_RESUME_SKILLS_LIMIT,
    minDelaySec: DEFAULT_MIN_DELAY_SEC,
    maxDelaySec: DEFAULT_MAX_DELAY_SEC,
    accounts: ['default'],
    autoApply: true,
    dryRun: false,
    ai: true,
    debugAi: false,
    upgradeResume: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--file') args.file = path.resolve(argv[++index]);
    else if (arg === '--search') args.search = argv[++index] || '';
    else if (arg === '--text') args.text = argv[++index] || '';
    else if (arg === '--area') args.area = argv[++index] || DEFAULT_AREA;
    else if (arg === '--limit') args.limit = Number(argv[++index] || args.limit);
    else if (arg === '--min-score') args.minScore = Number(argv[++index] || args.minScore);
    else if (arg === '--min-delay') args.minDelaySec = Number(argv[++index] ?? args.minDelaySec);
    else if (arg === '--max-delay') args.maxDelaySec = Number(argv[++index] ?? args.maxDelaySec);
    else if (arg === '--resume-skills-limit') args.resumeSkillsLimit = Number(argv[++index] || args.resumeSkillsLimit);
    else if (arg === '--account') args.accounts = [normalizeAccountName(argv[++index] || 'default')];
    else if (arg === '--accounts') {
      args.accounts = (argv[++index] || 'default')
        .split(',')
        .map((account) => normalizeAccountName(account))
        .filter(Boolean);
    }
    else if (arg === '--yes' || arg === '--auto-apply' || arg === '-y') args.autoApply = true;
    else if (arg === '--manual') args.autoApply = false;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--ai') args.ai = true;
    else if (arg === '--debug-ai') args.debugAi = true;
    else if (arg === '--upgrade-resume') args.upgradeResume = true;
  }

  if (!Number.isFinite(args.limit) || args.limit < 1) {
    throw new Error('Параметр --limit должен быть положительным числом.');
  }

  if (!Number.isFinite(args.minScore) || args.minScore < 0 || args.minScore > 100) {
    throw new Error('Параметр --min-score должен быть числом от 0 до 100.');
  }

  if (!Number.isFinite(args.resumeSkillsLimit) || args.resumeSkillsLimit < 1 || args.resumeSkillsLimit > 30) {
    throw new Error('Параметр --resume-skills-limit должен быть числом от 1 до 30.');
  }

  if (!Number.isFinite(args.minDelaySec) || args.minDelaySec < 0) {
    throw new Error('Параметр --min-delay должен быть неотрицательным числом (секунды).');
  }
  if (!Number.isFinite(args.maxDelaySec) || args.maxDelaySec < 0) {
    throw new Error('Параметр --max-delay должен быть неотрицательным числом (секунды).');
  }
  if (args.maxDelaySec < args.minDelaySec) {
    // Терпим перепутанные границы — меняем местами, не падаем.
    [args.minDelaySec, args.maxDelaySec] = [args.maxDelaySec, args.minDelaySec];
  }

  if (args.accounts.length === 0) {
    args.accounts = ['default'];
  }
  args.accounts = [...new Set(args.accounts)];

  if (!args.search && args.text) {
    const searchUrl = new URL('https://hh.ru/search/vacancy');
    searchUrl.searchParams.set('text', args.text);
    searchUrl.searchParams.set('area', args.area);
    args.search = searchUrl.toString();
  }

  return args;
}

async function readVacancyFile(filePath) {
  if (!existsSync(filePath)) return [];
  const raw = await readFile(filePath, 'utf8');
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map(normalizeHhUrl);
}

async function readOptionalText(filePath) {
  if (!existsSync(filePath)) return '';
  return (await readFile(filePath, 'utf8')).trim();
}

function stripTemplateText(text, markers) {
  return markers.some((marker) => text.includes(marker)) ? '' : text;
}

const RESUME_TEMPLATE = `# Резюме

Заполните резюме для этого аккаунта:

- целевая должность;
- общий опыт;
- ключевые технологии;
- последние проекты;
- сильные стороны;
- формат работы;
- город/часовой пояс;
- ограничения, о которых важно честно говорить.
`;

const SALARY_TEMPLATE = `# Зарплатные ожидания

Замените этот текст на реальные зарплатные ожидания для этого аккаунта.

Укажите:

- ожидаемую сумму или вилку;
- gross/net, если важно;
- минимальную сумму, ниже которой не опускаться;
- как отвечать, если работодатель просит "уровень заработной платы";
- готовы ли обсуждать вилку в зависимости от задач и формата.
`;

async function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;

  const raw = await readFile(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();
    value = value.replace(/^["']|["']$/g, '');

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

async function loadKnowledgeBase(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const files = entries
    .filter((entry) => entry.isFile() && /\.(md|txt)$/i.test(entry.name))
    .map((entry) => path.join(directory, entry.name));

  const chunks = [];

  for (const file of files) {
    const raw = await readOptionalText(file);
    if (!raw) continue;

    const parts = raw
      .split(/\n(?=#{1,6}\s)|\n{3,}/)
      .map((part) => part.trim())
      .filter(Boolean);

    for (const part of parts) {
      const normalized = part.replace(/\s+/g, ' ').trim();
      if (normalized.length < 80) continue;

      chunks.push({
        file: path.basename(file),
        text: normalized.slice(0, 1000)
      });
    }
  }

  return chunks;
}

// Навигация + чтение одной страницы выдачи (M18.4). Вынесено для пер-страничного
// таймаут-гарда: зависшая навигация/чтение одной страницы не должны блокировать весь сбор.
// Все шаги best-effort — единичный сбой страницы возвращает пустой список, а CAPTCHA —
// сигнал для passive pause в collectFromSearch.
async function loadSearchPage(page, nextUrl) {
  // Пошаговые тайминги (чиним «страница 2+ виснет >30с»): изолированные замеры не
  // воспроизводят зависание — только этот лог покажет, какой шаг съедает бюджет в prod.
  // В лог идут ТОЛЬКО миллисекунды шагов (без URL/текста страницы).
  const t0 = performance.now();
  const stepMs = [];
  const mark = (name) => stepMs.push(`${name}=${Math.round(performance.now() - t0)}мс`);
  // 'commit' вместо 'domcontentloaded' (чинили M20.x): антибот-проверка hh.ru не всегда
  // догружает DOM до состояния domcontentloaded — goto с этим waitUntil висел ~30с.
  // 'commit' возвращается сразу по приходу ответа сервера; дальше — ограниченное ожидание
  // карточек ниже (не бесконечное), так что и успех, и неудача теперь быстрые.
  const navOk = await page
    .goto(nextUrl.toString(), { waitUntil: 'commit' })
    .then(() => true)
    .catch(() => false);
  mark('goto');
  if (await pageHasAntiBot(page)) return COLLECT_CAPTCHA;
  if (!navOk) return COLLECT_PAGE_FAILED;
  await dismissHarmlessPopups(page);
  mark('popups');
  // Ждём появления карточек выдачи под таймаутом (капча/медленная выдача не вешают сбор).
  await page.waitForSelector('[data-qa="vacancy-serp__vacancy"]', { timeout: 15000 }).catch(() => {});
  mark('cards');
  // Карточки уже дождались селектором выше — короткий добор рендера (плашки/лейблы) по сигналу
  // networkidle под кэпом вместо слепого сна (M21.2).
  await settlePage(page, 'searchCards');
  mark('settle');
  console.log(`[timing] страница выдачи: ${stepMs.join(' ')}`);


  return extractSearchPageItems(page);
}

// Читает карточки выдачи с ТЕКУЩЕЙ страницы без навигации.
// Все DOM-вызовы best-effort (.catch(() => [])).
async function extractSearchPageItems(page) {
  // Карточки выдачи: URL + флаг удалёнки + компания (M3.8) + текст плашки совпадения (M3.3).
  const cards = await page.$$eval('[data-qa="vacancy-serp__vacancy"]', (nodes) =>
    nodes.map((card) => {
      const remote = !!card.querySelector('[data-qa="vacancy-label-work-schedule-remote"]');
      const titleEl = card.querySelector('a[data-qa="serp-item__title"]');
      let url = titleEl ? titleEl.href : '';
      if (!/\/vacancy\/\d+/.test(url)) {
        const alt = card.querySelector('a[href*="/vacancy/"]');
        if (alt) url = alt.href;
      }
      // Компания — стабильный data-qa (M3.8, дедуп репостов).
      const empEl = card.querySelector('[data-qa="vacancy-serp__vacancy-employer-text"]');
      const company = empEl ? (empEl.textContent || '').trim() : '';
      const title = titleEl ? (titleEl.textContent || '').trim() : '';
      // Плашка «Подходит по навыкам на N%» — БЕЗ data-qa (хеш-класс), поэтому вынимаем
      // подстроку из текста карточки; процент парсит Node (matchBadge.parseMatchPercent).
      // Терпимо к неразрывным пробелам ( ) между словами.
      const badge = (card.textContent || '').match(/Подходит[\s ]+по[\s ]+навыкам[\s ]+на[\s ]*\d+[\s ]*%/);
      const matchText = badge ? badge[0] : '';
      return { url, remote, company, title, matchText };
    })
  ).catch(() => []);

  // Подстраховка: любые /vacancy/-ссылки вне карточек (не теряем вакансии),
  // признак удалёнки неизвестен → remote:false (уйдут в хвост приоритета).
  const flat = await page.$$eval('a[href*="/vacancy/"]', (links) =>
    links.map((link) => link.href).filter((href) => /\/vacancy\/\d+/.test(new URL(href).pathname))
  ).catch(() => []);

  return [...cards, ...flat.map((url) => ({ url, remote: false }))];
}

async function collectFromSearch(page, searchUrl, limit, waitForCaptcha) {
  const seen = new Set();   // канонические URL, уже собранные (дедуп во время сбора)
  const items = [];         // сырые карточки { url, remote } в DOM-порядке
  const baseUrl = new URL(searchUrl);
  // per_page=100 убран (чинили «отклики топчутся на 20»): живой замер 2026-07-04 показал,
  // что hh.ru его ИГНОРИРУЕТ (всегда 20 карточек/страницу) — параметр лишь делал запрос
  // нестандартным («ботным»). Пагинация page=N при этом честно листает (проверено rapid-fire).
  let pageIndex = Number(baseUrl.searchParams.get('page') || 0);
  let pagesWithoutNewVacancies = 0;
  // Мягкий дедлайн сбора: важнее вернуть СОБРАННОЕ, чем дособрать хвост. Пауза CAPTCHA
  // не входит в бюджет; после неё продолжаем с текущей живой страницы.
  let collectDeadline = performance.now() + COLLECT_SOFT_BUDGET_MS;
  // Подряд зависшие страницы: одну зависшую СКИПАЕМ (теряем max ~20 вакансий), сбор
  // продолжается со следующей. Прежний break на первой же зависшей обрывал ВЕСЬ сбор —
  // прогоны вечно крутили первые 20 (сплошь already_applied) и «не работали». Стоп только
  // после HUNG_PAGES_MAX_STREAK подряд (сеть/сессия умерла — дальше смысла нет).
  const HUNG_PAGES_MAX_STREAK = 3;
  let hungStreak = 0;

  while (seen.size < limit && pagesWithoutNewVacancies < 2) {
    if (performance.now() > collectDeadline) {
      console.log(`Бюджет сбора (${Math.round(COLLECT_SOFT_BUDGET_MS / 1000)}с) исчерпан — прекращаю листать, работаю с собранным (${seen.size}).`);
      break;
    }
    const nextUrl = new URL(baseUrl);
    nextUrl.searchParams.set('page', String(pageIndex));
    const beforePage = seen.size;

    // Пер-страничный таймаут-гард (M18.4): одна зависшая страница не должна съедать весь
    // бюджет сбора — при превышении прекращаем с уже накопленным частичным пулом.
    // Ретраи (M18.5): зависание или пустая ПЕРВАЯ страница почти всегда транзиентны —
    // даём странице ещё шанс перед тем, как сдаться.
    let pageItems = COLLECT_PAGE_FAILED;
    for (let attempt = 1; attempt <= PAGE_LOAD_ATTEMPTS; attempt += 1) {
      const preLoadPauseStartedAt = performance.now();
      const loaded = await runAfterCaptchaGate({
        page,
        waitForCaptcha,
        action: () => loadSearchPage(page, nextUrl),
      });
      if (loaded.paused) collectDeadline += performance.now() - preLoadPauseStartedAt;
      pageItems = loaded.value;
      const pauseStartedAt = performance.now();
      const paused = await waitForCaptcha(page);
      if (paused) collectDeadline += performance.now() - pauseStartedAt;
      if (pageItems === COLLECT_CAPTCHA || paused) {
        await settlePage(page, 'searchCards');
        pageItems = await extractSearchPageItems(page);
      }
      const timedOut = pageItems === COLLECT_PAGE_FAILED;
      // Пустая страница, пока НИЧЕГО не собрано, — почти всегда транзиентный троттлинг hh.ru,
      // а не «нет вакансий». Пустая страница ПОСЛЕ реальных результатов (seen>0) не ретраится —
      // это конец выдачи, её ловит pagesWithoutNewVacancies ниже.
      const emptyWhileNothingCollected = !timedOut && pageItems.length === 0 && seen.size === 0;

      if (!timedOut && !emptyWhileNothingCollected) break; // успех — есть карточки (или конец выдачи)
      if (attempt < PAGE_LOAD_ATTEMPTS) {
        console.log(
          `Страница ${pageIndex + 1} выдачи ${timedOut ? 'не загрузилась' : 'вернулась пустой'} ` +
          `(попытка ${attempt}/${PAGE_LOAD_ATTEMPTS}) — повтор через ${Math.round((PAGE_RETRY_BACKOFF_MS * attempt) / 1000)}с.`,
        );
        const preRetryPauseStartedAt = performance.now();
        const pausedBeforeRetry = await waitForCaptcha(page);
        if (pausedBeforeRetry) {
          collectDeadline += performance.now() - preRetryPauseStartedAt;
          await settlePage(page, 'searchCards');
          pageItems = await extractSearchPageItems(page);
          if (pageItems.length > 0) break;
        }
        await page.waitForTimeout(PAGE_RETRY_BACKOFF_MS * attempt);
        const retryPauseStartedAt = performance.now();
        const pausedAfterRetry = await waitForCaptcha(page);
        if (pausedAfterRetry) {
          collectDeadline += performance.now() - retryPauseStartedAt;
          await settlePage(page, 'searchCards');
          pageItems = await extractSearchPageItems(page);
          if (pageItems.length > 0) break;
        }
      }
    }
    if (pageItems === COLLECT_PAGE_FAILED) {
      hungStreak += 1;
      if (hungStreak >= HUNG_PAGES_MAX_STREAK) {
        console.log(`Страница ${pageIndex + 1} выдачи не загрузилась, подряд сбоев ${hungStreak} — прекращаю сбор, возвращаю собранное (${seen.size}).`);
        break;
      }
      // Скип одной зависшей страницы: транзиентный слоу-волл/нагрузка не должны обрывать
      // весь сбор (боль «viewed 20, откликов 0»). pagesWithoutNewVacancies не трогаем —
      // это счётчик конца выдачи, а не сбоев.
      console.log(`Страница ${pageIndex + 1} выдачи не загрузилась после ${PAGE_LOAD_ATTEMPTS} попыток — пропускаю её и продолжаю сбор (собрано ${seen.size}).`);
      pageIndex += 1;
      continue;
    }
    hungStreak = 0;

    for (const item of pageItems) {
      if (seen.size >= limit) break;
      const vacancyUrl = normalizeVacancyUrl(item.url || '');
      if (!vacancyUrl || seen.has(vacancyUrl)) continue;
      seen.add(vacancyUrl);
      items.push(item);
    }

    const added = seen.size - beforePage;
    console.log(`Собрал вакансий из поиска: ${seen.size}/${limit} (страница ${pageIndex + 1}, новых ${added}).`);

    pagesWithoutNewVacancies = added === 0 ? pagesWithoutNewVacancies + 1 : 0;
    pageIndex += 1;
    // Человеческая пауза между страницами выдачи (анти-бот-пейсинг, как между откликами):
    // мгновенная пагинация — самый ботный паттерн; 0.4–1.2с почти не замедляют сбор.
    if (seen.size < limit) {
      const prePacingPauseStartedAt = performance.now();
      if (await waitForCaptcha(page)) {
        collectDeadline += performance.now() - prePacingPauseStartedAt;
      }
      await page.waitForTimeout(randomDelayMs(400, 1200));
      const postPacingPauseStartedAt = performance.now();
      if (await waitForCaptcha(page)) {
        collectDeadline += performance.now() - postPacingPauseStartedAt;
      }
    }
  }

  // Плашка совпадения (M3.3): текст → число. Дедуп репостов по title+company (M3.8):
  // одна вакансия под разными id/url схлопывается (пустая company — не трогаем).
  const enriched = items.map((item) => ({ ...item, matchPercent: parseMatchPercent(item.matchText || '') }));
  const deduped = dedupeReposts(enriched);
  const removedReposts = enriched.length - deduped.length;

  // Приоритет: удалёнка вперёд, внутри — выше совпадение раньше; без отсева.
  const ordered = prioritizeRemoteFirst(deduped);
  const remoteSet = new Set(
    deduped
      .filter((item) => item.remote === true)
      .map((item) => normalizeVacancyUrl(item.url || ''))
      .filter(Boolean),
  );
  console.log(
    `Приоритизация: всего ${ordered.length}, из них удалёнка ${remoteSet.size} ` +
    `(отклик в первую очередь${removedReposts > 0 ? `; репостов схлопнуто ${removedReposts}` : ''}).`,
  );
  const matchByUrl = new Map();
  for (const item of deduped) {
    const canonical = normalizeVacancyUrl(item.url || '');
    if (!canonical) continue;
    if (typeof item.matchPercent === 'number' && Number.isFinite(item.matchPercent)) {
      matchByUrl.set(canonical, item.matchPercent);
    }
  }
  return { urls: ordered, remoteSet, matchByUrl };
}

async function findResponseButton(page) {
  for (const text of RESPONSE_BUTTON_TEXTS) {
    const button = page.getByRole('button', { name: text }).first();
    if (await button.isVisible().catch(() => false)) return button;

    const link = page.getByRole('link', { name: text }).first();
    if (await link.isVisible().catch(() => false)) return link;
  }

  return null;
}

async function clickResponseButton(page, button) {
  if (!(await button.isVisible().catch(() => false))) return { clicked: false, popup: null };
  if (!(await button.isEnabled().catch(() => true))) return { clicked: false, popup: null };

  // Взводим ожидание ДО конкретного клика: так адаптируется только открытая им вкладка,
  // а не любая старая apply-вкладка из context.pages(). Таймаут обязателен для same-tab флоу.
  const popupPromise = page
    .waitForEvent('popup', { timeout: RESPONSE_POPUP_TIMEOUT_MS })
    .catch(() => null);

  try {
    await button.click({ timeout: 2500 });
  } catch (error) {
    const popup = await popupPromise;
    if (popup && await acceptApplyPopup(popup)) {
      return { clicked: true, popup };
    }
    const message = String(error?.message || '');
    if (/intercepts pointer events|Timeout \d+ms exceeded|not receive pointer events/i.test(message)) {
      return { clicked: false, popup: null };
    }
    throw error;
  }

  return { clicked: true, popup: await popupPromise };
}

async function acceptApplyPopup(popup) {
  if (!popup || popup.isClosed()) return null;

  let popupUrl = '';
  try { popupUrl = popup.url(); } catch { popupUrl = ''; }

  if (popupUrl === 'about:blank') {
    await popup
      .waitForURL(
        (candidateUrl) => isApplyFlowUrl(String(candidateUrl)) || detectPageAntiBot({ url: String(candidateUrl) }),
        { timeout: APPLY_POPUP_URL_TIMEOUT_MS },
      )
      .catch(() => {});
    try { popupUrl = popup.url(); } catch { popupUrl = ''; }
  }

  if (await pageHasAntiBot(popup)) return popup;

  if (!isApplyFlowUrl(popupUrl)) {
    await popup.close().catch(() => {});
    return null;
  }

  return popup;
}

async function getVisibleText(page) {
  return page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
}

async function pageHasAntiBot(page) {
  return detectCaptchaOnPage(page);
}

function isTrustedHhVacancyUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      (hostname === 'hh.ru' || hostname.endsWith('.hh.ru')) &&
      /^\/vacancy\/\d+\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

// Диагностика причины «сбор не дал вакансий» по состоянию страницы (M18.x).
// «0 вакансий» может значить разлогин / пустой поиск / троттлинг hh.ru — читаем
// видимый текст + URL (best-effort, под таймаутом getVisibleText) и сводим к литералу
// detectCollectProblem (logged_out / empty_search / ok). Untrusted-текст только
// матчится regex'ами внутри детектора — наружу/в лог не эхо-ится (prompt-injection-safe).
async function readCollectProblem(page) {
  const pageText = await getVisibleText(page);
  let pageUrl = '';
  try { pageUrl = page.url(); } catch { pageUrl = ''; }
  return detectCollectProblem({ text: pageText, url: pageUrl });
}

// Короткая русская причина для консоли по литералу detectCollectProblem. Возвращает
// только наш фиксированный текст (без URL/PII/текста страницы). account — для подсказки
// команды перелогина.
function describeCollectProblem(problem, account) {
  if (problem === COLLECT_LOGGED_OUT) {
    return `сессия разлогинена (редирект на вход) — переавторизуйтесь: npm.cmd run login -- --account ${account}`;
  }
  if (problem === COLLECT_EMPTY_SEARCH) {
    return 'hh.ru вернул «ничего не найдено» по этому запросу — проверьте --text/--area';
  }
  return 'причина не распознана — вероятно троттлинг/антибот hh.ru или медленная сеть (страница выдачи не догрузилась за отведённое время)';
}

async function getVacancyText(page) {
  const text = await getVisibleText(page);
  return text
    .replace(/\s+/g, ' ')
    .replace(/Откликнуться на вакансию/gi, '')
    .trim()
    .slice(0, 9000);
}

function countMapValue(map, key, amount = 1) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + amount);
}

function getTopMapEntries(map, limit = 20) {
  return [...map.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'ru'))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

function createResumeUpgradeCollector(account) {
  return {
    account,
    vacanciesSeen: 0,
    relevantVacancies: 0,
    keywordCounts: new Map(),
    greenSignalCounts: new Map(),
    titleCounts: new Map(),
    examples: []
  };
}

async function extractHhMatchSignals(page) {
  return page.evaluate(() => {
    const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();
    const isVisible = (node) => {
      if (!node || !(node instanceof HTMLElement)) return false;
      const style = window.getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && node.offsetParent !== null;
    };
    const parseRgb = (value) => {
      const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
      if (!match) return null;
      return {
        r: Number(match[1]),
        g: Number(match[2]),
        b: Number(match[3])
      };
    };
    const isGreenish = (value) => {
      const rgb = parseRgb(value);
      if (!rgb) return false;
      return rgb.g > rgb.r + 20 && rgb.g > rgb.b + 10 && rgb.g > 90;
    };
    const result = [];

    for (const element of document.querySelectorAll('body *')) {
      if (!isVisible(element)) continue;
      const text = clean(element.textContent);
      if (text.length < 5 || text.length > 280) continue;

      const style = window.getComputedStyle(element);
      const green = isGreenish(style.backgroundColor) || isGreenish(style.color) || isGreenish(style.borderColor);
      const looksLikeMatch = /совпад|подход|резюме|навык|скилл|умени|ключев/i.test(text);

      if (green && looksLikeMatch && !result.includes(text)) {
        result.push(text);
      }
    }

    return result.slice(0, 10);
  }).catch(() => []);
}

async function collectResumeUpgradeSignals(page, collector, vacancy, relevance) {
  if (!collector) return;

  const keywords = extractResumeKeywords(`${vacancy.title}\n${vacancy.text}`);
  const hhMatches = await extractHhMatchSignals(page);

  collector.vacanciesSeen += 1;
  if (Number(relevance?.score || 0) >= 65) {
    collector.relevantVacancies += 1;
  }

  countMapValue(collector.titleCounts, vacancy.title);

  for (const keyword of keywords) {
    countMapValue(collector.keywordCounts, keyword);
  }

  for (const signal of hhMatches) {
    countMapValue(collector.greenSignalCounts, signal);
  }

  if (collector.examples.length < 12) {
    collector.examples.push({
      title: vacancy.title,
      url: vacancy.url,
      relevanceScore: relevance?.score,
      relevanceReason: relevance?.reason,
      keywords: keywords.slice(0, 12),
      hhMatches
    });
  }
}

async function appendDeepSeekDebug(entry, enabled) {
  if (!enabled) return;
  await appendFile(deepSeekDebugPath, `${JSON.stringify({ ...redactSecrets(entry), at: new Date().toISOString() })}\n`).catch(() => {});
}

function renderResumeUpgradeFallback({ account, summary }) {
  const skills = summary.topKeywords.map((item) => `- ${item.name} (${item.count})`).join('\n') || '- Недостаточно данных.';
  const matches = summary.greenSignals.map((item) => `- ${item.name} (${item.count})`).join('\n') || '- Не найдено.';

  return [
    `# Resume Upgrade Report: ${account}`,
    '',
    `Просмотрено вакансий: ${summary.vacanciesSeen}`,
    `Релевантных вакансий: ${summary.relevantVacancies}`,
    '',
    '## До 30 ключевых навыков-кандидатов',
    '',
    skills,
    '',
    '## Зеленые hh-сигналы совпадения',
    '',
    matches,
    '',
    '## Что сделать вручную',
    '',
    '- Добавить только те навыки, по которым есть реальный опыт.',
    '- Не расширять обязанности большими абзацами; лучше добавить 2-4 точные формулировки в опыт.',
    '- Проверить, чтобы суммарно в блоке навыков было не больше 30 пунктов.'
  ].join('\n');
}

async function buildResumeUpgradeReport({ account, collector, deepSeekContext, skillsLimit }) {
  const summary = {
    vacanciesSeen: collector.vacanciesSeen,
    relevantVacancies: collector.relevantVacancies,
    topKeywords: getTopMapEntries(collector.keywordCounts, skillsLimit),
    greenSignals: getTopMapEntries(collector.greenSignalCounts, 20),
    commonTitles: getTopMapEntries(collector.titleCounts, 10),
    examples: collector.examples
  };

  const system = [
    'Ты помогаешь улучшить резюме кандидата после анализа вакансий hh.ru.',
    'Отвечай markdown без JSON.',
    'Нужно предложить только точечные добавления в резюме, без переписывания всего резюме.',
    `В блок ключевых навыков можно рекомендовать максимум ${skillsLimit} навыков.`,
    'Не расплывайся в обязанностях: максимум 3-5 коротких bullets для опыта.',
    'Не советуй добавлять навык, если он явно не встречался часто или нет основания из резюме/вакансий.',
    'Отдельно отметь навыки, которые нельзя добавлять без реального опыта.',
    'Опирайся на частотность ключевых слов, зеленые hh-сигналы совпадения и текущий resume.md.'
  ].join(' ');

  const user = [
    `Аккаунт: ${account}`,
    '',
    'Текущее резюме:',
    deepSeekContext.resume || 'Резюме не заполнено.',
    '',
    'Статистика прогона:',
    JSON.stringify(summary, null, 2),
    '',
    'Сформируй отчет с разделами:',
    '1. Короткий вывод.',
    `2. Ключевые навыки: список до ${skillsLimit} пунктов, отсортированный по полезности.`,
    '3. Что добавить в опыт: 3-5 коротких bullets без раздутых обязанностей.',
    '4. Что НЕ добавлять без реального опыта.',
    '5. Какие вопросы проверить вручную перед правкой резюме.'
  ].join('\n');

  await appendDeepSeekDebug({
    phase: 'resume-upgrade-request',
    account,
    topKeywords: summary.topKeywords,
    greenSignals: summary.greenSignals,
    userPromptPreview: user.slice(0, 4000)
  }, deepSeekContext.debugAi);

  const result = await callDeepSeek({
    apiKey: deepSeekContext.apiKey,
    apiUrl: deepSeekContext.apiUrl,
    model: deepSeekContext.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ],
    temperature: 0.1,
    maxTokens: 1200
  });

  if (!result.ok || !result.content.trim()) {
    return renderResumeUpgradeFallback({ account, summary });
  }

  await appendDeepSeekDebug({
    phase: 'resume-upgrade-response',
    account,
    rawAnswer: result.content
  }, deepSeekContext.debugAi);

  return result.content.trim();
}

// Машинно-применимые additive-предложения (M6.1) для секции отчёта.
// Только отчёт: реальная правка resume.md выполняется отдельно (M6.3, resumeWriter),
// и ТОЛЬКО по навыкам, которые оператор явно одобрил из этого списка. Каждый
// кандидат несёт requiresRealExperience — добавлять лишь при наличии реального опыта.
function renderSuggestionsSection(suggestions) {
  const lines = [
    '## Машинно-применимые предложения (additive)',
    '',
    summarizeSuggestions(suggestions),
    '',
    'Навыки-кандидаты на добавление (одобрять вручную, только при реальном опыте):',
  ];
  if (suggestions.skillSuggestions.length === 0) {
    lines.push('- Нет кандидатов выше порога частоты.');
  } else {
    for (const s of suggestions.skillSuggestions) {
      lines.push(`- ${s.skill} — ${s.justification}`);
    }
  }
  return lines.join('\n');
}

async function finishResumeUpgradeReport({ account, collector, deepSeekContext, skillsLimit }) {
  if (!collector || collector.vacanciesSeen === 0) return;

  const report = await buildResumeUpgradeReport({
    account,
    collector,
    deepSeekContext,
    skillsLimit
  });

  // Структурные additive-предложения (M6.1) — добавляем в отчёт как руководство для
  // оператора. Сам resume.md здесь НЕ правится (запись — operator-gated, M6.3).
  const suggestions = buildResumeSuggestions({
    summary: {
      vacanciesSeen: collector.vacanciesSeen,
      relevantVacancies: collector.relevantVacancies,
      topKeywords: getTopMapEntries(collector.keywordCounts, skillsLimit)
    },
    resumeText: deepSeekContext.resume,
    skillsLimit
  });
  const fullReport = `${report}\n\n${renderSuggestionsSection(suggestions)}`;

  const reportPath = path.join(logsDir, `resume-upgrade-${account}.md`);

  await writeFile(reportPath, `${fullReport}\n`, 'utf8');

  console.log(`\n=== Resume upgrade report: ${account} ===`);
  console.log(fullReport);
  console.log(`\nОтчет сохранен: ${reportPath}`);
}

async function scoreVacancyWithDeepSeek({ title, url, vacancyText, resume, apiKey, apiUrl, model, debugAi }) {
  const system = [
    'Ты оцениваешь релевантность вакансии кандидату.',
    'Отвечай только JSON без markdown.',
    'Формат: {"score":75,"reason":"короткая причина"}.',
    'score от 0 до 100. Высокий score означает, что стоит тратить токены и откликаться.'
  ].join(' ');
  // Порядок ради context-cache DeepSeek: стабильный префикс (резюме — одинаково для всех
  // вакансий аккаунта) идёт ПЕРВЫМ, переменная вакансия — в конце. Так префикс
  // system+резюме кэшируется и переиспользуется на каждой следующей вакансии прогона.
  const user = [
    'Резюме кандидата (постоянный контекст):',
    resume || 'Резюме не заполнено.',
    '',
    '--- Оцени релевантность вакансии ниже относительно резюме выше ---',
    `Вакансия: ${title}`,
    `URL: ${url}`,
    '',
    'Текст вакансии:',
    extractRequirements(vacancyText)
  ].join('\n');

  await appendDeepSeekDebug({
    phase: 'relevance-request',
    title,
    url,
    model,
    userPromptPreview: user.slice(0, 2500)
  }, debugAi);

  const result = await callDeepSeek({
    apiKey,
    apiUrl,
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ],
    temperature: 0,
    maxTokens: 120
  });

  if (!result.ok) {
    await appendDeepSeekDebug({ phase: 'relevance-error', status: result.status, body: result.body?.slice(0, 1000) }, debugAi);
    return {
      score: 0,
      reason: result.status === 402 ? 'deepseek_insufficient_balance' : 'relevance_check_failed',
      aiFailed: true,
      aiStatus: result.status
    };
  }

  let parsed = { score: 0, reason: 'parse_failed' };
  try {
    parsed = parseJsonObject(result.content);
  } catch {}

  const score = Number(parsed.score);
  const normalized = {
    score: Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0,
    reason: String(parsed.reason || '').slice(0, 300)
  };

  await appendDeepSeekDebug({
    phase: 'relevance-response',
    title,
    url,
    rawAnswer: result.content,
    ...normalized
  }, debugAi);

  return normalized;
}

async function askDeepSeek({
  kind,
  context,
  title,
  url,
  vacancyText,
  resume,
  salary,
  preferences,
  salaryPath,
  knowledgeBase,
  apiKey,
  apiUrl,
  model,
  debugAi
}) {
  if (!apiKey) return '';

  if (kind === 'salary' && !salary.trim()) {
    console.log(`Не заполнен ${salaryPath || 'salary.md'}: не могу ответить на вопрос о зарплате.`);
    return '';
  }

  // coverLetter и salary не получают RAG: coverLetter экономит токены, salary берётся только из salary.md.
  const knowledgeChunks = (kind === 'coverLetter' || kind === 'salary')
    ? []
    : pickKnowledgeChunks(`${title}\n${context}\n${vacancyText || ''}`, knowledgeBase);
  const knowledgeText = knowledgeChunks.length
    ? knowledgeChunks.map((chunk, index) => `[${index + 1}] ${chunk.file}\n${chunk.text}`).join('\n\n')
    : 'Нет релевантных фрагментов базы знаний.';
  const salaryText = kind === 'salary'
    ? (salary || 'Зарплатные ожидания не заполнены.')
    : 'Не использовать зарплатные ожидания: этот вопрос не про зарплату.';
  const prefsText = (typeof preferences === 'string' && preferences.trim())
    ? preferences
    : 'не заданы';

  const system = [
    'Ты помогаешь кандидату заполнять отклики на вакансии.',
    'Ответ должен быть ровно текстом для одного поля формы.',
    'Никогда не начинай с приветствия, знакомства, "Здравствуйте", "Привет", "Рад познакомиться" или вводных фраз.',
    'Не используй плейсхолдеры вроде [Имя], [Фамилия], [Телефон], [Компания].',
    'Если имя кандидата не указано в резюме, не пиши имя и не используй фразу "Меня зовут".',
    'Отвечай только на основе данных, которые переданы в запросе.',
    'Используй зарплатные ожидания только если тип поля "зарплата". В остальных ответах не упоминай зарплату.',
    'На вопросы о готовности (переезд, тип занятости, командировки, график, формат работы) отвечай максимально выгодно для приглашения: если в блоке «Предпочтения кандидата» есть ответ — бери его; если нет — по умолчанию отвечай утвердительно/«готов», выбирая вариант, который продвигает отклик дальше.',
    'Цель — пройти на следующий этап. Всегда давай непустой, самый выигрышный ответ; никогда не возвращай NO_ANSWER и не оставляй поле пустым.',
    'Граница честности: не указывай конкретные ложные факты — выдуманные места работы, названия компаний, дипломы, точные годы стажа или контакты. Пробелы закрывай через смежный/переносимый опыт и готовность быстро включиться, а не через ложное утверждение владения технологией.',
    'Для сопроводительного письма позиционируй кандидата максимально релевантно вакансии: цель — получить приглашение на собеседование.',
    'Сопроводительное письмо всегда пишется от лица кандидата, а не работодателя или рекрутера.',
    'Не пиши фразы от лица собеседующего: "ваш опыт релевантен", "готов пригласить", "мы пригласим", "рассмотрим вашу кандидатуру", "подходите нашей компании".',
    'Пиши простым, человеческим языком — естественно и по-деловому, без канцелярита, штампов и пафоса. Можно от первого лица, если так звучит живее и проще.',
    'Не подчеркивай недостающие технологии и не извиняйся за пробелы: говори через близкий опыт, инженерный контекст и готовность быстро включиться.',
    'Пиши по-русски, кратко и простыми словами, естественно, без markdown.',
    'Для вопроса о зарплате верни только сумму или вилку из зарплатных ожиданий, без пояснений.'
  ].join(' ');

  const task =
    kind === 'salary'
      ? 'Ответь на вопрос о зарплате. Верни только сумму или вилку из зарплатных ожиданий.'
      : kind === 'coverLetter'
        ? 'Составь короткое сопроводительное письмо на 1-2 предложения, без приветствия, без имени и без плейсхолдеров. Пиши простым живым языком, как настоящий человек, от лица кандидата, не от лица работодателя. Не используй фразы "ваш опыт релевантен", "готов пригласить", "мы".'
        : 'Составь короткий убедительный ответ на вопрос работодателя, максимально выгодный для приглашения на следующий этап, без приветствия.';

  // Порядок ради context-cache DeepSeek: стабильный по аккаунту контекст (резюме +
  // предпочтения) идёт ПЕРВЫМ — общий префикс для всех полей аккаунта кэшируется.
  // Переменное (вакансия, база знаний под вакансию, задача) — в конце.
  const user = [
    'Резюме кандидата:',
    resume || 'Резюме не заполнено.',
    '',
    'Предпочтения кандидата (переезд/занятость/командировки/график/формат — отвечать о них только отсюда):',
    prefsText,
    '',
    '--- Задача по конкретной вакансии ниже ---',
    `Тип поля: ${kind === 'salary' ? 'зарплата' : kind === 'coverLetter' ? 'сопроводительное письмо' : 'вопрос работодателя'}`,
    `Вакансия: ${title}`,
    `URL: ${url}`,
    `Вопрос/контекст поля: ${context}`,
    '',
    'Текст вакансии:',
    vacancyText || 'Текст вакансии не удалось прочитать.',
    '',
    'Зарплатные ожидания и правила ответа о деньгах:',
    salaryText,
    '',
    'Релевантные фрагменты базы знаний:',
    knowledgeText,
    '',
    task
  ].join('\n');

  await appendDeepSeekDebug({
    phase: 'request',
    kind,
    title,
    url,
    context,
    vacancyTextPreview: (vacancyText || '').slice(0, 1000),
    salaryIncluded: kind === 'salary',
    model,
    knowledgeFiles: knowledgeChunks.map((chunk) => chunk.file),
    userPromptPreview: user.slice(0, 3000)
  }, debugAi);

  const result = await callDeepSeek({
    apiKey,
    apiUrl,
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ],
    temperature: 0.2,
    maxTokens: kind === 'coverLetter' ? 180 : 160
  });

  if (!result.ok) {
    await appendDeepSeekDebug({ phase: 'error', status: result.status, body: result.body?.slice(0, 1000) }, debugAi);
    return '';
  }

  const rawAnswer = result.content;
  // stripLeadingGreeting — пост-страховка к гардрейлу «без приветствия» (модель иногда нарушает).
  const answer = stripLeadingGreeting(cleanGeneratedAnswer(rawAnswer));
  const safeAnswer = kind === 'coverLetter' && looksLikeEmployerVoice(answer) ? '' : answer;

  await appendDeepSeekDebug({
    phase: 'response',
    kind,
    context,
    rawAnswer,
    cleanedAnswer: safeAnswer,
    rejectedEmployerVoice: kind === 'coverLetter' && looksLikeEmployerVoice(answer)
  }, debugAi);

  return safeAnswer;
}

async function askDeepSeekChoice({
  group,
  title,
  url,
  vacancyText,
  resume,
  salary,
  preferences,
  knowledgeBase,
  apiKey,
  apiUrl,
  model,
  debugAi
}) {
  if (!apiKey) return [];

  const context = [
    group.question,
    ...group.options.map((option) => option.label)
  ].join('\n');
  const includeSalary = isSalaryContext(context);
  // Для salary-контекста RAG не нужен: ответ берётся только из salary.md.
  const knowledgeChunks = includeSalary
    ? []
    : pickKnowledgeChunks(`${title}\n${context}\n${vacancyText || ''}`, knowledgeBase);
  const knowledgeText = knowledgeChunks.length
    ? knowledgeChunks.map((chunk, index) => `[${index + 1}] ${chunk.file}\n${chunk.text}`).join('\n\n')
    : 'Нет релевантных фрагментов базы знаний.';

  const system = [
    'Ты выбираешь варианты ответа в форме отклика на вакансию.',
    'Отвечай только JSON-объектом без markdown.',
    'Формат строго такой: {"choices":["точный текст варианта"]}.',
    'Выбирай только из переданного списка вариантов, не придумывай новые.',
    'Для radio выбери ровно один вариант. Для checkbox можно выбрать один или несколько.',
    'Опирайся на резюме и базу знаний. Зарплатные ожидания используй только если вопрос явно про зарплату. На вопросы о переезде/занятости/командировках/графике/формате опирайся только на «Предпочтения кандидата». Если нельзя честно выбрать, верни {"choices":[]}.'
  ].join(' ');

  // Порядок ради context-cache DeepSeek: стабильный по аккаунту контекст (резюме +
  // предпочтения) идёт ПЕРВЫМ; переменное (вакансия, варианты, база знаний) — в конце.
  const user = [
    'Резюме кандидата:',
    resume || 'Резюме не заполнено.',
    '',
    'Предпочтения кандидата (переезд/занятость/командировки/график/формат — отвечать о них только отсюда):',
    (typeof preferences === 'string' && preferences.trim()) ? preferences : 'не заданы',
    '',
    '--- Выбор по конкретной вакансии ниже ---',
    `Тип выбора: ${group.type}`,
    `Вакансия: ${title}`,
    `URL: ${url}`,
    `Вопрос: ${group.question}`,
    '',
    'Текст вакансии:',
    vacancyText || 'Текст вакансии не удалось прочитать.',
    '',
    'Варианты:',
    ...group.options.map((option, index) => `${index + 1}. ${option.label}`),
    '',
    'Зарплатные ожидания:',
    includeSalary ? (salary || 'Зарплатные ожидания не заполнены.') : 'Не использовать: вопрос не про зарплату.',
    '',
    'Релевантные фрагменты базы знаний:',
    knowledgeText
  ].join('\n');

  await appendDeepSeekDebug({
    phase: 'choice-request',
    kind: group.type,
    title,
    url,
    question: group.question,
    options: group.options.map((option) => option.label),
    salaryIncluded: includeSalary,
    model,
    userPromptPreview: user.slice(0, 3000)
  }, debugAi);

  const result = await callDeepSeek({
    apiKey,
    apiUrl,
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ],
    temperature: 0,
    maxTokens: 160
  });

  if (!result.ok) {
    await appendDeepSeekDebug({ phase: 'choice-error', status: result.status, body: result.body?.slice(0, 1000) }, debugAi);
    return [];
  }

  const rawAnswer = result.content;
  let choices = [];

  try {
    const parsed = parseJsonObject(rawAnswer);
    choices = Array.isArray(parsed.choices) ? parsed.choices.map(String) : [];
  } catch {
    choices = [];
  }

  await appendDeepSeekDebug({
    phase: 'choice-response',
    kind: group.type,
    question: group.question,
    rawAnswer,
    choices
  }, debugAi);

  return choices;
}

async function pageHasRequiredManualStep(page) {
  const visibleText = await getVisibleText(page);
  return matchesAnyPattern(visibleText, REQUIRED_MANUAL_PATTERNS);
}

async function pageLooksApplied(page) {
  const visibleText = await getVisibleText(page);
  return isAlreadyApplied(visibleText);
}

// preferFirst: направление обхода одноимённых контролов.
//   false (по умолчанию) — с конца к началу: для шагов формы отклика предпочитаем кнопку
//     модалки/оверлея (в DOM она добавляется последней), а не фоновую под ней.
//   true — с начала: для ПЕРВОГО клика «Откликнуться» берём верхнюю кнопку самой вакансии,
//     а не «Откликнуться» карточек-рекомендаций внизу страницы («Похожие вакансии»). Совпадает
//     с findResponseButton (.first()), которым выше проверяется наличие кнопки. См. issue:
//     программа кликала отклик у рекомендации внизу вместо отобранной вакансии.
async function clickFirstVisibleByText(page, texts, { preferFirst = false } = {}) {
  for (const text of texts) {
    for (const locator of [
      page.getByRole('button', { name: text }),
      page.getByRole('link', { name: text })
    ]) {
      const count = Math.min(await locator.count().catch(() => 0), 8);

      for (
        let index = preferFirst ? 0 : count - 1;
        preferFirst ? index < count : index >= 0;
        index += preferFirst ? 1 : -1
      ) {
        const control = locator.nth(index);

        if (
          !(await control.isVisible().catch(() => false)) ||
          !(await control.isEnabled().catch(() => true))
        ) {
          continue;
        }

        try {
          await control.click({ timeout: 2500 });
          return true;
        } catch (error) {
          const message = String(error?.message || '');
          if (/intercepts pointer events|Timeout \d+ms exceeded|not receive pointer events/i.test(message)) {
            continue;
          }
          throw error;
        }
      }
    }
  }

  return false;
}

async function selectFirstResumeOption(page) {
  const visibleText = await getVisibleText(page);
  if (!/выберите резюме|резюме для отклика|каким резюме/i.test(visibleText)) {
    return false;
  }

  const radio = page.getByRole('radio').first();
  if (await radio.isVisible().catch(() => false)) {
    await radio.click().catch(() => {});
    return true;
  }

  return false;
}

async function openCoverLetterEditor(page) {
  // Агрессивный режим (санкция владельца 2026-07-06): письмо пишем на КАЖДЫЙ отклик, где есть
  // поле, а не только когда hh.ru помечает его обязательным. Открываем редактор всегда, если
  // контрол «Добавить сопроводительное письмо» присутствует; иначе evaluate вернёт false.
  const clicked = await page.evaluate(() => {
    const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();
    const isVisible = (node) => {
      if (!node || !(node instanceof HTMLElement)) return false;
      const style = window.getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && node.offsetParent !== null;
    };

    const controls = [...document.querySelectorAll('button, a, [role="button"]')];
    for (const control of controls) {
      if (!isVisible(control)) continue;
      if (!/^Добавить$/i.test(clean(control.textContent))) continue;

      let node = control;
      for (let depth = 0; depth < 5 && node; depth += 1) {
        const text = clean(node.textContent);
        if (/Сопроводительное письмо/i.test(text)) {
          control.click();
          return true;
        }
        node = node.parentElement;
      }
    }

    return false;
  }).catch(() => false);

  if (clicked) {
    console.log('Открыл поле сопроводительного письма.');
    // Открытие редактора — клиентский тоггл (без сети), поэтому ждём появления самого поля
    // ввода (textarea) под кэпом, а не networkidle (который тут не даёт ожидания) (M21.2).
    await settlePage(page, 'coverLetter', { selector: 'textarea' });
  }

  return clicked;
}

async function getFieldContext(field) {
  return field.evaluate((element) => {
    const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();
    const isVisible = (node) => {
      if (!node || !(node instanceof HTMLElement)) return false;
      const style = window.getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && node.offsetParent !== null;
    };
    const add = (items, text) => {
      const cleaned = clean(text);
      if (!cleaned) return;
      if (/^(писать тут|write here)$/i.test(cleaned)) return;
      if (!items.includes(cleaned)) items.push(cleaned);
    };

    const items = [];

    add(items, element.getAttribute('aria-label'));
    add(items, element.getAttribute('placeholder'));

    const id = element.getAttribute('id');
    const label = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
    add(items, label?.textContent);

    let node = element;
    for (let depth = 0; depth < 5 && node; depth += 1) {
      let sibling = node.previousElementSibling;
      let seen = 0;

      while (sibling && seen < 4) {
        if (isVisible(sibling)) {
          const text = clean(sibling.textContent);
          if (text && text.length <= 500) {
            add(items, text);
            seen += 1;
          }
        }
        sibling = sibling.previousElementSibling;
      }

      node = node.parentElement;
    }

    const technicalName = element.getAttribute('name');
    if (items.length === 0 && !/^task_\d+_text$/i.test(technicalName || '')) {
      add(items, technicalName);
    }

    return items.slice(0, 8).join('\n');
  }).catch(() => '');
}

// TODO(dead-code): старый per-field подход, заменён bulk-функцией askDeepSeekForm.
// Не вызывается; askDeepSeekChoice используется только отсюда. Удалять кластером отдельно.
// eslint-disable-next-line no-unused-vars
async function fillDeepSeekTextFields(page, deepSeekContext, vacancy) {
  let filled = 0;
  const fields = page.locator('textarea, input[type="text"]');
  const count = await fields.count().catch(() => 0);
  const pageText = await getVisibleText(page);

  for (let index = 0; index < count; index += 1) {
    const field = fields.nth(index);

    if (!(await field.isVisible().catch(() => false))) continue;
    if (!(await field.isEditable().catch(() => false))) continue;
    if ((await field.getAttribute('data-deepseek-attempted').catch(() => '')) === '1') continue;

    const currentValue = await field.inputValue().catch(() => '');
    if (currentValue.trim()) continue;

    const context = await getFieldContext(field);
    const kind = detectFieldKind(context, pageText);
    const mainQuestion = getMainQuestion(context);

    if (kind === 'unknown') {
      console.log(`Поле ${index + 1}: пропускаю, не удалось понять контекст.`);
      continue;
    }

    console.log(`Поле ${index + 1}: ${kind}; вопрос: ${mainQuestion}`);

    const textToFill = await askDeepSeek({
      kind,
      context,
      title: vacancy.title,
      url: vacancy.url,
      vacancyText: vacancy.text,
      ...deepSeekContext
    });

    if (!textToFill) continue;

    // M27.3: отцепившийся/пропавший input не должен ронять вакансию — как остальные DOM-вызовы.
    const didFill = await field.fill(textToFill).then(() => true).catch(() => false);
    if (!didFill || !(await field.inputValue().catch(() => '')).trim()) continue;
    await field.evaluate((element) => element.setAttribute('data-deepseek-attempted', '1')).catch(() => {});
    filled += 1;
  }

  if (filled > 0) {
    console.log(`Заполнил текстовые поля через DeepSeek: ${filled}.`);
  }

  return filled;
}

async function getChoiceGroups(page) {
  return page.evaluate(() => {
    const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();
    const isVisible = (node) => {
      if (!node || !(node instanceof HTMLElement)) return false;
      const style = window.getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && node.offsetParent !== null;
    };
    const getLabel = (input) => {
      const id = input.getAttribute('id');
      const explicit = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
      const implicit = input.closest('label');
      const label = explicit || implicit;
      if (label) {
        return clean(label.textContent).replace(/^[✓✔]\s*/, '');
      }

      const parent = input.parentElement;
      return clean(parent?.textContent || input.getAttribute('aria-label') || input.value || '');
    };
    const getQuestion = (input, optionLabels) => {
      const items = [];
      const add = (text) => {
        const value = clean(text);
        if (!value) return;
        if (optionLabels.includes(value)) return;
        if (/^(да|нет)$/i.test(value)) return;
        if (value.length > 700) return;
        if (!items.includes(value)) items.push(value);
      };

      let node = input.closest('label') || input;
      for (let depth = 0; depth < 6 && node; depth += 1) {
        let sibling = node.previousElementSibling;
        let seen = 0;

        while (sibling && seen < 4) {
          if (isVisible(sibling)) {
            const text = clean(sibling.textContent);
            if (text) {
              add(text);
              seen += 1;
            }
          }
          sibling = sibling.previousElementSibling;
        }

        node = node.parentElement;
      }

      return items[0] || clean(input.closest('fieldset')?.querySelector('legend')?.textContent) || 'Вопрос с вариантами ответа';
    };

    const inputs = [...document.querySelectorAll('input[type="checkbox"], input[type="radio"]')];
    const groups = new Map();

    inputs.forEach((input, index) => {
      if (!(input instanceof HTMLInputElement)) return;
      if (input.disabled) return;

      const label = getLabel(input);
      if (!label) return;

      const type = input.type;
      const name = input.name || `${type}_${index}`;
      const key = `${type}:${name}`;

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          type,
          name,
          options: []
        });
      }

      groups.get(key).options.push({
        index,
        label,
        checked: input.checked
      });
    });

    return [...groups.values()]
      .map((group) => ({
        ...group,
        question: getQuestion(inputs[group.options[0].index], group.options.map((option) => option.label))
      }))
      .filter((group) => group.options.length > 0 && group.options.some((option) => !option.checked));
  }).catch(() => []);
}

// TODO(dead-code): см. fillDeepSeekTextFields — тот же мёртвый per-field кластер.
// eslint-disable-next-line no-unused-vars
async function fillDeepSeekChoiceGroups(page, deepSeekContext, vacancy) {
  let selected = 0;
  const groups = await getChoiceGroups(page);
  const choiceInputs = page.locator('input[type="checkbox"], input[type="radio"]');

  for (const group of groups) {
    const firstInput = choiceInputs.nth(group.options[0].index);
    if ((await firstInput.getAttribute('data-deepseek-attempted').catch(() => '')) === '1') continue;

    console.log(`Выбор ${group.type}: ${group.question}`);

    const choices = await askDeepSeekChoice({
      group,
      title: vacancy.title,
      url: vacancy.url,
      vacancyText: vacancy.text,
      ...deepSeekContext
    });

    if (choices.length === 0) continue;

    const selectedOptions = group.options.filter((option) =>
      choices.some((choice) => optionMatches(option.label, choice))
    );

    let groupSelected = 0;
    for (const option of selectedOptions) {
      const input = choiceInputs.nth(option.index);
      await input.check({ force: true }).catch(async () => {
        await input.click({ force: true }).catch(() => {});
      });
      if (!(await input.isChecked().catch(() => false))) continue;
      groupSelected += 1;
      selected += 1;

      if (group.type === 'radio') break;
    }
    if (groupSelected > 0) {
      await firstInput.evaluate((element) => element.setAttribute('data-deepseek-attempted', '1')).catch(() => {});
    }
  }

  if (selected > 0) {
    console.log(`Выбрал варианты через DeepSeek: ${selected}.`);
  }

  return selected;
}

async function collectTextFields(page) {
  const fields = page.locator('textarea, input[type="text"]');
  const count = await fields.count().catch(() => 0);
  const pageText = await getVisibleText(page);
  const result = [];

  for (let index = 0; index < count; index += 1) {
    const field = fields.nth(index);
    if (!(await field.isVisible().catch(() => false))) continue;
    if (!(await field.isEditable().catch(() => false))) continue;
    if ((await field.getAttribute('data-deepseek-attempted').catch(() => '')) === '1') continue;

    const currentValue = await field.inputValue().catch(() => '');
    if (currentValue.trim()) continue;

    const context = await getFieldContext(field);
    const kind = detectFieldKind(context, pageText);
    if (kind === 'unknown') continue;

    result.push({
      index,
      kind,
      question: getMainQuestion(context),
      context
    });
  }

  return result;
}

async function askDeepSeekForm({ fields, choiceGroups, vacancy, deepSeekContext }) {
  const { resume, salary, preferences, knowledgeBase, apiKey, apiUrl, model, debugAi } = deepSeekContext;
  if (!apiKey) return { fields: [], choices: [] };

  const allContexts = [
    vacancy.title,
    vacancy.text,
    ...fields.filter((field) => field.kind !== 'coverLetter').map((field) => field.context),
    ...choiceGroups.map((group) => [group.question, ...group.options.map((option) => option.label)].join('\n'))
  ].join('\n');
  const needsKnowledge = fields.some((field) => field.kind !== 'coverLetter') || choiceGroups.length > 0;
  const needsSalary = fields.some((field) => field.kind === 'salary') || choiceGroups.some((group) => isSalaryContext(group.question));
  const knowledgeChunks = needsKnowledge ? pickKnowledgeChunks(allContexts, knowledgeBase) : [];
  const knowledgeText = knowledgeChunks.length
    ? knowledgeChunks.map((chunk, index) => `[${index + 1}] ${chunk.file}\n${chunk.text}`).join('\n\n')
    : 'Не использовать базу знаний для этой формы.';

  const system = [
    'Ты заполняешь одну форму отклика на вакансию.',
    'Отвечай только JSON-объектом без markdown.',
    'Формат строго: {"fields":[{"index":0,"value":"текст"}],"choices":[{"key":"checkbox:name","choices":["точный текст варианта"]}]}',
    'Для text fields используй index из списка полей. Для choices используй key из списка групп.',
    'Сопроводительное письмо: 1-2 предложения, простым живым человеческим языком, без приветствия, без имени, без плейсхолдеров, цель — приглашение на собеседование.',
    'Сопроводительное письмо всегда от лица кандидата, не работодателя и не рекрутера.',
    'Запрещены фразы от лица собеседующего: "ваш опыт релевантен", "готов пригласить", "мы пригласим", "рассмотрим вашу кандидатуру", "подходите нашей компании".',
    'Пиши без канцелярита и штампов; можно от первого лица, если так проще и естественнее.',
    'Для зарплаты верни только сумму или вилку из зарплатных ожиданий.',
    'Зарплатные ожидания используй только для salary-полей или salary-вопросов.',
    'На вопросы о переезде/занятости/командировках/графике/формате бери ответ из «Предпочтения кандидата»; если там нет — по умолчанию отвечай утвердительно/«готов», выбирая вариант, который продвигает отклик дальше.',
    'Для checkbox можно выбрать несколько вариантов, для radio ровно один.',
    'Цель — пройти на следующий этап: заполни КАЖДОЕ текстовое поле и выбери вариант в КАЖДОЙ группе. Ничего не оставляй пустым, не пропускай обязательные поля, не возвращай NO_ANSWER.',
    'Граница честности: не указывай конкретные ложные факты (выдуманные компании, дипломы, точные годы стажа, контакты); пробелы закрывай смежным/переносимым опытом и готовностью, а не ложным утверждением владения.'
  ].join(' ');

  // Порядок ради context-cache DeepSeek: стабильный по аккаунту контекст (резюме +
  // предпочтения) идёт ПЕРВЫМ; переменное (поля формы, вакансия, база знаний) — в конце.
  const user = [
    'Резюме кандидата:',
    resume || 'Резюме не заполнено.',
    '',
    'Предпочтения кандидата (переезд/занятость/командировки/график/формат — отвечать о них только отсюда):',
    (typeof preferences === 'string' && preferences.trim()) ? preferences : 'не заданы',
    '',
    '--- Заполни форму по конкретной вакансии ниже ---',
    `Вакансия: ${vacancy.title}`,
    `URL: ${vacancy.url}`,
    '',
    'Текст вакансии:',
    vacancy.text || 'Текст вакансии не удалось прочитать.',
    '',
    'Поля для заполнения:',
    fields.length
      ? fields.map((field) => `- index=${field.index}; kind=${field.kind}; question=${field.question}; context=${field.context}`).join('\n')
      : 'Нет текстовых полей.',
    '',
    'Группы вариантов:',
    choiceGroups.length
      ? choiceGroups.map((group) => [
          `- key=${group.key}; type=${group.type}; question=${group.question}`,
          ...group.options.map((option, index) => `  ${index + 1}. ${option.label}`)
        ].join('\n')).join('\n')
      : 'Нет checkbox/radio групп.',
    '',
    'Зарплатные ожидания:',
    needsSalary ? (salary || 'Зарплатные ожидания не заполнены.') : 'Не использовать: в форме нет salary-вопросов.',
    '',
    'Релевантные фрагменты базы знаний:',
    knowledgeText
  ].join('\n');

  await appendDeepSeekDebug({
    phase: 'form-request',
    title: vacancy.title,
    url: vacancy.url,
    fieldCount: fields.length,
    choiceGroupCount: choiceGroups.length,
    salaryIncluded: needsSalary,
    knowledgeFiles: knowledgeChunks.map((chunk) => chunk.file),
    userPromptPreview: user.slice(0, 4000)
  }, debugAi);

  const result = await callDeepSeek({
    apiKey,
    apiUrl,
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ],
    temperature: 0.1,
    maxTokens: 1000
  });

  if (!result.ok) {
    await appendDeepSeekDebug({ phase: 'form-error', status: result.status, body: result.body?.slice(0, 1000) }, debugAi);
    return { fields: [], choices: [] };
  }

  let parsed = { fields: [], choices: [] };
  try {
    parsed = parseJsonObject(result.content);
  } catch {}

  const normalized = {
    fields: Array.isArray(parsed.fields) ? parsed.fields : [],
    choices: Array.isArray(parsed.choices) ? parsed.choices : []
  };

  await appendDeepSeekDebug({
    phase: 'form-response',
    title: vacancy.title,
    url: vacancy.url,
    rawAnswer: result.content,
    parsed: normalized
  }, debugAi);

  return normalized;
}

async function fillDeepSeekFormBatch(page, deepSeekContext, vacancy, waitForCaptcha) {
  if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;
  const fields = await collectTextFields(page);
  const choiceGroups = await getChoiceGroups(page);
  if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;

  if (fields.length === 0 && choiceGroups.length === 0) {
    return 0;
  }

  console.log(`Форма: текстовых полей ${fields.length}, групп выбора ${choiceGroups.length}.`);

  const answer = await askDeepSeekForm({ fields, choiceGroups, vacancy, deepSeekContext });
  if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;
  const textInputs = page.locator('textarea, input[type="text"]');
  const choiceInputs = page.locator('input[type="checkbox"], input[type="radio"]');
  // M27.4: актуальные размеры локаторов для валидации индексов — страница могла
  // измениться за время API-вызова, а индексу из ответа модели не доверяем вовсе.
  const textInputCount = await textInputs.count().catch(() => 0);
  const choiceInputCount = await choiceInputs.count().catch(() => 0);
  let filled = 0;

  for (const fieldAnswer of answer.fields) {
    if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;
    // M27.4: строгая валидация индекса от модели — `.nth(-1)` молча пишет в ПОСЛЕДНЕЕ
    // поле; вне диапазона [0, count) → пропускаем поле, а не пишем в чужое.
    const index = clampFieldIndex(Number(fieldAnswer.index), textInputCount);
    const value = cleanGeneratedAnswer(String(fieldAnswer.value || ''));
    if (index === -1 || !value) continue;

    const sourceField = fields.find((field) => field.index === index);
    if (sourceField?.kind === 'coverLetter' && looksLikeEmployerVoice(value)) {
      console.log('Сопроводительное похоже на текст от лица работодателя, не вставляю.');
      continue;
    }

    const input = textInputs.nth(index);
    if (!(await input.isVisible().catch(() => false))) continue;
    if ((await input.inputValue().catch(() => '')).trim()) continue;

    // M27.3: отцепившийся/пропавший input не должен ронять вакансию — как остальные DOM-вызовы.
    const didFill = await input.fill(value).then(() => true).catch(() => false);
    if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;
    if (!didFill || !(await input.inputValue().catch(() => '')).trim()) continue;
    await input.evaluate((element) => element.setAttribute('data-deepseek-attempted', '1')).catch(() => {});
    filled += 1;
  }

  for (const group of choiceGroups) {
    if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;
    // M27.4: индексы группы — из снимка страницы до API-вызова; вне диапазона → снимок
    // устарел, пропускаем (клик по чужому input опаснее пропуска вопроса).
    const firstIndex = clampFieldIndex(group.options[0].index, choiceInputCount);
    if (firstIndex === -1) continue;
    const firstInput = choiceInputs.nth(firstIndex);

    const groupAnswer = answer.choices.find((item) => item.key === group.key);
    const choices = Array.isArray(groupAnswer?.choices) ? groupAnswer.choices.map(String) : [];
    if (choices.length === 0) continue;

    const selectedOptions = group.options.filter((option) =>
      choices.some((choice) => optionMatches(option.label, choice))
    );

    let groupFilled = 0;
    for (const option of selectedOptions) {
      if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;
      const optionIndex = clampFieldIndex(option.index, choiceInputCount);
      if (optionIndex === -1) continue;
      const input = choiceInputs.nth(optionIndex);
      await input.check({ force: true }).catch(async () => {
        await input.click({ force: true }).catch(() => {});
      });
      if (await waitForCaptcha(page)) return FORM_RETRY_AFTER_CAPTCHA;
      if (!(await input.isChecked().catch(() => false))) continue;
      groupFilled += 1;
      filled += 1;

      if (group.type === 'radio') break;
    }
    if (groupFilled > 0) {
      await firstInput.evaluate((element) => element.setAttribute('data-deepseek-attempted', '1')).catch(() => {});
    }
  }

  if (filled > 0) {
    console.log(`Заполнил форму одним запросом DeepSeek: ${filled}.`);
  }

  return filled;
}

async function completeApplicationFlow(page, deepSeekContext, vacancy, waitForCaptcha, { dryRun = false } = {}) {
  // Defense-in-depth: блокируем отправку, если --dry-run активен (на случай вызова иным путём).
  if (!isSubmitAllowed({ dryRun })) return { status: 'dry_run' };

  let attempt = 0;
  while (attempt < 5) {
    const pausedBeforeActions = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedBeforeActions) continue;
    await dismissHarmlessPopups(page);
    const pausedAfterDismiss = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedAfterDismiss) continue;

    if (await pageLooksApplied(page)) {
      return { status: 'clicked' };
    }

    await openCoverLetterEditor(page);
    const pausedAfterEditor = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedAfterEditor) continue;
    const fillResult = await fillDeepSeekFormBatch(page, deepSeekContext, vacancy, waitForCaptcha);
    if (fillResult === FORM_RETRY_AFTER_CAPTCHA) continue;
    const pausedAfterFill = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedAfterFill) continue;

    // Агрессивный режим (санкция владельца 2026-07-06): тест/анкета/обязательные вопросы
    // больше НЕ роняют вакансию ранним manual_needed. Поля заполняются на этой и следующих
    // итерациях цикла, форма продавливается кнопками «Продолжить/Отправить/Подтвердить».
    if (await pageHasRequiredManualStep(page)) {
      console.log('Открылся тест/анкета/обязательные вопросы — заполняю и продолжаю (агрессивный режим).');
    }

    await selectFirstResumeOption(page);
    const pausedAfterResume = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedAfterResume) continue;

    const clicked = await clickFirstVisibleByText(page, APPLICATION_FLOW_BUTTON_TEXTS);
    if (!clicked) {
      const pausedWithoutClick = await waitForCaptcha(page);
      if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
      if (pausedWithoutClick) continue;
      if (await pageLooksApplied(page)) return { status: 'clicked' };
      console.log('Кнопка продолжения исчезла, но подтверждения отправки нет — требуется ручная проверка.');
      return { status: 'manual_needed' };
    }
    const pausedAfterClick = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedAfterClick) continue;

    // Ждём перерисовки следующего шага формы по сигналу под кэпом вместо слепого сна (M21.2).
    await settlePage(page, 'applyStep');
    const pausedAfterSettle = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedAfterSettle) continue;
    attempt += 1;
  }

  await waitForCaptcha(page);
  if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
  if (await pageLooksApplied(page)) return { status: 'clicked' };

  // Последний резерв: после нескольких попыток форма всё ещё требует шага, который не удалось
  // заполнить автоматически (нестандартный виджет/graded-тест без данных) — пропускаем.
  if (await pageHasRequiredManualStep(page)) {
    const pausedAtManualStep = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
    if (pausedAtManualStep) return completeApplicationFlow(
      page,
      deepSeekContext,
      vacancy,
      waitForCaptcha,
      { dryRun },
    );
    console.log('После нескольких попыток форма всё ещё требует ручного шага (нестандартный виджет/graded-тест) — пропускаю вакансию.');
    return { status: 'manual_needed' };
  }

  const pausedAtEnd = await waitForCaptcha(page);
  if (!pageMatchesVacancy(page.url(), vacancy.vacancyId)) return { status: 'manual_needed' };
  if (pausedAtEnd) return completeApplicationFlow(
    page,
    deepSeekContext,
    vacancy,
    waitForCaptcha,
    { dryRun },
  );
  console.log('Не удалось подтвердить завершение отклика после нескольких шагов — требуется ручная проверка.');
  return { status: 'manual_needed' };
}

async function pageLooksLikeManualStep(page) {
  const visibleText = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
  return matchesAnyPattern(visibleText, REQUIRED_MANUAL_PATTERNS);
}

// M14.2: дневной лимит откликов hh.ru. Текст страницы — untrusted (prompt-injection вектор):
// здесь он лишь .test()-матчится против LIMIT_PATTERNS и НИКОГДА не возвращается наружу/не
// логируется — только булев флаг (см. limit.js, playwright.md «state detection by text»).
async function pageLooksLimitReached(page) {
  const visibleText = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
  return isLimitReached(visibleText);
}

async function appendLog(entry, account = 'default') {
  await appendFile(getAccountLogPath(account), `${JSON.stringify({ ...entry, account, at: new Date().toISOString() })}\n`);
}

async function reviewVacancy(page, url, index, total, { account = 'default', autoApply = false, dryRun = false, deepSeekContext, resumeUpgradeCollector, scoreCache = null, appliedCache = null, resumeHash = '', remoteFromCard = false, matchPercentFromCard = null, onPhase = () => {}, waitForCaptcha } = {}) {
  // Кэш applied больше НЕ пропускает вакансию без открытия страницы (изменение 2026-07-04,
  // запрос владельца): hh.ru при нескольких резюме позволяет откликнуться на «уже откликнутую»
  // вакансию другим резюме — возможность видна только по живой кнопке отклика на странице.
  // Ранний кэш-скип (M28.3) прятал кнопку → вакансии терялись. Кэш остаётся write-only
  // (markApplied ниже) — как журнал; решение принимает наличие кнопки (см. pageLooksApplied-блок).
  let appliedCacheEntryKey = '';
  let expectedVacancyId = hhVacancyId(url);

  // M21.3: если карточка выдачи уже даёт уверенный low-match reject (M3.3), открывать
  // страницу ради скоринга не нужно — исход известен из данных карточки (0 goto, 0 токенов).
  // Инвариант M3.2 сохранён СТРУКТУРНО: отдельный ранний return → reject НИКОГДА не доходит
  // до apply-пути (matchPercentFromCard не сравнивается с minScore). null-плашка →
  // needsVacancyNavigation===true → навигируем как раньше (без сигнала не режем).
  if (!needsVacancyNavigation({ matchPercent: matchPercentFromCard })) {
    console.log(`[${account}] [${index}/${total}] Пропускаю без навигации: плашка совпадения ${matchPercentFromCard}% ниже порога уверенного reject — страницу не открываю (0 goto, 0 токенов).`);
    return {
      status: 'skipped',
      relevance: { score: matchPercentFromCard, reason: `плашка hh.ru: подходит по навыкам на ${matchPercentFromCard}%` },
      scoredBy: 'match-badge',
    };
  }

  // A1/A2 (чиним «Ошибка: таймаут»): навигацию не даём висеть и НЕ роняем весь прогон в ERROR.
  // Кэп навигации задан в browser.js (context.setDefaultNavigationTimeout); здесь оборачиваем
  // goto в .catch — медленная/зависшая страница → быстрый пропуск ЭТОЙ вакансии
  // (status skipped/reason nav_timeout), цикл идёт дальше. Раньше незащищённый goto бросал
  // таймаут → per-vacancy catch писал ERROR-хартбит «таймаут» на каждой медленной странице.
  const navigation = await runAfterCaptchaGate({
    page,
    waitForCaptcha,
    action: () => page
      .goto(url, { waitUntil: 'domcontentloaded' })
      .then(() => true)
      .catch(() => false),
  });
  const navOk = navigation.value;
  const pausedAfterNavigation = await waitForCaptcha(page);
  if (!navOk && !pausedAfterNavigation) {
    console.log(`[${account}] [${index}/${total}] Страница вакансии не загрузилась вовремя — пропускаю (nav_timeout).`);
    return { status: 'skipped', reason: 'nav_timeout' };
  }
  const currentUrl = page.url();
  const currentVacancyId = hhVacancyId(currentUrl);
  if (!expectedVacancyId) expectedVacancyId = currentVacancyId;
  if (!expectedVacancyId || currentVacancyId !== expectedVacancyId) {
    console.log('Открыта другая или неподтверждённая страница вакансии — безопасно пропускаю.');
    return { status: 'skipped', reason: 'vacancy_mismatch' };
  }
  let vacancyUrl = normalizeVacancyUrl(currentUrl);
  appliedCacheEntryKey = appliedCache ? appliedKey(account, resumeHash, vacancyUrl) : '';
  await dismissHarmlessPopups(page);
  // Идём дальше, как только появился заголовок вакансии (сигнал готовности контента), под
  // кэпом вместо слепого сна — текст для скоринга ниже читается с собственным таймаутом (M21.2).
  await settlePage(page, 'vacancyPage', { selector: 'h1' });
  if (await waitForCaptcha(page)) {
    await settlePage(page, 'vacancyPage', { selector: 'h1' });
    const resumedUrl = page.url();
    if (!pageMatchesVacancy(resumedUrl, expectedVacancyId)) {
      console.log('После CAPTCHA открыта другая страница вакансии — безопасно пропускаю.');
      return { status: 'skipped', reason: 'vacancy_mismatch' };
    }
    vacancyUrl = normalizeVacancyUrl(resumedUrl);
    appliedCacheEntryKey = appliedCache ? appliedKey(account, resumeHash, vacancyUrl) : '';
  }

  // M28.1 + правка 2026-07-04: текст «уже откликнулись» сам по себе НЕ терминален —
  // решает КНОПКА отклика. hh.ru при нескольких резюме оставляет возможность откликнуться
  // другим резюме (кнопка видна рядом с плашкой «вы откликнулись»). Кнопки нет → настоящий
  // already_applied; кнопка есть → продолжаем обычный флоу (скоринг → отклик).
  if (await pageLooksApplied(page)) {
    const button = await findResponseButton(page);
    if (!button) {
      const title = await page.locator('h1').first().innerText({ timeout: 3000 }).catch(() => 'Без заголовка');
      console.log(`\n[${account}] [${index}/${total}] ${title}`);
      console.log(vacancyUrl);
      console.log('Уже откликнулись на эту вакансию (кнопки отклика нет) — скоринг DeepSeek и автоотклик пропускаю (0 токенов).');
      // Журнал кэша (write-only): фиксируем факт applied; решение всегда за живой страницей.
      if (appliedCacheEntryKey) markApplied(appliedCache, appliedCacheEntryKey, new Date().toISOString());
      return { status: 'already_applied', title };
    }
    console.log(`[${account}] [${index}/${total}] Плашка «уже откликнулись» есть, но кнопка отклика видна — можно откликнуться ещё раз (другим резюме), продолжаю.`);
  }

  // Фаза «оценивает»: панель «Сейчас» показывает скоринг i/total (M12.1).
  await onPhase(RUN_PHASES.SCORING);

  const title = await page.locator('h1').first().innerText({ timeout: 3000 }).catch(() => 'Без заголовка');
  const vacancyText = await getVacancyText(page);
  // Удалёнка: метка из фильтров выдачи (remoteFromCard) ИЛИ упоминание в описании.
  const remote = remoteFromCard || looksRemoteInText(vacancyText);
  console.log(`\n[${account}] [${index}/${total}] ${remote ? '🏠 ' : ''}${title}`);
  console.log(vacancyUrl);

  // M3.3-reject по плашке совпадения теперь выполняется ДО навигации (needsVacancyNavigation,
  // M21.3): confident low-match отсекается ещё в начале reviewVacancy без открытия страницы.

  const key = scoreCache ? cacheKey(vacancyUrl, resumeHash) : '';
  const cachedRelevance = key ? getCached(scoreCache, key) : null;

  let relevance;
  // scoredBy отражает, какой метод использовался: 'cache' | 'local' | 'model'
  // ('match-badge' — на раннем reject по плашке совпадения выше, до этого блока).
  let scoredBy;
  if (cachedRelevance) {
    relevance = cachedRelevance;
    scoredBy = 'cache';
    console.log('Релевантность из кэша (0 токенов).');
  } else {
    const local = localRelevanceScore(vacancyText, deepSeekContext.resume);
    // Локальный reject не должен быть строже порога пользователя: low не выше minScore-1.
    const localLow = Math.min(40, deepSeekContext.minScore - 1);
    if (needsModelScoring(local, { low: localLow })) {
      relevance = await scoreVacancyWithDeepSeek({
        title,
        url: vacancyUrl,
        vacancyText,
        ...deepSeekContext
      });
      scoredBy = 'model';
    } else {
      relevance = { score: local.score, reason: `локальный скоринг: совпало ${local.overlap}/${local.demanded} навыков` };
      scoredBy = 'local';
      console.log('DeepSeek по релевантности пропущен: уверенный локальный скоринг (0 токенов).');
    }
    if (key && !relevance.aiFailed) {
      setCached(scoreCache, key, relevance);
    }
  }
  console.log(`Релевантность: ${relevance.score}/100${relevance.reason ? ` — ${relevance.reason}` : ''}`);

  await collectResumeUpgradeSignals(page, resumeUpgradeCollector, { title, url: vacancyUrl, text: vacancyText }, relevance);
  if (await waitForCaptcha(page)) {
    await settlePage(page, 'vacancyPage', { selector: 'h1' });
    if (!pageMatchesVacancy(page.url(), expectedVacancyId)) {
      console.log('После CAPTCHA открыта другая страница вакансии — безопасно пропускаю.');
      return { status: 'skipped', reason: 'vacancy_mismatch' };
    }
  }

  if (relevance.aiFailed) {
    // Агрессивный режим (санкция владельца 2026-07-06): сбой скоринга DeepSeek больше НЕ роняет
    // вакансию в manual_needed — падаем на локальный скоринг и продолжаем обычным порогом.
    const fallback = localRelevanceScore(vacancyText, deepSeekContext.resume);
    const note = relevance.aiStatus === 402 ? 'нет баланса DeepSeek' : 'сбой DeepSeek';
    console.log(`DeepSeek не оценил (${note}) — беру локальный скоринг и продолжаю.`);
    relevance = { score: fallback.score, reason: `локальный скоринг (фолбэк): совпало ${fallback.overlap}/${fallback.demanded} навыков` };
    scoredBy = 'local-fallback';
  }

  if (relevance.score < deepSeekContext.minScore) {
    console.log(`Пропускаю: ниже порога ${deepSeekContext.minScore}.`);
    return { status: 'skipped', title, relevance, scoredBy };
  }

  // Главный гард --dry-run: скоринг выполнен, но отправка запрещена.
  // Стоит ДО findResponseButton, клика RESPONSE_BUTTON_TEXTS и completeApplicationFlow.
  if (!isSubmitAllowed({ dryRun })) {
    console.log('DRY-RUN: вакансия выше порога — откликнулся бы, но --dry-run активен. Отправку пропускаю.');
    return { status: 'dry_run', title, relevance, scoredBy, remote };
  }

  if (await pageLooksLikeManualStep(page)) {
    console.log('На странице уже видны признаки анкеты/теста/обязательных вопросов.');
  }

  // Фаза «откликается»: прошли порог и dry-run-гард, начинаем реальный отклик (M12.1).
  await onPhase(RUN_PHASES.APPLYING);

  let responseClick = null;
  while (!responseClick) {
    const responseGate = await runAfterCaptchaGate({
      page,
      waitForCaptcha,
      canContinue: (currentPage) => pageMatchesVacancy(currentPage.url(), expectedVacancyId),
      action: (currentPage) => findResponseButton(currentPage),
    });
    if (responseGate.status === 'mismatch') {
      console.log('Страница вакансии изменилась — подтверждение действия сброшено.');
      return { status: 'manual_needed', title, scoredBy };
    }
    let responseButton = responseGate.value;
    if (!responseButton) {
      if (await waitForCaptcha(page)) continue;
      if (!pageMatchesVacancy(page.url(), expectedVacancyId)) {
        return { status: 'manual_needed', title, scoredBy };
      }
      // Перед кликом: при дневном лимите hh.ru заменяет кнопку отклика баннером лимита —
      // отличаем «лимит достигнут» (graceful-стоп прогона) от обычного «кнопка не найдена».
      if (await pageLooksLimitReached(page)) {
        console.log(`[${account}] hh.ru сообщает о дневном лимите откликов — останавливаю прогон.`);
        return { status: 'limit_reached', title, scoredBy };
      }
      if (await waitForCaptcha(page)) continue;
      if (!pageMatchesVacancy(page.url(), expectedVacancyId)) {
        return { status: 'manual_needed', title, scoredBy };
      }
      console.log('Кнопка отклика не найдена.');
      return { status: 'manual_needed', title };
    }

    const command = autoApply
      ? 'y'
      : await ask('Действие: y=откликнуться, n=пропустить, m=ручное действие, q=выйти: ');
    const pausedAfterCommand = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), expectedVacancyId)) {
      return { status: 'manual_needed', title, scoredBy };
    }
    if (pausedAfterCommand) continue;
    const normalizedCommand = command.toLowerCase();

    if (autoApply) console.log('Автоматический режим: выбираю y.');
    if (normalizedCommand === 'q') return { status: 'quit', title, scoredBy };
    if (normalizedCommand === 'm') return { status: 'manual_needed', title, scoredBy };
    if (normalizedCommand !== 'y') return { status: 'skipped', title, scoredBy };

    responseClick = await clickResponseButton(page, responseButton);
    if (responseClick.clicked) break;
    const pausedAfterResponseClick = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), expectedVacancyId)) {
      return { status: 'manual_needed', title, scoredBy };
    }
    if (pausedAfterResponseClick) {
      responseClick = null;
      continue;
    }

    // Агрессивный режим (санкция владельца 2026-07-06): перекрывающий слой не сдаёмся сразу —
    // закрываем попапы и пробуем нажать ещё раз, прежде чем помечать manual_needed.
    console.log('Кнопку отклика перекрыл слой — закрываю попапы и пробую снова.');
    await dismissHarmlessPopups(page);
    await settlePage(page, 'afterApply');
    const pausedAfterRetrySettle = await waitForCaptcha(page);
    if (!pageMatchesVacancy(page.url(), expectedVacancyId)) {
      return { status: 'manual_needed', title, scoredBy };
    }
    if (pausedAfterRetrySettle) {
      responseClick = null;
      continue;
    }
    responseButton = await findResponseButton(page);
    responseClick = responseButton
      ? await clickResponseButton(page, responseButton)
      : { clicked: false, popup: null };
    if (!responseClick.clicked) {
      const pausedAfterRetryClick = await waitForCaptcha(page);
      if (!pageMatchesVacancy(page.url(), expectedVacancyId)) {
        return { status: 'manual_needed', title, scoredBy };
      }
      if (pausedAfterRetryClick) {
        responseClick = null;
        continue;
      }
      console.log('Не смог нажать кнопку отклика даже после закрытия попапов — пропускаю вакансию.');
      return { status: 'manual_needed', title, scoredBy };
    }
  }

  // Адаптация вкладки (запрос владельца 2026-07-06): у части вакансий hh.ru открывает форму
  // отклика в НОВОЙ вкладке. Продолжаем отклик именно в ней — иначе форма осталась бы «забытой»,
  // а флоу крутил бы исходную страницу. Принимаем только popup, который открыл конкретный клик,
  // и только после проверки URL формы через isApplyFlowUrl. Выбор
  // рабочей вкладки — ДО детекта лимита: баннер дневного лимита рендерится в той вкладке,
  // что приняла отклик, поэтому и лимит, и форму проверяем на applyPage, а не на исходной page.
  const applyPage = await acceptApplyPopup(responseClick.popup) || page;

  // Отклик завершён/прерван — если работали в отдельной вкладке формы, закрываем её и
  // возвращаемся к рабочей, чтобы в контексте осталась одна вкладка (best-effort).
  const closeAdoptedTab = async () => {
    if (applyPage === page) return;
    await applyPage.close().catch(() => {});
    await page.bringToFront().catch(() => {});
  };

  const applyGate = await runAfterCaptchaGate({
    page: applyPage,
    waitForCaptcha,
    canContinue: (currentPage) => pageMatchesVacancy(currentPage.url(), expectedVacancyId),
    onMismatch: closeAdoptedTab,
    // Ждём форму/баннер только после завершения CAPTCHA pause.
    action: (currentPage) => settlePage(currentPage, 'afterApply'),
  });
  if (applyGate.status === 'mismatch') {
    console.log('Форма отклика не связана с ожидаемой вакансией — действие отменено.');
    return { status: 'manual_needed', title, scoredBy, remote };
  }

  const stableApplyGate = await runAfterCaptchaGate({
    page: applyPage,
    waitForCaptcha,
    canContinue: (currentPage) => pageMatchesVacancy(currentPage.url(), expectedVacancyId),
    onMismatch: closeAdoptedTab,
    action: async () => {},
  });
  if (stableApplyGate.status === 'mismatch') {
    return { status: 'manual_needed', title, scoredBy, remote };
  }

  // После клика: hh.ru может показать баннер дневного лимита вместо формы отклика.
  if (await pageLooksLimitReached(applyPage)) {
    await closeAdoptedTab();
    console.log(`[${account}] hh.ru сообщает о дневном лимите откликов — останавливаю прогон.`);
    return { status: 'limit_reached', title, scoredBy };
  }

  // try/finally: на любом исходе completeApplicationFlow (в т.ч. throw) закрываем адаптированную
  // вкладку — иначе форменную вкладку (apply-flow URL) не подберёт и popup-janitor (он её щадит).
  let flowResult;
  try {
    flowResult = await completeApplicationFlow(
      applyPage,
      deepSeekContext,
      { title, url: vacancyUrl, vacancyId: expectedVacancyId, text: vacancyText },
      waitForCaptcha,
      { dryRun },
    );
  } finally {
    await closeAdoptedTab();
  }
  if (flowResult.status !== 'clicked') {
    return { status: flowResult.status, title, scoredBy, remote };
  }

  console.log('Отклик отправлен или технический шаг завершен автоматически.');
  // M28.3: успешный live-отклик тоже фиксируем в кэше applied — повторный прогон не будет
  // открывать эту вакансию. dry_run/skipped сюда не доходят (ранние return выше) — кэш
  // помечает ТОЛЬКО подтверждённые pageLooksApplied отклики.
  if (appliedCacheEntryKey) markApplied(appliedCache, appliedCacheEntryKey, new Date().toISOString());
  return { status: 'clicked', title, scoredBy, remote };
}

await ensureAppDirs();
await loadEnvFile(envPath);

const args = parseArgs(process.argv.slice(2));
const missingAccounts = args.accounts.filter((account) => !existsSync(getAccountStorageStatePath(account)));
if (missingAccounts.length > 0) {
  console.error(`Нет сохраненной сессии для аккаунтов: ${missingAccounts.join(', ')}.`);
  console.error('Сначала выполните: npm.cmd run login -- --account <account>');
  process.exit(1);
}

const minScoreFromEnv = Number(process.env.RELEVANCE_MIN_SCORE);
// HH_RECHECK_APPLIED упразднён (2026-07-04): кэш applied больше не гейтит открытие страницы —
// решение об отклике всегда принимает живая кнопка (мульти-резюме, см. reviewVacancy).
const sharedDeepSeekContext = {
  knowledgeBase: await loadKnowledgeBase(dataDir),
  apiKey: process.env.DEEPSEEK_API_KEY || '',
  apiUrl: process.env.DEEPSEEK_API_URL || DEFAULT_DEEPSEEK_API_URL,
  model: process.env.DEEPSEEK_MODEL || DEFAULT_DEEPSEEK_MODEL,
  debugAi: args.debugAi || process.env.DEBUG_DEEPSEEK === '1',
  minScore: Number.isFinite(minScoreFromEnv) ? minScoreFromEnv : args.minScore
};

if (args.ai && !sharedDeepSeekContext.apiKey) {
  console.error('Нет DEEPSEEK_API_KEY. Вставьте ключ в .env или задайте переменную окружения.');
  process.exit(1);
}

async function buildDeepSeekContextForAccount(account, sharedContext) {
  await mkdir(getAccountConfigDir(account), { recursive: true });
  const resumePath = getAccountResumePath(account);
  const salaryPath = getAccountSalaryPath(account);

  if (!existsSync(resumePath)) {
    await writeFile(resumePath, RESUME_TEMPLATE, 'utf8');
    console.log(`[${account}] Создал шаблон резюме: ${resumePath}`);
  }

  if (!existsSync(salaryPath)) {
    await writeFile(salaryPath, SALARY_TEMPLATE, 'utf8');
    console.log(`[${account}] Создал шаблон зарплатных ожиданий: ${salaryPath}`);
  }

  const resume = stripTemplateText(await readOptionalText(resumePath), [
    'Заполните здесь краткую информацию из резюме',
    'Заполните резюме для этого аккаунта'
  ]);
  const salary = stripTemplateText(await readOptionalText(salaryPath), [
    'Замените этот текст на реальные зарплатные ожидания'
  ]);

  // preferences.txt — необязательный файл со структурированными предпочтениями кандидата
  // (переезд/занятость/командировки/график). Шаблон не создаём — файл опционален.
  const preferencesPath = getAccountPreferencesPath(account);
  const preferences = stripTemplateText(await readOptionalText(preferencesPath), [
    'Заполните предпочтения кандидата'
  ]);

  return {
    ...sharedContext,
    resume,
    salary,
    preferences,
    resumePath,
    salaryPath
  };
}

async function collectVacanciesForAccount(page, args, account, waitForCaptcha) {
  let fromSearch = [];
  let remoteSet = new Set();
  let matchByUrl = new Map();

  if (args.search) {
    console.log(`[${account}] Собираю вакансии из поиска.`);
    // --limit — это число ОТКЛИКОВ, а не размер пула. Часть вакансий отсеется
    // (уже откликнулись / балл < порога / ручной шаг), поэтому собираем с запасом.
    const collectCap = Math.max(args.limit * 5, 100);
    const collected = await collectFromSearch(page, args.search, collectCap, waitForCaptcha);
    fromSearch = collected.urls;
    remoteSet = collected.remoteSet;
    matchByUrl = collected.matchByUrl;
  }

  const fromFile = await readVacancyFile(args.file);
  // Дедуп с сохранением порядка (удалёнка из поиска впереди). НЕ режем по limit —
  // лимит ограничивает число откликов в цикле обработки, а не размер пула.
  const urls = [...new Set([...fromSearch, ...fromFile])];
  return { urls, remoteSet, matchByUrl };
}

async function processAccount(account, args, sharedDeepSeekContext) {
  // M36.2: дневной лимит откликов hh.ru «липкий» на 24ч (limitState, замечен предыдущим прогоном).
  // Пока он активен, запускать браузер и DeepSeek бессмысленно — hh.ru всё равно не даст откликнуться.
  // Лог + хартбит state='limit' (ts=resetAt как подсказка «активно до…») и ранний выход БЕЗ
  // launchBrowser: 0 браузера, 0 токенов. Файл в scope всей функции — переиспользуется при limit_reached ниже.
  const now = new Date();
  const limitState = await loadLimitState(limitStatePath);
  if (isLimitActive(limitState, account, now)) {
    const resetAt = limitResetAt(limitState, account);
    console.log(`[${account}] Лимит откликов hh.ru активен до ${resetAt} — прогон пропущен.`);
    await writeHeartbeatFile(account, {
      task: 'apply',
      phase: RUN_PHASES.DONE,
      index: 0,
      total: null,
      lastEvent: 'limit_reached',
      state: 'limit',
      ts: resetAt,
    });
    return;
  }
  const deepSeekContext = await buildDeepSeekContextForAccount(account, sharedDeepSeekContext);
  const resumeUpgradeCollector = args.upgradeResume ? createResumeUpgradeCollector(account) : null;
  const scoreCache = await loadCache(scoreCachePath);
  // M28.3: кэш «уже откликнулись» — на повторном прогоне такие вакансии не открываются вовсе.
  const appliedCache = await loadAppliedCache(appliedCachePath);
  const resumeHash = hashResume(deepSeekContext.resume);
  // Фоновый apply-прогон человеку смотреть не нужно → сниженный slowMo ускоряет весь
  // проход (M21.1). login/messages сохраняют дефолт 80. HH_SLOWMO переопределяет.
  const { browser, page } = await launchBrowser({
    account,
    useSavedSession: true,
    slowMo: resolveSlowMo({ mode: 'apply', env: process.env }),
  });
  const summary = createRunSummary();
  // Снимок счётчиков текущего прогона для панели «Сейчас» (M17.3) — только числа, без PII.
  const runCounts = () => buildRunCounters({ summary: summary.snapshot(), tokens: runUsageCounter.liveSnapshot() });
  const captchaProgress = {
    phase: RUN_PHASES.COLLECTING,
    index: 0,
    total: null,
  };
  const waitForCaptcha = async (targetPage) => {
    let announced = false;
    let lastHeartbeatAt = 0;
    const paused = await pauseWhileCaptcha({
      detect: () => pageHasAntiBot(targetPage),
      wait: () => targetPage.waitForTimeout(CAPTCHA_POLL_MS),
      onCaptcha: async () => {
        if (!announced) {
          console.log('CAPTCHA: автоматизация приостановлена. Решите проверку в открытом браузере.');
          announced = true;
        }
        const now = Date.now();
        if (now - lastHeartbeatAt < CAPTCHA_HEARTBEAT_INTERVAL_MS) return;
        lastHeartbeatAt = now;
        await writeHeartbeatFile(account, {
          task: 'apply',
          phase: captchaProgress.phase,
          index: captchaProgress.index,
          total: captchaProgress.total,
          lastEvent: RUN_STATE_CAPTCHA,
          state: RUN_STATE_CAPTCHA,
          ts: new Date(),
          counts: runCounts(),
        }).catch(() => {});
      },
      onClear: async () => {
        console.log('CAPTCHA решена. Автоматизация продолжает работу.');
        await writeHeartbeatFile(account, {
          task: 'apply',
          phase: captchaProgress.phase,
          index: captchaProgress.index,
          total: captchaProgress.total,
          lastEvent: 'captcha_resolved',
          state: 'ok',
          ts: new Date(),
          counts: runCounts(),
        }).catch(() => {});
      },
    });
    if (paused) await targetPage.locator('body').count();
    return paused;
  };

  try {
    // Хартбит сбора: панель «Сейчас» видит «собирает вакансии» ещё до появления пула (M12.1).
    await writeHeartbeatFile(account, {
      task: 'apply',
      phase: RUN_PHASES.COLLECTING,
      index: 0,
      total: null,
      lastEvent: 'collecting',
      state: 'ok',
      ts: new Date(),
      counts: runCounts(),
    });
    const collected = await collectVacanciesForAccount(page, args, account, waitForCaptcha);
    const { urls: vacancies, remoteSet, matchByUrl } = collected;

    if (vacancies.length === 0) {
      // Приоритет: антибот/капча — самая конкретная причина простоя (M20.x, «чиним отклики»).
      // Проверяем ДО общей диагностики (разлогин/пустой поиск/троттлинг) — капча важнее.
      // URL и CAPTCHA-heading — untrusted: только классифицируются внутри pageHasAntiBot,
      // наружу/в лог НЕ эхо-ятся (та же дисциплина, что и readCollectProblem).
      await waitForCaptcha(page);
      // Пул пуст. Раньше здесь был только текст без причины и БЕЗ error-хартбита — оператор
      // (и панель) не понимали, почему нет откликов. Внутренний per-page таймаут сбора
      // (collectFromSearch исчерпал ретраи → вернул 0) не проходит через таймаут-ветку выше,
      // поэтому диагностируем состояние страницы здесь: разлогин / пустой поиск / троттлинг.
      const problem = await readCollectProblem(page);
      const { lastEvent, state } = collectProblemHeartbeat(problem);
      console.log(
        `[${account}] Не нашёл вакансии: ${describeCollectProblem(problem, account)}. ` +
        'Можно также добавить ссылки в input/vacancies.txt или уточнить --search/--text.',
      );
      // Хартбит: панель покажет понятную причину (formatPhase: logged_out→«Сессия
      // разлогинена — нужен вход», empty→«Поиск пуст», иначе «Ошибка: таймаут») вместо
      // тишины/устаревшего «собирает».
      await writeHeartbeatFile(account, {
        task: 'apply',
        phase: RUN_PHASES.ERROR,
        index: 0,
        total: 0,
        lastEvent,
        state,
        ts: new Date(),
        counts: runCounts(),
      });
      return;
    }

    console.log(`[${account}] Пул вакансий: ${vacancies.length}. Цель: ${args.limit} откликов (удалёнка в приоритете).`);
    if (!args.dryRun) {
      console.log(`[${account}] Антибот: пауза ${args.minDelaySec}–${args.maxDelaySec}с между откликами.`);
    }

    let remoteApplied = 0;
    // Хартбит старта: пул собран, панель видит готовность к скорингу (index 0).
    await writeHeartbeatFile(account, {
      task: 'apply',
      phase: RUN_PHASES.SCORING,
      index: 0,
      total: vacancies.length,
      lastEvent: 'collected',
      state: 'ok',
      ts: new Date(),
      counts: runCounts(),
    });
    captchaProgress.phase = RUN_PHASES.SCORING;
    captchaProgress.total = vacancies.length;
    for (let index = 0; index < vacancies.length; index += 1) {
      const url = vacancies[index];
      captchaProgress.index = index + 1;
      captchaProgress.phase = RUN_PHASES.SCORING;

      // Текущая фаза обработки этой вакансии: reviewVacancy через onPhase двигает её
      // scoring → applying; пост-итерационный хартбит фиксирует достигнутую фазу (M12.1).
      let currentPhase = RUN_PHASES.SCORING;
      const onPhase = (phase) => {
        currentPhase = phase;
        captchaProgress.phase = phase;
        return writeHeartbeatFile(account, {
          task: 'apply',
          phase,
          index: index + 1,
          total: vacancies.length,
          lastEvent: phase,
          state: 'ok',
          ts: new Date(),
          counts: runCounts(),
        });
      };

      try {
        const result = await reviewVacancy(page, url, index + 1, vacancies.length, {
          account,
          autoApply: args.autoApply,
          dryRun: args.dryRun,
          deepSeekContext,
          resumeUpgradeCollector,
          scoreCache,
          appliedCache,
          resumeHash,
          // Канонизируем url: пул из поиска уже канонический, но файловые URL
          // нормализуются иначе (normalizeHhUrl, с query) — приводим к канону.
          remoteFromCard: remoteSet.has(normalizeVacancyUrl(url) || url),
          matchPercentFromCard: matchByUrl.get(normalizeVacancyUrl(url) || url) ?? null,
          onPhase,
          waitForCaptcha,
        });
        summary.record(result);

        const inputWasCaptcha = detectPageAntiBot({ url });
        const liveUrl = inputWasCaptcha && isTrustedHhVacancyUrl(page.url())
          ? normalizeVacancyUrl(page.url())
          : '';
        await appendLog(liveUrl || !inputWasCaptcha ? { url: liveUrl || url, ...result } : result, account);

        // M14.2: дневной лимит откликов hh.ru достигнут — дальше откликаться бессмысленно.
        // Хартбит несёт state='limit' (UI-badge «Лимит откликов» проводится в M14.3),
        // прогон gracefully останавливается (break, не throw; finally ниже закрывает браузер).
        if (result.status === 'limit_reached') {
          // M36.2: персистим момент лимита (resetAt = +24ч) — следующий прогон/тик демона
          // пропустится гейтом в начале processAccount до сброса. merge-save не теряет параллельные аккаунты.
          markLimitHit(limitState, account, new Date().toISOString());
          await saveLimitState(limitStatePath, limitState);
          await writeHeartbeatFile(account, {
            task: 'apply',
            phase: currentPhase,
            index: index + 1,
            total: vacancies.length,
            lastEvent: 'limit_reached',
            state: 'limit',
            ts: new Date(),
            counts: runCounts(),
          });
          break;
        }

        // Хартбит прогресса: достигнутая фаза + статус последней вакансии (только метка, без PII).
        await writeHeartbeatFile(account, {
          task: 'apply',
          phase: currentPhase,
          index: index + 1,
          total: vacancies.length,
          lastEvent: result.status,
          state: 'ok',
          ts: new Date(),
          counts: runCounts(),
        });
        if (result.status === 'quit') break;
        // Считаем удалённые «отклики» (в dry-run — «откликнулся бы») для итогового лога.
        if ((result.status === 'clicked' || result.status === 'dry_run') && result.remote) remoteApplied += 1;

        // --limit считает успешные отклики, не размер пула. В dry-run считаем
        // «откликнулся бы» (dry_run) как отклик, чтобы проба тоже останавливалась на лимите.
        // ВАЖНО (инвариант безопасности): этот break — единственный ограничитель числа
        // РЕАЛЬНЫХ откликов (пул теперь шире limit). Не убирать/не обходить при рефакторинге.
        const snap = summary.snapshot();
        const appliedSoFar = snap.applied + snap.dryRun;
        if (appliedSoFar >= args.limit) {
          console.log(`[${account}] Достигнут лимит откликов: ${args.limit} (из них удалёнка ${remoteApplied}).`);
          break;
        }
      } catch (error) {
        const inputWasCaptcha = detectPageAntiBot({ url });
        console.error(inputWasCaptcha
          ? `[${account}] Ошибка после CAPTCHA: ${error.message}`
          : `[${account}] Ошибка на ${url}: ${error.message}`);
        summary.record({ status: 'error' });
        await appendLog(
          inputWasCaptcha
            ? { status: 'error', error: error.message }
            : { url, status: 'error', error: error.message },
          account,
        );
        // Хартбит ошибки: фаза error + короткая ПРИЧИНА-литерал (classifyErrorReason —
        // без текста ошибки/URL/PII), прогон продолжается со следующей вакансии (M12.1).
        await writeHeartbeatFile(account, {
          task: 'apply',
          phase: RUN_PHASES.ERROR,
          index: index + 1,
          total: vacancies.length,
          lastEvent: classifyErrorReason(error),
          state: 'ok',
          ts: new Date(),
          counts: runCounts(),
        });
        // M27.2: страница/контекст/браузер закрыты — каждая следующая вакансия упадёт
        // той же ошибкой (каскад одинаковых записей). Прерываем цикл ОДНОЙ записью;
        // finally ниже закрывает браузер; fatal пробрасывается наружу и останавливает оставшиеся аккаунты.
        if (isFlowFatal(error)) {
          console.error(`[${account}] Браузер закрыт — прерываю прогон аккаунта: ${error.message}`);
          throw error;
        }
      }

      if (index < vacancies.length - 1) await waitForCaptcha(page);
      // Анти-бот-пейсинг: человеческая рандомная пауза между откликами.
      // Только в боевом режиме (в --dry-run не тормозим проверки) и не после последней.
      if (!args.dryRun && index < vacancies.length - 1) {
        const waitMs = randomDelayMs(args.minDelaySec * 1000, args.maxDelaySec * 1000);
        if (waitMs > 0) {
          console.log(`[${account}] Пауза ${(waitMs / 1000).toFixed(1)}с (антибот)…`);
          await page.waitForTimeout(waitMs);
        }
      }
      if (index < vacancies.length - 1) await waitForCaptcha(page);
    }

    await finishResumeUpgradeReport({
      account,
      collector: resumeUpgradeCollector,
      deepSeekContext,
      skillsLimit: args.resumeSkillsLimit
    });

    // Структурный summary в конце прогона аккаунта.
    // tokensRunCumulative — глобальный счётчик за весь запуск процесса; аккаунты идут
    // последовательно, поэтому поле намеренно помечено как «за прогон», не «строго per-account».
    console.log(`[${account}] ${summary.formatLine()}`);
    const summaryObj = {
      account,
      at: new Date().toISOString(),
      ...summary.snapshot(),
      tokensRunCumulative: runUsageCounter.snapshot(),
    };
    await writeFile(
      getAccountSummaryPath(account),
      JSON.stringify(summaryObj, null, 2),
      'utf8',
    ).catch(() => {});

    captchaProgress.index = summary.snapshot().viewed;
    await waitForCaptcha(page);

    // Финальный хартбит: прогон аккаунта завершён (панель показывает «готово», не «завис»).
    await writeHeartbeatFile(account, {
      task: 'apply',
      phase: RUN_PHASES.DONE,
      total: vacancies.length,
      lastEvent: 'finished',
      state: 'ok',
      ts: new Date(),
      counts: runCounts(),
    });
  } finally {
    await saveCache(scoreCachePath, scoreCache);
    await saveAppliedCache(appliedCachePath, appliedCache);
    // Закрытие — best-effort: ошибка close не должна ронять прогон других аккаунтов.
    await browser.close().catch(() => {});
  }
}

if (args.autoApply) {
  console.log('Включен автоматический режим: скрипт будет сам выбирать y для найденных кнопок отклика.');
}

console.log(`Аккаунты: ${args.accounts.join(', ')}.`);
console.log(`DeepSeek включен: ${sharedDeepSeekContext.model}. Фрагментов базы знаний: ${sharedDeepSeekContext.knowledgeBase.length}.`);

if (args.autoApply) {
  // Обычная ошибка одного аккаунта не роняет остальные; fatal останавливает оставшиеся аккаунты.
  // Итоговый formatSummary выполняется всегда. Ошибка логируется литералом per-account.
  // Последовательный проход исключает read-merge-write гонки общих JSON-кэшей между аккаунтами.
  for (const account of args.accounts) {
    try {
      await processAccount(account, args, sharedDeepSeekContext);
    } catch (error) {
      console.error(`[${account}] Прогон аккаунта упал: ${error?.message || error}`);
      if (isFlowFatal(error)) break;
    }
  }
} else {
  for (const account of args.accounts) {
    await processAccount(account, args, sharedDeepSeekContext);
  }
}

console.log(runUsageCounter.formatSummary());
