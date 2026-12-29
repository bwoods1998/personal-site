// Shared Bloomberg-style chart module for /kalshi/ and /geniuses/.
// Features: navy area/luck zone, dotted grid both ways, solid white axes with outward ticks,
// adaptive time axis (hours / days / months over years), non-overlapping right-axis value tags,
// live-value legend box, and Bloomberg Track (touch/mouse/keyboard crosshair, square dots on
// every line, bottom-axis amber date/time tag, values updated in legend; nothing floats on curve).

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export function niceTicks(minVal, maxVal, targetCount = 5) {
  let lo = Number.isFinite(minVal) ? minVal : 0;
  let hi = Number.isFinite(maxVal) ? maxVal : 1;
  if (lo > hi) [lo, hi] = [hi, lo];
  if (hi === lo) {
    const pad = Math.abs(lo) > 0 ? Math.abs(lo) * 0.1 : 1;
    lo -= pad;
    hi += pad;
  }
  const rawStep = (hi - lo) / Math.max(1, targetCount - 1);
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow;
  const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  const step = niceNorm * pow;
  const niceMin = Math.floor(lo / step) * step;
  const niceMax = Math.ceil(hi / step) * step;
  const ticks = [];
  const count = Math.min(12, Math.round((niceMax - niceMin) / step));
  for (let i = 0; i <= count; i++) {
    const v = niceMax - i * step;
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  }
  return { min: niceMin, max: niceMax, step, ticks };
}

export function contrastText(hex) {
  const m = String(hex || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return '#000000';
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return lum > 0.22 ? '#000000' : '#ffffff';
}

export function isTickCovered(tickY, placedTags, clearance = 14) {
  return placedTags.some((tag) => Math.abs(tickY - tag.y) < clearance);
}

// Separate overlapping right-axis value tags while preserving vertical order and plot bounds.
export function layoutValueTags(items, minY, maxY, minGap = 17) {
  if (!items.length) return [];
  const sorted = items
    .map((item, idx) => ({ ...item, _idx: idx, y: Math.min(maxY, Math.max(minY, item.y)) }))
    .sort((a, b) => a.y - b.y || a._idx - b._idx);

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].y - sorted[i - 1].y < minGap) {
      sorted[i].y = sorted[i - 1].y + minGap;
    }
  }
  const overflow = sorted.at(-1).y - maxY;
  if (overflow > 0) {
    sorted.at(-1).y = maxY;
    for (let i = sorted.length - 2; i >= 0; i--) {
      if (sorted[i + 1].y - sorted[i].y < minGap) {
        sorted[i].y = sorted[i + 1].y - minGap;
      }
    }
  }
  if (sorted[0].y < minY) {
    sorted[0].y = minY;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].y - sorted[i - 1].y < minGap) {
        sorted[i].y = Math.min(maxY, sorted[i - 1].y + minGap);
      }
    }
  }
  return sorted;
}

