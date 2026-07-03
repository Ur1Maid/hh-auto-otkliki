// src/ui/src/views/Dashboard.jsx — раздел «Обзор» (M25.1): hero-KPI + лента активности + здоровье аккаунтов.

import { metrics, live } from '../state/data.js';
import { Card, StatCard, StatusDot, Badge, EmptyState, Skeleton } from '../components/primitives.jsx';

// Канон статусов responses-*.jsonl (пишет src/review.js appendLog) → подпись/тип бейджа.
const EVENT_META = {
  clicked: { label: 'отклик отправлен', kind: 'success' },
  dry_run: { label: 'dry-run', kind: 'info' },
  already_applied: { label: 'уже откликались', kind: 'info' },
  skipped: { label: 'пропущено', kind: 'neutral' },
  manual_needed: { label: 'нужен ручной шаг', kind: 'warning' },
  limit_reached: { label: 'лимит откликов', kind: 'warning' },
  quit: { label: 'прервано', kind: 'neutral' },
  error: { label: 'ошибка', kind: 'danger' },
};

// Те же подписи живости, что и в старой панели (src/ui/app.js:232).
const LIVENESS_LABEL = {
  working: 'работает',
  stalled: 'завис',
  captcha: 'капча',
  limit: 'лимит откликов',
  logged_out: 'разлогин',
  idle: 'простой',
};

/** Возвращает событие → { label, kind } для Badge; неизвестный статус — сырая строка, neutral. */
function eventMeta(status) {
  const s = typeof status === 'string' && status ? status : 'unknown';
  return EVENT_META[s] || { label: s, kind: 'neutral' };
}

/** Текущий день (UTC) в формате YYYY-MM-DD — совпадает с бакетингом dayOf() в src/lib/metrics.js. */
function todayUtcDay() {
  return new Date().toISOString().slice(0, 10);
}

/** Форматирует ISO-момент под ru-локаль; невалидный/отсутствующий вход → ''. Never throws. */
function fmtWhen(at) {
  if (typeof at !== 'string' || !at) return '';
  const d = new Date(at);
  return Number.isFinite(d.getTime()) ? d.toLocaleString('ru') : '';
}

/**
 * Собирает ленту последних событий из всех аккаунтов live-снимка: разворачивает
 * accounts[].recentEvents, сортирует по убыванию времени (без `at` — в конец), берёт первые limit.
 * Never throws на битом/пустом снимке.
 */
function collectFeed(liveSnap, limit = 12) {
  const accountsList = Array.isArray(liveSnap?.accounts) ? liveSnap.accounts : [];
  const feed = [];
  for (const a of accountsList) {
    if (!a || typeof a !== 'object') continue;
    const events = Array.isArray(a.recentEvents) ? a.recentEvents : [];
    for (const e of events) {
      if (!e || typeof e !== 'object') continue;
      feed.push({ account: a.account, status: e.status, at: typeof e.at === 'string' ? e.at : null });
    }
  }
  feed.sort((x, y) => {
    if (!x.at && !y.at) return 0;
    if (!x.at) return 1;
    if (!y.at) return -1;
    return y.at.localeCompare(x.at);
  });
  const n = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 12;
  return feed.slice(0, n);
}

/** Клампит нечисловые значения модели/агрегатов в 0 (идиома src/lib/metrics.js). */
function num(v) {
  return Number.isFinite(v) ? v : 0;
}

export function Dashboard() {
  const m = metrics.value;
  const v = live.value;

  if (m === null && v === null) {
    return (
      <section class="view dash">
        <Card title="Загрузка данных">
          <Skeleton lines={4} />
        </Card>
      </section>
    );
  }

  const todayEntry = m?.responses?.daily?.find((d) => d && d.day === todayUtcDay()) || null;
  const appliedToday = num(todayEntry?.applied);
  const todayHint = todayEntry ? `осмотрено ${num(todayEntry.total)}` : 'за сегодня (UTC)';

  const funnelStages = Array.isArray(m?.funnel?.stages) ? m.funnel.stages : [];
  const repliedStage = funnelStages.find((s) => s && s.key === 'replied') || null;

  const feed = collectFeed(v);
  const healthAccounts = Array.isArray(v?.accounts) ? v.accounts : [];
  const updatedAt = fmtWhen(m?.generatedAt || v?.generatedAt);

  return (
    <section class="view dash">
      <div class="dash-kpis" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-5)' }}>
        <StatCard
          label="Откликов сегодня"
          value={m ? String(appliedToday) : '—'}
          hint={m ? todayHint : undefined}
        />
        <StatCard
          label="Откликов всего"
          value={m ? String(num(m.responses?.applied)) : '—'}
          hint={m ? `из ${num(m.responses?.total)} осмотренных` : undefined}
        />
        <StatCard
          label="Конверсия"
          value={m ? num(m.funnel?.conversionPct).toFixed(1) + '%' : '—'}
          hint="вовлечённые / отклики"
        />
        <StatCard
          label="Ответов в чате"
          value={m ? String(num(repliedStage?.value)) : '—'}
          hint="отправлено ответов"
        />
        <StatCard
          label="≈Стоимость DeepSeek"
          value={m ? '$' + num(m.estCostUsd).toFixed(2) : '—'}
          hint={m ? `вход ${num(m.tokenTotals?.promptTokens)} / выход ${num(m.tokenTotals?.completionTokens)}` : undefined}
        />
      </div>

      {/* Инлайн-стили ниже — временная раскладка: ветка не владеет CSS; переезд в .dash-* при интеграции M26. */}
      <div class="dash-cols" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-5)', alignItems: 'flex-start', marginTop: 'var(--sp-5)' }}>
        <div style={{ flex: '1 1 320px', minWidth: '320px' }}>
          <Card title="Живая активность">
            {feed.length === 0 ? (
              <EmptyState icon="·" title="Пока тихо" hint="события появятся после запуска задач" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                {feed.map((e, i) => {
                  const meta = eventMeta(e.status);
                  // Стабильный ключ, чтобы live-пуш не переиспользовал чужие строки; без `at` — индекс.
                  return (
                    <div key={`${e.account}|${e.at || 'i' + i}|${e.status}`} class="dash-feed-row" style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
                      <span class="dash-feed-when">{fmtWhen(e.at)}</span>
                      <strong>{e.account}</strong>
                      <Badge kind={meta.kind}>{meta.label}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <div style={{ flex: '1 1 320px', minWidth: '320px' }}>
          <Card title="Здоровье аккаунтов">
            {healthAccounts.length === 0 ? (
              <EmptyState icon="⊘" title="Нет данных об аккаунтах" hint="добавьте аккаунт в config/accounts/ и запустите задачу" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                {healthAccounts.map((a) => {
                  const stats = m?.responses?.byAccount?.[a.account];
                  return (
                    <div key={a.account} class="dash-health-row" style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
                      <StatusDot state={a.liveness} label={a.account} />
                      <span>{LIVENESS_LABEL[a.liveness] || 'простой'}</span>
                      <span class="dash-health-phase">{a.phaseLabel}</span>
                      {stats && <span>{num(stats.applied)} откл. · {num(stats.errors)} ош.</span>}
                      {a.liveness === 'logged_out' && <Badge kind="danger">разлогин</Badge>}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {updatedAt !== '' && <p class="dash-updated">обновлено {updatedAt}</p>}
    </section>
  );
}
