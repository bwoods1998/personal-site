// AI Geniuses charts and interactions. Pure vanilla JS, zero external requests.
// Header navigation, command bar, MENU/HELP, and clock are driven by ../app.js.

const $ = (id) => document.getElementById(id);
const write = (id, v) => { const el = $(id); if (el) el.textContent = v; };
const intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const signedPts = (n) => (n > 0 ? '+' : '') + intFmt.format(Math.round(n));
const tz = 'America/Los_Angeles';
const shortDayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const compactDayFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const stampPtFmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const COLOR_LAPLACE = '#ffffff';
const COLOR_PASCAL = '#ff00ff';
const COLOR_POINCARE = '#ef9b21';

// Run health badge thresholds (tested against real rehearsal nights)
const SLOW_WINDOW_MS = 60 * 60 * 1000;      // 1 hour rolling window
const SLOW_BEHIND_FRACTION = 0.15;          // >15% behind plan over last hour => SLOW
const STALL_STOP_MS = 30 * 60 * 1000;       // 30 min with nothing sealed => STOPPED
const NO_MESSAGE_STOP_MS = 10 * 60 * 1000;  // 10 min with no message => STOPPED
const DEFAULT_TOTAL_QUESTIONS = 10701;

function parseUtcDay(iso) {
  if (!iso || typeof iso !== 'string') return NaN;
  return Date.parse(iso.length === 10 ? iso + 'T00:00:00Z' : iso);
}

function fmtIsoDay(iso, compact = false) {
  if (!iso) return '';
  const ms = parseUtcDay(iso);
  return Number.isNaN(ms) ? String(iso) : (compact ? compactDayFmt : shortDayFmt).format(new Date(ms));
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
    return { badge: 'PREPARING', tone: 'muted', label: 'Not started yet' };
  }

  const isExample = rawState === 'EXAMPLE';
  const msgMs = typeof data?.at === 'number'
    ? data.at * 1000
    : (clock.length ? clock.at(-1).ms : Date.parse(data?.updated_utc));
  if (!isExample && Number.isFinite(msgMs) && (nowMs - msgMs) >= NO_MESSAGE_STOP_MS) {
    return { badge: 'STOPPED', tone: 'stop', label: 'Stopped' };
  }

  if (clock.length >= 2) {
    const last = clock.at(-1);
    let j = clock.length - 1;
    while (j > 0 && clock[j - 1].answered === last.answered) j--;
    const lastProgressMs = clock[j].ms;
    const refMs = isExample ? last.ms : Math.max(last.ms, nowMs);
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

document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#killer-chart') && killerPinned !== null) { killerPinned = null; drawKillerChart(); }
  if (!e.target.closest('#run-chart') && runPinned !== null) { runPinned = null; drawRunChart(); }
});

// --- Chart 1: Lead over frozen Laplace ---
let killerData = null;
let killerFocus = null;
let killerPinned = null;