function tzParts(ms, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  });
  const out = {};
  for (const p of fmt.formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

// Adaptive X-axis gridlines, primary labels, and secondary sub-labels (year or date).
export function buildTimeTicks(t0, t1, timeZone = 'UTC') {
  const span = Math.max(60_000, t1 - t0);

  if (span <= 48 * HOUR_MS) {
    const stepHrs = span <= 6 * HOUR_MS ? 1 : span <= 14 * HOUR_MS ? 2 : span <= 26 * HOUR_MS ? 4 : 6;
    const stepMs = stepHrs * HOUR_MS;
    const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hour12: true });
    const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' });
    const startH = Math.ceil(t0 / HOUR_MS) * HOUR_MS;
    const grid = [];
    const labels = [];
    const dividers = [];
    let prevDay = dayFmt.format(new Date(t0));
    for (let t = startH; t <= t1; t += HOUR_MS) {
      const p = tzParts(t, timeZone);
      const dayStr = dayFmt.format(new Date(t));
      if (dayStr !== prevDay) { dividers.push(t); prevDay = dayStr; }
      if (p.hour % stepHrs === 0 && t > t0 + stepMs * 0.12 && t < t1 - stepMs * 0.12) {
        grid.push(t);
        labels.push({ at: t, text: hourFmt.format(new Date(t)).replace(' ', '') });
      }
    }
    const startDay = dayFmt.format(new Date(t0));
    const endDay = dayFmt.format(new Date(t1));
    const subLabels = startDay === endDay
      ? [{ from: t0, to: t1, text: startDay }]
      : [
          { from: t0, to: dividers[0] ?? (t0 + t1) / 2, text: startDay },
          { from: dividers[0] ?? (t0 + t1) / 2, to: t1, text: endDay },
        ];
    return { mode: 'hours', grid, labels, dividers, subLabels };
  }

  if (span <= 45 * DAY_MS) {
    const days = span / DAY_MS;
    const stepDays = days <= 8 ? 1 : days <= 16 ? 2 : days <= 32 ? 5 : 7;
    const labelFmt = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' });
    const subFmt = new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', year: 'numeric' });
    const firstMidnight = Math.ceil(t0 / DAY_MS) * DAY_MS;
    const grid = [];
    const labels = [];
    const stepMs = stepDays * DAY_MS;
    for (let t = firstMidnight; t <= t1; t += stepMs) {
      if (t > t0 + stepMs * 0.15 && t < t1 - stepMs * 0.15) {
        grid.push(t);
        labels.push({ at: t, text: labelFmt.format(new Date(t)) });
      }
    }
    const startSub = subFmt.format(new Date(t0));
    const endSub = subFmt.format(new Date(t1));
    const subText = startSub === endSub ? startSub : `${startSub} – ${endSub}`;
    return { mode: 'days', grid, labels, dividers: [], subLabels: [{ from: t0, to: t1, text: subText }] };
  }

  const months = [];
  const startD = new Date(t0);
  let y = startD.getUTCFullYear();
  let m = startD.getUTCMonth();
  while (true) {
    const msStart = Date.UTC(y, m, 1);
    const msEnd = Date.UTC(y, m + 1, 1);
    if (msStart > t1) break;
    months.push({ start: Math.max(msStart, t0), end: Math.min(msEnd, t1), year: y, date: new Date(msStart) });
    m += 1;
    if (m > 11) { m = 0; y += 1; }
  }

  const grid = months.slice(1).map((b) => b.start);
  const monFmt = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
  const labels = months.map((b) => ({ from: b.start, to: b.end, at: (b.start + b.end) / 2, text: monFmt.format(b.date) }));

  const years = new Map();
  for (const b of months) {
    const cur = years.get(b.year) || { from: b.start, to: b.end, text: String(b.year) };
    cur.from = Math.min(cur.from, b.start);
    cur.to = Math.max(cur.to, b.end);
    years.set(b.year, cur);
  }
  const subLabels = [...years.values()];
  const dividers = subLabels.slice(1).map((yr) => yr.from);
  return { mode: 'months', grid, labels, dividers, subLabels };
}

function toMs(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Date.parse(v.length === 10 ? v + 'T00:00:00Z' : v);
  return NaN;
}

function nearestIndex(xs, targetX) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < xs.length; i++) {
    const d = Math.abs(xs[i] - targetX);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return best;
}

function formatAxisStamp(ms, mode, timeZone) {
  if (mode === 'hours') {
    return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
  }
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(new Date(ms));
}

export function clearTrack(canvas) {
  if (canvas?.__track) {
    canvas.__track.i = null;
    canvas.__track.pinned = false;
  }
}

