// src/ui/src/components/AppShell.jsx — каркас окна: сайдбар с навигацией + топбар + контент.
//
// Стили — design/{tokens,base,components}.css + app.css (каркас окна и app-расширения,
// интеграция дизайн-системы Cloud UI — M26.1).

import { ROUTES, route } from '../router.js';
import { theme, toggleTheme } from '../state/theme.js';
import { hasBridge } from '../api.js';

export function AppShell({ children }) {
  const current = ROUTES.find((r) => r.id === route.value) || ROUTES[0];
  return (
    <div class="shell">
      <aside class="sidebar">
        <div class="sidebar-brand">hh-auto-otkliki</div>
        <nav class="sidebar-nav">
          {ROUTES.map((r) => (
            <a
              key={r.id}
              href={'#/' + r.id}
              class={'nav-item' + (r.id === route.value ? ' nav-item--active' : '')}
            >
              {r.title}
            </a>
          ))}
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
        <main class="content">{children}</main>
      </div>
    </div>
  );
}
