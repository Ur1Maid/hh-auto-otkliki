// src/ui/src/views/Onboarding.jsx — заглушка раздела «Вход» (наполнение — M25.4, ветка ui-newux).

import { EmptyState, Button, Skeleton } from '../components/primitives.jsx';

export function Onboarding() {
  return (
    <section class="view-stub">
      <h2>Вход</h2>
      <p class="view-stub-note">
        Раздел в разработке (M25.4): wizard «Войти → hh.ru → Готово» поверх login-флоу +
        EmptyState при отсутствии аккаунтов.
      </p>
      <div class="demo-block">
        <p class="demo-title">Примитивы Cloud UI (M22.6, демо — наполнит M25.4)</p>
        <EmptyState icon="⊘" title="Вход не выполнен" hint="демо — wizard наполнит M25.4">
          <Button variant="primary" onClick={() => {}}>
            Войти
          </Button>
        </EmptyState>
        <Skeleton lines={3} />
      </div>
    </section>
  );
}
