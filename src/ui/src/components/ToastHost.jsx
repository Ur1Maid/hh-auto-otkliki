// src/ui/src/components/ToastHost.jsx — рендер очереди тостов из state/toasts.js
// (замена alert() старой панели; наполнять будут виды M24/M25 через pushToast).
// Использует примитив Toast (Cloud UI, M22.6).

import { toasts, removeToast } from '../state/toasts.js';
import { Toast } from './primitives.jsx';

export function ToastHost() {
  if (toasts.value.length === 0) return null;
  return (
    <div class="cui-toast-host">
      {toasts.value.map((t) => (
        <Toast key={t.id} kind={t.kind} message={t.message} onClose={() => removeToast(t.id)} />
      ))}
    </div>
  );
}
