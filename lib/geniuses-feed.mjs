import { createPublicKey, verify } from 'node:crypto';

const TOP_FIELDS = new Set([
  'version', 'at', 'state', 'day_index', 'total_days', 'completed_days', 'day',
  'forecasts_sealed_per_genius', 'forecasts_sealed_over_time',
  'nights_per_hour', 'expected_end_utc', 'updated_utc', 'starts_text',
  'clock', 'total_questions', 'started_utc', 'planned_end_utc',
  'error_curve', 'curve_from', 'curve_to', 'done_text', 'live_loss',
]);
const GENIUS_KEYS = ['laplace', 'pascal', 'poincare'];
const OVER_TIME_FIELDS = new Set(['day', 'laplace', 'pascal', 'poincare']);
const CLOCK_FIELDS = new Set(['at', 'answered']);
const ERROR_CURVE_FIELDS = new Set(['day', 'questions', 'laplace', 'pascal', 'poincare', 'luck']);
const LIVE_LOSS_TOP_FIELDS = new Set(['status', 'as_of_day', 'updated_utc', 'series']);
const LIVE_LOSS_ROW_FIELDS = new Set(['day', 'n_questions', 'laplace', 'pascal', 'poincare', 'luck_zone']);
const MAX_CLOCK_POINTS = 300;
const STATES = new Set([
  'PREPARING', 'RUNNING', 'PAUSED', 'COMPLETE',
  'COMPLETE_SEALED', 'UNSEALED_COMPLETE', 'ALERT_STOPPED', 'STOPPED',
]);

export const RUN_THRESHOLDS = Object.freeze({
  SLOW_WINDOW_MS: 60 * 60 * 1000,
  SLOW_BEHIND_FRACTION: 0.15,
  STALL_STOP_MS: 30 * 60 * 1000,
  NO_MESSAGE_STOP_MS: 10 * 60 * 1000,
});

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const BAD_TEXT = /https?:|@|brier|score|private|secret|[a-f0-9]{32}/i;

