// src/ui/src/views/Tasks.jsx — заглушка раздела «Управление» (наполнение — M24.1, ветка ui-parity).

import { useState } from 'preact/hooks';
import { Card, TextField, NumberField, Select, Button, Toggle } from '../components/primitives.jsx';

const DEMO_AREAS = [
  { value: '1', label: 'Москва' },
  { value: '2', label: 'Санкт-Петербург' },
  { value: '113', label: 'Россия' },
];

export function Tasks() {
  const [query, setQuery] = useState('DevOps');
  const [limit, setLimit] = useState('50');
  const [area, setArea] = useState('1');
  const [live, setLive] = useState(false);

  return (
    <section class="view-stub">
      <h2>Управление</h2>
      <p class="view-stub-note">
        Раздел в разработке (M24.1): независимый Старт/Стоп apply/messages/resume/login по
        аккаунту, поля text/area/limit, ошибки — тостами.
      </p>
      <div class="demo-block">
        <p class="demo-title">Примитивы Cloud UI (M22.6, демо — наполнит M24.1)</p>
        <Card title="Демо-форма задачи">
          <div class="demo-grid">
            <TextField label="Поисковый запрос" value={query} onInput={setQuery} placeholder="DevOps" />
            <NumberField label="Лимит" value={limit} onInput={setLimit} min={1} max={200} step={1} />
            <Select label="Регион" value={area} onChange={setArea} options={DEMO_AREAS} />
          </div>
          <div class="demo-grid">
            <Button variant="primary">Старт</Button>
            <Button variant="ghost">Обновить</Button>
            <Button variant="danger">Стоп</Button>
          </div>
          <Toggle checked={live} onChange={setLive} label="Live-режим" />
        </Card>
      </div>
    </section>
  );
}
