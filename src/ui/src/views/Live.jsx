// src/ui/src/views/Live.jsx — заглушка раздела «Сейчас» (наполнение — M24.2, ветка ui-parity).

import { Card, ProgressBar, StatusDot, Table } from '../components/primitives.jsx';

const DEMO_ROWS = [
  ['acc-demo-1', 'apply', '42%'],
  ['acc-demo-2', 'messages', '10%'],
];

export function Live() {
  return (
    <section class="view-stub">
      <h2>Сейчас</h2>
      <p class="view-stub-note">
        Раздел в разработке (M24.2): per-(account,task) фаза/прогресс/живость/счётчики на
        сигналах + onLiveUpdate.
      </p>
      <div class="demo-block">
        <p class="demo-title">Примитивы Cloud UI (M22.6, демо — наполнит M24.2)</p>
        <Card title="Демо-прогресс">
          <ProgressBar value={42} />
          <StatusDot state="working" label="Работает" />
        </Card>
        <Table columns={['Аккаунт', 'Задача', 'Прогресс']} rows={DEMO_ROWS} />
        <Table columns={['Аккаунт', 'Задача', 'Прогресс']} rows={[]} />
      </div>
    </section>
  );
}
