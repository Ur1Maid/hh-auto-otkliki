// src/ui/src/views/History.jsx — заглушка раздела «История» (наполнение — M24.3, ветка ui-parity).

import { useState } from 'preact/hooks';
import { Tabs, ChartCard } from '../components/primitives.jsx';

const DEMO_TABS = [
  { id: 'week', title: 'Неделя' },
  { id: 'month', title: 'Месяц' },
  { id: 'all', title: 'Всё время' },
];

export function History() {
  const [active, setActive] = useState('week');

  return (
    <section class="view-stub">
      <h2>История</h2>
      <p class="view-stub-note">
        Раздел в разработке (M24.3): карточки-агрегаты, 6 графиков и алерты из metrics().
      </p>
      <div class="demo-block">
        <p class="demo-title">Примитивы Cloud UI (M22.6, демо — наполнит M24.3)</p>
        <Tabs items={DEMO_TABS} active={active} onSelect={setActive} />
        <ChartCard title="График (заглушка)" onCanvas={() => {}}>
          <p class="view-stub-note">Реальный график (Chart.js) подключит M24.3.</p>
        </ChartCard>
      </div>
    </section>
  );
}
