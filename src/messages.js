/**
 * src/messages.js — модуль авто-ответов на сообщения hh.ru (chatik).
 *
 * Архитектура доступа к чату (актуально на 2026-06, проверено на живом DOM):
 *   - Основной путь: chatik рендерится ИНЛАЙН на hh.ru/chat (data-qa="chatik-layout"
 *     в DOM самой страницы, без cross-origin iframe). processUnread переходит на CHAT_URL,
 *     getChatFrame возвращает сам page.
 *   - Legacy-fallback: старая iframe-интеграция (CHATIK_IFRAME_SELECTOR / chatik.hh.ru
 *     во фрейме) — оставлена в getChatFrame на случай возврата старого UI.
 *
 * Безопасность:
 *   - Входящие письма работодателей — untrusted-ввод (вектор prompt-injection).
 *     Гардрейлы DeepSeek (honesty, NO_ANSWER, candidate-voice) применяются в replyGenerate.js.
 *   - dryRun по умолчанию true — без явного отключения ничего не отправляется.
 *   - tracker.add вызывается ТОЛЬКО после успешной отправки (handshake).
 *   - Текст письма работодателя не пишется в лог (privacy).
 */

import { fileURLToPath } from 'node:url';
import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { getMessagesLogPath } from './config.js';
import { CHAT_SELECTORS, CHATIK_IFRAME_SELECTOR, CHATIK_URL_PATTERN } from './lib/selectors.js';
import { parseThreadList, parseThreadMessages, mergeThreadsById } from './lib/chatParse.js';
import { decideReply } from './lib/replyPolicy.js';
import { lastEmployerMessage } from './lib/chatParse.js';
import { generateReply } from './lib/replyGenerate.js';
import { sendReply, createProcessedTracker } from './lib/replySend.js';
import { runIsolated } from './lib/isolate.js';
import { randomDelayMs } from './lib/pacing.js';
import { withTimeout } from './lib/withTimeout.js';
import { detectCollectProblem, COLLECT_LOGGED_OUT } from './lib/collectState.js';
import { nextScrollDecision } from './lib/threadScrollPlan.js';
import { threadKey, markThreadSeen, shouldSkipCachedThread } from './lib/threadCache.js';
import {
  isThreadContentReady,
  CHAT_LAYOUT_READY_TIMEOUT_MS,
  THREAD_OPEN_READY_TIMEOUT_MS,
  THREAD_OPEN_POLL_MS,
} from './lib/chatReady.js';

/** Страница чата кандидата. Современный hh.ru рендерит chatik ИНЛАЙН здесь (не в iframe). */
export const CHAT_URL = 'https://hh.ru/chat';

/**
 * Таймаут на открытие chatik-фрейма (M16.4). getChatFrame делает быстрые isVisible-проверки,
 * но если страница/фрейм подвисли (нет ответа hh.ru), без гарда processUnread зависнет навсегда.
 * При превышении → frame=null → штатная ветка «Чат не найден» (graceful-стоп шага).
 */
const GET_CHAT_FRAME_TIMEOUT_MS = 20000;

/**
 * Возвращает Playwright frame/page, в котором живёт chatik.
 *
 * На текущем hh.ru chatik рендерится ИНЛАЙН прямо на /chat (data-qa="chatik-layout"
 * в DOM самой страницы, без cross-origin iframe) — это основной путь. Старая
 * iframe-интеграция (chatik.hh.ru во фрейме) оставлена как legacy-fallback.
 * Возвращает null при любой ошибке (resilient — не бросает).
 *
 * Предполагается, что вызывающий уже перешёл на CHAT_URL (это делает processUnread).
 *
 * @param {import('playwright').Page} page
 * @returns {Promise<import('playwright').Frame | import('playwright').Page | null>}
 */
