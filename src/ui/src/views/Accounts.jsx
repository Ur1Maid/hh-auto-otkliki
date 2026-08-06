// src/ui/src/views/Accounts.jsx — раздел «Аккаунты» (M25.2): карточка на аккаунт — статус
// сессии, KPI, запущенные задачи, быстрые Старт/Стоп/Войти.

import { useState, useEffect } from 'preact/hooks';
import { accounts, live, metrics, tasks, hideAccount } from '../state/data.js';
import { start, stop, loginDone, readAccount, updateAccount, deleteAccount, accountSearch } from '../api.js';
import { pushToast } from '../state/toasts.js';
import { Card, StatusDot, Badge, EmptyState, Skeleton, Button, TextField, NumberField, TextArea, Modal } from '../components/primitives.jsx';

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

/**
 * «Старт» аккаунта = весь конвейер: отклики + сообщения + резюме (live, как в «Управление»).
 * Отклики получают текст/регион/лимит из полей карточки (без запроса пул пустой). Сообщения и
 * резюме запроса не требуют. Запускаем ТОЛЬКО ещё не запущенные задачи (`running`), чтобы
 * повторный клик не сыпал тостами «уже запущено» (taskRunner вернул бы 409). Расписание —
 * не задача панели, а фоновый демон-планировщик; здесь не запускается.
 */
