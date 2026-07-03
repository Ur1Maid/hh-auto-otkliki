// src/ui/src/views/Accounts.jsx — раздел «Аккаунты» (M25.2): карточка на аккаунт — статус
// сессии, KPI, запущенные задачи, быстрые Старт/Стоп/Войти.

import { accounts, live, metrics, tasks } from '../state/data.js';
import { start, stop, loginDone } from '../api.js';
import { pushToast } from '../state/toasts.js';
import { Card, StatusDot, Badge, EmptyState, Skeleton, Button } from '../components/primitives.jsx';

// Те же подписи живости, что и в старой панели (src/ui/app.js:232) и в Dashboard.jsx.
const LIVENESS_LABEL = {
  working: 'работает',
  stalled: 'завис',
  captcha: 'капча',
  limit: 'лимит откликов',
  logged_out: 'разлогин',
  idle: 'простой',
};

// Подписи задач для бейджей запущенных процессов (старая панель: app.js:233, + login).
const TASK_LABEL = {
  apply: 'Отклики',
  messages: 'Сообщения',
  resume: 'Резюме',
  login: 'Вход',
};

/** Клампит нечисловые значения агрегатов в 0 (идиома Dashboard.jsx/src/lib/metrics.js). */
function num(v) {
  return Number.isFinite(v) ? v : 0;
}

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

/** Старт задачи; тосты вместо alert() старой панели (app.js:196-203). Never throws наружу. */
async function handleStart(payload) {
  try {
    const json = await start(payload);
    if (!json || json.ok === false) {
      pushToast('Не удалось запустить: ' + ((json && json.reason) || ''), 'error');
    }
  } catch {
    pushToast('Ошибка запуска', 'error');
  }
}

/** Стоп задачи(-й) аккаунта; тосты вместо alert() старой панели (app.js:205-216). */
async function handleStop(payload) {
  try {
    const json = await stop(payload);
    if (!json || json.ok === false) {
      pushToast('Не удалось остановить: ' + ((json && json.reason) || ''), 'error');
    }
  } catch {
    pushToast('Ошибка остановки', 'error');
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
    }
  } catch {
    pushToast('Ошибка сохранения входа', 'error');
  }
}

export function Accounts() {
  const accList = accounts.value;
  const liveSnap = live.value;

  if ((!Array.isArray(accList) || accList.length === 0) && liveSnap === null) {
    return (
      <section class="view accounts">
        <h2>Аккаунты</h2>
        <Card title="Загрузка данных">
          <Skeleton lines={4} />
        </Card>
      </section>
    );
  }

  const names = collectAccountNames(accList, liveSnap);
  const taskList = Array.isArray(tasks.value) ? tasks.value : [];
  const m = metrics.value;

  if (names.length === 0) {
    return (
      <section class="view accounts">
        <h2>Аккаунты</h2>
        <EmptyState icon="⊘" title="Аккаунтов нет" hint="добавьте аккаунт в config/accounts/ и сохраните сессию" />
      </section>
    );
  }

  return (
    <section class="view accounts">
      <h2>Аккаунты</h2>

      {/* Инлайн-стили ниже — временная раскладка: ветка не владеет CSS; переезд в .accounts-* при интеграции M26. */}
      <div class="accounts-list" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {names.map((name) => {
          const entry = findLiveEntry(liveSnap, name);
          const liveness = entry ? entry.liveness : 'idle';
          const accountTasks = taskList.filter((t) => t && t.account === name);
          const applyRunning = accountTasks.some((t) => t.task === 'apply');
          const loginRunning = accountTasks.some((t) => t.task === 'login');
          const hasRunning = accountTasks.length > 0;
          const stats = m?.responses?.byAccount?.[name];

          return (
            <Card key={name} title={name}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <StatusDot state={liveness} label={LIVENESS_LABEL[liveness] || 'простой'} />
                  <span>{entry ? entry.phaseLabel : ''}</span>
                  {liveness === 'logged_out' ? (
                    <Badge kind="danger">разлогин</Badge>
                  ) : entry ? (
                    <Badge kind="success">в сети</Badge>
                  ) : (
                    <Badge kind="neutral">нет данных</Badge>
                  )}
                </div>

                <div>
                  {stats ? (
                    <span>{num(stats.applied)} откликов · {num(stats.total)} осмотрено · {num(stats.errors)} ошибок</span>
                  ) : (
                    <span>ещё нет статистики</span>
                  )}
                </div>

                {accountTasks.length > 0 && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {accountTasks.map((t) => (
                      <Badge key={t.task} kind="info">{TASK_LABEL[t.task] || t.task}</Badge>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <Button
                    variant="primary"
                    disabled={applyRunning}
                    onClick={() => handleStart({ task: 'apply', account: name, live: true })}
                  >
                    Старт
                  </Button>
                  <Button
                    variant="danger"
                    disabled={!hasRunning}
                    onClick={() => handleStop({ account: name })}
                  >
                    Стоп
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={loginRunning}
                    onClick={() => handleStart({ task: 'login', account: name, live: true })}
                  >
                    Войти
                  </Button>
                  {loginRunning && (
                    <Button variant="ghost" onClick={() => handleLoginDone(name)}>
                      Готово (сохранить вход)
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
