// src/ui/src/components/primitives.jsx — примитивы дизайн-системы Cloud UI (M22.6).
//
// Потребляют классы `.cui-*` дизайн-системы (design/components.css, интеграция — M26.1;
// app-расширения без канона — app.css). Цвета в JSX не хардкодятся — только классы/токены;
// примитивы stateless (Modal держит лишь Esc-подписку), состояние держат вызывающие.

import { useEffect } from 'preact/hooks';

/** Карточка-контейнер: опциональные заголовок/действия в шапке, контент в теле. */
export function Card({ title, actions, children }) {
  const hasHead = Boolean(title || actions);
  return (
    <section class="cui-card">
      {hasHead && (
        <header class="cui-card__header">
          <h3 class="cui-card__title">{title}</h3>
          <div class="cui-card-actions">{actions}</div>
        </header>
      )}
      <div class="cui-card-body">{children}</div>
    </section>
  );
}

/** Плитка-показатель: крупное значение + подпись + опциональная подсказка (канон — обычная .cui-card). */
export function StatCard({ label, value, hint }) {
  return (
    <div class="cui-card">
      <div class="cui-stat__value">{value}</div>
      <div class="cui-stat__label">{label}</div>
      {hint != null && hint !== '' && <div class="cui-stat__hint">{hint}</div>}
    </div>
  );
}

/** Кнопка; variant задаёт вызывающий (primary/ghost/danger по дизайн-плану). */
export function Button({ variant = 'ghost', type = 'button', disabled, onClick, title, children }) {
  return (
    <button
      type={type}
      class={'cui-btn cui-btn--' + variant}
      disabled={disabled}
      onClick={onClick}
      title={title}
    >
      {children}
    </button>
  );
}

/** Значок-статус; kind — success/warning/danger/info/neutral (токены дизайн-плана). */
export function Badge({ kind = 'neutral', children }) {
  return <span class={'cui-badge cui-badge--' + kind}>{children}</span>;
}

const DOT_STATES = new Set(['working', 'stalled', 'captcha', 'limit', 'logged_out', 'idle']);

/** Индикатор-точка живости (панель Live); неизвестное/не-строковое состояние клампится в 'idle'. */
export function StatusDot({ state = 'idle', label }) {
  const safeState = typeof state === 'string' && DOT_STATES.has(state) ? state : 'idle';
  return (
    <span class="cui-dot-wrap">
      <span class={'cui-dot cui-dot--' + safeState} aria-hidden="true" />
      {label != null && label !== '' && <span class="cui-dot-label">{label}</span>}
    </span>
  );
}

/** Полоса прогресса 0..max; value/max клампятся в 0..100%. */
export function ProgressBar({ value, max = 100 }) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 0;
  const ratio = safeMax > 0 && Number.isFinite(value) ? (value / safeMax) * 100 : 0;
  const pct = Math.max(0, Math.min(100, ratio));
  return (
    <div class="cui-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}>
      <div class="cui-progress__bar" style={{ width: pct + '%' }} />
    </div>
  );
}

