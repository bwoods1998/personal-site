// AI Geniuses charts and interactions using shared ../desk-chart.js.
// Supports both Chart 2 states with zero release needed:
//   1) Clock-time run progress against dashed plan (before Poincare's method is locked)
//   2) Live error curve on new questions (Laplace=100%, Poincare orange, Pascal magenta, luck zone)
import { drawDeskChart, niceTicks } from '../desk-chart.js';

const $ = (id) => document.getElementById(id);
const write = (id, v) => { const el = $(id); if (el) el.textContent = v; };
const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const signedPts = (n) => (n > 0 ? '+' : '') + intFmt.format(Math.round(n));
const tz = 'America/Los_Angeles';
const shortDayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const stampPtFmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const COLOR_LAPLACE = '#ffffff';
const COLOR_PASCAL = '#ff00ff';
const COLOR_POINCARE = '#ffa028';

// Run health badge thresholds (tested against real rehearsal nights)
const SLOW_WINDOW_MS = 60 * 60 * 1000;
const SLOW_BEHIND_FRACTION = 0.15;
const STALL_STOP_MS = 30 * 60 * 1000;
const NO_MESSAGE_STOP_MS = 10 * 60 * 1000;
const DEFAULT_TOTAL_QUESTIONS = 10701;

function parseUtcDay(iso) {
  if (!iso || typeof iso !== 'string') return NaN;
  return Date.parse(iso.length === 10 ? iso + 'T00:00:00Z' : iso);
}

function fmtIsoDay(iso) {
  if (!iso) return '';
  const ms = parseUtcDay(iso);
  return Number.isNaN(ms) ? String(iso) : shortDayFmt.format(new Date(ms));
}

function fmtPtStamp(ms) {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? '—' : stampPtFmt.format(d);
}

function ageFromMs(ms) {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + 'm ago' : s < 86400 ? Math.floor(s / 3600) + 'h ago' : fmtPtStamp(ms);
}

function parseClockSeries(data) {
  if (!Array.isArray(data?.clock)) return [];
  return data.clock
    .map((p) => ({ at: p?.at, ms: Date.parse(p?.at), answered: Number(p?.answered) }))
    .filter((p) => Number.isFinite(p.ms) && Number.isFinite(p.answered) && p.answered >= 0)
    .sort((a, b) => a.ms - b.ms);
}

function classifyRunHealth(data, clock, nowMs = Date.now()) {
  const rawState = String(data?.state || 'PREPARING').toUpperCase();
  if (rawState === 'STOPPED' || rawState === 'ALERT_STOPPED' || rawState === 'PAUSED') {
    return { badge: 'STOPPED', tone: 'stop', label: 'Stopped' };
  }
  if (rawState === 'COMPLETE' || rawState === 'COMPLETE_SEALED' || rawState === 'UNSEALED_COMPLETE') {
    return { badge: 'COMPLETE', tone: 'muted', label: 'Complete' };
  }

  const totalQ = typeof data?.total_questions === 'number' && data.total_questions > 0 ? data.total_questions : 0;
  if (clock.length && totalQ > 0 && clock.at(-1).answered >= totalQ) {
    return { badge: 'COMPLETE', tone: 'muted', label: 'Complete' };
  }

  if (rawState === 'PREPARING' && !clock.length && !(typeof data?.day_index === 'number' && data.day_index > 0)) {
    return { badge: 'STARTS SOON', tone: 'muted', label: 'Starts soon' };
  }

  const msgMs = typeof data?.at === 'number'
    ? data.at * 1000
    : (clock.length ? clock.at(-1).ms : Date.parse(data?.updated_utc));
  if (Number.isFinite(msgMs) && (nowMs - msgMs) >= NO_MESSAGE_STOP_MS) {
    return { badge: 'STOPPED', tone: 'stop', label: 'Stopped' };
  }

  if (clock.length >= 2) {
    const last = clock.at(-1);
    let j = clock.length - 1;
    while (j > 0 && clock[j - 1].answered === last.answered) j--;
    const lastProgressMs = clock[j].ms;
    const refMs = Math.max(last.ms, nowMs);
    if ((refMs - lastProgressMs) >= STALL_STOP_MS) {
      return { badge: 'STOPPED', tone: 'stop', label: 'Stopped' };
    }

    const startMs = Date.parse(data?.started_utc);
    const planEndMs = Date.parse(data?.planned_end_utc);
    if (totalQ > 0 && Number.isFinite(startMs) && Number.isFinite(planEndMs) && planEndMs > startMs) {
      const winStart = last.ms - SLOW_WINDOW_MS;
      if (winStart >= clock[0].ms) {
        let baseAns = clock[0].answered;
        for (let i = 1; i < clock.length; i++) {
          if (clock[i].ms >= winStart) {
            const a = clock[i - 1], b = clock[i];
            const frac = b.ms > a.ms ? (winStart - a.ms) / (b.ms - a.ms) : 0;
            baseAns = a.answered + frac * (b.answered - a.answered);
            break;
          }
        }
        const actualDelta = last.answered - baseAns;
        const plannedDelta = (totalQ / (planEndMs - startMs)) * SLOW_WINDOW_MS;
        if (actualDelta < plannedDelta * (1 - SLOW_BEHIND_FRACTION)) {
          return { badge: 'SLOW', tone: 'warn', label: 'Slow' };
        }
      }
    }
  }

  return { badge: 'RUNNING', tone: 'live', label: 'Live' };
}

