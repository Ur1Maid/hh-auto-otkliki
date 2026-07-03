// src/ui/src/views/Onboarding.jsx — раздел «Вход» (M25.4): wizard «Войти → hh.ru → Готово»
// поверх panel-login-флоу. «Войти» запускает задачу login (открывается отдельное окно браузера
// с hh.ru), пользователь входит там сам, «Готово» вызывает loginDone — сессия сохраняется в
// .hh-session/.
//
// Два сигнала уровня модуля (chosenAccount/savedFor) — не React state: view-функции этой ветки
// stateless (см. Accounts.jsx/Settings.jsx), а сигналы переживают переключение разделов (роутер
// размонтирует секцию — локальный state пропал бы вместе с ней).

import { signal } from '@preact/signals';
import { accounts, live, tasks } from '../state/data.js';
import { start, stop, loginDone, addAccount } from '../api.js';
import { pushToast } from '../state/toasts.js';
import { Card, Select, Button, Badge, StatusDot, EmptyState, Skeleton, TextField, TextArea } from '../components/primitives.jsx';

/** Поля формы «Добавить аккаунт» — сигналы уровня модуля (view stateless, как chosenAccount). */
const naName = signal('');
const naResume = signal('');
const naSalary = signal('');
const naPrefs = signal('');
/** true, пока идёт создание аккаунта (гасим кнопку от двойного клика). */
const naBusy = signal(false);

/** Создать аккаунт из формы онбординга. Тосты вместо alert; после успеха — очистка полей. */
async function handleCreateAccount() {
  if (naBusy.value) return;
  const name = naName.value.trim();
  if (!name) { pushToast('Укажите имя аккаунта', 'error'); return; }
  if (!naResume.value.trim()) { pushToast('Вставьте резюме', 'error'); return; }
  naBusy.value = true;
  try {
    const json = await addAccount({
      name,
      resume: naResume.value,
      salary: naSalary.value,
      preferences: naPrefs.value,
    });
    if (!json || json.ok === false) {
      pushToast('Не удалось создать аккаунт: ' + ((json && json.error) || ''), 'error');
    } else {
      pushToast('Аккаунт создан: ' + json.account + ' — теперь «Войти»', 'success');
      naName.value = ''; naResume.value = ''; naSalary.value = ''; naPrefs.value = '';
      chosenAccount.value = json.account; // выберем новый аккаунт в шаге входа
    }
  } catch {
    pushToast('Ошибка создания аккаунта', 'error');
  } finally {
    naBusy.value = false;
  }
}

/** Карточка «Добавить аккаунт» — онбординг на чистой машине (нет config/accounts/). */
function AddAccountCard() {
  return (
    <Card title="Добавить аккаунт">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
        <p style={{ margin: 0 }}>
          Заведите аккаунт: имя (латиницей), ваше резюме и зарплатные ожидания. После создания
          нажмите «Войти» ниже и войдите в hh.ru.
        </p>
        <TextField label="Имя аккаунта" value={naName.value} onInput={(v) => (naName.value = v)} placeholder="напр. ivan" />
        <TextArea label="Резюме (обязательно)" value={naResume.value} onInput={(v) => (naResume.value = v)} rows={8} placeholder="Опыт, навыки, образование…" />
        <TextArea label="Зарплатные ожидания" value={naSalary.value} onInput={(v) => (naSalary.value = v)} rows={3} placeholder="напр. от 250000 ₽, готов обсуждать" />
        <TextArea label="Предпочтения (необязательно)" value={naPrefs.value} onInput={(v) => (naPrefs.value = v)} rows={3} placeholder="удалёнка, стек, что важно…" />
        <div>
          <Button variant="primary" disabled={naBusy.value} onClick={handleCreateAccount}>
            Создать аккаунт
          </Button>
        </div>
      </div>
    </Card>
  );
}

