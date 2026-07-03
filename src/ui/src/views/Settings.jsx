// src/ui/src/views/Settings.jsx — раздел «Настройки» (M25.3): тумблер темы, «Стоп всех задач»,
// автозапуск и планировщик/пороги.
//
// Автозапуск и рабочие часы/пороги показаны READ-ONLY с пометкой «нужен новый IPC»:
// app.setLoginItemSettings и фактическая конфигурация живут в main-процессе, а контракт
// window.api (preload.cjs) в блоке M22–M26 заморожен — переключение из панели потребует
// нового канала (например dash:autostart) в майлстоуне, владеющем electron-main.js/preload.cjs.

import { theme, toggleTheme } from '../state/theme.js';
import { tasks } from '../state/data.js';
import { stop } from '../api.js';
import { pushToast } from '../state/toasts.js';
import { Card, Toggle, Button, Badge } from '../components/primitives.jsx';

/** Уникальные имена аккаунтов с запущенными задачами. Never throws на битом снимке. */
function runningAccounts(taskList) {
  const names = new Set();
  for (const t of Array.isArray(taskList) ? taskList : []) {
    if (t && typeof t === 'object' && typeof t.account === 'string' && t.account) {
      names.add(t.account);
    }
  }
  return [...names];
}

/**
 * «Стоп всех задач»: stop({account}) без task останавливает все задачи аккаунта
 * (контракт taskRunner.stop — тот же путь, что у трея). Идём только по аккаунтам
 * с запущенными задачами, чтобы не собирать 404 «нет запущенной задачи» по простаивающим.
 */
async function stopAllTasks() {
  const names = runningAccounts(tasks.value);
  if (names.length === 0) {
    pushToast('Нет запущенных задач', 'info');
    return;
  }
  const failed = [];
  for (const account of names) {
    try {
      const json = await stop({ account });
      if (!json || json.ok === false) failed.push(account);
    } catch {
      failed.push(account);
    }
  }
  if (failed.length === 0) {
    pushToast('Остановлены задачи всех аккаунтов (' + names.length + ')', 'success');
  } else {
    pushToast('Не удалось остановить: ' + failed.join(', '), 'error');
  }
}

/** Строка read-only настройки: подпись + значение (дефолт из кода). */
function ReadOnlyRow({ label, value }) {
  return (
    <div style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
      <span>{label}:</span>
      <strong>{value}</strong>
    </div>
  );
}

export function Settings() {
  const taskList = Array.isArray(tasks.value) ? tasks.value : [];
  const runningCount = taskList.length;

  return (
    <section class="view settings">
      {/* Инлайн-стили ниже — временная раскладка: ветка не владеет CSS; переезд в .settings-* при интеграции M26. */}
      <div class="settings-list" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
        <Card title="Внешний вид">
          <Toggle
            checked={theme.value === 'light'}
            onChange={() => toggleTheme()}
            label="Светлая тема"
          />
        </Card>

        <Card title="Задачи">
          <div style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            <Button variant="danger" disabled={runningCount === 0} onClick={() => stopAllTasks()}>
              Стоп всех задач
            </Button>
            <span>{runningCount > 0 ? 'Запущено задач: ' + runningCount : 'Запущенных задач нет'}</span>
          </div>
        </Card>

        <Card title="Автозапуск">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            <div style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
              <span>Запускать при старте системы</span>
              <Badge kind="neutral">управляется из трея</Badge>
            </div>
            <p style={{ margin: 0 }}>
              Переключатель — в меню иконки трея («Запускать при старте»). Управление из панели —
              нужен новый IPC.
            </p>
          </div>
        </Card>

        <Card title="Планировщик и пороги (read-only)">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            {/* Значения — дефолты бэкенда: schedule.js WORK_START_HOUR/WORK_END_HOUR,
                heartbeat.js DEFAULT_STALE_THRESHOLD_MS, alerts.js DEFAULT_THRESHOLDS. */}
            <ReadOnlyRow label="Рабочие часы (МСК)" value="09:00–18:00" />
            <ReadOnlyRow label="Порог «завис» (нет хартбита)" value="120 с" />
            <ReadOnlyRow label="Алерт: ошибок DeepSeek за день" value="> 3" />
            <ReadOnlyRow label="Алерт: ошибок откликов за день" value="> 5" />
            <ReadOnlyRow label="Алерт: тредов в ручную за день" value="> 15" />
            <p style={{ margin: 0 }}>
              Показаны значения по умолчанию из кода. Чтение фактической конфигурации и
              редактирование — нужен новый IPC.
            </p>
          </div>
        </Card>
      </div>
    </section>
  );
}