export async function getChatFrame(page) {
  // Основной путь: chatik инлайн на странице (data-qa="chatik-layout" прямо в DOM).
  const inlineVisible = await page
    .locator(CHAT_SELECTORS.threadList.layout)
    .first()
    .isVisible()
    .catch(() => false);
  if (inlineVisible) return page;

  // Legacy: iframe-интеграция chatik на страницах hh.ru.
  const frameLocator = page.frameLocator(CHATIK_IFRAME_SELECTOR);
  const hasIframe = await frameLocator
    .locator('body')
    .isVisible()
    .catch(() => false);
  if (hasIframe) {
    return page.frame({ url: CHATIK_URL_PATTERN }) ?? null;
  }

  // Fallback: отдельная вкладка/страница chatik.hh.ru
  const directFrame = page.frames().find((f) => CHATIK_URL_PATTERN.test(f.url()));
  return directFrame ?? null;
}

/**
 * Получает HTML списка тредов из frame чата и парсит его в массив объектов.
 *
 * @param {import('playwright').Frame | import('playwright').Page} frame
 * @returns {Promise<Array<{ chatId: string, href: string, unread: boolean, unreadCount: number }>>}
 */
export async function listThreads(frame) {
  const html = await frame
    .locator(CHAT_SELECTORS.threadList.layout)
    .innerHTML()
    .catch(() => '');
  return parseThreadList(html);
}

/**
 * Best-effort трейс-лог потока сообщений в logs/messages-<account>.jsonl.
 * Пишем ТОЛЬКО служебные поля (event, счётчики, булевы, chatId, enum-исходы) — никогда
 * текст письма работодателя/наш ответ/PII (см. security.md). Никогда не бросает: сбой
 * записи лога не должен ронять обработку сообщений.
 *
 * @param {string} event — короткая метка шага (напр. 'filter', 'threads', 'done').
 * @param {Record<string, unknown>} [fields] — только безопасные служебные поля.
 * @param {string} [account]
 */
async function traceMessages(event, fields = {}, account = '') {
  try {
    const path = getMessagesLogPath(account);
    await mkdir(dirname(path), { recursive: true }).catch(() => {});
    const line = JSON.stringify({ event, ...fields, account: account || 'default', at: new Date().toISOString() });
    await appendFile(path, `${line}\n`);
  } catch {
    // лог — вспомогательный; молча деградируем
  }
}

/**
 * Включает фильтр «только непрочитанные» в списке тредов chatik (best-effort).
 *
 * Резолвит M-баг: список тредов ВИРТУАЛИЗИРОВАН (в DOM единовременно ~14 строк), а
 * непрочитанные бейджи у верхних (недавно прочитанных) тредов часто отсутствуют — простое
 * чтение layout один раз видит только первые тени тредов и может решить «нет непрочитанных»
 * при 100+ реальных. Чекбокс-фильтр — самый надёжный источник истины: если он включён,
 * КАЖДАЯ отрендеренная ячейка гарантированно непрочитана (проверено на живом DOM).
 *
 * @param {import('playwright').Frame | import('playwright').Page} frame
 * @param {string} [account] — для трейс-лога (logs/messages-<account>.jsonl).
 * @returns {Promise<boolean>} true — фильтр включён (или уже был); false — не найден/не встал (fallback на бейджи).
 */