/** Явный выбор аккаунта в Select ('' = автовыбор — см. `selected` в Onboarding()). */
const chosenAccount = signal('');
/** Аккаунт, для которого вход только что сохранён (показ шага 3); сброс при смене аккаунта и новом «Войти». */
const savedFor = signal('');

// Те же подписи живости, что и в старой панели (src/ui/app.js:232), Dashboard.jsx и Accounts.jsx.
const LIVENESS_LABEL = {
  working: 'работает',
  stalled: 'завис',
  captcha: 'капча',
  limit: 'лимит откликов',
  logged_out: 'разлогин',
  idle: 'простой',
};

/**
 * Объединяет config-список аккаунтов (основной порядок) с именами из live-снимка, которых там
 * ещё нет (live может обогнать неспешный опрос accounts). Never throws на битом снимке.
 */
function collectAccountNames(accList, liveSnap) {
  const primary = Array.isArray(accList) ? accList.filter((a) => typeof a === 'string' && a) : [];
  const seen = new Set(primary);
  const liveAccounts = Array.isArray(liveSnap?.accounts) ? liveSnap.accounts : [];
  const extra = [];
  for (const a of liveAccounts) {
    const name = a && typeof a === 'object' ? a.account : null;
    if (typeof name === 'string' && name && !seen.has(name)) {
      seen.add(name);
      extra.push(name);
    }
  }
  return primary.concat(extra);
}

/** Найти live-запись аккаунта в снимке «Сейчас» (или null, если аккаунт в снимке отсутствует). */
function findLiveEntry(liveSnap, name) {
  const liveAccounts = Array.isArray(liveSnap?.accounts) ? liveSnap.accounts : [];
  return liveAccounts.find((a) => a && typeof a === 'object' && a.account === name) || null;
}

/** Имена аккаунтов со статусом «разлогин» в снимке «Сейчас». Never throws на битом снимке. */
function loggedOutNames(liveSnap) {
  const liveAccounts = Array.isArray(liveSnap?.accounts) ? liveSnap.accounts : [];
  return liveAccounts
    .filter((a) => a && typeof a === 'object' && a.liveness === 'logged_out' && typeof a.account === 'string' && a.account)
    .map((a) => a.account);
}

/** Старт login-задачи (шаг 1 → 2); тосты вместо alert() старой панели (app.js:196-203). */
async function handleLoginStart(name) {
  savedFor.value = '';
  try {
    const json = await start({ task: 'login', account: name, live: true });
    if (!json || json.ok === false) {
      pushToast('Не удалось запустить вход: ' + ((json && json.reason) || ''), 'error');
    }
  } catch {
    pushToast('Ошибка запуска входа', 'error');
  }
}

/** Сигнал завершения панельного логина; поле ошибки здесь — `error`, не `reason` (app.js:219-227). */
async function handleLoginDone(name) {
  try {
    const json = await loginDone({ account: name });
    if (!json || !json.ok) {
      pushToast('Не удалось сохранить вход: ' + ((json && json.error) || ''), 'error');
    } else {
      pushToast('Вход сохранён: ' + name, 'success');
      savedFor.value = name;
    }
  } catch {
    pushToast('Ошибка сохранения входа', 'error');
  }
}

/** Отмена запущенного login-флоу (шаг 2 → 1); тосты вместо alert() старой панели. */
async function handleLoginCancel(name) {
  try {
    const json = await stop({ account: name, task: 'login' });
    if (!json || json.ok === false) {
      pushToast('Не удалось отменить вход: ' + ((json && json.reason) || ''), 'error');
    }
  } catch {
    pushToast('Ошибка отмены входа', 'error');
  }
}

