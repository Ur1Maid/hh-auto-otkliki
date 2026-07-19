// src/ui/src/views/Tasks.jsx — раздел «Управление» (M24.1): независимый Старт/Стоп задач
// apply/messages/resume/login по каждому аккаунту + поля поиска text/area/limit для «Откликов».
// Логика — 1:1 из src/ui/app.js (loadControl/startTask/stopTask/loginDone, M11.10/M12.7/M19.6):
// alert() заменён тостами, ручная перерисовка (loadControl) — сигналами accounts/tasks
// (опрос раз в 1 с в state/data.js — та же кадентность, что setInterval(loadControl, 1000)).

import { useState, useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Card, TextField, NumberField, Button, Badge, Toggle, EmptyState } from '../components/primitives.jsx';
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

// «до HH:MM DD.MM» для активного лимита (M36.4) — короткий локальный формат (как Live.fmtLimit).
function pad2(n) { return String(n).padStart(2, '0'); }
function fmtResetShort(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' ' + pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1);
}

// Строка поиска на один аккаунт в секции расписания: читает/пишет через accountSearch IPC.
// Хуки в отдельном компоненте — нельзя вызывать hooks в цикле .map() родителя (правила hooks).
function AccountSearchRow({ account }) {
  const [text, setText] = useState('');
  const [area, setArea] = useState('');
  const [limit, setLimit] = useState('');

  // Разовая загрузка сохранённых per-account параметров при монтировании.
  useEffect(() => {
    let alive = true;
    api.accountSearch({ account }).then((json) => {
      const s = json && json.search;
      if (!alive || !s) return;
      setText(s.text || '');
      setArea(String(s.area == null ? '' : s.area));
      setLimit(String(s.limit == null ? '' : s.limit));
    }).catch(() => {});
    return () => { alive = false; };
  }, [account]);

  // Сохранение при изменении любого поля (best-effort).
  function save(nextText, nextArea, nextLimit) {
    const l = Number(nextLimit);
    api.accountSearch({
      account,
      search: {
        text: nextText.trim(),
        area: nextArea.trim(),
        limit: Number.isFinite(l) && l > 0 ? l : 0,
      },
    }).catch(() => {});
  }

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 'var(--sp-2)', flexWrap: 'wrap', marginBottom: 'var(--sp-2)' }}>
      <span style={{ minWidth: '80px', fontSize: '13px', fontWeight: 500 }}>{account}</span>
      <TextField
        label="Текст"
        value={text}
        onInput={(v) => { setText(v); save(v, area, limit); }}
        placeholder="text"
      />
      <TextField
        label="Регион"
        value={area}
        onInput={(v) => { setArea(v); save(text, v, limit); }}
        placeholder="area"
      />
      <NumberField
        label="Лимит"
        value={limit}
        onInput={(v) => { setLimit(v); save(text, area, v); }}
        min={1}
        placeholder="limit"
      />
    </div>
  );
}

