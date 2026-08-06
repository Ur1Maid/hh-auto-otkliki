// src/ui/src/components/AppShell.jsx — каркас окна: сайдбар с навигацией + топбар + контент.
//
// Стили — design/{tokens,base,components}.css + app.css (каркас окна и app-расширения,
// интеграция дизайн-системы Cloud UI — M26.1). Задвигающийся сайдбар (иконочный рейл) — M34.2.

import { signal } from '@preact/signals';
import { ROUTES, route } from '../router.js';
import { theme, toggleTheme } from '../state/theme.js';
import { tasks } from '../state/data.js';
import { hasBridge } from '../api.js';
import { Badge } from './primitives.jsx';
import {
  IconDashboard,
  IconAccounts,
  IconTasks,
  IconLiveDot,
  IconHistory,
  IconSettings,
  IconLogin,
  IconExternal,
  IconChevron,
} from './icons.jsx';

// Иконка на каждый раздел (порядок — ROUTES); в свёрнутом рейле это единственный маркер пункта.
const NAV_ICONS = {
  dashboard: IconDashboard,
  accounts: IconAccounts,
  assist: IconExternal,
  tasks: IconTasks,
  live: IconLiveDot,
  history: IconHistory,
  settings: IconSettings,
  onboarding: IconLogin,
};

const NAV_GROUPS = [...new Set(ROUTES.map((r) => r.group))];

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
  const bridgeReady = hasBridge();
  const liveMode = (Array.isArray(tasks.value) ? tasks.value : []).some((t) => t?.live === true);
  return (
    <div class={'shell' + (isCollapsed ? ' shell--collapsed' : '')}>
      <aside class="sidebar">
        <div class="sidebar-head">
          <div class="sidebar-brand">Автоотклики</div>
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
          {NAV_GROUPS.map((group) => (
            <div key={group} class="nav-group" aria-label={group}>
              <div class="nav-group__title">{group}</div>
              {ROUTES.filter((r) => r.group === group).map((r) => {
                const Icon = NAV_ICONS[r.id] || IconDashboard;
                const shortcut = ROUTES.indexOf(r) + 1;
                return (
                  <a
                    key={r.id}
                    href={'#/' + r.id}
                    class={'nav-item' + (r.id === route.value ? ' nav-item--active' : '')}
                    aria-current={r.id === route.value ? 'page' : undefined}
                    title={r.title + ' — Alt+' + shortcut}
                  >
                    <Icon size={18} class="nav-item__icon" />
                    <span class="nav-item__label">{r.title}</span>
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
        <div class="sidebar-foot" role="status">
          <span class={'sidebar-status' + (bridgeReady ? ' sidebar-status--ready' : '')} aria-hidden="true" />
          {bridgeReady ? 'Система готова' : 'Нет связи с приложением'}
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <div class="topbar-heading">
            <h1 class="topbar-title">{current.title}</h1>
            <p class="topbar-description">{current.description}</p>
          </div>
          <div class="topbar-meta">
            <Badge kind="accent">{route.value === 'assist' ? 'Assist-only' : 'hh.ru'}</Badge>
            {liveMode && <Badge kind="danger">LIVE</Badge>}
            <button
              type="button"
              class="cui-btn cui-btn--ghost cui-btn--sm"
              onClick={toggleTheme}
              title="Переключить тему"
              aria-label="Переключить тему"
            >
              {theme.value === 'dark' ? '☾ Тёмная' : '☀ Светлая'}
            </button>
          </div>
        </header>
        {/* key={route} пересоздаёт контент на переход — проигрывает view-in (app.css, M26.2) */}
        <main class="content" key={route.value}>{children}</main>
      </div>
    </div>
  );
}
