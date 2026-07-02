// src/ui/src/views/Dashboard.jsx — заглушка раздела «Обзор» (наполнение — M25.1, ветка ui-newux).

import { Card, StatCard, Skeleton } from '../components/primitives.jsx';

export function Dashboard() {
  return (
    <section class="view-stub">
      <h2>Обзор</h2>
      <p class="view-stub-note">
        Раздел в разработке (M25.1): hero-KPI (сегодня/всего, конверсия, ответы, ≈стоимость),
        лента живой активности, сводка здоровья аккаунтов.
      </p>
      <div class="demo-block">
        <p class="demo-title">Примитивы Cloud UI (M22.6, демо — наполнит M25.1)</p>
        <div class="demo-grid">
          <StatCard label="Откликов сегодня" value="—" hint="демо" />
          <StatCard label="Конверсия" value="—" hint="демо" />
          <StatCard label="Ответы" value="—" hint="демо" />
        </div>
        <Card title="Демо-карточка">
          <p>Пример содержимого карточки Cloud UI.</p>
        </Card>
        <Skeleton lines={3} />
      </div>
    </section>
  );
}
