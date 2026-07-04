// src/ui/src/views/Live.jsx — раздел «Сейчас» (M24.2): порт блока живого статуса 1:1 из
// src/ui/app.js:230-390 (renderLive/fmtAge/scrollToLogin, LIVENESS_LABEL/LIVE_TASK_LABEL) на
// сигналы Preact. Данные — из state/data.js (live/metrics): push onLiveUpdate + фоновый опрос
// metrics, без новых циклов опроса и прямых window.api-вызовов здесь. Мини-графики обновляются
// на месте (update-in-place), а не через destroy-всё-на-каждый-тик, как в app.js (M17.4) —
// без утечки Chart-инстансов.

import { useEffect, useRef } from 'preact/hooks';
// Побочный импорт: вендоренный UMD-билд Chart.js 4.5.1 (src/ui/vendor/, см. vendor/README.md)
// вешает конструктор на globalThis.Chart. Vite бандлит его локально (CSP script-src 'self',
// офлайн, без CDN). Проводка ChartCard/История — M24.3; здесь используется только для доната.
import '../../vendor/chart.umd.min.js';
import { Card, StatusDot, ProgressBar, EmptyState, Badge, Button } from '../components/primitives.jsx';
import { live, metrics } from '../state/data.js';
import { navigate } from '../router.js';
import { accCtlId } from './Tasks.jsx';

// Копия 1:1 app.js:232-233.
const LIVENESS_LABEL = {
  working: 'работает',
  stalled: 'завис',
  captcha: 'капча',
  limit: 'лимит откликов',
  logged_out: 'разлогин',
  idle: 'простой',
};
const LIVE_TASK_LABEL = { apply: 'Отклики', messages: 'Сообщения', resume: 'Резюме' };

// Копия 1:1 app.js:241-247.
function fmtAge(ms) {
  if (ms == null) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' с назад';
  const m = Math.round(s / 60);
  return m + ' мин назад';
}

// Строка активного дневного лимита откликов (M36.4). limit = {hitAt, resetAt} (ISO из
// payload панели, только времена — без PII). Формат локальный: «достигнут в HH:MM ·
// снова можно после HH:MM DD.MM». hitAt может быть null (старая запись) — тогда без «в HH:MM».
function pad2(n) { return String(n).padStart(2, '0'); }
function fmtHM(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function fmtLimit(limit) {
  const reset = new Date(limit.resetAt);
  if (isNaN(reset.getTime())) return '';
  const resetTxt = fmtHM(reset) + ' ' + pad2(reset.getDate()) + '.' + pad2(reset.getMonth() + 1);
  const hit = limit.hitAt ? new Date(limit.hitAt) : null;
  const hitTxt = hit && !isNaN(hit.getTime()) ? ' в ' + fmtHM(hit) : '';
  return 'Лимит откликов достигнут' + hitTxt + ' · снова можно после ' + resetTxt;
}

// Маппинг liveness → kind бейджа, семантика st-run/st-idle/st-stop из app.js (M24.2).
function livenessKind(state) {
  if (state === 'working') return 'success';
  if (state === 'idle') return 'neutral';
  return 'danger';
}

// Цвета доната из дизайн-токенов (без хардкода hex, frontend.md): семантический паритет
// sent/skipped/alreadyApplied/errors → --success/--fg-muted/--info/--danger (канон,
// design/tokens.css). Читаем свежими значениями на каждый вызов, чтобы смена темы подхватилась
// на следующем обновлении данных.
function donutColors() {
  const cs = getComputedStyle(document.documentElement);
  return [
    cs.getPropertyValue('--success').trim(),
    cs.getPropertyValue('--fg-muted').trim(),
    cs.getPropertyValue('--info').trim(),
    cs.getPropertyValue('--danger').trim(),
  ];
}

/**
 * Мини-донат текущего прогона (парность app.js:308-368, M17.4), но без утечки: график
 * создаётся один раз на строку и обновляется на месте (update-in-place), уничтожается
 * только при размонтировании строки — в отличие от app.js, где всё уничтожалось на тик.
 */
function MiniDonut({ counts }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  // Уничтожение графика при размонтировании строки (ряд исчез из снимка «Сейчас»).
  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, []);

  const sent = counts.sent || 0;
  const skipped = counts.skipped || 0;
  const alreadyApplied = counts.alreadyApplied || 0;
  const errors = counts.errors || 0;

  useEffect(() => {
    // Chart резолвим в момент вызова (не на верхнем уровне модуля) — конструктор появляется
    // на globalThis только после побочного импорта UMD-бандла выше.
    const Chart = globalThis.Chart;
    if (!canvasRef.current || typeof Chart !== 'function') return;
    if (!chartRef.current) {
      chartRef.current = new Chart(canvasRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Отправлено', 'Пропущено', 'Уже отклик.', 'Ошибки'],
          datasets: [{
            data: [sent, skipped, alreadyApplied, errors],
            backgroundColor: donutColors(),
            borderWidth: 0,
          }],
        },
        options: {
          animation: false,
          // Фикс размера доната (M17.4): без этого Chart.js (responsive:true по умолчанию)
          // игнорирует width/height канваса и растягивает донат на всю ширину строки.
          responsive: false,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => ctx.label + ': ' + ctx.parsed } },
          },
          cutout: '60%',
        },
      });
    } else {
      chartRef.current.data.datasets[0].data = [sent, skipped, alreadyApplied, errors];
      chartRef.current.data.datasets[0].backgroundColor = donutColors();
      chartRef.current.update();
    }
  }, [sent, skipped, alreadyApplied, errors]);

  return <canvas ref={canvasRef} width="64" height="64" />;
}