async function startPipeline(name, search, running) {
  if (!running.has('apply')) {
    const applyPayload = { task: 'apply', account: name, live: true };
    const t = (search.text || '').trim();
    const a = (search.area || '').trim();
    const l = Number(search.limit);
    if (t) applyPayload.text = t;
    if (a) applyPayload.area = a;
    if (Number.isFinite(l) && l > 0) applyPayload.limit = l;
    await handleStart(applyPayload);
  }
  if (!running.has('messages')) await handleStart({ task: 'messages', account: name, live: true });
  if (!running.has('resume')) await handleStart({ task: 'resume', account: name, live: true });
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

/**
 * Карточка одного аккаунта. Отдельный компонент — чтобы держать локальное состояние полей
 * поиска (text/area/limit) для «Старта» откликов (хуки нельзя вызывать внутри .map родителя).
 */
function AccountCard({ name, entry, accountTasks, stats }) {
  const [text, setText] = useState('');
  const [area, setArea] = useState('1');
  const [limit, setLimit] = useState('200');

  // Загрузка сохранённых поисковых параметров при монтировании (alive-флаг как в Tasks.jsx).
  useEffect(() => {
    let alive = true;
    accountSearch({ account: name }).then((json) => {
      const s = json && json.search;
      if (!alive || !s) return;
      setText(s.text || '');
      setArea(String(s.area ?? '1'));
      setLimit(String(s.limit ?? 200));
    }).catch(() => {});
    return () => { alive = false; };
  }, [name]);

  // Правка/удаление профиля аккаунта (M-accounts-crud). Резюме/зарплата — PII: приходят в форму
  // по явному открытию редактора (санкция владельца), в общий accounts-снимок не попадают.
  const [editOpen, setEditOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [eResume, setEResume] = useState('');
  const [eSalary, setESalary] = useState('');
  const [ePrefs, setEPrefs] = useState('');
  const [busy, setBusy] = useState(false);

  // Открыть редактор: подтягиваем текущее содержимое профиля из backend, затем показываем модалку.
  async function openEdit() {
    setBusy(true);
    try {
      const json = await readAccount({ account: name });
      if (!json || json.ok === false) {
        pushToast('Не удалось открыть аккаунт: ' + ((json && json.error) || ''), 'error');
        return;
      }
      setEResume(json.resume || '');
      setESalary(json.salary || '');
      setEPrefs(json.preferences || '');
      setEditOpen(true);
    } catch {
      pushToast('Ошибка открытия аккаунта', 'error');
    } finally {
      setBusy(false);
    }
  }

  // Сохранить правку профиля. Резюме обязательно (как при создании).
  async function saveEdit() {
    if (!eResume.trim()) { pushToast('Резюме обязательно', 'error'); return; }
    setBusy(true);
    try {
      const json = await updateAccount({ account: name, resume: eResume, salary: eSalary, preferences: ePrefs });
      if (!json || json.ok === false) {
        pushToast('Не удалось сохранить: ' + ((json && json.error) || ''), 'error');
      } else {
        pushToast('Аккаунт сохранён: ' + name, 'success');
        setEditOpen(false);
      }
    } catch {
      pushToast('Ошибка сохранения', 'error');
    } finally {
      setBusy(false);
    }
  }

  // Удалить аккаунт (после подтверждения) и сразу убрать его из текущих снимков.
  async function confirmDelete() {
    setBusy(true);
    try {
      const json = await deleteAccount({ account: name });
      if (!json || json.ok === false) {
        pushToast('Не удалось удалить: ' + ((json && json.error) || ''), 'error');
      } else {
        hideAccount(name);
        pushToast('Аккаунт удалён: ' + name, 'success');
        setDelOpen(false);
      }
    } catch {
      pushToast('Ошибка удаления', 'error');
    } finally {
      setBusy(false);
    }
  }

  const liveness = entry ? entry.liveness : 'idle';
  const running = new Set(accountTasks.map((t) => t && t.task));
  const loginRunning = running.has('login');
  const hasRunning = accountTasks.length > 0;
  // «Старт» = весь конвейер; блокируем только когда все три уже идут (иначе кнопка «докидывает»
  // недостающие задачи). login считается отдельно (своя кнопка «Войти»).
  const pipelineAllRunning = running.has('apply') && running.has('messages') && running.has('resume');

  return (
    <Card title={name}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
        <div style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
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
          <div style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
            {accountTasks.map((t) => (
              <Badge key={t.task} kind="info">{TASK_LABEL[t.task] || t.task}</Badge>
            ))}
          </div>
        )}

        {/* Поля поиска для откликов (без них пул пуст). Сообщения/резюме запроса не требуют. */}
        <div style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <TextField label="Текст поиска" value={text} onInput={setText} placeholder="напр. DevOps" />
          <NumberField label="Регион (1 = Москва)" value={area} onInput={setArea} min={0} placeholder="area" />
          <NumberField label="Лимит откликов" value={limit} onInput={setLimit} min={1} placeholder="limit" />
        </div>

        <div style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
          <Button
            variant="primary"
            disabled={pipelineAllRunning}
            onClick={async () => {
              // Сохраняем поисковые параметры перед стартом (best-effort — сбой не блокирует запуск).
              await accountSearch({ account: name, search: { text, area, limit: Number(limit) } }).catch(() => {});
              await startPipeline(name, { text, area, limit }, running);
            }}
          >
            Старт (всё)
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
          <Button variant="ghost" disabled={busy} onClick={openEdit}>
            Редактировать
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => setDelOpen(true)}>
            Удалить
          </Button>
        </div>
      </div>

      <Modal
        open={editOpen}
        title={'Редактировать аккаунт: ' + name}
        onClose={() => setEditOpen(false)}
        actions={
          <>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>Отмена</Button>
            <Button variant="primary" disabled={busy} onClick={saveEdit}>Сохранить</Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
          <TextArea label="Резюме (обязательно)" value={eResume} onInput={setEResume} rows={10} placeholder="Опыт, навыки, образование…" />
          <TextArea label="Зарплатные ожидания" value={eSalary} onInput={setESalary} rows={3} placeholder="напр. от 250000 ₽, готов обсуждать" />
          <TextArea label="Предпочтения" value={ePrefs} onInput={setEPrefs} rows={3} placeholder="удалёнка, стек, что важно…" />
        </div>
      </Modal>

      <Modal
        open={delOpen}
        title={'Удалить аккаунт: ' + name}
        onClose={() => setDelOpen(false)}
        actions={
          <>
            <Button variant="ghost" onClick={() => setDelOpen(false)}>Отмена</Button>
            <Button variant="danger" disabled={busy} onClick={confirmDelete}>Удалить</Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          Аккаунт «{name}» будет удалён: папка профиля (резюме, зарплата, предпочтения) и сохранённая
          сессия входа. Логи истории останутся. Действие необратимо.
        </p>
      </Modal>
    </Card>
  );
}

export function Accounts() {
  const accList = accounts.value;
  const liveSnap = live.value;

  if ((!Array.isArray(accList) || accList.length === 0) && liveSnap === null) {
    return (
      <section class="view accounts">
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
        <EmptyState icon="⊘" title="Аккаунтов нет" hint="добавьте аккаунт в config/accounts/ и сохраните сессию" />
      </section>
    );
  }

  return (
    <section class="view accounts">
      {/* Инлайн-стили ниже — временная раскладка: ветка не владеет CSS; переезд в .accounts-* при интеграции M26. */}
      <div class="accounts-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
        {names.map((name) => (
          <AccountCard
            key={name}
            name={name}
            entry={findLiveEntry(liveSnap, name)}
            accountTasks={taskList.filter((t) => t && t.account === name)}
            stats={m?.responses?.byAccount?.[name]}
          />
        ))}
      </div>
    </section>
  );
}
