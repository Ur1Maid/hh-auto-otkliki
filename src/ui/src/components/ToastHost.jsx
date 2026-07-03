// src/ui/src/components/ToastHost.jsx — рендер очереди тостов из state/toasts.js
// (замена alert() старой панели; наполнять будут виды M24/M25 через pushToast).
// Использует примитив Toast (Cloud UI, M22.6).

import { toasts, removeToast } from '../state/toasts.js';
import { Toast } from './primitives.jsx';

export function ToastHost() {
  // Хост рендерится всегда (M26.2): aria-live-регион должен существовать ДО появления
  // сообщения, иначе скринридер не озвучит первый тост. Пустой — нулевой высоты, кликам не мешает.
  return (
    <div class="cui-toast-host" role="status" aria-live="polite">
      {toasts.value.map((t) => (
        <Toast key={t.id} kind={t.kind} message={t.message} onClose={() => removeToast(t.id)} />
      ))}
    </div>
  );
}
