import { chromium } from 'playwright';
import { getAccountStorageStatePath } from './config.js';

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
      await button.click().catch(() => {});
      await page.waitForTimeout(400);
    }
  }
}
