import { chromium } from 'playwright';
import { getAccountStorageStatePath } from './config.js';
import { isApplyFlowUrl } from './lib/popupPolicy.js';
import { detectPageAntiBot } from './lib/runState.js';

// Кэп на любую навигацию (вместо дефолтных 30с Playwright): одна медленная страница не должна
// вешать прогон и генерить «Ошибка: таймаут». 25с — с запасом для честной загрузки, но заметно
// быстрее сдаётся на зависшей/антибот-странице (пер-вакансийный goto к тому же обёрнут в review.js).
export const NAV_TIMEOUT_MS = 25000;
const APPLY_FLOW_POPUP_TIMEOUT_MS = 3000;

export async function shouldKeepApplyFlowPopup(popup, timeoutMs = APPLY_FLOW_POPUP_TIMEOUT_MS) {
  let url = '';
  try { url = popup.url(); } catch { return false; }

  if (isApplyFlowUrl(url) || detectPageAntiBot({ url })) return true;
  if (url !== 'about:blank') return false;

  try {
    await popup.waitForURL(
      (candidateUrl) => isApplyFlowUrl(String(candidateUrl)) || detectPageAntiBot({ url: String(candidateUrl) }),
      { timeout: timeoutMs },
    );
  } catch {
    try { url = popup.url(); } catch { return false; }
    return isApplyFlowUrl(url) || detectPageAntiBot({ url });
  }

  try { url = popup.url(); } catch { return false; }
  return isApplyFlowUrl(url) || detectPageAntiBot({ url });
}

export async function launchBrowser({ account = 'default', storageStatePath = getAccountStorageStatePath(account), useSavedSession = true, slowMo = 80 } = {}) {
  const contextOptions = {
    viewport: { width: 1366, height: 900 },
    locale: 'ru-RU',
    timezoneId: 'Asia/Yekaterinburg'
  };

  if (useSavedSession) {
    contextOptions.storageState = storageStatePath;
  }

  // По умолчанию — встроенный Chromium Playwright. На машинах, где он не запускается
  // (напр. SxS-ошибка Windows), можно указать системный браузер через HH_BROWSER_CHANNEL
  // ('chrome' или 'msedge'). В упакованном приложении встроенного Chromium НЕТ (он в кэше
  // ms-playwright, а не в node_modules) — панель по умолчанию выставляет канал 'chrome'
  // (lib/packagedPaths.js), поэтому нужен установленный системный браузер.
  const launchOptions = {
    headless: false,
    slowMo: Number.isFinite(slowMo) && slowMo >= 0 ? slowMo : 80
  };
  const channel = process.env.HH_BROWSER_CHANNEL?.trim();
  if (channel) launchOptions.channel = channel;

  let browser;
  try {
    browser = await chromium.launch(launchOptions);
  } catch (error) {
    // Частый кейс раздачи exe: канал задан (напр. 'chrome'), а браузер не установлен.
    // Даём понятную подсказку вместо сырого стека Playwright.
    if (channel) {
      throw new Error(
        `Не удалось запустить браузер '${channel}'. Установите Google Chrome (или задайте ` +
        `HH_BROWSER_CHANNEL=msedge для Edge). Исходная ошибка: ${error.message}`,
        { cause: error },
      );
    }
    throw error;
  }

  // Если создание контекста/страницы упадёт после успешного launch (напр. битый
  // storageState), браузер уже запущен — закрываем его, чтобы процесс не осиротел
  // (важно для демона, работающего часами).
  try {
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    // Страховка от 30-сек зависаний: дефолтный таймаут навигации Playwright — 30с, и одна
    // медленная/антибот-страница вакансии вешала весь прогон на 30с и сыпала «Ошибка: таймаут».
    // Ставим единый вменяемый кэп на ВСЕ навигации (goto/reload/waitForNavigation) этой страницы.
    context.setDefaultNavigationTimeout(NAV_TIMEOUT_MS);

    // Одна рабочая вкладка (запрос владельца 2026-07-06). hh.ru открывает часть ссылок в НОВОЙ
    // вкладке (target="_blank": заголовки вакансий «Похожие», внешние ссылки). Без обработки такие
    // вкладки копятся и «забываются», раздувая память демона. Закрываем посторонние всплывающие
    // вкладки; вкладку формы отклика hh.ru оставляем — её подхватывает apply-флоу (review.js).
    // Best-effort: не рабочую (page) не трогаем, все ошибки глушим (см. lib/popupPolicy.js).
    context.on('page', async (popup) => {
      if (popup === page) return;
      try {
        await popup.waitForLoadState('domcontentloaded').catch(() => {});
        // hh.ru иногда открывает форму отклика как about:blank и навигирует её клиентски позже —
        // ждём коротко allowlisted URL формы или trusted CAPTCHA. Внешний URL закрываем.
        if (await shouldKeepApplyFlowPopup(popup)) return;
        await popup.close().catch(() => {});
      } catch { /* best-effort: лишняя вкладка — не критично для прогона */ }
    });

    return { browser, context, page };
  } catch (error) {
    await browser.close().catch(() => {});
    throw error;
  }
}

export async function dismissHarmlessPopups(page) {
  const harmlessLabels = [
    'Принять',
    'Понятно',
    'Хорошо',
    'Закрыть',
    'Не сейчас',
    'Позже'
  ];

  for (const label of harmlessLabels) {
    const button = page.getByRole('button', { name: label }).first();
    if (await button.isVisible().catch(() => false)) {
      // Явный короткий timeout (чинили «страница 2+ выдачи виснет >30с», 2026-07-04):
      // click() без таймаута ждёт actionability до дефолтных 30с. Виджет (опрос/чат-бабл)
      // с перекрытой кнопкой «Закрыть» вешал КАЖДЫЙ вызов на 30с — это best-effort
      // закрытие попапов, не критичный шаг: не кликнулось за 2с → идём дальше.
      await button.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(400);
    }
  }
}
