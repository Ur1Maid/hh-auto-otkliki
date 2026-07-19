// Примитив безопасной отправки сообщения в чат hh.ru (chatik).
// M4.6 — safe-gated отправка с идемпотентностью через in-memory Set.
//
// Дефолт: требует явного подтверждения (--reply-manual) или флага --reply-auto.
// В dry-run НИКОГДА не трогает DOM.

import { CHAT_SELECTORS } from './selectors.js';

// ---------------------------------------------------------------------------
// createProcessedTracker — in-memory трекер обработанных тредов за сессию.
// Ключи приводятся к строке, чтобы числовой и строковый chatId были эквивалентны.
// ---------------------------------------------------------------------------

/**
 * Создаёт in-memory трекер обработанных тредов.
 * Предотвращает дублирование ответов в рамках одной сессии.
 *
 * @returns {{ has(chatId: string|number): boolean, add(chatId: string|number): void, size(): number }}
 */
export function createProcessedTracker() {
  const _set = new Set();

  return {
    /** Проверяет, был ли тред уже обработан в текущей сессии. */
    has(chatId) {
      return _set.has(String(chatId));
    },

    /** Отмечает тред как обработанный. */
    add(chatId) {
      _set.add(String(chatId));
    },

    /** Возвращает количество обработанных тредов. */
    size() {
      return _set.size;
    },
  };
}

// ---------------------------------------------------------------------------
// decideSend — чистая функция-гейт.
// Никакого DOM. Никаких сайд-эффектов. Ранний возврат по приоритету.
// ---------------------------------------------------------------------------

/**
 * Определяет, можно ли отправить сообщение в данный момент.
 * Чистая функция — без сайд-эффектов, без DOM.
 *
 * Приоритет проверок (ранний возврат):
 * 1. alreadyProcessed === true  → { send:false, reason:'already_processed' }
 * 2. dryRun === true            → { send:false, reason:'dry_run' }
 * 3. replyAuto !== true && confirmed !== true → { send:false, reason:'not_confirmed' }
 * 4. иначе                     → { send:true, reason:'auto'|'confirmed' }
 *
 * @param {{ dryRun?: boolean, replyAuto?: boolean, confirmed?: boolean, alreadyProcessed?: boolean }} [opts]
 * @returns {{ send: boolean, reason: string }}
 */
export function decideSend({ dryRun, replyAuto, confirmed, alreadyProcessed } = {}) {
  // 1. Идемпотентность — тред уже обработан в этой сессии.
  if (alreadyProcessed === true) {
    return { send: false, reason: 'already_processed' };
  }

  // 2. Dry-run — никогда не отправляем.
  if (dryRun === true) {
    return { send: false, reason: 'dry_run' };
  }

  // 3. Дефолт безопасный — требуется явное подтверждение.
  if (replyAuto !== true && confirmed !== true) {
    return { send: false, reason: 'not_confirmed' };
  }

  // 4. Отправка разрешена.
  return { send: true, reason: replyAuto === true ? 'auto' : 'confirmed' };
}

// ---------------------------------------------------------------------------
// sendReply — resilient-обёртка отправки.
// Никогда не бросает наружу. Все DOM-вызовы защищены try/catch.
// ---------------------------------------------------------------------------

/**
 * Отправляет сообщение в поле composer открытого чата.
 * Не трогает DOM, если гейт (decideSend) не пропустил.
 *
 * @param {import('playwright').Frame | import('playwright').Page} frame
 *   Playwright Frame или Page с открытым чатом.
 * @param {string} text - Текст сообщения.
 * @param {{
 *   dryRun?: boolean,
 *   replyAuto?: boolean,
 *   confirmed?: boolean,
 *   alreadyProcessed?: boolean,
 *   selectors?: { newMessageText: string, sendButton: string },
 * }} [opts]
 * @returns {Promise<{ sent: boolean, reason: string }>}
 */