export function drawDeskChart(canvas, opts) {
  const st = (canvas.__track ||= { i: null, pinned: false, xs: [], ready: false });
  canvas.__chartOpts = opts;

  if (!st.ready) {
    st.ready = true;
    const redraw = () => { if (canvas.__chartOpts) drawDeskChart(canvas, canvas.__chartOpts); };
    const hit = (clientX) => {
      if (!st.xs.length) return null;
      const rect = canvas.getBoundingClientRect();
      return nearestIndex(st.xs, clientX - rect.left);
    };
    canvas.addEventListener('pointerdown', (e) => {
      const idx = hit(e.clientX);
      if (idx === null) return;
      st.i = idx;
      st.pinned = true;
      redraw();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || e.buttons) {
        const idx = hit(e.clientX);
        if (idx === null) return;
        st.i = idx;
        if (e.pointerType === 'mouse' && !e.buttons) st.pinned = false;
        redraw();
      }
    });
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !st.pinned && st.i !== null) {
        st.i = null;
        redraw();
      }
    });
    canvas.addEventListener('touchstart', (e) => {
      if (!e.touches.length) return;
      const idx = hit(e.touches[0].clientX);
      if (idx === null) return;
      st.i = idx;
      st.pinned = true;
      redraw();
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      if (!e.touches.length) return;
      const idx = hit(e.touches[0].clientX);
      if (idx === null) return;
      st.i = idx;
      st.pinned = true;
      redraw();
    }, { passive: true });
    canvas.addEventListener('keydown', (e) => {
      const n = st.xs.length;
      if (!n) return;
      const cur = st.i ?? n - 1;
      const target = {
        ArrowLeft: cur - 1, ArrowRight: cur + 1,
        ArrowDown: cur - 1, ArrowUp: cur + 1,
        Home: 0, End: n - 1,
      }[e.key];
      if (e.key === 'Escape') {
        st.i = null;
        st.pinned = false;
      } else if (target !== undefined) {
        st.i = Math.max(0, Math.min(n - 1, target));
        st.pinned = true;
      } else {
        return;
      }
      e.preventDefault();
      redraw();
    });
    document.addEventListener('pointerdown', (e) => {
      if (e.target !== canvas && st.i !== null) {
        st.i = null;
        st.pinned = false;
        redraw();
      }
    });
  }

  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  c.clearRect(0, 0, w, h);

  const font = (size, weight = 500) => { c.font = `${weight} ${size}px DeskText, sans-serif`; };
  const px = (v) => Math.round(v) + 0.5;
  const tip = opts.tip || null;

  const seriesList = Array.isArray(opts.series) ? opts.series.filter((s) => Array.isArray(s.rows) && s.rows.length > 0) : [];
  if (!seriesList.length) {
    st.xs = [];
    st.i = null;
    st.pinned = false;
    const T = 6;
    const B = px(h - 24);
    const R = px(w - 10);
    c.strokeStyle = '#626262';
    c.lineWidth = 1;
    c.setLineDash([1, 3]);
    for (let i = 1; i <= 3; i++) {
      const ly = px(T + ((B - T) * i) / 4);
      c.beginPath(); c.moveTo(0, ly); c.lineTo(R, ly); c.stroke();
    }
    c.setLineDash([]);
    c.strokeStyle = '#ffffff';
    c.beginPath(); c.moveTo(R, T); c.lineTo(R, B); c.lineTo(0, B); c.stroke();
    font(14, 500);
    c.fillStyle = '#c8c8c8';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(opts.emptyText || 'Not started yet', R / 2, (T + B) / 2);
    if (tip) { tip.hidden = true; tip.textContent = ''; }
    return null;
  }

  const fmt = opts.fmt || ((v) => String(Math.round(v)));
  const fmtTag = opts.fmtTag || fmt;
  const fmtLegend = opts.fmtLegend || fmtTag;
  const ticks = Array.isArray(opts.ticks) && opts.ticks.length
    ? opts.ticks
    : niceTicks(opts.min, opts.max, 5).ticks;
  const yMax = Number.isFinite(opts.max) ? opts.max : Math.max(...ticks);
  const yMin = Number.isFinite(opts.min) ? opts.min : Math.min(...ticks);
  const ySpan = yMax - yMin || 1;

  font(12, 600);
  const tagCandidates = seriesList
    .filter((s) => s.tag !== false)
    .map((s) => fmtTag(s.rows.at(-1).v));
  const labelWidths = [
    ...ticks.map((v) => c.measureText(fmt(v)).width),
    ...tagCandidates.map((t) => c.measureText(t).width + 4),
  ];
  const rightPad = Math.max(46, Math.ceil(Math.max(...labelWidths)) + 16);
  const R = px(Math.max(80, w - rightPad));
  const T = 8;
  const B = px(h - 33);

  const t0 = toMs(opts.from);
  const t1 = Math.max(t0 + 60_000, toMs(opts.to));
  const tSpan = t1 - t0 || 1;
  const X = (t) => Math.max(0, Math.min(R, ((toMs(t) - t0) / tSpan) * R));
  const clamp = (v) => Math.min(yMax, Math.max(yMin, v));
  const Y = (v) => T + ((yMax - clamp(v)) / ySpan) * (B - T);

  // 1. Navy area fill (#031D38 for area under curve, or navy band for luck zone)
  if (Array.isArray(opts.zone) && opts.zone.length >= 2) {
    c.beginPath();
    opts.zone.forEach((r, i) => {
      const gx = X(r.t ?? r.d), gy = Y(r.hi);
      if (!i) c.moveTo(gx, gy); else c.lineTo(gx, gy);
    });
    for (let i = opts.zone.length - 1; i >= 0; i--) {
      const r = opts.zone[i];
      c.lineTo(X(r.t ?? r.d), Y(r.lo));
    }
    c.closePath();
    if (opts.zoneFill) {
      c.fillStyle = opts.zoneFill;
    } else {
      const grad = c.createLinearGradient(0, T, 0, B);
      grad.addColorStop(0, '#1d2c55');
      grad.addColorStop(1, '#0f1d45');
      c.fillStyle = grad;
    }
    c.fill();
  } else if (opts.areaSeries && opts.areaSeries.rows.length >= 2) {
    const areaPts = opts.areaSeries.rows;
    const areaPath = new Path2D();
    areaPts.forEach((r, i) => {
      const ax = X(r.t ?? r.d), ay = Y(r.v);
      if (!i) areaPath.moveTo(ax, ay);
      else if (opts.areaSeries.step) { areaPath.lineTo(ax, Y(areaPts[i - 1].v)); areaPath.lineTo(ax, ay); }
      else areaPath.lineTo(ax, ay);
    });
    const baseY = opts.areaToZero ? Y(Math.max(yMin, 0)) : B;
    areaPath.lineTo(X(areaPts.at(-1).t ?? areaPts.at(-1).d), baseY);
    areaPath.lineTo(X(areaPts[0].t ?? areaPts[0].d), baseY);
    areaPath.closePath();
    c.fillStyle = opts.areaFill || '#031D38';
    c.fill(areaPath);
  }

  // 2. Dotted grid BOTH ways (#626262, [1, 3])
  const timeZone = opts.timeZone || 'UTC';
  const timeAxis = buildTimeTicks(t0, t1, timeZone);
  c.strokeStyle = '#626262';
  c.lineWidth = 1;
  c.setLineDash([1, 3]);
  for (const v of ticks) {
    const gy = px(Y(v));
    c.beginPath(); c.moveTo(0, gy); c.lineTo(R, gy); c.stroke();
  }
  for (const gt of timeAxis.grid) {
    const gx = px(X(gt));
    if (gx > 2 && gx < R - 2) {
      c.beginPath(); c.moveTo(gx, T); c.lineTo(gx, B); c.stroke();
    }
  }
  c.setLineDash([]);

  // 3. Solid 1px white right Y-axis + bottom X-axis
  c.strokeStyle = '#ffffff';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(R, T);
  c.lineTo(R, B);
  c.lineTo(0, B);
  c.stroke();

  // 4. Compute non-overlapping right-axis value tags first so colliding scale labels stay hidden
  const rawTags = seriesList
    .filter((s) => s.tag !== false)
    .map((s) => {
      const v = s.rows.at(-1).v;
      return { color: s.color, v, text: fmtTag(v), y: Y(v) };
    });
  const placedTags = layoutValueTags(rawTags, T + 8, B - 8, 17);

  // Right Y-axis outward white ▶ ticks and round labels (hidden where a value tag sits)
  font(12, 500);
  c.fillStyle = '#ffffff';
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  for (const v of ticks) {
    const gy = Y(v);
    if (isTickCovered(gy, placedTags, 14)) continue;
    c.beginPath();
    c.moveTo(R, gy - 3);
    c.lineTo(R + 5, gy);
    c.lineTo(R, gy + 3);
    c.fill();
    c.fillText(fmt(v), R + 8, gy);
  }

  // 5. Bottom X-axis labels + centered year/date sub-labels with | dividers
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffffff';
  font(12, 500);
  if (timeAxis.mode === 'months') {
    for (const lbl of timeAxis.labels) {
      const a = X(lbl.from), b = X(lbl.to);
      if (b - a > 22) c.fillText(lbl.text, (a + b) / 2, B + 10);
      if (a > 1 && a < R - 1) {
        c.strokeStyle = '#ffffff';
        c.beginPath(); c.moveTo(px(a), B); c.lineTo(px(a), B + 4); c.stroke();
      }
    }
  } else {
    let lastRight = -Infinity;
    for (const lbl of timeAxis.labels) {
      const gx = X(lbl.at);
      const tw = c.measureText(lbl.text).width;
      if (gx - tw / 2 > lastRight + 8 && gx + tw / 2 < R - 2) {
        c.fillText(lbl.text, gx, B + 10);
        lastRight = gx + tw / 2;
      }
      if (gx > 1 && gx < R - 1) {
        c.strokeStyle = '#ffffff';
        c.beginPath(); c.moveTo(px(gx), B); c.lineTo(px(gx), B + 4); c.stroke();
      }
    }
  }

  font(12, 500);
  c.fillStyle = '#d6d6d6';
  for (const sub of timeAxis.subLabels) {
    const a = X(sub.from), b = X(sub.to);
    const tw = c.measureText(sub.text).width;
    if (b - a >= tw + 8) {
      c.fillText(sub.text, (a + b) / 2, B + 24);
    } else if (b - a >= 28 && a + tw / 2 + 5 <= R) {
      c.fillText(sub.text, Math.max(a + tw / 2 + 5, Math.min(R - tw / 2 - 2, (a + b) / 2)), B + 24);
    }
  }
  for (const dAt of timeAxis.dividers) {
    const dx = px(X(dAt));
    if (dx > 2 && dx < R - 2) {
      c.strokeStyle = '#ffffff';
      c.beginPath(); c.moveTo(dx, B + 17); c.lineTo(dx, B + 30); c.stroke();
    }
  }

  // 6. Optional zone text ("could be luck")
  if (opts.zoneText) {
    font(12, 500);
    c.fillStyle = '#9fb4d8';
    c.textAlign = opts.zoneText.align || 'left';
    c.textBaseline = 'middle';
    c.fillText(opts.zoneText.text || 'could be luck', X(opts.zoneText.t ?? opts.zoneText.d), Y(opts.zoneText.v));
  }

  // 7. Data series lines
  c.lineJoin = 'round';
  for (const s of seriesList) {
    c.strokeStyle = s.color;
    c.lineWidth = s.width || 1.5;
    c.setLineDash(s.dash || []);
    c.beginPath();
    s.rows.forEach((r, i) => {
      const sx = X(r.t ?? r.d), sy = Y(r.v);
      if (!i) c.moveTo(sx, sy);
      else if (s.step) { c.lineTo(sx, Y(s.rows[i - 1].v)); c.lineTo(sx, sy); }
      else c.lineTo(sx, sy);
    });
    if (s.rows.length > 1) c.stroke();
    c.setLineDash([]);
  }

  // 8. Draw non-overlapping right-axis value tags in each series' color
  font(12, 600);
  for (const tag of placedTags) {
    const ty = Math.round(tag.y);
    c.fillStyle = tag.color;
    c.beginPath();
    c.moveTo(R, ty);
    c.lineTo(R + 6, ty - 8);
    c.lineTo(w, ty - 8);
    c.lineTo(w, ty + 8);
    c.lineTo(R + 6, ty + 8);
    c.closePath();
    c.fill();
    c.fillStyle = contrastText(tag.color);
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(tag.text, R + 8, ty + 0.5);
  }

  // 9. Track state & live legend box (nothing floats over the curve)
  const trackable = seriesList.filter((s) => s.track !== false);
  const lead = opts.inspectSeries || trackable.at(-1) || seriesList.at(-1);
  const rows = lead.rows;
  const n = rows.length;
  st.xs = rows.map((r) => X(r.t ?? r.d));

  const f = st.i === null ? null : Math.max(0, Math.min(st.i, n - 1));
  const atIdx = f ?? n - 1;
  const active = rows[atIdx];
  const activeMs = toMs(active.t ?? active.d);

  // Build legend entries: live value at tracked index (or last value when idle)
  const legendItems = [];
  const legendOrder = Array.isArray(opts.legend) && opts.legend.length
    ? opts.legend
    : [...seriesList].reverse().map((s) => ({ name: s.name || '', color: s.color, dash: !!s.dash, series: s }));

  for (const item of legendOrder) {
    const s = item.series || seriesList.find((q) => (item.key && q.key === item.key) || q.color === item.color);
    let valText = item.value || '';
    if (s && s.rows.length) {
      const sRow = s.rows.length === n ? s.rows[atIdx] : s.rows.reduce((a, b) =>
        Math.abs(toMs(b.t ?? b.d) - activeMs) < Math.abs(toMs(a.t ?? a.d) - activeMs) ? b : a
      );
      if (s.track !== false) valText = fmtLegend(sRow.v, sRow, atIdx);
    }
    legendItems.push({ color: item.color, name: item.name, value: valText, dash: !!item.dash });
  }
  if (Array.isArray(opts.zone) && opts.zone.length) {
    const z = opts.zone[Math.min(atIdx, opts.zone.length - 1)];
    if (z) {
      const half = (z.hi - z.lo) / 2;
      const luckVal = opts.fmtLuck ? opts.fmtLuck(half) : ('±' + fmt(Math.round(half * 10) / 10));
      legendItems.push({ color: '#2b407c', name: 'Luck', value: luckVal, dash: false });
    }
  }

  // Accessibility & test-readable status text (never floats over the curve)
  const stampText = opts.formatTrackDate
    ? opts.formatTrackDate(activeMs, active, atIdx)
    : formatAxisStamp(activeMs, timeAxis.mode, timeZone);
  const ariaText = opts.describe
    ? opts.describe(active, atIdx, stampText)
    : `${stampText} · ${legendItems.filter((l) => l.value).map((l) => `${l.name} ${l.value}`).join(' · ')}`;
  canvas.setAttribute('aria-valuemax', String(n - 1));
  canvas.setAttribute('aria-valuenow', String(atIdx));
  canvas.setAttribute('aria-valuetext', ariaText);
  if (tip) {
    tip.hidden = f === null;
    tip.textContent = f === null ? '' : ariaText;
  }

  // Draw crosshair, square dots on every trackable series, and amber bottom-axis date/time tag
  if (f !== null) {
    const cx = px(X(activeMs));
    const cy = px(Y(active.v));
    c.strokeStyle = '#ffa028';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(cx, T); c.lineTo(cx, B);
    c.moveTo(0, cy); c.lineTo(R, cy);
    c.stroke();

    for (const s of trackable) {
      const pt = s.rows.length === n ? s.rows[f] : s.rows.reduce((a, b) =>
        Math.abs(toMs(b.t ?? b.d) - activeMs) < Math.abs(toMs(a.t ?? a.d) - activeMs) ? b : a
      );
      c.fillStyle = s.color;
      c.fillRect(X(pt.t ?? pt.d) - 3, Y(pt.v) - 3, 6, 6);
    }

    // Bottom-axis amber date/time tag
    font(12, 600);
    const tw = Math.ceil(c.measureText(stampText).width) + 10;
    const tx = Math.max(0, Math.min(R - tw, cx - tw / 2));
    c.fillStyle = '#ffa028';
    c.fillRect(tx, B + 1, tw, 17);
    c.fillStyle = '#000000';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(stampText, tx + 5, B + 10);
  } else if (opts.endDot) {
    c.fillStyle = '#ffa028';
    c.fillRect(X(activeMs) - 3, Y(active.v) - 3, 6, 6);
  }

  // Draw legend box last so crosshair never obscures live tracked values
  if (legendItems.length) {
    font(12, 500);
    const maxName = Math.max(...legendItems.map((l) => c.measureText(l.name).width));
    const maxVal = Math.max(0, ...legendItems.map((l) => (l.value ? c.measureText(l.value).width : 0)));
    const lw = Math.min(R - 12, Math.ceil(maxName + (maxVal ? maxVal + 14 : 0)) + 28);
    const lh = legendItems.length * 16 + 6;
    const lx = opts.legendRight ? Math.max(6, Math.round(R - lw - 6)) : 6;
    const ly = T + 4;
    c.fillStyle = '#0c0c0c';
    c.fillRect(lx, ly, lw, lh);
    c.strokeStyle = f === null ? '#3d3d3d' : '#ffa028';
    c.lineWidth = 1;
    c.strokeRect(px(lx), px(ly), lw, lh);
    legendItems.forEach((item, i) => {
      const cy = ly + 11 + i * 16;
      if (item.dash) {
        c.strokeStyle = item.color;
        c.lineWidth = 1.5;
        c.setLineDash([3, 2]);
        c.beginPath(); c.moveTo(lx + 6, cy); c.lineTo(lx + 15, cy); c.stroke();
        c.setLineDash([]);
      } else {
        c.fillStyle = item.color;
        c.fillRect(lx + 6, cy - 4, 9, 9);
      }
      c.fillStyle = '#ffffff';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(item.name, lx + 20, cy + 0.5);
      if (item.value) {
        c.textAlign = 'right';
        c.fillText(item.value, lx + lw - 6, cy + 0.5);
      }
    });
  }

  return { idx: atIdx, tracking: f !== null, right: R, bottom: B };
}