export async function enableOnlyUnreadFilter(frame, account = '') {
  const sel = CHAT_SELECTORS.threadList.onlyUnreadCheckbox;
  const checkbox = frame.locator(sel);
  // waitFor вместо одноразового isVisible — чекбокс иногда дорендеривается чуть позже.
  const visible = await checkbox
    .waitFor({ state: 'visible', timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!visible) {
    await traceMessages('filter', { found: false, reason: 'checkbox_not_visible' }, account);
    return false;
  }

  // Читаем ИСТИННОЕ состояние галочки из DOM (идемпотентность — фикс «смотрит все треды»:
  // hh.ru запоминает фильтр между сессиями, безусловный .click() снял бы уже стоящую галочку).
  // Предыдущая версия читала Playwright .isChecked(), который бросает на bloko-обёртке
  // (label вокруг скрытого input) → null → не идемпотентно. Здесь читаем и .checked самого
  // input, и aria-checked — работает и на инпуте, и на ARIA-обёртке.
  const checkedBefore = await readCheckboxState(frame, sel);
  if (checkedBefore === true) {
    await traceMessages('filter', { found: true, checkedBefore: true, clicked: false, ok: true }, account);
    return true; // фильтр уже включён — ничего не трогаем
  }

  const clicked = await checkbox
    .click({ timeout: 5000 })
    .then(() => true)
    .catch(() => false);

  // hh.ru обновляет состояние галочки (input.checked/aria) не мгновенно — поллим до 5×200мс,
  // иначе одноразовое чтение ловит гонку и даёт ложный checkedAfter:false → лог «ok:false» и
  // лишний полный скролл (maxRounds 80 вместо 25). На таргетинг не влияет (он по бейджу).
  let checkedAfter = null;
  for (let i = 0; i < 5; i += 1) {
    await frame.waitForTimeout(200).catch(() => {});
    checkedAfter = await readCheckboxState(frame, sel);
    if (checkedAfter === true) break;
  }
  // ok, если после клика фильтр читается как включённый; при неизвестном состоянии
  // (checkedAfter === null — обёртка без читаемого состояния) доверяем факту успешного клика,
  // как в прежнем поведении.
  const ok = clicked && checkedAfter !== false;
  await traceMessages('filter', { found: true, checkedBefore, clicked, checkedAfter, ok }, account);
  return ok;
}

/**
 * Читает состояние чекбокса из живого DOM: сперва `.checked` реального input, затем aria-checked.
 * @returns {Promise<boolean|null>} true/false — состояние прочитано; null — элемент/состояние не найдены.
 */
async function readCheckboxState(frame, sel) {
  return frame
    .evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const input = el.matches('input[type="checkbox"]')
        ? el
        : el.querySelector('input[type="checkbox"]');
      if (input) return Boolean(input.checked);
      const aria = el.getAttribute('aria-checked');
      if (aria != null) return aria === 'true';
      return null;
    }, sel)
    .catch(() => null);
}

/**
 * Собирает ПОЛНЫЙ список тредов, прокручивая виртуализированный список chatik и сливая
 * снимки через mergeThreadsById. Без скролла listThreads видит только ~14 верхних строк
 * (виртуализация DOM) — при 100+ тредах это давало ложное «нет новых сообщений».
 *
 * Резилентность: каждый шаг (innerHTML, evaluate-скролл, waitForTimeout) обёрнут в .catch,
 * никогда не бросает — в худшем случае вернёт то, что успело накопиться.
 *
 * @param {import('playwright').Frame | import('playwright').Page} frame
 * @param {import('playwright').Page} page
 * @param {{ maxRounds?: number }} [opts] — maxRounds: лимит раундов скролла (дефолт 80).
 *   Пауза между раундами теперь адаптивная (nextScrollDecision), а не фиксированная.
 * @returns {Promise<Array<{ chatId: string, href: string, unread: boolean, unreadCount: number }>>}
 */
export async function collectThreadsScrolling(frame, page, opts = {}) {
  const { maxRounds = 80 } = opts;

  let acc = [];
  let stagnant = 0;
  let round = 0;

  for (; round < maxRounds; round += 1) {
    const html = await frame
      .locator(CHAT_SELECTORS.threadList.layout)
      .innerHTML()
      .catch(() => '');
    const parsed = parseThreadList(html);
    const before = acc.length;
    acc = mergeThreadsById(acc, parsed);
    const grew = acc.length > before;

    // Прокручиваем виртуализированный контейнер списка до конца (ближайший скроллящийся
    // предок ячейки треда) — верифицированная на живом DOM стратегия.
    const scrolled = await frame
      .evaluate(() => {
        const cell = document.querySelector('[data-qa^="chatik-open-chat-"]');
        let el = cell;
        while (el && el !== document.body) {
          const oy = getComputedStyle(el).overflowY;
          if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 20) {
            const prev = el.scrollTop; el.scrollTop = el.scrollHeight; return el.scrollTop !== prev;
          }
          el = el.parentElement;
        }
        return false;
      })
      .catch(() => false);

    // Обновляем счётчик стагнации ДО расчёта плана: nextScrollDecision ждёт пост-инкремент
    // stagnant (как прежнее `if (stagnant >= 2)` в этом же месте).
    if (grew) stagnant = 0;
    else stagnant += 1;

    // Стоп-решение и адаптивная пауза вынесены в чистый план (threadScrollPlan.js): stop
    // эквивалентен прежней эвристике, waitMs короче пока список растёт (было фикс 700мс).
    const { stop, settleMs: waitMs } = nextScrollDecision({ grew, scrolled, stagnant, round, maxRounds });

    await page.waitForTimeout(waitMs).catch(() => {});

    if (stop) break;
  }

  // round+1>=maxRounds: цикл выходит через `if (stop) break` на последнем раунде (round=maxRounds-1),
  // а не по условию for (round становился бы maxRounds) — сохраняем прежнее предупреждение об усечении.
  if (round + 1 >= maxRounds) {
    console.log('[messages] Достигнут лимит прокрутки списка тредов (maxRounds) — список мог быть усечён');
  }

  return acc;
}

