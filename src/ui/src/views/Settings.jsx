// src/ui/src/views/Settings.jsx — тема, остановка процессов и справка по автозапуску.

import { useState } from 'preact/hooks';
import { theme, toggleTheme } from '../state/theme.js';
import { tasks } from '../state/data.js';
import { stop, daemonStop } from '../api.js';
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
  const taskList = Array.isArray(tasks.value) ? tasks.value : [];
  const names = runningAccounts(taskList);
  const daemonRunning = taskList.some((task) => task?.task === 'daemon');
  if (names.length === 0 && !daemonRunning) {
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
  if (daemonRunning) {
    try {
      const json = await daemonStop();
      if (!json || json.ok === false) failed.push('расписание');
    } catch {
      failed.push('расписание');
    }
  }
  if (failed.length === 0) {
    pushToast('Все задачи остановлены', 'success');
  } else {
    pushToast('Не удалось остановить: ' + failed.join(', '), 'error');
  }
}

export function Settings() {
  const [stopping, setStopping] = useState(false);
  const taskList = Array.isArray(tasks.value) ? tasks.value : [];
  const runningCount = taskList.filter((task) => task?.task === 'daemon' || task?.account).length;

  async function handleStopAll() {
    if (stopping) return;
    setStopping(true);
    try {
      await stopAllTasks();
    } finally {
      setStopping(false);
    }
  }

  return (
    <section class="view settings">
      <div class="settings-list">
        <Card title="Внешний вид">
          <Toggle
            checked={theme.value === 'light'}
            onChange={() => toggleTheme()}
            label="Светлая тема"
          />
        </Card>

        <Card title="Задачи">
          <div class="settings-row">
            <Button variant="danger" disabled={runningCount === 0 || stopping} onClick={handleStopAll}>
              {stopping ? 'Останавливаем…' : 'Стоп всех задач'}
            </Button>
            <span>{runningCount > 0 ? 'Активных процессов: ' + runningCount : 'Активных процессов нет'}</span>
          </div>
        </Card>

        <Card title="Автозапуск">
          <div class="settings-stack">
            <div class="settings-row">
              <span>Запускать при старте системы</span>
              <Badge kind="neutral">управляется из трея</Badge>
            </div>
            <p>
              Настройка доступна в меню иконки приложения в системном трее: «Запускать при старте».
            </p>
          </div>
        </Card>

        <Card title="Расписание">
          <div class="settings-stack">
            <p>Расписание, интервалы и параметры поиска настраиваются в разделе «Автоматизация».</p>
            <div>
              <a class="cui-btn cui-btn--ghost" href="#/tasks">Открыть автоматизацию</a>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