// Секция «Расписание» (M37.3): управление долгоживущим демоном (daemon.js в режиме цикла).
// Настройки читаются/пишутся через IPC (M37.2, dash:daemon-settings); статус — из снимка задач
// (task === 'daemon'; реестр снимает запись при выходе процесса — alive-по-pid, M37.1).
function ScheduleSection() {
  const [dAccounts, setDAccounts] = useState('');
  const [dText, setDText] = useState('');
  const [dArea, setDArea] = useState('1');
  const [dLimit, setDLimit] = useState('200');
  const [dMsg, setDMsg] = useState('15');
  const [dMicro, setDMicro] = useState('30');
  const [dReplyAuto, setDReplyAuto] = useState(false);
  const [dFrom, setDFrom] = useState('9');
  const [dTo, setDTo] = useState('18');

  // Разовая загрузка сохранённых настроек при монтировании (без моста — no-op, поля дефолтны).
  useEffect(() => {
    let alive = true;
    api.daemonSettings().then((json) => {
      const s = json && json.settings;
      if (!alive || !s) return;
      setDAccounts((s.accounts || []).join(', '));
      setDText(s.text || '');
      setDArea(String(s.area == null ? '1' : s.area));
      setDLimit(String(s.limit == null ? 200 : s.limit));
      setDMsg(String(s.messagesPollMinutes == null ? 15 : s.messagesPollMinutes));
      setDMicro(String(s.microEditMinutes == null ? 30 : s.microEditMinutes));
      setDReplyAuto(s.replyAuto === true);
      setDFrom(String(s.workFrom == null ? 9 : s.workFrom));
      setDTo(String(s.workTo == null ? 18 : s.workTo));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Сбор полей → патч настроек (нормализацию/валидацию делает daemonSettings.js в main).
  function collect() {
    return {
      accounts: dAccounts,
      text: dText.trim(),
      area: dArea.trim() || '1',
      limit: Number(dLimit),
      messagesPollMinutes: Number(dMsg),
      microEditMinutes: Number(dMicro),
      replyAuto: dReplyAuto,
      workFrom: Number(dFrom),
      workTo: Number(dTo),
    };
  }

  async function save() {
    try {
      const json = await api.daemonSettings({ settings: collect() });
      if (!json || json.ok === false) pushToast('Не удалось сохранить настройки демона', 'error');
      else pushToast('Настройки демона сохранены', 'success');
    } catch (e) {
      pushToast('Ошибка сохранения настроек', 'error');
    }
  }

  // Вкл → сначала применить текущие поля (main грузит настройки из файла), затем старт live.
  async function toggleDaemon(on) {
    try {
      if (on) {
        await api.daemonSettings({ settings: collect() });
        const json = await api.daemonStart({ live: true });
        if (!json || json.ok === false) pushToast('Не удалось запустить демон: ' + ((json && json.reason) || ''), 'error');
      } else {
        const json = await api.daemonStop();
        if (!json || json.ok === false) pushToast('Не удалось остановить демон: ' + ((json && json.reason) || ''), 'error');
      }
    } catch (e) {
      pushToast(on ? 'Ошибка запуска демона' : 'Ошибка остановки демона', 'error');
    }
  }

  // Статус демона — из снимка задач (глобальная запись task==='daemon' без аккаунта, M37.1).
  const daemon = tasks.value.find((t) => t && t.task === 'daemon') || null;
  const running = !!daemon;
  // «apply отложен» — аккаунты под активным лимитом откликов (M36.4 payload: limit.resetAt).
  const limited = ((live.value && live.value.accounts) || []).filter((a) => a && a.limit && a.limit.resetAt);

  return (
    <Card title="Расписание (демон)">
      <div style={rowStyle}>
        <Toggle checked={running} onChange={toggleDaemon} label="Демон расписания" />
        {statusBadge(daemon, false, 'работает')}
      </div>
      <div style={{ fontSize: '12px', color: 'var(--fg-muted)', marginBottom: 'var(--sp-2)' }}>
        Цикл: сообщения раз в {dMsg || '—'} мин, микроправка резюме раз в {dMicro || '—'} мин, отклики по расписанию.
      </div>
      {limited.map((a) => (
        <div key={a.account} style={{ fontSize: '12px', color: 'var(--warning)', marginBottom: 'var(--sp-1)' }}>
          {a.account}: отклики отложены до {fmtResetShort(a.limit.resetAt)}
        </div>
      ))}
      <div style={searchRowStyle}>
        <TextField label="Аккаунты (через запятую)" value={dAccounts} onInput={setDAccounts} placeholder="acc1, acc2" />
        <TextField label="Текст поиска" value={dText} onInput={setDText} placeholder="text (напр. DevOps)" />
        <TextField label="Регион (1 = Москва)" value={dArea} onInput={setDArea} placeholder="area" />
        <NumberField label="Лимит откликов" value={dLimit} onInput={setDLimit} min={1} placeholder="limit" />
        <NumberField label="Сообщения, мин" value={dMsg} onInput={setDMsg} min={1} placeholder="15" />
        <NumberField label="Микроправка резюме, мин" value={dMicro} onInput={setDMicro} min={1} placeholder="30" />
      </div>
      <div style={{ ...rowStyle, marginTop: 'var(--sp-2)' }}>
        <Toggle
          checked={Number(dFrom) === 0 && Number(dTo) === 24}
          onChange={(on) => { if (on) { setDFrom('0'); setDTo('24'); } else { setDFrom('9'); setDTo('18'); } }}
          label="Круглосуточно"
        />
        <NumberField label="Работать с (час МСК)" value={dFrom} onInput={setDFrom} min={0} max={23} placeholder="9" />
        <NumberField label="по (час МСК)" value={dTo} onInput={setDTo} min={1} max={24} placeholder="18" />
      </div>
      <div style={{ ...rowStyle, marginTop: 'var(--sp-2)' }}>
        <Toggle checked={dReplyAuto} onChange={setDReplyAuto} label="Авто-отправка ответов (только в live)" />
        <Button variant="ghost" onClick={save}>Сохранить настройки</Button>
      </div>
      {/* Поиск по аккаунтам: per-account text/area/limit переопределяют дефолты выше */}
      {(() => {
        const accs = dAccounts
          ? dAccounts.split(',').map((s) => s.trim()).filter(Boolean)
          : accounts.value;
        if (accs.length === 0) return null;
        return (
          <div style={{ marginTop: 'var(--sp-3)' }}>
            <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: 'var(--sp-1)' }}>
              Поиск по аккаунтам
            </div>
            <div style={{ fontSize: '12px', color: 'var(--fg-muted)', marginBottom: 'var(--sp-2)' }}>
              Per-account значения переопределяют дефолты выше (оставьте поле пустым, чтобы использовать дефолт).
            </div>
            {accs.map((acc) => <AccountSearchRow key={acc} account={acc} />)}
          </div>
        );
      })()}
    </Card>
  );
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
      <div style={{ marginTop: 'var(--sp-3)' }}><ScheduleSection /></div>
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