export async function sendReply(frame, text, opts = {}) {
  // 1. Валидация текста — до гейта, до DOM.
  if (typeof text !== 'string' || text.trim() === '') {
    return { sent: false, reason: 'empty_text' };
  }

  // 2. Гейт безопасности — не трогаем DOM, если не пропустил.
  const decision = decideSend(opts);
  if (!decision.send) {
    return { sent: false, reason: decision.reason };
  }

  // 3. DOM-взаимодействие — всё в try/catch, наружу не бросаем.
  try {
    const sel = opts.selectors ?? CHAT_SELECTORS.composer;
    // При inline-рендере frame — вся страница hh.ru, поэтому скоупим composer внутри
    // корня chatik, чтобы не совпасть с полем или кнопкой другого чат-виджета.
    const root = frame.locator(CHAT_SELECTORS.threadList.layout).first();

    // ЖДЁМ composer (чинили composer_not_editable на всех тредах, 2026-07-04): после прямого
    // goto на /chat/<id> поле ввода монтируется позже сообщений — мгновенный isEditable ловил
    // «ещё не готов» и валил отправку. У закрытого треда composer не появится вовсе
    // (hh-closed-thread-no-composer) — waitFor честно истечёт и вернём прежний reason.
    const textarea = root.locator(sel.newMessageText);
    const appeared = await textarea
      .waitFor({ state: 'visible', timeout: 7000 })
      .then(() => true)
      .catch(() => false);
    const editable = appeared && await textarea.isEditable().catch(() => false);
    if (!editable) {
      return { sent: false, reason: 'composer_not_editable' };
    }

    // РЕАЛЬНЫЙ ввод вместо fill (чинили click_failed, живой DOM 2026-07-04): кнопка отправки
    // hh.ru disabled, пока React не увидит ВВОД; программный fill он замечает не всегда.
    // pressSequentially шлёт честные клавиатурные события на каждый символ.
    // Явные таймауты — инстинкт playwright-click-needs-explicit-timeout.
    try {
      await textarea.click({ timeout: 3000 }).catch(() => {}); // фокус (best-effort)
      await textarea.fill('', { timeout: 3000 }).catch(() => {}); // чистый старт (не дублируем черновик)
      await textarea.pressSequentially(text, { timeout: 15000 });
    } catch {
      return { sent: false, reason: 'fill_failed' };
    }

    // Ждём АКТИВАЦИИ кнопки (React включает её только увидев текст) — poll до ~2с.
    const button = root.locator(sel.sendButton);
    let enabled = false;
    for (let i = 0; i < 8 && !enabled; i += 1) {
      enabled = await button.isEnabled().catch(() => false);
      if (!enabled) await new Promise((r) => setTimeout(r, 250));
    }
    if (!enabled) {
      return { sent: false, reason: 'send_button_disabled' };
    }

    // Клик: обычный путь может не пробить hit-тест (живой DOM: центр кнопки перекрыт DIV,
    // pointer-events:none) → фолбэк dispatchEvent('click') — программный клик мимо hit-теста,
    // обработчик React срабатывает (кнопка уже enabled).
    try {
      await button.click({ timeout: 3000 });
    } catch {
      let dispatched = false;
      try {
        await button.dispatchEvent('click');
        dispatched = true;
      } catch {
        // и обычный клик, и программный dispatch не прошли
      }
      if (!dispatched) {
        return { sent: false, reason: 'click_failed' };
      }
    }

    // ВЕРИФИКАЦИЯ отправки: chatik очищает textarea после успешной отправки. Если текст
    // остался — отправки не было, честно возвращаем click_failed (не рапортуем ложный sent).
    await new Promise((r) => setTimeout(r, 700));
    const leftover = await textarea.inputValue().catch(() => '');
    if (leftover.trim() !== '') {
      return { sent: false, reason: 'click_failed' };
    }

    return { sent: true, reason: decision.reason };
  } catch {
    console.log('[replySend] Ошибка при отправке сообщения в чат');
    return { sent: false, reason: 'send_failed' };
  }
}
