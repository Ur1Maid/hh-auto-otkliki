import { render } from 'preact';
import './skeleton.css';
import { hasBridge } from './api.js';
import { startDataLayer, metrics, live, accounts, tasks } from './state/data.js';
import { theme, initTheme } from './state/theme.js';
import { toasts } from './state/toasts.js';

// Каркас-экран (M22.2) + слой состояния (M22.4): сигналы наполняются из IPC ещё до появления
// разделов (роутер/AppShell — M22.5). Строка статуса ниже — видимое подтверждение, что данные
// текут; полноценный рендер данных придёт в M22.5–M22.6/M24.
initTheme();
startDataLayer();

// Отладочный доступ к сигналам из DevTools (acceptance M22.4): в консоли
// __hhState.accounts.value и т.п. Данные и так отданы рендереру по IPC (числа/статусы, без PII).
globalThis.__hhState = { metrics, live, accounts, tasks, toasts, theme };

function App() {
  const liveAt = live.value && live.value.generatedAt
    ? new Date(live.value.generatedAt).toLocaleTimeString('ru')
    : '—';
  return (
    <main class="skeleton-screen">
      <h1>hh-auto-otkliki — панель управления</h1>
      <p class="skeleton-note">Каркас Cloud UI загружен. Разделы появятся в следующих задачах.</p>
      <p class="skeleton-note">
        {'IPC-мост: ' + (hasBridge() ? 'подключён' : 'недоступен')}
        {' · аккаунтов: ' + accounts.value.length}
        {' · задач запущено: ' + tasks.value.length}
        {' · метрики: ' + (metrics.value ? 'ок' : '—')}
        {' · live: ' + liveAt}
        {' · тема: ' + theme.value}
      </p>
    </main>
  );
}

render(<App />, document.getElementById('app'));
