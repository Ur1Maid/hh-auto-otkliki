// src/ui/src/router.js — мини хеш-роутер на сигнале (без внешних зависимостей, план Cloud UI).
//
// Маршрут = location.hash вида '#/tasks'. Неизвестный/пустой хеш падает на DEFAULT_ROUTE,
// поэтому прямой ввод мусорного хеша не ломает окно. ROUTES — единственный источник истины
// для сайдбара (AppShell.jsx) и маппинга видов (main.jsx).

import { signal } from '@preact/signals';

/** Разделы панели в порядке сайдбара: id = сегмент хеша, title — подпись раздела. */
export const ROUTES = [
  { id: 'dashboard', title: 'Обзор' },
  { id: 'accounts', title: 'Аккаунты' },
  { id: 'tasks', title: 'Управление' },
  { id: 'live', title: 'Сейчас' },
  { id: 'history', title: 'История' },
  { id: 'settings', title: 'Настройки' },
  { id: 'onboarding', title: 'Вход' },
];

const DEFAULT_ROUTE = 'dashboard';

function parseHash(hash) {
  const id = String(hash == null ? '' : hash).replace(/^#\/?/, '');
  return ROUTES.some((r) => r.id === id) ? id : DEFAULT_ROUTE;
}

/** Текущий раздел (id из ROUTES). Модуль живёт только в рендерере — location всегда есть. */
export const route = signal(parseHash(location.hash));

let initialized = false;

/** Подписка на hashchange + шорткаты Alt+1..7 (идемпотентно, как initTheme/startDataLayer). */
export function initRouter() {
  if (initialized) return;
  initialized = true;
  window.addEventListener('hashchange', () => {
    route.value = parseHash(location.hash);
  });
  // Клавиатурные шорткаты (M26.2): Alt+цифра → раздел в порядке сайдбара; голый Alt —
  // чтобы не пересекаться с вводом текста и системными сочетаниями.
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= ROUTES.length) {
      e.preventDefault();
      navigate(ROUTES[n - 1].id);
    }
  });
}

/** Программный переход к разделу (сайдбар ходит обычными <a href="#/...">). */
export function navigate(id) {
  location.hash = '#/' + id;
}
