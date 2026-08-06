// src/ui/src/views/History.jsx — раздел «История» (M24.3): порт блока истории 1:1 из
// src/ui/app.js:9-84,394-405 (renderAlerts/load/renderHistory/scaleOpts, кнопка «Обновить») на
// Preact + сигналы. Метрики берём из state/data.js (фоновый опрос каждые 5 с), а кнопка
// «Обновить» дополнительно дёргает api.metrics() разово (без своего цикла опроса — frontend.md).
// Графики строятся только пока раздел смонтирован (SPA-роутинг вместо <details open>, парность
// семантике app.js:22-24/394-397 — «тяжёлые карточки/графики рисуем только когда блок раскрыт»).

import { useEffect, useRef, useState } from 'preact/hooks';
// Побочный импорт: вендоренный UMD-билд Chart.js вешает конструктор на globalThis.Chart (см.
// Live.jsx и vendor/README.md).
import '../../vendor/chart.umd.min.js';
import { Card, StatCard, ChartCard, Badge, Button, Select, EmptyState } from '../components/primitives.jsx';
import { metrics } from '../state/data.js';
import * as api from '../api.js';
import { pushToast } from '../state/toasts.js';

// Инлайн — только геометрия (конвенция примитивов M22.6); цвета — токены/классы.
const alertRowStyle = { display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', marginBottom: 'var(--sp-2)', flexWrap: 'wrap' };
const statGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 'var(--sp-5)' };
const chartGridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 'var(--sp-5)' };
const assistSourceOptions = [
  { value: 'all', label: 'Все источники' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'getmatch', label: 'GetMatch' },
];

/** Цвета графиков из дизайн-токенов (без хардкода hex, frontend.md) — семантический паритет
 * через канон design/tokens.css: --info/--success/--warning/--danger/--accent/--fg-muted/--fg.
 * Читаются заново на каждый build(), чтобы смена темы подхватилась на следующий тик данных
 * (тот же нюанс, что donutColors в Live.jsx). */
function chartColors() {
  const cs = getComputedStyle(document.documentElement);
  return {
    info: cs.getPropertyValue('--info').trim(),
    ok: cs.getPropertyValue('--success').trim(),
    warn: cs.getPropertyValue('--warning').trim(),
    err: cs.getPropertyValue('--danger').trim(),
    accent: cs.getPropertyValue('--accent').trim(),
    muted: cs.getPropertyValue('--fg-muted').trim(),
    text: cs.getPropertyValue('--fg').trim(),
    border: cs.getPropertyValue('--border').trim(),
  };
}

// Копия 1:1 app.js:84 (цвета — на токенах).
function scaleOpts() {
  const c = chartColors();
  return {
    x: { ticks: { color: c.muted }, grid: { color: c.border } },
    y: { ticks: { color: c.muted }, grid: { color: c.border } },
  };
}

/**
 * Один график в ChartCard: build(m) → {type, data, options}. Живёт без утечек — создаётся один
 * раз на монтирование и обновляется на месте (update-in-place) при смене снимка m, уничтожается
 * только при размонтировании (в отличие от app.js chart(), где всё уничтожалось на каждый tick).
 * Инвариант: build — чистая функция от m (эффект зависит только от [m]; build из замыкания
 * актуален, т.к. m и build меняются одним рендером — не завязывай build на независимый state).
 */
function MetricChart({ title, m, build }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  // Уничтожение графика при размонтировании (уход с раздела «История» — SPA-роутинг).
  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    // Chart резолвим в момент вызова (не на верхнем уровне модуля) — конструктор появляется
    // на globalThis только после побочного импорта UMD-бандла выше.
    const Chart = globalThis.Chart;
    if (!canvasRef.current || typeof Chart !== 'function' || !m) return;
    const cfg = build(m);
    if (!chartRef.current) {
      chartRef.current = new Chart(canvasRef.current, {
        ...cfg,
        options: { ...cfg.options, animation: false, responsive: true, maintainAspectRatio: false },
      });
    } else {
      chartRef.current.data = cfg.data;
      chartRef.current.update();
    }
  }, [m]);

  return <ChartCard title={title} onCanvas={(el) => { canvasRef.current = el; }} />;
}