/**
 * Получает HTML открытого треда из frame чата и парсит его в массив сообщений.
 *
 * Контейнер: корневой [data-qa="chatik-layout"] (тот же, что у listThreads) — он включает
 * и шапку, и список сообщений открытого треда когда тред открыт. Если нужен более узкий
 * контейнер, оператор может передать другой frame/selector — сейчас берём весь layout.
 *
 * @param {import('playwright').Frame | import('playwright').Page} frame
 * @returns {Promise<Array<{ msgId: string, author: 'employer' | 'applicant', text: string }>>}
 */
export async function readThread(frame) {
  const html = await frame
    .locator(CHAT_SELECTORS.threadList.layout)
    .innerHTML()
    .catch(() => '');
  return parseThreadMessages(html);
}

/**
 * Оркестрирует обход непрочитанных тредов и генерацию/отправку ответов.
 *
 * Безопасность:
 *   - dryRun дефолт true — без явного opts.dryRun=false ничего не отправляется.
 *   - replyAuto дефолт false — без явного флага требуется подтверждение через confirmFn.
 *   - tracker.add НА ОТПРАВКУ вызывается ТОЛЬКО после sendResult.sent===true (handshake:
 *     dry-run/not-confirmed НЕ трекаются, чтобы поздний реальный прогон мог отправить).
 *     skip- и manual-треды трекаются отдельно — чтобы за сессию не пере-открывать их
 *     каждую итерацию поллинга (manual — ещё и чтобы не тратить токены DeepSeek повторно).
 *   - Текст письма работодателя не пишется в лог.
 *
 * Счётчики: processed = треды, реально открытые и осмотренные в этом прогоне;
 *   skipped = не обработанные (идемпотентность ИЛИ policy-skip); manual = на ручную;
 *   replied = реально отправленные ответы; errors = треды с необработанным исключением.
 *
 * @param {import('playwright').Page} page
 * @param {{
 *   account?: string,
 *   dryRun?: boolean,
 *   replyAuto?: boolean,
 *   deepSeekContext?: {
 *     apiKey: string,
 *     apiUrl?: string,
 *     model?: string,
 *     resumeProfile?: string,
 *     salary?: string,
 *   },
 *   tracker?: { has(id: string|number): boolean, add(id: string|number): void },
 *   threadCache?: object|null,
 *   confirmFn?: (preview: string) => Promise<boolean>,
 * }} opts
 * @returns {Promise<{ processed: number, replied: number, skipped: number, manual: number, errors: number, chatFound: boolean }>}
 */
