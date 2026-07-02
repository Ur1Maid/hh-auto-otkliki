// src/ui/src/views/Settings.jsx — заглушка раздела «Настройки» (наполнение — M25.3, ветка ui-newux).

import { useState } from 'preact/hooks';
import { Card, Toggle, Button, Modal } from '../components/primitives.jsx';
import { pushToast } from '../state/toasts.js';

export function Settings() {
  const [autostart, setAutostart] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <section class="view-stub">
      <h2>Настройки</h2>
      <p class="view-stub-note">
        Раздел в разработке (M25.3): тумблер темы, «Стоп всех задач», автозапуск; рабочие
        часы/пороги — read-only.
      </p>
      <div class="demo-block">
        <p class="demo-title">Примитивы Cloud UI (M22.6, демо — наполнит M25.3)</p>
        <Card title="Демо-настройки">
          <Toggle checked={autostart} onChange={setAutostart} label="Автозапуск" />
          <div class="demo-grid">
            <Button variant="ghost" onClick={() => setModalOpen(true)}>
              Открыть модалку
            </Button>
            <Button variant="ghost" onClick={() => pushToast('Демо-тост', 'success')}>
              Показать тост
            </Button>
          </div>
        </Card>
        <Modal
          open={modalOpen}
          title="Демо-модалка"
          onClose={() => setModalOpen(false)}
          actions={
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Закрыть
            </Button>
          }
        >
          <p>Пример содержимого модального окна Cloud UI.</p>
        </Modal>
      </div>
    </section>
  );
}
