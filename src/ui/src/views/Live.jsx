// src/ui/src/views/Live.jsx — понятный снимок всех задач по профилям без управляющих действий.

import { Card, StatusDot, ProgressBar, EmptyState, Badge, Button } from '../components/primitives.jsx';
import { live, metrics } from '../state/data.js';
import { navigate } from '../router.js';
import { accCtlId } from './Tasks.jsx';

const LIVENESS_LABEL = {
  working: 'работает',
  stalled: 'нет отклика',
  captcha: 'нужна капча',
  limit: 'достигнут лимит',
  logged_out: 'нужен вход',
  idle: 'не запущено',
};

const TASK_LABEL = {
  apply: 'Отклики',
  messages: 'Сообщения',
  resume: 'Обновление резюме',
  login: 'Вход в hh.ru',
  poll: 'Проверка сообщений',
};

const EVENT_META = {
  clicked: { label: 'Отклик отправлен', kind: 'success' },
  dry_run: { label: 'Отклик подготовлен', kind: 'info' },
  already_applied: { label: 'Отклик уже был', kind: 'info' },
  skipped: { label: 'Вакансия пропущена', kind: 'neutral' },
  manual_needed: { label: 'Нужен ручной шаг', kind: 'warning' },
  limit_reached: { label: 'Достигнут лимит', kind: 'warning' },
  quit: { label: 'Выполнение остановлено', kind: 'neutral' },
  error: { label: 'Произошла ошибка', kind: 'danger' },
};

function fmtAge(ms) {
  if (!Number.isFinite(ms)) return 'давно не обновлялось';
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return seconds + ' с назад';
  return Math.round(seconds / 60) + ' мин назад';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function fmtHM(d) {
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function fmtLimit(limit) {
  const reset = new Date(limit.resetAt);
  if (isNaN(reset.getTime())) return '';
  const resetTxt = fmtHM(reset) + ' ' + pad2(reset.getDate()) + '.' + pad2(reset.getMonth() + 1);
  const hit = limit.hitAt ? new Date(limit.hitAt) : null;
  const hitTxt = hit && !isNaN(hit.getTime()) ? ' в ' + fmtHM(hit) : '';
  return 'Лимит откликов достигнут' + hitTxt + ' · снова можно после ' + resetTxt;
}

function livenessKind(state) {
  if (state === 'working') return 'success';
  if (state === 'captcha' || state === 'limit') return 'warning';
  if (state === 'stalled' || state === 'logged_out') return 'danger';
  return 'neutral';
}

function taskLabel(task) {
  if (!task) return 'Нет активной задачи';
  return TASK_LABEL[task] || 'Фоновая задача';
}

function eventMeta(status) {
  return EVENT_META[status] || { label: 'Состояние обновлено', kind: 'neutral' };
}

function num(value) {
  return Number.isFinite(value) ? value : 0;
}

/** Новые снимки несут все tasks[]; старые — только задачу-представителя на уровне аккаунта. */
function taskSnapshots(account) {
  const snapshots = Array.isArray(account?.tasks)
    ? account.tasks.filter((task) => task && typeof task === 'object')
    : [];
  return snapshots.length > 0 ? snapshots : [account];
}

function goLogin(account) {
  navigate('tasks');
  setTimeout(() => {
    const el = document.getElementById(accCtlId(account));
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.style.outline = '2px solid var(--accent)';
    setTimeout(() => { el.style.outline = ''; }, 2000);
  }, 50);
}

function TaskCounters({ counts }) {
  if (!counts || typeof counts !== 'object') return null;
  return (
    <div class="live-counters">
      <div><span>Просмотрено</span><strong>{num(counts.viewed)}</strong></div>
      <div><span>Отправлено</span><strong>{num(counts.sent)}</strong></div>
      <div><span>Пропущено</span><strong>{num(counts.skipped)}</strong></div>
      <div><span>Уже были</span><strong>{num(counts.alreadyApplied)}</strong></div>
      <div><span>Ручной шаг</span><strong>{num(counts.manual)}</strong></div>
      <div><span>Ошибки</span><strong>{num(counts.errors)}</strong></div>
    </div>
  );
}

export function Live() {
  const snapshot = live.value;
  const metricSnapshot = metrics.value;
  const resource = snapshot?.resources?.latest;
  const tokenTotals = metricSnapshot?.tokenTotals || {};
  const totalTokens = num(tokenTotals.promptTokens) + num(tokenTotals.completionTokens);
  const accountList = Array.isArray(snapshot?.accounts) ? snapshot.accounts : [];

  return (
    <section class="view live-view">
      <Card title="Ресурсы системы">
        {resource ? (
          <div class="live-resources">
            <div><span>Память</span><strong>{num(resource.rssMb)} МБ</strong></div>
            <div><span>CPU</span><strong>{num(resource.cpuPercent)}%</strong></div>
            <div><span>Открытые контексты</span><strong>{num(resource.openContexts)}</strong></div>
            <div>
              <span>DeepSeek</span>
              <strong>{metricSnapshot ? '≈$' + num(metricSnapshot.estCostUsd).toFixed(2) : '—'}</strong>
              <small>{metricSnapshot ? totalTokens + ' токенов' : 'нет данных'}</small>
            </div>
          </div>
        ) : (
          <p class="live-muted">Замеры появятся после запуска автоматизации.</p>
        )}
      </Card>

      {accountList.length === 0 ? (
        <EmptyState title="Профили пока не добавлены" hint="Добавьте профиль и запустите первую задачу." />
      ) : (
        <div class="live-accounts">
          {accountList.map((account) => {
            const recentEvents = Array.isArray(account.recentEvents) ? account.recentEvents : [];
            return (
              <Card
                key={account.account}
                title={account.account}
                actions={<StatusDot state={account.liveness} label={LIVENESS_LABEL[account.liveness] || 'состояние неизвестно'} />}
              >
                {account.limit && <p class="live-limit">{fmtLimit(account.limit)}</p>}
                <div class="live-task-list">
                  {taskSnapshots(account).map((task, index) => {
                    const state = task?.liveness || 'idle';
                    const progressKnown = Number.isFinite(task?.progressPct);
                    return (
                      <article class="live-task" key={`${account.account}|${task?.task || 'idle'}|${index}`}>
                        <header class="live-task__header">
                          <div>
                            <strong>{taskLabel(task?.task)}</strong>
                            <p>{task?.phaseLabel || 'Простаивает'}</p>
                          </div>
                          <Badge kind={livenessKind(state)}>{LIVENESS_LABEL[state] || 'состояние неизвестно'}</Badge>
                        </header>

                        {progressKnown && (
                          <div class="live-progress">
                            <div class="live-progress__label">
                              <span>Прогресс</span>
                              <strong>{num(task.index)} из {num(task.total)}</strong>
                            </div>
                            <ProgressBar value={task.progressPct} />
                          </div>
                        )}

                        <div class="live-task__meta">Обновлено {fmtAge(task?.ageMs)}</div>
                        <TaskCounters counts={task?.counts} />
                        {state === 'logged_out' && (
                          <Button variant="ghost" onClick={() => goLogin(account.account)}>
                            Перейти ко входу
                          </Button>
                        )}
                      </article>
                    );
                  })}
                </div>

                {recentEvents.length > 0 && (
                  <div class="live-events">
                    <span>Последние события</span>
                    <div>
                      {recentEvents.map((event, index) => {
                        const meta = eventMeta(event?.status);
                        return <Badge key={`${event?.at || index}|${event?.status || ''}`} kind={meta.kind}>{meta.label}</Badge>;
                      })}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