const nonNegInt = (v, max) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const optNonNegNum = (v, max) => v === null || v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max);
const isoText = (v) => typeof v === 'string' && v.length <= 40 && ISO_UTC.test(v);
const dayText = (v) => typeof v === 'string' && ISO_DAY.test(v);
const plainText = (v, maxLen = 120) => typeof v === 'string' && v.length <= maxLen && !BAD_TEXT.test(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export async function acceptGeniuses(request, publicKeyBase64, now = Date.now()) {
  if (typeof publicKeyBase64 !== 'string' || !publicKeyBase64.trim()) return null;
  const length = Number(request.headers.get('Content-Length'));
  if (!length || length > 110000) return null;
  let key;
  try {
    key = createPublicKey({ key: Buffer.from(publicKeyBase64.trim(), 'base64'), format: 'der', type: 'spki' });
  } catch {
    return null;
  }
  const data = Buffer.from(await request.arrayBuffer());
  if (!data.length || data.length > 110000) return null;
  let ok = false;
  try {
    ok = verify(null, data, key, Buffer.from(request.headers.get('X-Signature') || '', 'base64'));
  } catch {
    return null;
  }
  if (!ok) return null;
  let snap;
  try {
    snap = JSON.parse(data.toString('utf8'));
  } catch {
    return null;
  }
  if (!isObj(snap) || !Number.isInteger(snap.at) || Math.abs(now / 1000 - snap.at) > 120) return null;
  return snap;
}

// Fail closed if a publisher includes any score, outcome, prompt, diary, or unallowlisted key.
// Matches race.py --site-status-json plus signed envelope (version, at) and publisher clock fields
// (clock <= 300 samples, total_questions, started_utc, planned_end_utc).
export function publicGeniusesStatus(s) {
  if (!isObj(s) || s.version !== 1) return false;
  if (!Object.keys(s).every((k) => TOP_FIELDS.has(k))) return false;
  if (!Number.isSafeInteger(s.at) || s.at <= 0) return false;
  if (!STATES.has(s.state)) return false;
  if (!nonNegInt(s.total_days, 1000) || s.total_days < 1) return false;
  if (!nonNegInt(s.day_index, s.total_days)) return false;
  if (!nonNegInt(s.completed_days, s.total_days)) return false;
  if (s.day !== '' && !dayText(s.day)) return false;
  if (!optNonNegNum(s.nights_per_hour, 1_000_000)) return false;
  if (s.expected_end_utc !== undefined && s.expected_end_utc !== null && !isoText(s.expected_end_utc)) return false;
  if (!isoText(s.updated_utc)) return false;
  if (s.starts_text !== undefined && s.starts_text !== null && !plainText(s.starts_text, 120)) return false;
  if (s.total_questions !== undefined && (!nonNegInt(s.total_questions, 10_000_000) || s.total_questions < 1)) return false;
  if (s.started_utc !== undefined && s.started_utc !== null && !isoText(s.started_utc)) return false;
  if (s.planned_end_utc !== undefined && s.planned_end_utc !== null && !isoText(s.planned_end_utc)) return false;
  if (s.curve_from !== undefined && s.curve_from !== null && !dayText(s.curve_from)) return false;
  if (s.curve_to !== undefined && s.curve_to !== null && !dayText(s.curve_to)) return false;
  if (s.done_text !== undefined && s.done_text !== null && !plainText(s.done_text, 40)) return false;

  const per = s.forecasts_sealed_per_genius;
  if (!isObj(per) || Object.keys(per).length !== 3 || !GENIUS_KEYS.every((k) => nonNegInt(per[k], 10_000_000))) {
    return false;
  }

  const series = s.forecasts_sealed_over_time;
  if (!Array.isArray(series) || series.length > 500) return false;
  for (let i = 0; i < series.length; i++) {
    const r = series[i];
    if (!isObj(r) || !Object.keys(r).every((k) => OVER_TIME_FIELDS.has(k))) return false;
    if (!dayText(r.day)) return false;
    if (i > 0 && r.day < series[i - 1].day) return false;
    for (const k of GENIUS_KEYS) {
      if (!nonNegInt(r[k], 10_000_000)) return false;
      if (i > 0 && r[k] < series[i - 1][k]) return false;
    }
  }

  if (s.clock !== undefined) {
    if (!Array.isArray(s.clock) || s.clock.length > MAX_CLOCK_POINTS) return false;
    let prevMs = -Infinity;
    let prevAns = -1;
    for (let i = 0; i < s.clock.length; i++) {
      const p = s.clock[i];
      if (!isObj(p) || Object.keys(p).length !== 2 || !Object.keys(p).every((k) => CLOCK_FIELDS.has(k))) return false;
      if (!isoText(p.at) || !nonNegInt(p.answered, 10_000_000)) return false;
      const ms = Date.parse(p.at);
      if (!Number.isFinite(ms) || ms < prevMs || p.answered < prevAns) return false;
      prevMs = ms;
      prevAns = p.answered;
    }
  }

  if (s.error_curve !== undefined) {
    if (!Array.isArray(s.error_curve) || s.error_curve.length > MAX_CLOCK_POINTS) return false;
    for (let i = 0; i < s.error_curve.length; i++) {
      const r = s.error_curve[i];
      if (!isObj(r) || !Object.keys(r).every((k) => ERROR_CURVE_FIELDS.has(k))) return false;
      if (!dayText(r.day)) return false;
      if (i > 0 && r.day < s.error_curve[i - 1].day) return false;
      if (r.questions !== undefined && !nonNegInt(r.questions, 10_000_000)) return false;
      if (r.laplace !== undefined && !optNonNegNum(r.laplace, 500)) return false;
      if (r.pascal !== undefined && !optNonNegNum(r.pascal, 500)) return false;
      if (!optNonNegNum(r.poincare, 500) || r.poincare === null || r.poincare === undefined) return false;
      if (!optNonNegNum(r.luck, 200) || r.luck === null || r.luck === undefined) return false;
    }
  }

  // Exact Amendment 1 live_loss.py allowlist (cumulative event-averaged Brier errors only).
  if (s.live_loss !== undefined && s.live_loss !== null) {
    const ll = s.live_loss;
    if (!isObj(ll) || Object.keys(ll).length !== 4 || !Object.keys(ll).every((k) => LIVE_LOSS_TOP_FIELDS.has(k))) return false;
    if (ll.status !== 'live, not final') return false;
    if (ll.as_of_day !== '' && !dayText(ll.as_of_day)) return false;
    if (!isoText(ll.updated_utc)) return false;
    if (!Array.isArray(ll.series) || ll.series.length > MAX_CLOCK_POINTS) return false;
    for (let i = 0; i < ll.series.length; i++) {
      const r = ll.series[i];
      if (!isObj(r) || Object.keys(r).length !== 6 || !Object.keys(r).every((k) => LIVE_LOSS_ROW_FIELDS.has(k))) return false;
      if (!dayText(r.day)) return false;
      if (i > 0 && r.day < ll.series[i - 1].day) return false;
      if (!nonNegInt(r.n_questions, 10_000_000)) return false;
      if (!optNonNegNum(r.laplace, 4) || !optNonNegNum(r.pascal, 4) || !optNonNegNum(r.poincare, 4) || !optNonNegNum(r.luck_zone, 4)) return false;
    }
  }
  return true;
}

export function classifyRunHealth(data, nowMs = Date.now(), thresholds = RUN_THRESHOLDS) {
  const rawState = String(data?.state || 'PREPARING').toUpperCase();
  if (rawState === 'STOPPED' || rawState === 'ALERT_STOPPED' || rawState === 'PAUSED') {
    return { badge: 'STOPPED', tone: 'stop', label: 'Stopped' };
  }
  if (rawState === 'COMPLETE' || rawState === 'COMPLETE_SEALED' || rawState === 'UNSEALED_COMPLETE') {
    return { badge: 'COMPLETE', tone: 'muted', label: 'Complete' };
  }

  const clock = Array.isArray(data?.clock)
    ? data.clock
        .map((p) => ({ ms: Date.parse(p?.at), answered: Number(p?.answered) }))
        .filter((p) => Number.isFinite(p.ms) && Number.isFinite(p.answered) && p.answered >= 0)
        .sort((a, b) => a.ms - b.ms)
    : [];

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
  if (Number.isFinite(msgMs) && (nowMs - msgMs) >= thresholds.NO_MESSAGE_STOP_MS) {
    return { badge: 'STOPPED', tone: 'stop', label: 'Stopped' };
  }

  if (clock.length >= 2) {
    const last = clock.at(-1);
    let j = clock.length - 1;
    while (j > 0 && clock[j - 1].answered === last.answered) j--;
    const lastProgressMs = clock[j].ms;
    const refMs = Math.max(last.ms, nowMs);
    if ((refMs - lastProgressMs) >= thresholds.STALL_STOP_MS) {
      return { badge: 'STOPPED', tone: 'stop', label: 'Stopped' };
    }

    const startMs = Date.parse(data?.started_utc);
    const planEndMs = Date.parse(data?.planned_end_utc);
    if (totalQ > 0 && Number.isFinite(startMs) && Number.isFinite(planEndMs) && planEndMs > startMs) {
      const winStart = last.ms - thresholds.SLOW_WINDOW_MS;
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
        const plannedDelta = (totalQ / (planEndMs - startMs)) * thresholds.SLOW_WINDOW_MS;
        if (actualDelta < plannedDelta * (1 - thresholds.SLOW_BEHIND_FRACTION)) {
          return { badge: 'SLOW', tone: 'warn', label: 'Slow' };
        }
      }
    }
  }

  return { badge: 'RUNNING', tone: 'live', label: 'Live' };
}