function drawKillerChart(pointer = null) {
  const canvas = $('killer-chart');
  const tip = $('killer-tip');
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const c = canvas.getContext('2d');
  c.scale(ratio, ratio);
  c.clearRect(0, 0, w, h);

  const series = Array.isArray(killerData?.series) ? killerData.series : [];
  const mainSeries = series.find((s) => Array.isArray(s.rows) && s.rows.length > 0);
  const pascalSeries = series.find((s) => /pascal/i.test(s.name || '') && Array.isArray(s.rows) && s.rows.length > 0);

  if (!mainSeries) {
    c.strokeStyle = '#566377';
    c.setLineDash([2, 3]);
    c.beginPath();
    c.moveTo(0, h / 2);
    c.lineTo(w, h / 2);
    c.stroke();
    c.setLineDash([]);
    c.font = '500 14px DeskText, sans-serif';
    c.fillStyle = '#bdc1c9';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Not started yet', w / 2, h / 2);
    tip.hidden = true;
    return;
  }

  const rows = mainSeries.rows;
  const n = rows.length;

  let min = 0;
  let max = 0;
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    min = Math.min(min, r.lead, -Math.abs(r.luck || 0));
    max = Math.max(max, r.lead, Math.abs(r.luck || 0));
    if (pascalSeries?.rows[i]) {
      min = Math.min(min, pascalSeries.rows[i].lead);
      max = Math.max(max, pascalSeries.rows[i].lead);
    }
  }
  const span = max - min || 1;
  const ticks = Array.from({ length: max === min ? 1 : 5 }, (_, i) => max - (span * i) / 4);
  const labels = ticks.map((v) => v.toLocaleString('en-US', { maximumFractionDigits: span < 8 ? 2 : 0 }));
  c.font = '500 13px DeskText, sans-serif';
  const right = w - Math.ceil(Math.max(...labels.map((text) => c.measureText(text).width))) - 12;

  const x = (i) => 3 + (n === 1 ? (right - 3) / 2 : (i / (n - 1)) * (right - 3));
  const y = (v) => (max === min ? h / 2 : 9 + ((max - v) / span) * (h - 18));

  const grad = c.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#324f67');
  grad.addColorStop(0.5, '#1c3041');
  grad.addColorStop(0.85, '#004b92');
  grad.addColorStop(1, '#102e59');
  const luckArea = new Path2D();
  rows.forEach((r, i) => {
    const px = x(i), py = y(Math.abs(r.luck || 0));
    if (!i) luckArea.moveTo(px, py); else luckArea.lineTo(px, py);
  });
  for (let i = n - 1; i >= 0; i--) {
    luckArea.lineTo(x(i), y(-Math.abs(rows[i].luck || 0)));
  }
  luckArea.closePath();
  c.fillStyle = grad;
  c.fill(luckArea);

  const lastLuck = Math.abs(rows[n - 1].luck || 0);
  if (lastLuck > 0) {
    c.font = '500 12px DeskText, sans-serif';
    c.fillStyle = '#c8d6e5';
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    c.fillText('could be luck', right - 8, y(-lastLuck * 0.52));
  }

  c.strokeStyle = '#566377';
  c.setLineDash([2, 3]);
  c.lineWidth = 1;
  c.font = '500 13px DeskText, sans-serif';
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  c.fillStyle = '#e0e4ea';
  ticks.forEach((v, i) => {
    const level = y(v);
    c.beginPath();
    c.moveTo(0, level);
    c.lineTo(right, level);
    c.stroke();
    c.fillText(labels[i], w - 2, level);
  });
  c.setLineDash([]);

  const yZero = y(0);
  c.strokeStyle = COLOR_LAPLACE;
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(3, yZero);
  c.lineTo(right, yZero);
  c.stroke();
  c.font = '500 12px DeskText, sans-serif';
  c.fillStyle = COLOR_LAPLACE;
  c.textAlign = 'left';
  c.textBaseline = 'bottom';
  c.fillText('Laplace 0', 4, yZero - 3);

  if (pascalSeries) {
    c.strokeStyle = COLOR_PASCAL;
    c.lineWidth = 1.5;
    c.lineJoin = 'round';
    c.beginPath();
    pascalSeries.rows.forEach((r, i) => {
      if (!i) c.moveTo(x(i), y(r.lead));
      else c.lineTo(x(i), y(r.lead));
    });
    c.stroke();
  }

  c.strokeStyle = COLOR_POINCARE;
  c.lineWidth = 1.5;
  c.lineJoin = 'round';
  c.beginPath();
  rows.forEach((r, i) => {
    if (!i) c.moveTo(x(i), y(r.lead));
    else c.lineTo(x(i), y(r.lead));
  });
  c.stroke();

  if (killerData?.kind === 'practice') {
    const tag = 'PRACTICE 2025';
    c.font = '600 12px Plex, monospace';
    const tw = c.measureText(tag).width;
    c.fillStyle = 'rgba(0, 0, 0, 0.8)';
    c.fillRect(6, 6, tw + 12, 20);
    c.strokeStyle = COLOR_POINCARE;
    c.lineWidth = 1;
    c.strokeRect(6.5, 6.5, tw + 11, 19);
    c.fillStyle = COLOR_POINCARE;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(tag, 12, 16);
  }

  let idx = n - 1;
  if (killerFocus !== null) pointer = x(Math.min(killerFocus, n - 1));
  else if (pointer == null && killerPinned !== null) pointer = x(Math.min(killerPinned, n - 1));
  tip.hidden = pointer == null;
  if (pointer != null) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const dist = Math.abs(x(i) - pointer);
      if (dist < bestDist) { bestDist = dist; best = i; }
    }
    idx = best;
    const r = rows[idx];
    const px = x(idx), py = y(r.lead);
    c.strokeStyle = '#ef9b21';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(px, 0); c.lineTo(px, h);
    c.moveTo(0, py); c.lineTo(right, py);
    c.stroke();
    const compact = w < 440;
    const desc = compact
      ? `${fmtIsoDay(r.week, true)} · ${signedPts(r.lead)} pts · luck ±${intFmt.format(Math.round(r.luck))}`
      : `${fmtIsoDay(r.week)} · ${intFmt.format(r.questions)} Qs · ${mainSeries.name} ${signedPts(r.lead)} pts · luck ±${intFmt.format(Math.round(r.luck))}`;
    tip.textContent = desc;
    const maxLeft = Math.max(0, right - tip.offsetWidth);
    tip.style.left = Math.max(0, Math.min(maxLeft, px - 90)) + 'px';
  }
  const active = rows[idx];
  const activeDesc = `${fmtIsoDay(active.week)} · ${mainSeries.name} ${signedPts(active.lead)} pts · luck ±${intFmt.format(Math.round(active.luck))}`;
  canvas.setAttribute('aria-valuemax', String(n - 1));
  canvas.setAttribute('aria-valuenow', String(idx));
  canvas.setAttribute('aria-valuetext', activeDesc);
  c.fillStyle = '#ef9b21';
  c.fillRect(x(idx) - 3, y(active.lead) - 3, 6, 6);
}

