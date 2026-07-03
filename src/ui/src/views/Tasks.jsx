// src/ui/src/views/Tasks.jsx — раздел «Управление» (M24.1): независимый Старт/Стоп задач
// apply/messages/resume/login по каждому аккаунту + поля поиска text/area/limit для «Откликов».
// Логика — 1:1 из src/ui/app.js (loadControl/startTask/stopTask/loginDone, M11.10/M12.7/M19.6):
// alert() заменён тостами, ручная перерисовка (loadControl) — сигналами accounts/tasks
// (опрос раз в 1 с в state/data.js — та же кадентность, что setInterval(loadControl, 1000)).

import { useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Card, TextField, NumberField, Button, Badge, EmptyState } from '../components/primitives.jsx';
import { accounts, tasks, live } from '../state/data.js';
import { pushToast } from '../state/toasts.js';
import * as api from '../api.js';

const TASK_LABELS = { apply: 'Отклики', messages: 'Сообщения', resume: 'Резюме' };
const TASKS = ['apply', 'messages', 'resume'];

// Ключ acc+'\0'+task → true: показать «остановлено» до следующего снимка задач
// (перенос controlStopped из app.js; сигнал — чтобы стоп перерисовывал строку сразу).
const controlStopped = signal({});

function setStopped(key, on) {
  const next = { ...controlStopped.value };
  if (on) next[key] = true;
  else delete next[key];
  controlStopped.value = next;
}

// Якорь per-account карточки — цель «→ Войти» из раздела «Сейчас» (M19.3; проводка — M24.2).
export function accCtlId(acc) {
  return 'ctl-acc-' + String(acc).replace(/[^A-Za-z0-9_-]/g, '_');
}

// payload.live === true — панель стартует live-режим (инвариант M11.9: явный опт-ин владельца).
async function startTask(acc, task, search) {
  setStopped(acc + '\0' + task, false);
  const payload = { task, account: acc, live: true };
  if (task === 'apply') {
    const t = (search.text || '').trim();
    const a = (search.area || '').trim();
    const l = Number(search.limit);
    if (t) payload.text = t;
    if (a) payload.area = a;
    if (Number.isFinite(l) && l > 0) payload.limit = l;
  }
  try {
    const json = await api.start(payload);
    if (!json || json.ok === false) pushToast('Не удалось запустить: ' + ((json && json.reason) || ''), 'error');
  } catch (e) {
    pushToast('Ошибка запуска', 'error');
  }
}

async function stopTask(acc, task) {
  try {
    const json = await api.stop({ account: acc, task });
    if (json && json.ok) setStopped(acc + '\0' + task, true);
    else pushToast('Не удалось остановить: ' + ((json && json.reason) || ''), 'error');
  } catch (e) {
    pushToast('Ошибка остановки', 'error');
  }
}

// «Готово (сохранить вход)» — сигнал завершения логина (M19.6): пишет sentinel через IPC.
async function loginDone(acc) {
  try {
    const json = await api.loginDone({ account: acc });
    if (!json || !json.ok) pushToast('Не удалось сохранить вход: ' + ((json && json.error) || ''), 'error');
  } catch (e) {
    pushToast('Ошибка сохранения входа', 'error');
  }
}

// Инлайн — только геометрия строк (конвенция примитивов M22.6); цвета — классы/токены.
const rowStyle = { display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', marginBottom: 'var(--sp-2)', flexWrap: 'wrap' };
const rowLabelStyle = { minWidth: '90px', fontSize: '13px' };
const searchRowStyle = { display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'flex-end' };

/** Статус строки задачи: LIVE (·pid) / остановлено / простаивает — как ctl-status в app.js. */
function statusBadge(run, stoppedFlag, runningText) {
  if (run) {
    return <Badge kind="success">{runningText + (run.pid != null ? ' · pid ' + run.pid : '')}</Badge>;
  }
  if (stoppedFlag) return <Badge kind="warning">остановлено</Badge>;
  return <Badge kind="neutral">простаивает</Badge>;
}

export function Tasks() {
  // Дефолты полей поиска — из старой панели (index.html до M22.2): DevOps / 1 (Москва) / 200.
  const [text, setText] = useState('DevOps');
  const [area, setArea] = useState('1');
  const [limit, setLimit] = useState('200');

  const accList = accounts.value;
  const stopped = controlStopped.value;
  // Индекс по паре account+task — каждая задача независима (M12.7).
  const byAccTask = {};
  for (const t of tasks.value) if (t && t.account && t.task) byAccTask[t.account + '\0' + t.task] = t;
  // Разлогиненные аккаунты из снимка «Сейчас» — подсветка «Войти» (M19.6).
  const loggedOut = new Set();
  for (const a of (live.value && live.value.accounts) || []) {
    if ((a.liveness || 'idle') === 'logged_out') loggedOut.add(a.account);
  }
  const search = { text, area, limit };

  return (
    <section>
      <Card title="Поиск для «Отклики»">
        <div style={searchRowStyle}>
          <TextField label="Текст поиска" value={text} onInput={setText} placeholder="text (напр. DevOps)" />
          <TextField label="Регион (1 = Москва)" value={area} onInput={setArea} placeholder="area" />
          <NumberField label="Лимит откликов" value={limit} onInput={setLimit} min={1} placeholder="limit" />
        </div>
      </Card>
      {accList.length === 0 ? (
        <EmptyState title="Аккаунтов не найдено" hint="Добавьте аккаунт в config/accounts/." />
      ) : (
        accList.map((acc) => (
          <div key={acc} id={accCtlId(acc)} style={{ marginTop: 'var(--sp-3)' }}>
            <Card title={acc}>
              {TASKS.map((tk) => {
                const key = acc + '\0' + tk;
                const run = byAccTask[key];
                const running = !!run;
                return (
                  <div key={tk} style={rowStyle}>
                    <div style={rowLabelStyle}>{TASK_LABELS[tk]}</div>
                    <Button variant="primary" disabled={running} onClick={() => startTask(acc, tk, search)}>
                      Старт
                    </Button>
                    <Button variant="danger" disabled={!running} onClick={() => stopTask(acc, tk)}>
                      Стоп
                    </Button>
                    {statusBadge(run, stopped[key], 'LIVE')}
                  </div>
                );
              })}
              {(() => {
                // Строка «Вход» (M19.6): Войти / Готово / Стоп — отдельно от задач.
                const key = acc + '\0' + 'login';
                const run = byAccTask[key];
                const running = !!run;
                const need = loggedOut.has(acc) && !running;
                return (
                  <div style={rowStyle}>
                    <div style={rowLabelStyle}>Вход</div>
                    <Button variant={need ? 'primary' : 'ghost'} disabled={running} onClick={() => startTask(acc, 'login', search)}>
                      Войти
                    </Button>
                    <Button variant="ghost" disabled={!running} onClick={() => loginDone(acc)}>
                      Готово (сохранить вход)
                    </Button>
                    <Button variant="danger" disabled={!running} onClick={() => stopTask(acc, 'login')}>
                      Стоп
                    </Button>
                    {need && <Badge kind="warning">нужен вход</Badge>}
                    {statusBadge(run, stopped[key], 'идёт вход')}
                  </div>
                );
              })()}
            </Card>
          </div>
        ))
      )}
    </section>
  );
}
