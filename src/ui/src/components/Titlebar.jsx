// src/ui/src/components/Titlebar.jsx — кастомный титлбар frameless-окна (M33.2).
//
// Полоса над AppShell (монтаж в main.jsx): слева бренд TURA-стилем, справа кнопки
// − □ ×. Вся полоса — `-webkit-app-region: drag` (окно таскается за неё), кнопки —
// `no-drag`. Управление окном идёт через узкий preload-мост `window.api.win.*`
// (M33.1); вызовы best-effort (never-throw), как остальной api-слой рендерера.

/** Дёрнуть метод оконного моста, не роняя UI, если моста нет (dev/браузер/сборка-стаб). */
function callWin(method) {
  try {
    const p = window.api && window.api.win && window.api.win[method]();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* моста нет — no-op */
  }
}

/** Инлайн-SVG 12×12, `currentColor` — без внешних иконок (CSP `default-src 'none'`). */
const MinimizeIcon = () => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2">
    <line x1="2.5" y1="6" x2="9.5" y2="6" />
  </svg>
);
const MaximizeIcon = () => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2">
    <rect x="2.75" y="2.75" width="6.5" height="6.5" />
  </svg>
);
const CloseIcon = () => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2">
    <line x1="3" y1="3" x2="9" y2="9" />
    <line x1="9" y1="3" x2="3" y2="9" />
  </svg>
);

export function Titlebar() {
  return (
    <div class="titlebar">
      <span class="titlebar__brand">HH-AUTO-OTKLIKI</span>
      <span class="titlebar__spacer" />
      <div class="titlebar__controls">
        <button
          type="button"
          class="titlebar__btn"
          aria-label="Свернуть"
          title="Свернуть"
          onClick={() => callWin('minimize')}
        >
          <MinimizeIcon />
        </button>
        <button
          type="button"
          class="titlebar__btn"
          aria-label="Развернуть / восстановить"
          title="Развернуть / восстановить"
          onClick={() => callWin('maximizeToggle')}
        >
          <MaximizeIcon />
        </button>
        <button
          type="button"
          class="titlebar__btn titlebar__btn--close"
          aria-label="Закрыть"
          title="Закрыть"
          onClick={() => callWin('close')}
        >
          <CloseIcon />
        </button>
      </div>
    </div>
  );
}