export function Onboarding() {
  const accList = accounts.value;
  const liveSnap = live.value;

  if ((!Array.isArray(accList) || accList.length === 0) && liveSnap === null) {
    return (
      <section class="view onboarding">
        <Card title="Загрузка данных">
          <Skeleton lines={4} />
        </Card>
      </section>
    );
  }

  const names = collectAccountNames(accList, liveSnap);

  if (names.length === 0) {
    return (
      <section class="view onboarding">
        <div class="onboarding-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
          <EmptyState
            icon="⊘"
            title="Аккаунтов нет"
            hint="создайте первый аккаунт ниже — панель заведёт config/accounts/<имя>/ и подхватит его"
          />
          <AddAccountCard />
        </div>
      </section>
    );
  }

  const loggedOut = loggedOutNames(liveSnap);
  const selected = names.includes(chosenAccount.value)
    ? chosenAccount.value
    : loggedOut.find((n) => names.includes(n)) || names[0];
  const taskList = Array.isArray(tasks.value) ? tasks.value : [];
  const loginRunning = taskList.some((t) => t && t.account === selected && t.task === 'login');
  const entry = findLiveEntry(liveSnap, selected);
  const liveness = entry ? entry.liveness : 'idle';
  const step = savedFor.value === selected ? 3 : loginRunning ? 2 : 1;

  return (
    <section class="view onboarding">
      {/* Инлайн-стили ниже — временная раскладка: ветка не владеет CSS; переезд в .onboarding-* при интеграции M26. */}
      <div class="onboarding-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
        {loggedOut.length > 0 && (
          <Card title="Требуют входа">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
              <div style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
                {loggedOut.map((name) => (
                  <Badge key={name} kind="danger">{name}</Badge>
                ))}
              </div>
              <p style={{ margin: 0 }}>Сессия истекла — пройдите вход заново.</p>
            </div>
          </Card>
        )}

        <Card title="Вход в hh.ru">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
            <Select
              label="Аккаунт"
              value={selected}
              options={names.map((n) => ({ value: n, label: n }))}
              onChange={(v) => {
                chosenAccount.value = v;
                savedFor.value = '';
              }}
            />

            <div style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
              <StatusDot state={liveness} label={LIVENESS_LABEL[liveness] || 'простой'} />
              {liveness === 'logged_out' && <Badge kind="danger">разлогин</Badge>}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', opacity: step === 1 ? 1 : 0.6 }}>
                <div style={{ fontWeight: step === 1 ? 'bold' : 'normal' }}>1. Войти</div>
                <p style={{ margin: 0 }}>Откроется отдельное окно браузера с формой входа hh.ru.</p>
                <div>
                  <Button variant="primary" disabled={loginRunning} onClick={() => handleLoginStart(selected)}>
                    Войти
                  </Button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', opacity: step === 2 ? 1 : 0.6 }}>
                <div style={{ fontWeight: step === 2 ? 'bold' : 'normal' }}>2. hh.ru</div>
                <p style={{ margin: 0 }}>
                  В открывшемся окне войдите в аккаунт (логин, пароль, код). Не закрывайте окно сами.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', opacity: step === 3 ? 1 : 0.6 }}>
                <div style={{ fontWeight: step === 3 ? 'bold' : 'normal' }}>3. Готово</div>
                <p style={{ margin: 0 }}>
                  Когда вход выполнен, нажмите «Готово» — сессия сохранится, окно закроется.
                </p>
                {/* step===3 гасит кнопки и в окно (~1с), пока login-задача ещё не пропала из опроса tasks. */}
                <div style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
                  <Button
                    variant="primary"
                    disabled={!loginRunning || step === 3}
                    onClick={() => handleLoginDone(selected)}
                  >
                    Готово (сохранить вход)
                  </Button>
                  {loginRunning && step !== 3 && (
                    <Button variant="ghost" onClick={() => handleLoginCancel(selected)}>
                      Отмена
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {step === 3 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                <div>
                  <Badge kind="success">вход сохранён</Badge>
                </div>
                <p style={{ margin: 0 }}>
                  Сессия аккаунта {selected} сохранена. Запустить отклики можно в разделах
                  «Аккаунты» или «Управление».
                </p>
              </div>
            )}
          </div>
        </Card>

        <AddAccountCard />
      </div>
    </section>
  );
}
