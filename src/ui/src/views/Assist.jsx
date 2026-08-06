// src/ui/src/views/Assist.jsx — assist-only оценка вакансий LinkedIn/GetMatch без отправки.

import { useRef, useState } from 'preact/hooks';
import { accounts } from '../state/data.js';
import { assist } from '../api.js';
import { pushToast } from '../state/toasts.js';
import { Badge, Button, Card, EmptyState, ProgressBar, Select, TextArea } from '../components/primitives.jsx';
import { IconExternal } from '../components/icons.jsx';

const MAX_VACANCY_LENGTH = 30000;
const SOURCES = [
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'getmatch', label: 'GetMatch' },
];
const SOURCE_VALUES = new Set(SOURCES.map((item) => item.value));
const ERROR_MESSAGES = {
  invalid_input: 'Проверьте выбранный профиль и текст вакансии.',
  invalid_source: 'Выбран неподдерживаемый источник.',
  account_not_found: 'Профиль не найден. Обновите список или создайте новый.',
  resume_missing: 'В выбранном профиле нет резюме.',
  no_api_key: 'Для приложения не настроен ключ DeepSeek.',
  insufficient_balance: 'На балансе DeepSeek недостаточно средств.',
  ai_unavailable: 'Сервис подготовки ответа временно недоступен. Повторите позже.',
  ai_invalid_response: 'Не удалось подготовить корректный черновик. Повторите запрос.',
};

function messageForCode(code) {
  return ERROR_MESSAGES[code] || 'Не удалось подготовить результат. Повторите попытку.';
}

function hasInvalidControlChar(value) {
  return [...value].some((char) => {
    const code = char.charCodeAt(0);
    return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127;
  });
}

function validate({ source, account, vacancyText, accountNames }) {
  if (!SOURCE_VALUES.has(source)) return ERROR_MESSAGES.invalid_source;
  if (!account || !accountNames.includes(account)) return 'Выберите существующий профиль.';
  if (!vacancyText.trim()) return 'Вставьте текст вакансии.';
  if (vacancyText.length > MAX_VACANCY_LENGTH) return 'Текст вакансии не должен превышать 30 000 символов.';
  if (hasInvalidControlChar(vacancyText)) return 'Удалите недопустимые управляющие символы из текста вакансии.';
  return '';
}

export function Assist() {
  const [source, setSource] = useState('linkedin');
  const [account, setAccount] = useState('');
  const [vacancyText, setVacancyText] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const accountNames = (Array.isArray(accounts.value) ? accounts.value : []).filter(
    (name) => typeof name === 'string' && name,
  );
  const selectedAccount = accountNames.includes(account) ? account : (accountNames[0] || '');

  function invalidate() {
    setResult(null);
    setError('');
  }

  function changeSource(value) {
    setSource(value);
    invalidate();
  }

  function changeAccount(value) {
    setAccount(value);
    invalidate();
  }

  function changeVacancy(value) {
    setVacancyText(value);
    invalidate();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busyRef.current) return;

    const validationError = validate({ source, account: selectedAccount, vacancyText, accountNames });
    if (validationError) {
      setError(validationError);
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await assist({ source, account: selectedAccount, vacancyText });
      if (!response || response.ok !== true) {
        setError(messageForCode(response?.code));
        return;
      }
      const score = Number(response.score);
      if (!Number.isFinite(score) || typeof response.draft !== 'string' || !response.draft.trim()) {
        setError(ERROR_MESSAGES.ai_invalid_response);
        return;
      }
      setResult({
        score: Math.max(0, Math.min(100, Math.round(score))),
        draft: response.draft,
      });
    } catch {
      setError('Не удалось связаться с приложением. Повторите попытку.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      const clipboard = globalThis.navigator?.clipboard;
      if (!clipboard || typeof clipboard.writeText !== 'function') throw new Error();
      await clipboard.writeText(result?.draft || '');
      pushToast('Черновик скопирован', 'success');
    } catch {
      pushToast('Не удалось скопировать автоматически — выделите текст вручную', 'error');
    }
  }

  const status = busy
    ? 'Оцениваем вакансию и готовим черновик…'
    : error || (result ? 'Результат готов.' : '');

  return (
    <section class="view assist">
      <div class="assist-note" role="note">
        Приложение ничего не отправляет — отклик отправляется вручную.
      </div>

      {accountNames.length === 0 ? (
        <EmptyState
          icon={<IconExternal size={24} />}
          title="Нет профиля для подготовки отклика"
          hint="Создайте профиль и добавьте резюме, затем вернитесь в помощник."
        >
          <a class="cui-btn cui-btn--primary" href="#/onboarding">Добавить профиль</a>
        </EmptyState>
      ) : (
        <div class="assist-grid">
          <Card title="Вакансия">
            <form class="assist-form" onSubmit={handleSubmit} aria-busy={busy}>
              <fieldset class="assist-fields" disabled={busy}>
                <div class="assist-selects">
                  <Select
                    label="Источник"
                    name="source"
                    value={source}
                    options={SOURCES}
                    onChange={changeSource}
                  />
                  <Select
                    label="Профиль"
                    name="account"
                    value={selectedAccount}
                    options={accountNames.map((name) => ({ value: name, label: name }))}
                    onChange={changeAccount}
                  />
                </div>

                <label class="cui-field" for="assist-vacancy">
                  <span class="cui-field__label">Текст вакансии</span>
                  <textarea
                    id="assist-vacancy"
                    class="cui-input assist-vacancy"
                    name="vacancyText"
                    rows={12}
                    maxLength={MAX_VACANCY_LENGTH}
                    required
                    value={vacancyText}
                    placeholder="Вставьте описание вакансии целиком…"
                    aria-describedby="assist-vacancy-counter"
                    onInput={(event) => changeVacancy(event.currentTarget.value)}
                  />
                  <span id="assist-vacancy-counter" class="assist-counter">
                    {vacancyText.length.toLocaleString('ru-RU')} / 30 000
                  </span>
                </label>
              </fieldset>

              <div class="assist-actions">
                <Button type="submit" variant="primary" disabled={busy}>
                  {busy ? 'Готовим…' : 'Оценить и подготовить'}
                </Button>
              </div>
              <div class={'assist-status' + (error ? ' assist-status--error' : '')} aria-live="polite">
                {status}
              </div>
            </form>
          </Card>

          {result && (
            <Card
              title="Результат"
              actions={<Button disabled={!result.draft} onClick={handleCopy}>Копировать</Button>}
            >
              <div class="assist-result">
                <div class="assist-score">
                  <strong>{result.score} / 100</strong>
                  <Badge kind="success">Оценено</Badge>
                  <Badge kind="success">Черновик готов</Badge>
                </div>
                <ProgressBar value={result.score} max={100} />
                <TextArea
                  label="Черновик отклика"
                  name="draft"
                  rows={12}
                  value={result.draft}
                  onInput={(draft) => setResult({ ...result, draft })}
                />
              </div>
            </Card>
          )}
        </div>
      )}
    </section>
  );
}
