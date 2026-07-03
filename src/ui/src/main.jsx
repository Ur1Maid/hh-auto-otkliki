import { render } from 'preact';
import './design/tokens.css';
import './design/base.css';
import './design/components.css';
import './app.css';
import { startDataLayer, metrics, live, accounts, tasks } from './state/data.js';
import { theme, initTheme } from './state/theme.js';
import { toasts } from './state/toasts.js';
import { route, initRouter } from './router.js';
import { AppShell } from './components/AppShell.jsx';
import { ToastHost } from './components/ToastHost.jsx';
import { Dashboard } from './views/Dashboard.jsx';
import { Accounts } from './views/Accounts.jsx';
import { Tasks } from './views/Tasks.jsx';
import { Live } from './views/Live.jsx';
import { History } from './views/History.jsx';
import { Settings } from './views/Settings.jsx';
import { Onboarding } from './views/Onboarding.jsx';

// Каркас M22.5: хеш-роутер выбирает вид (заглушки — наполнят M24/M25), AppShell даёт
// сайдбар/топбар/тумблер темы, ToastHost рендерит очередь тостов. Слой состояния (M22.4)
// стартует до рендера — сигналы наполняются из IPC независимо от текущего раздела.
initTheme();
initRouter();
startDataLayer();

// Отладочный доступ к сигналам из DevTools (acceptance M22.4): в консоли
// __hhState.accounts.value и т.п. Данные и так отданы рендереру по IPC (числа/статусы, без PII).
globalThis.__hhState = { metrics, live, accounts, tasks, toasts, theme, route };

/** id раздела (router.js ROUTES) → компонент вида. Неизвестный id роутер сам сводит к дефолту. */
const VIEWS = {
  dashboard: Dashboard,
  accounts: Accounts,
  tasks: Tasks,
  live: Live,
  history: History,
  settings: Settings,
  onboarding: Onboarding,
};

function App() {
  const View = VIEWS[route.value] || Dashboard;
  // ToastHost — вне AppShell (M26.2): фиксированный оверлей не пересоздаётся при смене
  // раздела (key на .content), тосты не мигают повторной анимацией входа.
  return (
    <>
      <AppShell>
        <View />
      </AppShell>
      <ToastHost />
    </>
  );
}

render(<App />, document.getElementById('app'));