export async function processUnread(page, opts = {}) {
  const {
    account = '',
    dryRun = true,        // ДЕФОЛТ SAFE: ничего не отправляем без явного false
    replyAuto = false,    // ДЕФОЛТ SAFE: без явного флага требуется подтверждение
    deepSeekContext = {},
    confirmFn,
    // includeRead: обрабатывать ВСЕ треды, а не только непрочитанные. Нужно, чтобы
    // отвечать на треды, где работодатель написал последним, но тред уже «прочитан».
    // Идемпотентность держит decideReply (applicant-last → skip) + tracker.
    includeRead = false,
    // Анти-бот-пейсинг: рандомная пауза после реально отправленного ответа (0.5–3 с).
    // Ужато с 2000/7000 (M20.4) в один диапазон с откликами (M13, review.js:63-64) —
    // быстрее и человекоподобнее; пауза только при sent===true (в dry-run пауз нет).
    minDelayMs = 500,
    maxDelayMs = 3000,
    // Кросс-прогонный кэш обработанных тредов (M32). null → поведение как раньше (каждый
    // тред открывается). Объект → тред, уже доведённый до терминала на прошлом прогоне и без
    // новой активности в списке (unread=false), НЕ переоткрывается. Гейт — shouldSkipCachedThread.
    threadCache = null,
  } = opts;

  // Используем переданный трекер или создаём локальный для этой сессии.
  const tracker = opts.tracker ?? createProcessedTracker();

  await traceMessages('start', { includeRead, dryRun, replyAuto }, account);

  // 0. Переходим на страницу чата (chatik рендерится инлайн на hh.ru/chat).
  //    best-effort: ошибка навигации не бросается — getChatFrame вернёт null ниже.
  await page.goto(CHAT_URL, { waitUntil: 'domcontentloaded' }).catch(() => {});
  // Ждём ГОТОВНОСТИ layout чата, а не слепой фикс-сон: продолжаем, как только он
  // виден (обычно быстрее 2000мс). При таймауте — падаем в getChatFrame (вернёт
  // null → штатная graceful-ветка «Чат не найден»/logged_out); логику не меняем.
  await page
    .locator(CHAT_SELECTORS.threadList.layout)
    .first()
    .waitFor({ state: 'visible', timeout: CHAT_LAYOUT_READY_TIMEOUT_MS })
    .catch(() => {});

  // 1. Получаем frame чата (под таймаут-гардом — фрейм не должен висеть вечно, M16.4).
  const frame = await withTimeout(getChatFrame(page), GET_CHAT_FRAME_TIMEOUT_MS, null);
  if (!frame) {
    // Чат не найден = либо штатно пусто, либо сессия разлогинена (goto /chat редиректит на
    // вход). Best-effort проверяем текст+URL (M19.2): при разлогине панель должна показать
    // «Сессия разлогинена», а не безобидное «Чат не найден». Текст страницы — untrusted:
    // только .test()-матчится внутри detectCollectProblem, наружу/в лог не эхо-ится.
    const pageText = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
    let pageUrl = '';
    try { pageUrl = page.url(); } catch { pageUrl = ''; }
    const loggedOut = detectCollectProblem({ text: pageText, url: pageUrl }) === COLLECT_LOGGED_OUT;
    console.log(
      loggedOut
        ? '[messages] Сессия разлогинена — нужен вход, обработка сообщений пропущена'
        : '[messages] Чат не найден, пропускаем обработку сообщений',
    );
    await traceMessages('no_chat', { loggedOut }, account);
    // chatFound=false → «Чат не найден» (M18.5); loggedOut=true → вызывающий (daemon)
    // поднимет heartbeat state='logged_out' вместо безобидного «Готово».
    return { processed: 0, replied: 0, skipped: 0, manual: 0, errors: 0, chatFound: false, loggedOut };
  }

  // 2. Список тредов. По умолчанию — только непрочитанные: включаем чекбокс-фильтр
  //    «только непрочитанные» (если он есть) и прокручиваем виртуализированный список —
  //    без скролла listThreads видел бы только ~14 верхних строк DOM и мог решить
  //    «нет непрочитанных» при 100+ реальных. С includeRead — все треды (чтобы поймать
  //    employer-last в уже «прочитанных»); decideReply отсеет те, где последнее сообщение
  //    наше или системное.
  const filterEnabled = includeRead ? false : await enableOnlyUnreadFilter(frame, account);
  // M2: когда фильтр «только непрочитанные» включён, список короткий — не гоняем скролл до
  // 80 раундов (это и была «вечность»). Без фильтра (includeRead / чекбокс не встал) —
  // прежний полный обход, иначе можно недосмотреть треды.
  const threads = await collectThreadsScrolling(frame, page, filterEnabled ? { maxRounds: 25 } : {});
  // targets: ВСЕГДА по бейджу непрочитанного (кроме includeRead), даже когда чекбокс-фильтр
  // включён. Раньше при filterEnabled брали ВСЕ собранные треды как непрочитанные — но на
  // живом DOM (belonogov, 2026-07-03) collectThreadsScrolling успевает собрать полный список
  // (145 тредов), пока hh.ru ещё дорисовывает отфильтрованную выдачу (гонка «фильтр не осел»),
  // и тогда все 145 прочитанных уходят в обработку → демон кликает по ячейкам, которых уже нет
  // в DOM, и «не просматривает». Бейдж непрочитанного надёжен: реальный unread-тред его несёт
  // (скролл видит его строку), прочитанные — нет. Чекбокс остаётся ради короткого списка (скролл
  // maxRounds=25), но для выбора тредов ему больше не доверяем.
  const targets = includeRead
    ? threads
    : threads.filter((t) => t.unread === true);
  console.log(
    `[messages] ${account ? `[${account}] ` : ''}` +
    (includeRead
      ? `Тредов к осмотру (включая прочитанные): ${targets.length} из ${threads.length}`
      : `Найдено непрочитанных тредов: ${targets.length}`)
  );
  await traceMessages('threads', { filterEnabled, collected: threads.length, targets: targets.length, includeRead }, account);

  // Прогресс-логирование обхода: total/logPrefix для строк вида «Тред i/total».
  // Без них при большом списке (100+) шаг после «Найдено N тредов» выглядит как
  // зависание — прогресса не видно. Логируем только служебные поля (index, chatId,
  // reason-категорию, счётчики); текст письма работодателя в лог по-прежнему не идёт.
  const total = targets.length;
  const logPrefix = account ? `[${account}] ` : '';

  let processed = 0;
  let replied = 0;
  let skipped = 0;
  let manual = 0;
  let errors = 0;

  // M32 timing: замер открытия+чтения реально открытых тредов (pt1). performance.now()
  // — это flow-слой (не чистый хелпер, тестами не покрывается), поэтому wall-clock здесь ок.
  const passStart = performance.now();
  let openedCount = 0;
  let cachedSkips = 0;
  let openReadMs = 0;

  // 3. Обходим выбранные треды через runIsolated — один сбой не роняет остальные.
  const threadResults = await runIsolated(targets, async (thread, index) => {
    const { chatId } = thread;
    const tKey = threadCache ? threadKey(account, chatId) : '';
    // Довести тред до терминала: пометить и в сессионном трекере, и в кросс-прогонном кэше.
    // При threadCache=null / пустом tKey markThreadSeen — безопасный no-op (поведение как раньше).
    const markSeen = () => {
      tracker.add(chatId);
      markThreadSeen(threadCache, tKey, new Date().toISOString());
    };

    // a. Идемпотентность: уже обработан в этой сессии.
    if (tracker.has(chatId)) {
      skipped++;
      return;
    }

    // a2. Кросс-прогонный кэш (M32): тред уже доведён до терминала на прошлом прогоне И
    //     список НЕ показывает новой активности (unread=false) → не переоткрываем. Гейт
    //     shouldSkipCachedThread гарантирует: любое новое письмо работодателя (unread=true)
    //     → не пропускаем. Пропуск реального письма исключён (см. threadCache.js инвариант).
    if (tKey && shouldSkipCachedThread(threadCache, tKey, thread)) {
      skipped++;
      cachedSkips++;
      return;
    }

    // Прогресс: печатаем ДО клика, чтобы при зависании было видно, на каком именно
    // треде застряли (index 1-based). chatId — внутренний id чата hh.ru, не PII.
    console.log(`[messages] ${logPrefix}Тред ${index + 1}/${total} (${chatId}): открываю…`);

    // b. Открываем тред ПРЯМЫМ ПЕРЕХОДОМ по href ячейки (чинили «нет сообщений у всех тредов»,
    //    2026-07-04): после полного скролла списка виртуализация hh.ru ВЫГРУЖАЕТ верхние ячейки
    //    из DOM — клик по ним молча висел 30с (дефолтный таймаут, .catch глотал) и тред НЕ
    //    открывался → readThread видел 0 сообщений → все треды скипались «нет сообщений»
    //    (31.5с/тред впустую). href собран parseThreadList и от виртуализации не зависит.
    //    Клик — только fallback без href, с коротким таймаутом (инстинкт
    //    playwright-click-needs-explicit-timeout).
    const openStart = performance.now();
    if (thread.href) {
      const threadUrl = new URL(thread.href, CHAT_URL).toString();
      await page.goto(threadUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
      // После goto ждём готовности layout чата (как в шаге 0) — best-effort под кэпом.
      await page
        .locator(CHAT_SELECTORS.threadList.layout)
        .first()
        .waitFor({ state: 'visible', timeout: CHAT_LAYOUT_READY_TIMEOUT_MS })
        .catch(() => {});
    } else {
      await frame
        .locator(`[data-qa="chatik-open-chat-${chatId}"]`)
        .click({ timeout: 3000 })
        .catch(() => {});
    }

    // Тред реально открыт и осматривается → засчитываем как processed (единообразно).
    processed++;
    openedCount++;

    // c. Читаем сообщения открытого треда с коротким поллингом ГОТОВНОСТИ вместо
    //    слепого сна: как только readThread вернул непустой тред — продолжаем
    //    (обычно быстрее прежних 800мс). В худшем случае ограничены кэпом
    //    THREAD_OPEN_READY_TIMEOUT_MS. Счётчик итераций (без Date.now) —
    //    для детерминизма. Всё в .catch — никогда не бросает; при пустом
    //    результате по кэпу продолжаем с тем, что есть (decideReply отработает
    //    как сегодня при неудачном чтении).
    let messages = await readThread(frame);
    const maxPolls = Math.ceil(THREAD_OPEN_READY_TIMEOUT_MS / THREAD_OPEN_POLL_MS);
    for (let poll = 0; poll < maxPolls && !isThreadContentReady(messages); poll += 1) {
      await page.waitForTimeout(THREAD_OPEN_POLL_MS).catch(() => {});
      messages = await readThread(frame);
    }

    // M32 timing (pt1): сколько заняло открытие+чтение этого треда — источник правды
    // по «вечности между переключением». chatId — id чата, не PII.
    const dtOpenRead = performance.now() - openStart;
    openReadMs += dtOpenRead;
    console.log(`[messages] [timing] ${logPrefix}тред ${chatId}: открытие+чтение ${Math.round(dtOpenRead)}мс`);

    // d. Политика ответа.
    const decision = decideReply(messages);

    if (decision.action === 'skip') {
      skipped++;
      markSeen(); // Помечаем чтобы не пере-сканировать в этой сессии и на следующих прогонах.
      console.log(`[messages] ${logPrefix}Тред ${chatId}: пропуск (${decision.reason})`);
      // Причина скипа в трейс-jsonl (диагноз «replied:0 skipped:20», 2026-07-04): reason —
      // константа из replyPolicy + число прочитанных сообщений треда, НЕ текст письма (PII).
      await traceMessages('thread', { chatId, action: 'skip', reason: decision.reason, msgs: messages.length }, account);
      return;
    }

    if (decision.action === 'manual') {
      manual++;
      // Трекаем, чтобы не пере-открывать этот тред (за сессию и на следующих прогонах).
      markSeen();
      // Не логируем текст письма работодателя (privacy).
      console.log(`[messages] Тред ${chatId}: нужна ручная обработка (${decision.reason})`);
      await traceMessages('thread', { chatId, action: 'manual', reason: decision.reason, msgs: messages.length }, account);
      return;
    }

    // e. action === 'needs_model' → генерируем ответ через DeepSeek.
    if (decision.action === 'needs_model') {
      // Пре-чек ЗАКРЫТОГО треда ДО генерации (живой DOM 2026-07-04): у треда закрытой
      // вакансии composer отсутствует вовсе (hh-closed-thread-no-composer) — ответить
      // некуда, токены DeepSeek жечь незачем. 3с хватает: layout уже готов (тред открыт).
      const composerVisible = await frame
        .locator(CHAT_SELECTORS.composer.newMessageText)
        .waitFor({ state: 'visible', timeout: 3000 })
        .then(() => true)
        .catch(() => false);
      if (!composerVisible) {
        skipped++;
        markSeen(); // тред закрыт — переоткрывать бессмысленно
        console.log(`[messages] ${logPrefix}Тред ${chatId}: закрыт (composer отсутствует) — пропуск без генерации`);
        await traceMessages('thread', { chatId, action: 'skip', reason: 'thread_closed' }, account);
        return;
      }

      // Берём текст последнего сообщения работодателя (untrusted-вход; в лог не пишем).
      const employerText = lastEmployerMessage(messages);

      // Название вакансии из шапки чата — best-effort, не критично если не нашли.
      const vacancyTitle = await frame
        .locator(CHAT_SELECTORS.openChat.vacancyLinkText)
        .innerText()
        .catch(() => '');

      const gen = await generateReply({
        employerMessage: employerText,
        vacancyTitle,
        resumeProfile: deepSeekContext.resumeProfile,
        salary: deepSeekContext.salary,
        preferences: deepSeekContext.preferences,
        apiKey: deepSeekContext.apiKey,
        apiUrl: deepSeekContext.apiUrl,
        model: deepSeekContext.model,
      });

      // Если модель не смогла дать ответ — отправляем на ручную обработку.
      if (gen.status !== 'ok') {
        manual++;
        // Трекаем: иначе каждый поллинг будет заново тратить токены DeepSeek на тот же тред.
        markSeen();
        console.log(`[messages] Тред ${chatId}: нет авто-ответа (${gen.status}${gen.reason ? ': ' + gen.reason : ''}), нужна ручная обработка`);
        await traceMessages('thread', { chatId, action: 'manual', reason: `gen_${gen.status}` }, account);
        return;
      }

      // Подтверждение оператора. При replyAuto=true сам флаг авторизует отправку в
      // sendReply (decideSend), confirmed не нужен. Иначе спрашиваем confirmFn.
      let confirmed = false;
      if (!replyAuto && typeof confirmFn === 'function') {
        // Показываем превью оператору (gen.text — наш сгенерированный ответ, не PII работодателя).
        confirmed = await confirmFn(gen.text).catch(() => false);
      }
      // Если нет ни replyAuto, ни confirmFn → confirmed=false → sendReply вернёт not_confirmed.

      const sendResult = await sendReply(frame, gen.text, {
        dryRun,
        replyAuto,
        confirmed,
        alreadyProcessed: false,
      });

      if (sendResult.sent) {
        replied++;
        console.log(`[messages] ${logPrefix}Тред ${chatId}: ответ отправлен`);
        await traceMessages('thread', { chatId, action: 'sent' }, account);
        // HANDSHAKE: помечаем seen ТОЛЬКО после успешной отправки (dry-run/not-confirmed
        // НЕ трекаются — поздний реальный прогон сможет отправить).
        markSeen();
        // Анти-бот: человеческая пауза после реального ответа (sent=true ⇒ не dry-run).
        const waitMs = randomDelayMs(minDelayMs, maxDelayMs);
        if (waitMs > 0) await page.waitForTimeout(waitMs).catch(() => {});
      } else {
        console.log(`[messages] Тред ${chatId}: не отправлено (${sendResult.reason})`);
        await traceMessages('thread', { chatId, action: 'not_sent', reason: sendResult.reason }, account);
      }

      return;
    }
  });

  // Считаем ошибки из runIsolated (треды, у которых выбросило необработанное исключение).
  errors = threadResults.failed;

  // M32 timing (pt1): сводка пасса — реальные числа для замера «долго/вечность». cachedSkips
  // растёт только когда передан threadCache (кросс-прогонный кэш экономит открытия).
  const passSec = (performance.now() - passStart) / 1000;
  const avg = openedCount ? Math.round(openReadMs / openedCount) : 0;
  console.log(
    `[messages] [timing] ${logPrefix}пасс: ${total} тредов за ${passSec.toFixed(1)}с — ` +
    `открыто ${openedCount}, из кэша ${cachedSkips}` +
    (openedCount ? `, среднее ${avg}мс/открытый` : '')
  );

  await traceMessages('done', { processed, replied, skipped, manual, errors, opened: openedCount, cachedSkips }, account);
  // chatFound=true → исход различает «нет новых» (processed=0) и «обработано» (M18.5).
  return { processed, replied, skipped, manual, errors, chatFound: true };
}

// Точка входа (guard — не запускается при импорте, только при прямом вызове).
if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log('src/messages.js: авто-ответы на сообщения hh.ru. Используйте processUnread(page, opts) программно.');
  console.log('Для запуска поллинга передайте page из launchBrowser и вызовите processUnread с opts.dryRun=false явно.');
  process.exit(0);
}
