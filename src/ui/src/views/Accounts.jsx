// src/ui/src/views/Accounts.jsx — заглушка раздела «Аккаунты» (наполнение — M25.2, ветка ui-newux).

import { Card, StatusDot, Badge, EmptyState, Button } from '../components/primitives.jsx';

const DEMO_DOT_STATES = [
  { state: 'working', label: 'Работает' },
  { state: 'stalled', label: 'Застрял' },
  { state: 'captcha', label: 'Капча' },
  { state: 'limit', label: 'Лимит' },
  { state: 'logged_out', label: 'Не в сети' },
  { state: 'idle', label: 'Простой' },
];

const DEMO_BADGE_KINDS = ['success', 'warning', 'danger', 'info', 'neutral'];

export function Accounts() {
  return (
    <section class="view-stub">
      <h2>Аккаунты</h2>
      <p class="view-stub-note">
        Раздел в разработке (M25.2): карточка на аккаунт — статус сессии, KPI, быстрые
        Старт/Стоп/Войти.
      </p>
      <div class="demo-block">
        <p class="demo-title">Примитивы Cloud UI (M22.6, демо — наполнит M25.2)</p>
        <Card title="Состояния живости">
          <div class="demo-grid">
            {DEMO_DOT_STATES.map((d) => (
              <StatusDot key={d.state} state={d.state} label={d.label} />
            ))}
          </div>
          <div class="demo-grid">
            {DEMO_BADGE_KINDS.map((k) => (
              <Badge key={k} kind={k}>
                {k}
              </Badge>
            ))}
          </div>
        </Card>
        <EmptyState icon="⊘" title="Аккаунтов нет" hint="демо — список наполнит M25.2">
          <Button variant="primary">Добавить</Button>
        </EmptyState>
      </div>
    </section>
  );
}