// Скролл/подсветка карточки аккаунта в «Управлении» из призыва «→ Войти» (парность
// scrollToLogin, app.js:371-382). Класса ctl-highlight в каноне нет — подсветку делаем
// инлайн-outline на токене акцента (M24.2).
function goLogin(acc) {
  navigate('tasks');
  // Ждём перерисовку «Управления» после смены маршрута.
  setTimeout(() => {
    const el = document.getElementById(accCtlId(acc));
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.style.outline = '2px solid var(--accent)';
    setTimeout(() => { el.style.outline = ''; }, 2000);
  }, 50);
}

// Инлайн — только геометрия строк (конвенция примитивов M22.6); цвета — классы/токены.
const rowStyle = { display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', flexWrap: 'wrap' };
const chartRowStyle = { display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', flexWrap: 'wrap' };
// Блок одного аккаунта — вертикальный стек: строки (шапка/прогресс/возраст/события/счётчики)
// не лепятся друг к другу (заказ 2026-07-04 «поправь отступы в Сейчас»).
const accBlockStyle = { display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', marginBottom: 'var(--sp-4)' };

export function Live() {
  const v = live.value;
  const m = metrics.value;

  // Ресурсы + токены/стоимость за сегодня (парность app.js:261-274).
  const r = v && v.resources && v.resources.latest;
  const resTxt = r
    ? 'RSS ' + r.rssMb + ' МБ · heap ' + r.heapMb + ' МБ · CPU ' + r.cpuPercent + '%' +
      (r.openContexts != null ? ' · контекстов ' + r.openContexts : '')
    : 'нет замеров ресурсов (демон не запущен)';
  let tokTxt = '';
  if (m) {
    const t = m.tokenTotals || {};
    tokTxt = ' · токены: вход ' + (t.promptTokens || 0) + ' / выход ' + (t.completionTokens || 0) +
      ' · ≈$' + Number(m.estCostUsd || 0).toFixed(2);
  }

  return (
    <section>
      <Card title="Ресурсы">
        <p>{resTxt + tokTxt}</p>
      </Card>
      {!v || !v.accounts || !v.accounts.length ? (
        <EmptyState title="Нет аккаунтов / активных прогонов." />
      ) : (
        <Card title="Активность">
          {v.accounts.map((a) => {
            const liveState = a.liveness || 'idle';
            const taskLabel = a.task ? (LIVE_TASK_LABEL[a.task] || a.task) : '';
            const c = a.counts;
            const showChart = !!(c && (c.sent || c.skipped || c.alreadyApplied || c.errors));
            return (
              <div key={a.account + '\0' + (a.task || 'idle')} style={accBlockStyle}>
                <div style={rowStyle}>
                  <StatusDot state={liveState} />
                  <span>{a.account}</span>
                  <span>
                    {taskLabel || <span style={{ fontSize: '13px' }}>простаивает</span>}
                    {a.phaseLabel ? ' · ' + a.phaseLabel : ''}
                  </span>
                  {taskLabel && <Badge kind={livenessKind(liveState)}>{LIVENESS_LABEL[liveState] || liveState}</Badge>}
                  {liveState === 'logged_out' && (
                    <Button variant="ghost" onClick={() => goLogin(a.account)}>
                      {'→ Войти'}
                    </Button>
                  )}
                </div>
                {a.limit && (
                  <div style={{ fontSize: '12px', color: 'var(--warning)' }}>{fmtLimit(a.limit)}</div>
                )}
                <ProgressBar value={a.progressPct != null ? a.progressPct : 0} />
                <div style={{ fontSize: '12px' }}>{fmtAge(a.ageMs)}</div>
                <div style={{ fontSize: '12px' }}>
                  {(a.recentEvents || []).map((e) => e.status).join(', ') || '—'}
                </div>
                {c && (
                  <div style={{ fontSize: '12px' }}>
                    {'отпр. ' + c.sent + ' · пропущ. ' + c.skipped + ' · уже ' + c.alreadyApplied +
                      ' · ручн. ' + c.manual + ' · ошиб. ' + c.errors + ' · просм. ' + c.viewed +
                      ' · токены ' + ((c.tokens && c.tokens.totalTokens) || 0) +
                      ' (вызовов ' + ((c.tokens && c.tokens.calls) || 0) +
                      ', ≈$' + Number((c.tokens && c.tokens.estimatedCostUsd) || 0).toFixed(2) + ')'}
                  </div>
                )}
                {showChart && (
                  <div style={chartRowStyle}>
                    <MiniDonut counts={c} />
                    <Badge kind="success">{'отпр. ' + c.sent}</Badge>
                    <Badge kind="neutral">{'пропущ. ' + c.skipped}</Badge>
                    <Badge kind="info">{'уже ' + c.alreadyApplied}</Badge>
                    <Badge kind="danger">{'ошиб. ' + c.errors}</Badge>
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}
    </section>
  );
}