$('share').onclick = async () => {
  const url = location.origin + '/geniuses/';
  try {
    if (navigator.share) await navigator.share({ title: document.title, url });
    else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      write('share', 'Copied');
      setTimeout(() => write('share', 'Share'), 2400);
    } else {
      window.prompt('Copy this link', url);
    }
  } catch (e) {
    if (e.name !== 'AbortError') window.prompt('Copy this link', url);
  }
};

// --- Chart 1: Lead over frozen Laplace (shared desk-chart.js) ---
let killerData = null;

function drawKillerChart() {
  const canvas = $('killer-chart');
  const tip = $('killer-tip');
  const series = Array.isArray(killerData?.series) ? killerData.series : [];
  const mainSeries = series.find((s) => Array.isArray(s.rows) && s.rows.length > 0);
  const pascalSeries = series.find((s) => /pascal/i.test(s.name || '') && Array.isArray(s.rows) && s.rows.length > 0);

  if (!mainSeries) {
    drawDeskChart(canvas, { series: [], tip, emptyText: 'Not started yet' });
    return;
  }

  const rows = mainSeries.rows;
  const weekEnd = (iso) => new Date(parseUtcDay(iso) + 6 * 86_400_000).toISOString().slice(0, 10);
  const firstD = new Date(parseUtcDay(weekEnd(rows[0].week)));
  const lastD = new Date(parseUtcDay(weekEnd(rows.at(-1).week)));
  const fromIso = new Date(Date.UTC(firstD.getUTCFullYear(), firstD.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const toIso = new Date(Date.UTC(lastD.getUTCFullYear(), lastD.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);

  let lo = 0;
  let hi = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    lo = Math.min(lo, r.lead, -Math.abs(r.luck || 0));
    hi = Math.max(hi, r.lead, Math.abs(r.luck || 0));
    if (pascalSeries?.rows[i]) {
      lo = Math.min(lo, pascalSeries.rows[i].lead);
      hi = Math.max(hi, pascalSeries.rows[i].lead);
    }
  }
  const nice = niceTicks(lo, hi, 5);
  const chartSeries = [
    { key: 'laplace', name: 'Laplace', color: COLOR_LAPLACE, rows: rows.map((r) => ({ d: weekEnd(r.week), v: 0 })) },
  ];
  if (pascalSeries) {
    chartSeries.push({
      key: 'pascal', name: 'Pascal', color: COLOR_PASCAL,
      rows: pascalSeries.rows.map((r) => ({ d: weekEnd(r.week), v: r.lead })),
    });
  }
  chartSeries.push({
    key: 'poincare', name: mainSeries.name || 'Poincaré', color: COLOR_POINCARE,
    rows: rows.map((r) => ({ d: weekEnd(r.week), v: r.lead })),
  });

  const lastRow = rows.at(-1);
  const zoneLabelDay = weekEnd(rows[Math.max(0, rows.length - 2)].week);
  drawDeskChart(canvas, {
    tip,
    from: fromIso,
    to: toIso,
    min: nice.min,
    max: nice.max,
    ticks: nice.ticks,
    fmt: (v) => intFmt.format(Math.round(v)),
    fmtTag: (v) => (v === 0 ? '0' : signedPts(v)),
    fmtLegend: (v) => (v === 0 ? '0' : signedPts(v)),
    fmtLuck: (half) => '±' + intFmt.format(Math.round(half)),
    zone: rows.map((r) => ({ d: weekEnd(r.week), hi: Math.abs(r.luck || 0), lo: -Math.abs(r.luck || 0) })),
    zoneText: Math.abs(lastRow.luck || 0) > 0
      ? { d: zoneLabelDay, v: -Math.abs(lastRow.luck) * 0.52, align: 'right', text: 'could be luck' }
      : null,
    series: chartSeries,
    inspectSeries: chartSeries.at(-1),
    legend: [...chartSeries].reverse().map((s) => ({ name: s.name, color: s.color, series: s })),
    describe: (active, idx, stampText) => {
      const r = rows[idx];
      return `${stampText} · ${mainSeries.name} ${signedPts(r.lead)} pts · luck ±${intFmt.format(Math.round(r.luck || 0))}`;
    },
  });
}

function renderKiller(data) {
  killerData = data;
  const mainSeries = Array.isArray(data?.series) ? data.series.find((s) => s.rows?.length) : null;
  const ctrlRows = Array.isArray(data?.control?.rows) ? data.control.rows : [];
  const badge = $('lead-badge');
  if (badge) badge.hidden = data?.kind !== 'practice';

  if (mainSeries) {
    const first = mainSeries.rows[0];
    const last = mainSeries.rows.at(-1);
    const lastCtrl = ctrlRows.at(-1);

    const headline = String(data.headline || '').trim();
    const m = headline.match(/^([^ ]+\s+less\s+error)\s+(.+)$/i);
    const valEl = $('value');
    valEl.textContent = '';
    if (m) {
      valEl.append(
        document.createTextNode(m[1]),
        Object.assign(document.createElement('small'), { textContent: `${signedPts(last.lead)} pts` })
      );
      const move = $('movement');
      move.textContent = '';
      move.append(Object.assign(document.createElement('span'), { textContent: m[2] }));
    } else {
      valEl.textContent = `${signedPts(last.lead)} pts`;
      write('movement', headline);
    }

    write('killer-from', fmtIsoDay(first.week));
    write('killer-to', fmtIsoDay(last.week));
    $('killer-chart').setAttribute('aria-label', `${mainSeries.name} lead over frozen Laplace from ${fmtIsoDay(first.week)} to ${fmtIsoDay(last.week)}, ${headline}`);
  } else {
    write('value', '—');
    write('movement', 'Not started yet');
    write('killer-from', '');
    write('killer-to', '');
  }

  drawKillerChart();
}

// --- Chart 2: Live Spark Run Progress (State 1: clock progress; State 2: error on new questions) ---
let statusData = null;
let feedOffline = false;
let clockSeries = [];

function extractErrorCurve(data) {
  // Prefer exact live_loss.py schema (cumulative Brier errors normalized to Laplace = 100%).
  const llSeries = Array.isArray(data?.live_loss?.series) ? data.live_loss.series : null;
  if (llSeries && llSeries.length) {
    const out = [];
    for (const r of llSeries) {
      if (typeof r?.laplace !== 'number' || r.laplace <= 0) continue;
      out.push({
        day: r.day,
        questions: r.n_questions,
        laplace: 100,
        pascal: typeof r.pascal === 'number' ? (100 * r.pascal) / r.laplace : null,
        poincare: typeof r.poincare === 'number' ? (100 * r.poincare) / r.laplace : null,
        luck: typeof r.luck_zone === 'number' ? (100 * r.luck_zone) / r.laplace : null,
      });
    }
    if (out.length) return { rows: out, statusText: data.live_loss.status || 'live, not final' };
  }
  if (Array.isArray(data?.error_curve) && data.error_curve.length) {
    return { rows: data.error_curve, statusText: 'live, not final' };
  }
  return null;
}

function drawRunChart() {
  const canvas = $('run-chart');
  const tip = $('run-tip');

  // State 2: error on new questions (Laplace = 100%, Poincare orange, Pascal magenta, luck zone)
  const errPack = extractErrorCurve(statusData);
  const errCurve = errPack?.rows || null;
  if (errCurve) {
    const fromIso = statusData.curve_from || '2026-04-01';
    const toIso = statusData.curve_to || '2026-11-30';
    let lo = 90;
    let hi = 110;
    for (const r of errCurve) {
      if (typeof r.poincare === 'number') { lo = Math.min(lo, r.poincare); hi = Math.max(hi, r.poincare); }
      if (typeof r.pascal === 'number') { lo = Math.min(lo, r.pascal); hi = Math.max(hi, r.pascal); }
      if (typeof r.luck === 'number') { lo = Math.min(lo, 100 - r.luck); hi = Math.max(hi, 100 + r.luck); }
    }
    const nice = niceTicks(Math.floor(lo / 5) * 5, Math.ceil(hi / 5) * 5, 5);
    const laplaceRows = errCurve.map((r) => ({ d: r.day, v: r.laplace ?? 100 }));
    const pascalRows = errCurve.filter((r) => typeof r.pascal === 'number').map((r) => ({ d: r.day, v: r.pascal }));
    const poincareRows = errCurve.filter((r) => typeof r.poincare === 'number').map((r) => ({ d: r.day, v: r.poincare }));
    const zoneRows = errCurve.filter((r) => typeof r.luck === 'number').map((r) => ({ d: r.day, hi: 100 + r.luck, lo: 100 - r.luck }));

    const series = [{ key: 'laplace', name: 'Laplace', color: COLOR_LAPLACE, rows: laplaceRows }];
    if (pascalRows.length) series.push({ key: 'pascal', name: 'Pascal', color: COLOR_PASCAL, rows: pascalRows });
    if (poincareRows.length) series.push({ key: 'poincare', name: 'Poincaré', color: COLOR_POINCARE, rows: poincareRows });

    const pctFmt = (v) => (Number.isInteger(v) ? v : v.toFixed(1)) + '%';
    const zLbl = zoneRows.length ? zoneRows[Math.min(zoneRows.length - 1, Math.floor(zoneRows.length * 0.25))] : null;
    drawDeskChart(canvas, {
      tip,
      from: fromIso,
      to: toIso,
      min: nice.min,
      max: nice.max,
      ticks: nice.ticks,
      fmt: pctFmt,
      fmtTag: (v) => (Number.isInteger(v) ? v : v.toFixed(1)) + '%',
      fmtLegend: (v) => v.toFixed(1) + '%',
      fmtLuck: (half) => '±' + half.toFixed(1) + '%',
      legendRight: true,
      zone: zoneRows,
      zoneText: zLbl ? { d: zLbl.d, v: 100 + Math.min(4.5, ((zLbl.hi - zLbl.lo) / 2) * 0.55), text: 'could be luck' } : null,
      series,
      inspectSeries: poincareRows.length ? series.at(-1) : (pascalRows.length ? series.at(-1) : series[0]),
      legend: [...series].reverse().map((s) => ({ name: s.name, color: s.color, series: s })),
    });
    return;
  }

  // State 1: clock-time progress (share of questions answered vs straight dashed plan)
  const pts = clockSeries;
  if (!pts.length) {
    const msg = feedOffline
      ? 'Live feed unavailable'
      : ((typeof statusData?.starts_text === 'string' && statusData.starts_text)
        ? statusData.starts_text
        : 'Starts soon');
    drawDeskChart(canvas, { series: [], tip, emptyText: msg });
    return;
  }

  const totalQ = Math.max(1, Number(statusData?.total_questions) || DEFAULT_TOTAL_QUESTIONS);
  const startRaw = Date.parse(statusData?.started_utc);
  const t0 = Number.isFinite(startRaw) ? startRaw : pts[0].ms;
  const planRaw = Date.parse(statusData?.planned_end_utc);
  const expRaw = Date.parse(statusData?.expected_end_utc);
  const pe = Number.isFinite(planRaw) && planRaw > t0
    ? planRaw
    : (Number.isFinite(expRaw) && expRaw > t0 ? expRaw : t0 + 24 * 3600 * 1000);
  const t1 = Math.max(pe, Number.isFinite(expRaw) ? expRaw : 0, pts.at(-1).ms, t0 + 60_000);

  const workSeries = {
    key: 'work',
    name: 'Work done',
    color: COLOR_LAPLACE,
    rows: pts.map((p) => ({ t: p.ms, v: (100 * p.answered) / totalQ, answered: p.answered })),
  };
  const planSeries = {
    key: 'plan',
    name: 'Plan',
    color: '#9aa4b2',
    dash: [4, 4],
    width: 1,
    tag: false,
    track: false,
    rows: [{ t: t0, v: 0 }, { t: pe, v: 100 }],
  };

  drawDeskChart(canvas, {
    tip,
    from: t0,
    to: t1,
    timeZone: tz,
    min: 0,
    max: 100,
    ticks: [100, 75, 50, 25, 0],
    fmt: (v) => Math.round(v) + '%',
    fmtTag: (v) => Math.round(v) + '%',
    fmtLegend: (v, row) => `${Math.round(v)}% (${intFmt.format(row.answered)})`,
    areaSeries: workSeries,
    areaFill: '#031D38',
    areaToZero: true,
    endDot: true,
    series: [planSeries, workSeries],
    inspectSeries: workSeries,
    legend: [
      { name: 'Work done', color: COLOR_LAPLACE, series: workSeries },
      { name: 'Plan', color: '#9aa4b2', dash: true, series: planSeries },
    ],
    describe: (active, idx, stampText) =>
      `${stampText} · ${Math.round(active.v)}% · ${intFmt.format(active.answered)} / ${intFmt.format(totalQ)}`,
  });
}

function renderFeedState() {
  if (!statusData) {
    const stEl = $('status');
    stEl.className = '';
    stEl.textContent = feedOffline ? 'Live feed unavailable' : 'Starts soon';
    const badge = $('run-badge');
    badge.textContent = feedOffline ? 'OFFLINE' : 'STARTS SOON';
    badge.className = 'panel-badge muted-badge';
    write('run-heading', 'Spark run progress');
    write('day-quote', '—');
    write('sealed-quote', '—');
    write('r-day', '—');
    write('r-done', '—');
    write('r-eta', '—');
    write('r-updated', '—');
    write('run-from', '');
    write('run-to', '');
    drawRunChart();
    return;
  }
  renderStatus(statusData);
}

// Chart 2 explanation modes (v11 verbatim texts; only one mode is ever mounted in the DOM).
const EXPLAIN_RUN_PROGRESS = [
  {
    title: 'What is running',
    parts: [
      'The computer moves through 244 days of 2026 in order. For each day, the models read only news published before it, forecast that day’s questions and seal the answers. Outcomes become available for learning only after they were known in reality. Testing in this order is called ',
      { dfn: 'walk-forward validation' },
      '.',
    ],
  },
  {
    title: 'How to read it',
    parts: [
      'The white line is the share of all questions forecast so far, and the dashed line is the planned pace. The slope is the ',
      { dfn: 'throughput' },
      ', the amount of work completed per hour. A flat line means the run has stopped.',
    ],
  },
  {
    title: 'Why no results yet',
    parts: [
      'Forecasts stay sealed until Poincaré’s learning method is final, so that nobody can adjust it after seeing how it performs. Researchers call this a ',
      { dfn: 'blind analysis' },
      ', similar to a blinded medical trial.',
    ],
  },
];

const EXPLAIN_RUN_ERROR = [
  {
    title: 'What is measured',
    parts: [
      'Every question is forecast first and used for learning only once its outcome is known. The error is therefore always measured on questions the model has not learned from, comparable to the ',
      { dfn: 'validation loss' },
      ' researchers watch during training. It shows whether a model is really learning or only memorizing.',
    ],
  },
  {
    title: 'How to read it',
    parts: [
      'Laplace never learns, so his error is set to 100% as the ',
      { dfn: 'baseline' },
      '. A line at 95% means 5% less error than without learning.',
    ],
  },
  {
    title: 'Why the blue zone narrows',
    parts: [
      'With few questions, chance has a large effect on the average. As more are answered, averages become stable, which is known as the ',
      { dfn: 'law of large numbers' },
      '. A line that falls below the zone and stays there is evidence of real learning.',
    ],
  },
];

let mountedRunExplainMode = 'progress';

function syncRunExplain(hasErrorCurve) {
  const mode = hasErrorCurve ? 'error' : 'progress';
  if (mode === mountedRunExplainMode) return;
  const list = $('explain-run-list');
  if (!list) return;
  const items = hasErrorCurve ? EXPLAIN_RUN_ERROR : EXPLAIN_RUN_PROGRESS;
  list.replaceChildren(...items.map((item) => {
    const li = document.createElement('li');
    const h3 = document.createElement('h3');
    h3.textContent = item.title;
    const p = document.createElement('p');
    for (const part of item.parts) {
      if (typeof part === 'string') {
        p.append(document.createTextNode(part));
      } else if (part.dfn) {
        const dfn = document.createElement('dfn');
        dfn.textContent = part.dfn;
        p.append(dfn);
      }
    }
    li.append(h3, p);
    return li;
  }));
  mountedRunExplainMode = mode;
}

function renderStatus(data) {
  statusData = data;
  clockSeries = parseClockSeries(data);
  const errPack = extractErrorCurve(data);
  const hasErrorCurve = !!errPack;

  write('run-heading', hasErrorCurve ? 'Error on new questions, lower is better' : 'Spark run progress');
  write('run-note', hasErrorCurve ? 'Live, not final.' : 'Work done against plan.');
  syncRunExplain(hasErrorCurve);

  const health = feedOffline
    ? { badge: 'OFFLINE', tone: 'muted', label: 'Live feed unavailable' }
    : classifyRunHealth(data, clockSeries);
  const preRun = health.badge === 'STARTS SOON';
  const updMs = !preRun && data?.updated_utc ? Date.parse(data.updated_utc) : NaN;
  const ageText = Number.isNaN(updMs) ? '' : ageFromMs(updMs);

  const stEl = $('status');
  stEl.className = health.tone === 'live' ? 'live' : (health.tone === 'warn' ? 'warn' : (health.tone === 'stop' ? 'stop' : ''));
  stEl.textContent = health.label + (ageText ? ' · ' + ageText : '');

  const badge = $('run-badge');
  if (hasErrorCurve && health.badge === 'RUNNING') {
    badge.textContent = (errPack.statusText || 'live, not final').toUpperCase();
    badge.className = 'panel-badge muted-badge';
  } else {
    badge.textContent = health.badge;
    badge.className = 'panel-badge ' + (
      health.tone === 'live' ? 'live-badge' :
      health.tone === 'warn' ? 'warn-badge' :
      health.tone === 'stop' ? 'stop-badge' : 'muted-badge'
    );
  }

  const dayIdx = !preRun && typeof data?.day_index === 'number'
    ? data.day_index
    : (!preRun && typeof data?.completed_days === 'number' ? data.completed_days : null);
  const totalDays = typeof data?.total_days === 'number' ? data.total_days : null;
  const dayStr = !preRun && dayIdx !== null && totalDays !== null ? `${intFmt.format(dayIdx)} / ${intFmt.format(totalDays)}` : '—';
  write('day-quote', dayStr);
  write('r-day', dayStr);

  const per = data?.forecasts_sealed_per_genius;
  let answered = null;
  if (!preRun) {
    if (clockSeries.length) {
      answered = clockSeries.at(-1).answered;
    } else if (per && typeof per.laplace === 'number') {
      answered = per.laplace > 0 ? per.laplace : (typeof per.poincare === 'number' && per.poincare > 0 ? Math.round(per.poincare / 3) : 0);
    }
  }
  const sealed = answered !== null ? intFmt.format(answered) : '—';
  write('sealed-quote', sealed);

  const totalQ = typeof data?.total_questions === 'number' && data.total_questions > 0 ? data.total_questions : DEFAULT_TOTAL_QUESTIONS;
  const doneStr = preRun
    ? '—'
    : (typeof data?.done_text === 'string' && data.done_text
      ? data.done_text
      : (answered !== null && (clockSeries.length || answered > 0)
        ? `${Math.min(100, Math.round((100 * answered) / totalQ))}%`
        : '—'));
  write('r-done', doneStr);

  let etaStr = '—';
  if (!preRun && typeof data?.expected_end_utc === 'string') {
    etaStr = fmtPtStamp(Date.parse(data.expected_end_utc));
  } else if (!preRun && typeof data?.eta_sec === 'number' && data.eta_sec > 0 && !Number.isNaN(updMs)) {
    etaStr = fmtPtStamp(updMs + data.eta_sec * 1000);
  }
  write('r-eta', etaStr);
  write('r-updated', Number.isNaN(updMs) ? '—' : ageFromMs(updMs));

  if (hasErrorCurve) {
    write('run-from', fmtIsoDay(data.curve_from || '2026-04-01'));
    write('run-to', fmtIsoDay(data.curve_to || '2026-11-30'));
  } else if (clockSeries.length) {
    const startRaw = Date.parse(data?.started_utc);
    const t0 = Number.isFinite(startRaw) ? startRaw : clockSeries[0].ms;
    const planRaw = Date.parse(data?.planned_end_utc);
    const expRaw = Date.parse(data?.expected_end_utc);
    const pe = Number.isFinite(planRaw) && planRaw > t0
      ? planRaw
      : (Number.isFinite(expRaw) && expRaw > t0 ? expRaw : t0 + 24 * 3600 * 1000);
    const t1 = Math.max(pe, Number.isFinite(expRaw) ? expRaw : 0, clockSeries.at(-1).ms);
    write('run-from', fmtPtStamp(t0));
    write('run-to', fmtPtStamp(t1));
  } else {
    write('run-from', '');
    write('run-to', '');
  }
  drawRunChart();
}

for (const key of document.querySelectorAll('.explain-key')) {
  const panel = $(key.getAttribute('aria-controls'));
  if (!panel) continue;
  key.onclick = () => {
    const open = panel.hidden;
    panel.hidden = !open;
    key.setAttribute('aria-expanded', String(open));
  };
}

window.addEventListener('resize', () => { drawKillerChart(); drawRunChart(); });
window.addEventListener('orientationchange', () => setTimeout(() => { drawKillerChart(); drawRunChart(); }, 120));
document.fonts.ready.then(() => { drawKillerChart(); drawRunChart(); });

let fetching = false;
let socket = null;
let reconnectTimer = null;
let liveStreamSupported = false;

async function pollFeed() {
  if (document.hidden || fetching) return;
  fetching = true;
  try {
    const r = await fetch('/api/geniuses', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      liveStreamSupported = r.headers.get('X-Live-Stream') === '1';
      feedOffline = false;
      renderStatus(await r.json());
    } else {
      feedOffline = true;
      renderFeedState();
    }
  } catch {
    feedOffline = true;
    renderFeedState();
  } finally {
    fetching = false;
  }
}

function connectLive() {
  if (!liveStreamSupported || document.hidden || socket || !('WebSocket' in window)) return;
  try {
    const wsUrl = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/geniuses/live';
    const ws = new WebSocket(wsUrl);
    socket = ws;
    ws.onmessage = (e) => {
      try {
        const snap = JSON.parse(e.data);
        if (snap && typeof snap === 'object' && typeof snap.state === 'string') {
          feedOffline = false;
          renderStatus(snap);
        }
      } catch {
        // Ignore malformed frame.
      }
    };
    ws.onclose = () => {
      if (socket === ws) socket = null;
      if (!document.hidden) {
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connectLive, 15000);
      }
    };
    ws.onerror = () => { try { ws.close(); } catch {} };
  } catch {
    socket = null;
  }
}

async function init() {
  renderFeedState();
  try {
    const kr = await fetch('./killer.json', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (kr.ok) renderKiller(await kr.json());
  } catch {
    // Keep empty placeholder if static practice file cannot be fetched.
  }
  await pollFeed();
  connectLive();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { pollFeed(); connectLive(); }
});
window.addEventListener('online', () => { pollFeed(); connectLive(); });
setInterval(() => {
  if (document.hidden) return;
  if (statusData) renderStatus(statusData);
  pollFeed();
}, 15000);
init();
