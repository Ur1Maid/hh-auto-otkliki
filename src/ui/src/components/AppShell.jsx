// src/ui/src/components/AppShell.jsx — каркас окна: сайдбар с навигацией + топбар + контент.
//
// Стили — design/{tokens,base,components}.css + app.css (каркас окна и app-расширения,
// интеграция дизайн-системы Cloud UI — M26.1). Задвигающийся сайдбар (иконочный рейл) — M34.2.

import { signal } from '@preact/signals';
import { ROUTES, route } from '../router.js';
import { theme, toggleTheme } from '../state/theme.js';
import { hasBridge } from '../api.js';
import {
  IconDashboard,
  IconAccounts,
  IconTasks,
  IconLiveDot,
  IconHistory,
  IconSettings,
  IconLogin,
  IconChevron,
} from './icons.jsx';

// Иконка на каждый раздел (порядок — ROUTES); в свёрнутом рейле это единственный маркер пункта.
const NAV_ICONS = {
  dashboard: IconDashboard,
  accounts: IconAccounts,
  tasks: IconTasks,
  live: IconLiveDot,
  history: IconHistory,
  settings: IconSettings,
  onboarding: IconLogin,
};

// Свёрнутость сайдбара переживает перезапуск (localStorage, как theme.js). Сигнал модульного
// уровня: единственный потребитель — AppShell, отдельный state/-модуль не нужен.
const SIDEBAR_KEY = 'ui.sidebar';

function readCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

const collapsed = signal(readCollapsed());

function toggleSidebar() {
  collapsed.value = !collapsed.value;
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed.value ? 'collapsed' : 'expanded');
  } catch {}
}

export function AppShell({ children }) {
  const current = ROUTES.find((r) => r.id === route.value) || ROUTES[0];
  const isCollapsed = collapsed.value;
  return (
    <div class={'shell' + (isCollapsed ? ' shell--collapsed' : '')}>
      <aside class="sidebar">
        <div class="sidebar-head">
          <div class="sidebar-brand">hh-auto-otkliki</div>
          <button
            type="button"
            class="sidebar-toggle"
            onClick={toggleSidebar}
            title={isCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
            aria-label={isCollapsed ? 'Развернуть меню' : 'Свернуть меню'}
            aria-expanded={isCollapsed ? 'false' : 'true'}
          >
            <IconChevron size={18} />
          </button>
        </div>
        <nav class="sidebar-nav" aria-label="Разделы">
          {ROUTES.map((r, i) => {
            const Icon = NAV_ICONS[r.id] || IconDashboard;
            return (
              <a
                key={r.id}
                href={'#/' + r.id}
                class={'nav-item' + (r.id === route.value ? ' nav-item--active' : '')}
                aria-current={r.id === route.value ? 'page' : undefined}
                title={r.title + ' — Alt+' + (i + 1)}
              >
                <Icon size={18} class="nav-item__icon" />
                <span class="nav-item__label">{r.title}</span>
              </a>
            );
          })}
        </nav>
        <div class="sidebar-foot">{'IPC-мост: ' + (hasBridge() ? 'подключён' : 'недоступен')}</div>
      </aside>
      <div class="main">
        <header class="topbar">
          <h1 class="topbar-title">{current.title}</h1>
          <button type="button" class="cui-btn cui-btn--ghost cui-btn--sm" onClick={toggleTheme} title="Переключить тему">
            {theme.value === 'dark' ? '☾ Тёмная' : '☀ Светлая'}
          </button>
        </header>
        {/* key={route} пересоздаёт контент на переход — проигрывает view-in (app.css, M26.2) */}
        <main class="content" key={route.value}>{children}</main>
      </div>
    </div>
  );
}
