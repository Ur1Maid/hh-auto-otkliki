// src/ui/src/components/ToastHost.jsx — рендер очереди тостов из state/toasts.js
// (замена alert() старой панели; наполнять будут виды M24/M25 через pushToast).

import { toasts, removeToast } from '../state/toasts.js';

export function ToastHost() {
  if (toasts.value.length === 0) return null;
  return (
    <div class="toast-host">
      {toasts.value.map((t) => (
        <div key={t.id} class={'toast toast--' + t.kind}>
          <span class="toast-message">{t.message}</span>
          <button type="button" class="toast-close" onClick={() => removeToast(t.id)} title="Закрыть">
            {'×'}
          </button>
        </div>
      ))}
    </div>
  );
}