/** Таблица: columns — подписи столбцов, rows — массив массивов-ячеек. Пустые rows → «Нет данных». */
export function Table({ columns = [], rows = [] }) {
  return (
    <table class="cui-table">
      <thead>
        <tr>
          {columns.map((c, i) => (
            <th key={i}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={columns.length || 1} class="cui-table-empty">
              Нет данных
            </td>
          </tr>
        ) : (
          rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci}>{cell}</td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

// Публичные значения kind остаются как есть (info/success/error — используются вызывающими);
// канон знает success/warning/danger/info без модификатора --error — мапим error → danger.
const KIND_CLASS = { info: 'info', success: 'success', warning: 'warning', error: 'danger' };

/** Тост-уведомление; kind — info/success/error. Крестик рендерится только при onClose. */
export function Toast({ kind = 'info', message, onClose }) {
  const cssKind = KIND_CLASS[kind] || 'info';
  return (
    <div class={'cui-toast cui-toast--' + cssKind}>
      <span class="cui-toast-message">{message}</span>
      {onClose && (
        <button type="button" class="cui-toast-close" onClick={onClose} title="Закрыть">
          {'×'}
        </button>
      )}
    </div>
  );
}

/** Модальное окно поверх бэкдропа; open=false → ничего не рендерит. Esc закрывает (M26.2). */
export function Modal({ open, title, onClose, actions, children }) {
  useEffect(() => {
    if (!open || !onClose) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div class="cui-modal-backdrop" onClick={onClose}>
      <div class="cui-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header class="cui-modal__header">
          <h3>{title}</h3>
          <button type="button" class="cui-modal-close" onClick={onClose} title="Закрыть">
            {'×'}
          </button>
        </header>
        <div class="cui-modal-body">{children}</div>
        {actions && <div class="cui-modal__footer">{actions}</div>}
      </div>
    </div>
  );
}

/** Вкладки; items = [{id, title}], активная — active, выбор — onSelect(id). */
export function Tabs({ items = [], active, onSelect }) {
  return (
    <div class="cui-tabs" role="tablist">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={item.id === active}
          class={'cui-tabs__tab' + (item.id === active ? ' is-active' : '')}
          onClick={() => onSelect && onSelect(item.id)}
        >
          {item.title}
        </button>
      ))}
    </div>
  );
}

/** Переключатель (чекбокс-свитч); трек/бегунок рисует canon через input::after (components.css). */
export function Toggle({ checked, onChange, label }) {
  return (
    <label class="cui-switch">
      <input
        type="checkbox"
        checked={!!checked}
        onChange={(e) => onChange && onChange(e.currentTarget.checked)}
      />
      {label != null && label !== '' && <span>{label}</span>}
    </label>
  );
}

/** Текстовое поле с опциональной подписью. */
export function TextField({ label, value, onInput, placeholder, name }) {
  return (
    <label class="cui-field">
      {label != null && label !== '' && <span class="cui-field__label">{label}</span>}
      <input
        type="text"
        class="cui-input"
        value={value}
        placeholder={placeholder}
        name={name}
        onInput={(e) => onInput && onInput(e.currentTarget.value)}
      />
    </label>
  );
}

/** Многострочное поле (резюме/зарплата в онбординге). onInput отдаёт строку. */
export function TextArea({ label, value, onInput, placeholder, name, rows = 6 }) {
  return (
    <label class="cui-field">
      {label != null && label !== '' && <span class="cui-field__label">{label}</span>}
      <textarea
        class="cui-input"
        rows={rows}
        value={value}
        placeholder={placeholder}
        name={name}
        onInput={(e) => onInput && onInput(e.currentTarget.value)}
      />
    </label>
  );
}

/** Числовое поле; onInput отдаёт сырую строку — парсинг остаётся на вызывающем. */
export function NumberField({ label, value, onInput, min, max, step, placeholder, name }) {
  return (
    <label class="cui-field">
      {label != null && label !== '' && <span class="cui-field__label">{label}</span>}
      <input
        type="number"
        class="cui-input"
        value={value}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        name={name}
        onInput={(e) => onInput && onInput(e.currentTarget.value)}
      />
    </label>
  );
}

/** Выпадающий список; options = [{value, label}]. */
export function Select({ label, value, onChange, options = [], name }) {
  return (
    <label class="cui-field">
      {label != null && label !== '' && <span class="cui-field__label">{label}</span>}
      <select
        class="cui-select"
        value={value}
        name={name}
        onChange={(e) => onChange && onChange(e.currentTarget.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Пустое состояние: иконка/заголовок/подсказка + опциональные действия-дети. */
export function EmptyState({ icon, title, hint, children }) {
  return (
    <div class="cui-empty">
      {icon != null && icon !== '' && (
        <div class="cui-empty__icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <div class="cui-empty__title">{title}</div>
      {hint != null && hint !== '' && <div class="cui-empty__hint">{hint}</div>}
      {children != null && <div class="cui-empty__actions">{children}</div>}
    </div>
  );
}

/** Плейсхолдер загрузки: lines полос (кламп 1..10), последняя короче для «неровности».
 * Канон `.cui-skeleton` — сама по себе одна мерцающая полоса; стопка — app-обёртка (app.css). */
export function Skeleton({ lines = 3 }) {
  const safeLines = Math.max(1, Math.min(10, Math.round(Number(lines)) || 1));
  return (
    <div class="cui-skeleton-stack" aria-hidden="true">
      {Array.from({ length: safeLines }).map((_, i) => (
        <div key={i} class="cui-skeleton" style={{ width: i === safeLines - 1 ? '60%' : '100%' }} />
      ))}
    </div>
  );
}

/**
 * Card-подобная обёртка под график; Chart.js НЕ импортируется (проводка — M24.3).
 * onCanvas(el) отдаёт вызывающему сам <canvas> для последующей инициализации графика.
 */
export function ChartCard({ title, actions, height = 220, onCanvas, children }) {
  const hasHead = Boolean(title || actions);
  return (
    <section class="cui-card">
      {hasHead && (
        <header class="cui-card__header">
          <h3 class="cui-card__title">{title}</h3>
          <div class="cui-card-actions">{actions}</div>
        </header>
      )}
      <div class="cui-chart-card__canvas" style={{ height: height + 'px' }}>
        <canvas role="img" aria-label={title} ref={(el) => onCanvas && onCanvas(el)} />
      </div>
      {children}
    </section>
  );
}