function renderKiller(data) {
  killerData = data;
  const mainSeries = Array.isArray(data?.series) ? data.series.find((s) => s.rows?.length) : null;
  const ctrlRows = Array.isArray(data?.control?.rows) ? data.control.rows : [];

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
      move.append(Object.assign(document.createElement('span'), { className: last.lead > 0 ? 'up' : '', textContent: m[2] }));
    } else {
      valEl.textContent = `${signedPts(last.lead)} pts`;
      write('movement', headline);
    }

    write('killer-from', fmtIsoDay(first.week));
    write('killer-to', fmtIsoDay(last.week));
    $('killer-chart').setAttribute('aria-label', `${mainSeries.name} lead over frozen Laplace from ${fmtIsoDay(first.week)} to ${fmtIsoDay(last.week)}, ${headline}`);

    const notes = Array.isArray(data?.notes) ? [...data.notes] : [];
    const summary = $('killer-notes-summary');
    const list = $('killer-notes-list');
    list.replaceChildren();
    summary.textContent = '';
    summary.append(
      document.createTextNode('Method picked on the same 2025 questions, so this flatters it. '),
      Object.assign(document.createElement('b'), { textContent: '▸ Details' })
    );
    const items = [
      ...notes.map((line) => (/shuffled/i.test(line) && lastCtrl ? `${line.replace(/\.$/, '')} (${signedPts(lastCtrl.lead)} pts).` : line)),
      `Luck zone (±2 spreads) ends at ±${intFmt.format(Math.round(last.luck))} pts.`,
      'The practice curve uses quick yes-or-no answers without news, not the full reasoning.',
      'All three start from the same Mistral model, read only news from before each question, and seal every answer before reality grades it. On the real replay, all three are also compared plainly with prediction markets.',
      'Poincaré’s learning method is still being tested.'
    ];
    for (const line of items) {
      const li = document.createElement('li');
      li.textContent = line;
      list.append(li);
    }
    $('killer-notes').hidden = false;
  } else {
    write('value', '—');
    write('movement', 'Not started yet');
    write('killer-from', '');
    write('killer-to', '');
    $('killer-notes').hidden = true;
  }

  drawKillerChart();
}