export function History() {
  const m = metrics.value;
  const [pending, setPending] = useState(false);
  const [assistSource, setAssistSource] = useState('all');

  async function onRefresh() {
    setPending(true);
    try {
      const res = await api.metrics();
      if (res) metrics.value = res;
      else pushToast('Ошибка загрузки метрик', 'error');
    } catch {
      pushToast('Ошибка загрузки метрик', 'error');
    } finally {
      setPending(false);
    }
  }

  const refreshBtn = (
    <Button variant="ghost" disabled={pending} onClick={onRefresh}>
      Обновить
    </Button>
  );

  if (!m) {
    return (
      <section>
        <EmptyState title="Метрики ещё не загружены" hint="Данные истории появятся после первого прогона.">
          {refreshBtn}
        </EmptyState>
      </section>
    );
  }

  const conv = m.funnel.conversionPct.toFixed(1) + '%';
  const cachePct = (m.summary.cacheHitRatio * 100).toFixed(0) + '%';
  const tokCachePct = (m.summary.tokenCacheHitRatio * 100).toFixed(0) + '%';

  const alerts = m.alerts;
  const assist = m.assist;
  const assistRecent = assist?.recent?.filter((item) => assistSource === 'all' || item.source === assistSource) || [];
  const assistAverage = Number.isFinite(assist?.averageScore) ? assist.averageScore.toFixed(1) : '—';

  return (
    <section>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
        <span style={{ color: 'var(--fg-muted)', fontSize: '12px' }}>
          {'обновлено ' + new Date(m.generatedAt).toLocaleString('ru')}
        </span>
        {refreshBtn}
      </div>

      <div style={statGridStyle}>
        <StatCard label="Откликов отправлено" value={m.responses.applied} />
        <StatCard label="Конверсия (вовлечённые/отклики)" value={conv} />
        <StatCard label="Ответов в чате" value={m.funnel.stages[2].value} />
        <StatCard label="Кэш-хит скоринга (локальный)" value={cachePct} />
        <StatCard label="Context-cache DeepSeek (токены)" value={tokCachePct} />
        <StatCard label="Оценка стоимости DeepSeek" value={'$' + m.estCostUsd.toFixed(2)} />
        <StatCard label="Ошибок" value={m.responses.byStatus.error || 0} />
        <StatCard
          label="Алерты (critical / warn)"
          value={(m.alerts.byLevel.critical || 0) + ' / ' + (m.alerts.byLevel.warn || 0)}
        />
      </div>

      <Card title="LinkedIn и GetMatch">
        {!assist ? (
          <EmptyState
            title="Статистика помощника ещё не собрана"
            hint="Обновите данные после подготовки первого черновика."
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
            <div style={statGridStyle}>
              <StatCard label="Всего подготовлено" value={assist.total} />
              <StatCard label="Средний score" value={assistAverage} />
              <StatCard label="LinkedIn" value={assist.bySource.linkedin.total} />
              <StatCard label="GetMatch" value={assist.bySource.getmatch.total} />
            </div>

            <div style={{ maxWidth: '220px' }}>
              <Select
                label="Источник"
                name="assistSource"
                value={assistSource}
                options={assistSourceOptions}
                onChange={setAssistSource}
              />
            </div>

            {assistRecent.length === 0 ? (
              <EmptyState
                title={assist.total === 0 ? 'Черновиков пока нет' : 'По выбранному источнику черновиков нет'}
                hint="Здесь появятся черновики, подготовленные в разделе «Помощник»."
              />
            ) : (
              <div role="list" aria-label="Недавние черновики">
                {assistRecent.map((item, index) => (
                  <div key={index} role="listitem" style={alertRowStyle}>
                    <time dateTime={item.at} style={{ color: 'var(--fg-muted)', fontSize: '12px' }}>
                      {item.at ? new Date(item.at).toLocaleString('ru') : '—'}
                    </time>
                    <Badge kind={item.source === 'linkedin' ? 'info' : 'success'}>
                      {item.source === 'linkedin' ? 'LinkedIn' : 'GetMatch'}
                    </Badge>
                    <span>{String(item.account)}</span>
                    <strong>{Number.isFinite(item.score) ? item.score + ' / 100' : '—'}</strong>
                    <span>Черновик подготовлен</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card title="Алерты">
        {!alerts || !alerts.recent || !alerts.recent.length ? (
          <div style={{ color: 'var(--fg-muted)' }}>Алертов нет — всё спокойно.</div>
        ) : (
          alerts.recent.map((x, i) => {
            const when = x.at ? new Date(x.at).toLocaleString('ru') : '—';
            return (
              <div key={i} style={alertRowStyle}>
                <Badge kind={x.level === 'critical' ? 'danger' : 'warning'}>
                  {x.level === 'critical' ? 'CRIT' : 'WARN'}
                </Badge>
                <span>{x.message}</span>
                <span style={{ color: 'var(--fg-muted)', fontSize: '12px' }}>{when}</span>
              </div>
            );
          })
        )}
      </Card>

      <div style={chartGridStyle}>
        <MetricChart
          title="Отклики по дням"
          m={m}
          build={(mm) => {
            const c = chartColors();
            const d = mm.responses.daily;
            return {
              type: 'line',
              data: {
                labels: d.map((x) => x.day),
                datasets: [
                  { label: 'Отправлено', data: d.map((x) => x.applied), borderColor: c.info, tension: 0.3 },
                  { label: 'Всего осмотрено', data: d.map((x) => x.total), borderColor: c.muted, tension: 0.3 },
                ],
              },
              options: { plugins: { legend: { labels: { color: c.text } } }, scales: scaleOpts() },
            };
          }}
        />

        <MetricChart
          title="Статусы откликов"
          m={m}
          build={(mm) => {
            const c = chartColors();
            const palette = [c.info, c.ok, c.warn, c.err, c.accent, c.muted, c.text];
            const s = mm.responses.byStatus;
            const names = Object.keys(s);
            return {
              type: 'doughnut',
              data: {
                labels: names,
                datasets: [{ data: Object.values(s), backgroundColor: names.map((_, i) => palette[i % palette.length]) }],
              },
              options: { plugins: { legend: { labels: { color: c.text } } } },
            };
          }}
        />

        <MetricChart
          title="По аккаунтам"
          m={m}
          build={(mm) => {
            const c = chartColors();
            const a = mm.responses.byAccount;
            const names = Object.keys(a);
            return {
              type: 'bar',
              data: {
                labels: names,
                datasets: [
                  { label: 'Отправлено', data: names.map((n) => a[n].applied), backgroundColor: c.info },
                  { label: 'Ошибки', data: names.map((n) => a[n].errors), backgroundColor: c.err },
                ],
              },
              options: { plugins: { legend: { labels: { color: c.text } } }, scales: scaleOpts() },
            };
          }}
        />

        <MetricChart
          title="Воронка"
          m={m}
          build={(mm) => {
            const c = chartColors();
            return {
              type: 'bar',
              data: {
                labels: mm.funnel.stages.map((s) => s.label),
                datasets: [
                  { label: 'Кол-во', data: mm.funnel.stages.map((s) => s.value), backgroundColor: [c.info, c.warn, c.ok] },
                ],
              },
              options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: scaleOpts() },
            };
          }}
        />

        <MetricChart
          title="Скоринг"
          m={m}
          build={(mm) => {
            const c = chartColors();
            const t = mm.summary.totals;
            return {
              type: 'doughnut',
              data: {
                labels: ['Локально (0 ток.)', 'Модель', 'Кэш (0 ток.)'],
                datasets: [{ data: [t.locallyScored, t.modelScored, t.cachedScored], backgroundColor: [c.ok, c.warn, c.info] }],
              },
              options: { plugins: { legend: { labels: { color: c.text } } } },
            };
          }}
        />

        <MetricChart
          title="Сообщения по дням"
          m={m}
          build={(mm) => {
            const c = chartColors();
            return {
              type: 'bar',
              data: {
                labels: mm.daily.map((x) => x.date),
                datasets: [
                  { label: 'Осмотрено', data: mm.daily.map((x) => x.messagesProcessed), backgroundColor: c.muted },
                  { label: 'Ответов', data: mm.daily.map((x) => x.replied), backgroundColor: c.ok },
                ],
              },
              options: { plugins: { legend: { labels: { color: c.text } } }, scales: scaleOpts() },
            };
          }}
        />
      </div>
    </section>
  );
}