const kc = $('killer-chart');
kc.onkeydown = (e) => {
  const n = killerData?.series?.[0]?.rows?.length || 0;
  if (!n) return;
  const i = killerFocus ?? n - 1;
  const target = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowDown: i - 1, ArrowUp: i + 1, Home: 0, End: n - 1 }[e.key];
  if (target === undefined) return;
  e.preventDefault();
  killerPinned = null;
  killerFocus = Math.max(0, Math.min(target, n - 1));
  drawKillerChart();
};
kc.onblur = () => { killerFocus = null; drawKillerChart(); };
kc.onpointerdown = (e) => {
  killerFocus = null;
  drawKillerChart(e.offsetX);
  if (e.pointerType !== 'mouse') killerPinned = Number(kc.getAttribute('aria-valuenow'));
};
kc.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) { killerFocus = null; drawKillerChart(e.offsetX); } };
kc.onpointerleave = (e) => { if (e.pointerType === 'mouse') drawKillerChart(); };

// --- Chart 2: Live Spark Run Progress (allowlisted /api/geniuses feed; zero scores) ---
let statusData = null;
let feedOffline = false;
let clockSeries = [];
let runFocus = null;
let runPinned = null;

function drawRunChart(pointer = null) {
  const canvas = $('run-chart');
  const tip = $('run-tip');
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const c = canvas.getContext('2d');
  c.scale(ratio, ratio);
  c.clearRect(0, 0, w, h);

  const pts = clockSeries;
  if (!pts.length) {
    c.strokeStyle = '#566377';
    c.setLineDash([2, 3]);
    for (let i = 1; i <= 3; i++) {
      const ly = (h * i) / 4;
      c.beginPath(); c.moveTo(0, ly); c.lineTo(w, ly); c.stroke();
    }
    c.setLineDash([]);
    c.font = '500 15px DeskText, sans-serif';
    c.fillStyle = '#bdc1c9';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const msg = feedOffline
      ? 'Live feed unavailable'
      : ((typeof statusData?.starts_text === 'string' && statusData.starts_text)
        ? statusData.starts_text
        : 'Not started yet');
    c.fillText(msg, w / 2, h / 2);
    tip.hidden = true;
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

  c.font = '500 13px DeskText, sans-serif';
  const right = w - Math.ceil(c.measureText('100%').width) - 12;
  const xMs = (ms) => 3 + Math.max(0, Math.min(1, (ms - t0) / (t1 - t0))) * (right - 3);
  const yQ = (q) => 9 + (1 - Math.max(0, Math.min(1, q / totalQ))) * (h - 18);

  const line = new Path2D();
  pts.forEach((r, i) => {
    const px = xMs(r.ms), py = yQ(r.answered);
    if (!i) line.moveTo(px, py); else line.lineTo(px, py);
  });

  if (pts.length >= 2) {
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#324f67');
    grad.addColorStop(0.5, '#1c3041');
    grad.addColorStop(0.85, '#004b92');
    grad.addColorStop(1, '#102e59');
    const area = new Path2D(line);
    area.lineTo(xMs(pts.at(-1).ms), yQ(0));
    area.lineTo(xMs(pts[0].ms), yQ(0));
    area.closePath();
    c.fillStyle = grad;
    c.fill(area);
  }

  c.strokeStyle = '#566377';
  c.setLineDash([2, 3]);
  c.lineWidth = 1;
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  c.fillStyle = '#e0e4ea';
  [1, 0.75, 0.5, 0.25, 0].forEach((v) => {
    const level = yQ(v * totalQ);
    c.beginPath(); c.moveTo(0, level); c.lineTo(right, level); c.stroke();
    c.fillText(Math.round(v * 100) + '%', w - 2, level);
  });
  c.setLineDash([]);

  c.strokeStyle = '#9aa4b2';
  c.lineWidth = 1;
  c.setLineDash([4, 4]);
  c.beginPath();
  c.moveTo(xMs(t0), yQ(0));
  c.lineTo(xMs(pe), yQ(totalQ));
  c.stroke();
  c.setLineDash([]);

  if (pts.length >= 2) {
    c.strokeStyle = COLOR_LAPLACE;
    c.lineWidth = 1.5;
    c.lineJoin = 'round';
    c.stroke(line);
  }

  const n = pts.length;
  let idx = n - 1;
  if (runFocus !== null) pointer = xMs(pts[Math.min(runFocus, n - 1)].ms);
  else if (pointer == null && runPinned !== null) pointer = xMs(pts[Math.min(runPinned, n - 1)].ms);
  tip.hidden = pointer == null;
  if (pointer != null) {
    let best = 0, bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(xMs(pts[i].ms) - pointer);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    idx = best;
    const r = pts[idx];
    const px = xMs(r.ms), py = yQ(r.answered);
    c.strokeStyle = '#ef9b21';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(px, 0); c.lineTo(px, h);
    c.moveTo(0, py); c.lineTo(right, py);
    c.stroke();
    const pct = Math.round((100 * r.answered) / totalQ);
    tip.textContent = `${fmtPtStamp(r.ms)} · ${pct}% · ${intFmt.format(r.answered)} / ${intFmt.format(totalQ)}`;
    const maxLeft = Math.max(0, right - tip.offsetWidth);
    tip.style.left = Math.max(0, Math.min(maxLeft, px - 90)) + 'px';
  }
  const active = pts[idx];
  const activePct = Math.round((100 * active.answered) / totalQ);
  canvas.setAttribute('aria-valuemax', String(n - 1));
  canvas.setAttribute('aria-valuenow', String(idx));
  canvas.setAttribute('aria-valuetext', `${fmtPtStamp(active.ms)} · ${activePct}% (${intFmt.format(active.answered)} of ${intFmt.format(totalQ)})`);
  c.fillStyle = '#ef9b21';
  c.fillRect(xMs(active.ms) - 3, yQ(active.answered) - 3, 6, 6);
}

function renderFeedState() {
  if (!statusData) {
    const stEl = $('status');
    stEl.className = '';
    stEl.textContent = feedOffline ? 'Live feed unavailable' : 'Connecting…';
    const badge = $('run-badge');
    badge.textContent = feedOffline ? 'OFFLINE' : 'CONNECTING';
    badge.className = 'panel-badge muted-badge';
    write('day-quote', '—');
    write('sealed-quote', '—');
    write('r-day', '—');
    write('r-done', '—');
    write('r-eta', '—');
    write('r-updated', '—');
    write('r-sealed-inline', 'Sealed: —');
    write('run-from', '');
    write('run-to', '');
    drawRunChart();
    return;
  }
  renderStatus(statusData);
}

function renderStatus(data) {
  statusData = data;
  clockSeries = parseClockSeries(data);

  const health = feedOffline
    ? { badge: 'OFFLINE', tone: 'muted', label: 'Live feed unavailable' }
    : classifyRunHealth(data, clockSeries);
  const updMs = data?.updated_utc ? Date.parse(data.updated_utc) : NaN;
  const ageText = Number.isNaN(updMs) ? '' : ageFromMs(updMs);

  const stEl = $('status');
  stEl.className = health.tone === 'live' ? 'live' : (health.tone === 'warn' ? 'warn' : (health.tone === 'stop' ? 'stop' : ''));
  stEl.textContent = health.label + (ageText ? ' · ' + ageText : '');

  const badge = $('run-badge');
  badge.textContent = health.badge;
  badge.className = 'panel-badge ' + (
    health.tone === 'live' ? 'live-badge' :
    health.tone === 'warn' ? 'warn-badge' :
    health.tone === 'stop' ? 'stop-badge' : 'muted-badge'
  );

  const dayIdx = typeof data?.day_index === 'number' ? data.day_index : (typeof data?.completed_days === 'number' ? data.completed_days : null);
  const totalDays = typeof data?.total_days === 'number' ? data.total_days : null;
  const dayStr = dayIdx !== null && totalDays !== null ? `${intFmt.format(dayIdx)} / ${intFmt.format(totalDays)}` : '—';
  write('day-quote', dayStr);
  write('r-day', dayStr);

  const per = data?.forecasts_sealed_per_genius;
  let answered = null;
  if (clockSeries.length) {
    answered = clockSeries.at(-1).answered;
  } else if (per && typeof per.laplace === 'number') {
    answered = per.laplace > 0 ? per.laplace : (typeof per.poincare === 'number' && per.poincare > 0 ? Math.round(per.poincare / 3) : 0);
  }
  const sealed = answered !== null ? intFmt.format(answered) : '—';
  write('sealed-quote', sealed);
  write('r-sealed-inline', `Sealed: ${sealed}`);

  const totalQ = typeof data?.total_questions === 'number' && data.total_questions > 0 ? data.total_questions : DEFAULT_TOTAL_QUESTIONS;
  const doneStr = (answered !== null && (clockSeries.length || answered > 0))
    ? `${Math.min(100, Math.round((100 * answered) / totalQ))}%`
    : '—';
  write('r-done', doneStr);

  let etaStr = '—';
  if (typeof data?.expected_end_utc === 'string') {
    etaStr = fmtPtStamp(Date.parse(data.expected_end_utc));
  } else if (typeof data?.eta_sec === 'number' && data.eta_sec > 0 && !Number.isNaN(updMs)) {
    etaStr = fmtPtStamp(updMs + data.eta_sec * 1000);
  }
  write('r-eta', etaStr);
  write('r-updated', Number.isNaN(updMs) ? '—' : ageFromMs(updMs));

  if (clockSeries.length) {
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

const rc = $('run-chart');
rc.onkeydown = (e) => {
  const n = clockSeries.length;
  if (!n) return;
  const i = runFocus ?? n - 1;
  const target = { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowDown: i - 1, ArrowUp: i + 1, Home: 0, End: n - 1 }[e.key];
  if (target === undefined) return;
  e.preventDefault();
  runPinned = null;
  runFocus = Math.max(0, Math.min(target, n - 1));
  drawRunChart();
};
rc.onblur = () => { runFocus = null; drawRunChart(); };
rc.onpointerdown = (e) => {
  runFocus = null;
  drawRunChart(e.offsetX);
  if (e.pointerType !== 'mouse') runPinned = Number(rc.getAttribute('aria-valuenow'));
};
rc.onpointermove = (e) => { if (e.pointerType === 'mouse' || e.buttons) { runFocus = null; drawRunChart(e.offsetX); } };
rc.onpointerleave = (e) => { if (e.pointerType === 'mouse') drawRunChart(); };

window.addEventListener('resize', () => { drawKillerChart(); drawRunChart(); });
document.fonts.ready.then(() => { drawKillerChart(); drawRunChart(); });

let fetching = false;
let socket = null;
let reconnectTimer = null;

async function pollFeed() {
  if (document.hidden || fetching) return;
  fetching = true;
  try {
    const r = await fetch('/api/geniuses', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (r.ok) {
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
  if (document.hidden || socket || !('WebSocket' in window)) return;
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
