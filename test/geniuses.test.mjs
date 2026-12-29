import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generateKeyPairSync, sign } from 'node:crypto';
import { registerHooks } from 'node:module';
import { guide } from './sample-guide.mjs';
import { createServer } from '../server.mjs';
import { publicGeniusesStatus, classifyRunHealth, RUN_THRESHOLDS } from '../lib/geniuses-feed.mjs';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './lib/chat-guide.json') return { url: 'data:application/json,' + encodeURIComponent(JSON.stringify(guide)), shortCircuit: true };
    if (specifier !== 'cloudflare:workers') return next(specifier, context);
    return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  },
});
const { default: worker, Feed } = await import('../worker.mjs');

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const PUB_B64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');

function storage(extraEnv = {}) {
  const buckets = new Map();
  const getFeed = (name) => {
    if (!buckets.has(name)) {
      const values = new Map();
      const store = {
        list: ({ prefix }) => new Map([...values].filter(([k]) => k.startsWith(prefix))),
        get: (k) => values.get(k),
        put: (k, v) => values.set(k, v),
        delete: (k) => values.delete(k),
        transaction: (f) => f(store),
      };
      buckets.set(name, new Feed({ storage: store }, {}));
    }
    return buckets.get(name);
  };
  return {
    getFeed,
    env: { FEED: { idFromName: (name) => name, get: (name) => getFeed(name) }, ...extraEnv },
  };
}

const req = (path, init) => new Request('https://blakewoods.us' + path, init);
const signedPost = (payload, key = privateKey) => {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const sig = sign(null, body, key).toString('base64');
  return req('/api/geniuses', {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(body.length), 'X-Signature': sig },
  });
};

// Exact race.py --site-status-json allowlist + signed envelope + publisher clock fields.
const sampleStatus = (overrides = {}) => ({
  version: 1,
  at: Math.floor(Date.now() / 1000),
  state: 'RUNNING',
  day_index: 3,
  total_days: 244,
  completed_days: 2,
  day: '2026-04-03',
  forecasts_sealed_per_genius: { laplace: 100, pascal: 300, poincare: 0 },
  forecasts_sealed_over_time: [
    { day: '2026-04-01', laplace: 45, pascal: 135, poincare: 0 },
    { day: '2026-04-02', laplace: 100, pascal: 300, poincare: 0 },
  ],
  nights_per_hour: 9.8,
  expected_end_utc: '2026-12-31T04:00:00Z',
  updated_utc: '2026-12-30T04:15:00Z',
  total_questions: 10701,
  started_utc: '2026-12-30T04:00:00Z',
  planned_end_utc: '2026-12-31T04:00:00Z',
  clock: [
    { at: '2026-12-30T04:00:00Z', answered: 0 },
    { at: '2026-12-30T04:07:00Z', answered: 45 },
    { at: '2026-12-30T04:15:00Z', answered: 100 },
  ],
  ...overrides,
});

test('home links to AI Geniuses and the page uses static 1200x630 preview art', async () => {
  const home = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(home, /class="shortcut violet"[^>]*href="\/geniuses\/"[^>]*>Genius<\/a>/);
  assert.match(home, /href="\/geniuses\/" data-command="GEN"/);
  assert.match(home, /<strong>AI Geniuses<\/strong>/);

  const html = await readFile(new URL('../geniuses/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html.match(/<header[\s\S]*?<\/header>/)[0], /woods/i);
  assert.doesNotMatch(html, /terminal/i);
  assert.match(html, /Does experience make an AI wiser\?/);
  assert.match(html, /Practice result, expect less in the real test\./);
  assert.match(html, /id="explain-lead"/);
  assert.match(html, /id="explain-run"/);
  assert.ok(html.includes('property="og:image" content="https://blakewoods.us/geniuses/preview.png?v=1"'));

  const image = await readFile(new URL('../geniuses/preview.png', import.meta.url));
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
});

test('local server serves /geniuses/ assets and refuses private paths', async () => {
  const server = createServer(() => { throw new Error('No exchange calls expected'); }, { origin: 'http://localhost' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.equal((await fetch(origin + '/geniuses', { redirect: 'manual' })).status, 308);
    for (const path of ['/geniuses/', '/geniuses/geniuses.css', '/geniuses/geniuses.js', '/geniuses/killer.json', '/geniuses/preview.png', '/desk-chart.js', '/sitemap.xml']) {
      assert.equal((await fetch(origin + path)).status, 200, path);
    }
    assert.equal((await fetch(origin + '/geniuses/status.json')).status, 404);
    assert.equal((await fetch(origin + '/geniuses/plan.json')).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('geniuses feed serves clean pre-run STARTS SOON state before first publish, fails closed on writes, and verifies signatures + monotonicity', async () => {
  const unconfigured = storage();
  const preRun = await worker.fetch(req('/api/geniuses'), unconfigured.env);
  assert.equal(preRun.status, 200);
  assert.equal(preRun.headers.get('X-Live-Stream'), '1');
  assert.deepEqual(await preRun.json(), { state: 'PREPARING' });
  assert.equal((await worker.fetch(signedPost(sampleStatus()), unconfigured.env)).status, 503);
  assert.equal((await worker.fetch(req('/api/geniuses', { method: 'DELETE' }), unconfigured.env)).status, 405);

  const { env, getFeed } = storage({ GENIUSES_PUBLIC_KEY: PUB_B64 });
  assert.equal((await worker.fetch(req('/api/geniuses', { method: 'POST', body: '{}', headers: { 'Content-Length': '2' } }), env)).status, 403);
  const wrongKey = generateKeyPairSync('ed25519').privateKey;
  assert.equal((await worker.fetch(signedPost(sampleStatus(), wrongKey), env)).status, 403);
  assert.equal((await worker.fetch(signedPost(sampleStatus({ at: Math.floor(Date.now() / 1000) - 300 })), env)).status, 403);

  const snap = sampleStatus();
  assert.equal((await worker.fetch(signedPost(snap), env)).status, 204);
  const got = await worker.fetch(req('/api/geniuses'), env);
  assert.equal(got.status, 200);
  assert.match(got.headers.get('Cache-Control'), /max-age=5/);
  assert.deepEqual(await got.json(), snap);
  assert.equal(await getFeed('public-v1').latest(), null);

  assert.equal((await worker.fetch(signedPost(snap), env)).status, 409);
  assert.equal((await worker.fetch(signedPost(sampleStatus({ at: snap.at - 1 })), env)).status, 409);
});

test('geniuses feed allowlist accepts clock fields (<=300) and rejects scores, outcomes, diaries, prompts', async () => {
  const { env } = storage({ GENIUSES_PUBLIC_KEY: PUB_B64 });
  const base = sampleStatus();
  assert.equal(publicGeniusesStatus(base), true);
  assert.equal(publicGeniusesStatus(sampleStatus({ state: 'COMPLETE_SEALED', expected_end_utc: null, day: '', nights_per_hour: 8578.33 })), true);

  // 300 clock points accepted; 301 rejected.
  const mkClock = (n) => Array.from({ length: n }, (_, i) => ({
    at: new Date(Date.UTC(2026, 11, 30, 4, 0, i * 10)).toISOString().replace('.000Z', 'Z'),
    answered: i * 5,
  }));
  assert.equal(publicGeniusesStatus(sampleStatus({ clock: mkClock(300) })), true);
  assert.equal(publicGeniusesStatus(sampleStatus({ clock: mkClock(301) })), false);
  assert.equal(publicGeniusesStatus(sampleStatus({
    curve_from: '2026-04-01',
    curve_to: '2026-11-30',
    done_text: '69%',
    error_curve: [
      { day: '2026-04-12', questions: 599, laplace: 100, pascal: 99.1, poincare: 97.4, luck: 6.2 },
      { day: '2026-04-26', questions: 1719, laplace: 100, pascal: 98.4, poincare: 95.8, luck: 4.8 },
    ],
  })), true);
  assert.equal(publicGeniusesStatus(sampleStatus({
    error_curve: [{ day: '2026-04-12', poincare: 97.4, luck: 6.2, diary: 'no' }],
  })), false);
  assert.equal(publicGeniusesStatus(sampleStatus({
    live_loss: {
      status: 'live, not final',
      as_of_day: '2026-04-12',
      updated_utc: '2026-12-30T10:00:00Z',
      series: [
        { day: '2026-04-01', n_questions: 36, laplace: 0.21, pascal: 0.205, poincare: null, luck_zone: null },
        { day: '2026-04-12', n_questions: 599, laplace: 0.20, pascal: 0.194, poincare: 0.188, luck_zone: 0.012 },
      ],
    },
  })), true);
  assert.equal(publicGeniusesStatus(sampleStatus({
    live_loss: {
      status: 'live, not final',
      as_of_day: '',
      updated_utc: '2026-12-30T10:00:00Z',
      series: [],
    },
  })), true);
  assert.equal(publicGeniusesStatus(sampleStatus({
    live_loss: {
      status: 'live, not final',
      as_of_day: '2026-04-12',
      updated_utc: '2026-12-30T10:00:00Z',
      series: [{ day: '2026-04-12', n_questions: 599, laplace: 0.20, pascal: 0.194, poincare: 0.188, luck_zone: 0.012, topic: 'bad' }],
    },
  })), false);

  const forbiddenPatches = [
    { brier: 0.18 },
    { score: 0.18 },
    { scores: { laplace: 0.19 } },
    { outcomes: [1, 0] },
    { diary: 'notes' },
    { prompts: ['q1'] },
    { comparisons: {} },
    { report: {} },
    { chain_head: 'abcdef123456' },
    { pid: 1234 },
    { last_error: 'boom' },
    { alert: 'GATE5' },
    { plan: [{ day: '2026-04-01', sealed: 36 }] },
    { state: 'UNKNOWN' },
    { day_index: 245 },
    { day: 'not-a-date' },
    { total_questions: 0 },
    { started_utc: 'not-utc' },
    { planned_end_utc: 'not-utc' },
    { clock: [{ at: '2026-12-30T04:00:00Z', answered: 10, brier: 0.1 }] },
    { clock: [{ at: '2026-12-30T04:10:00Z', answered: 10 }, { at: '2026-12-30T04:05:00Z', answered: 12 }] },
    { clock: [{ at: '2026-12-30T04:00:00Z', answered: 10 }, { at: '2026-12-30T04:05:00Z', answered: 9 }] },
    { forecasts_sealed_per_genius: { laplace: 1, pascal: 2, poincare: 3, extra: 4 } },
    { forecasts_sealed_over_time: [{ day: '2026-04-01', laplace: 10, pascal: 30, poincare: 30, brier: 0.19 }] },
    { forecasts_sealed_over_time: [{ day: '2026-04-02', laplace: 100, pascal: 300, poincare: 300 }, { day: '2026-04-01', laplace: 45, pascal: 135, poincare: 135 }] },
    { forecasts_sealed_over_time: [{ day: '2026-04-01', laplace: 100, pascal: 300, poincare: 300 }, { day: '2026-04-02', laplace: 50, pascal: 300, poincare: 300 }] },
    { starts_text: 'brier 0.18' },
  ];
  for (const patch of forbiddenPatches) {
    assert.equal(publicGeniusesStatus({ ...base, ...patch }), false, JSON.stringify(patch));
    assert.equal((await worker.fetch(signedPost({ ...base, ...patch }), env)).status, 403, JSON.stringify(patch));
  }
});

test('run health badge classifies RUNNING, SLOW, STOPPED and tolerates a long night', () => {
  const t0 = Date.UTC(2026, 11, 30, 4, 0, 0);
  const iso = (min) => new Date(t0 + min * 60_000).toISOString().replace('.000Z', 'Z');
  const plannedEnd = new Date(t0 + 24 * 3600_000).toISOString().replace('.000Z', 'Z');
  // Plan rate = 10701 / 24h = 445.875 q/hr (~7.43 q/min). 85% threshold = 379 q/hr.
  const base = {
    state: 'RUNNING',
    total_questions: 10701,
    started_utc: iso(0),
    planned_end_utc: plannedEnd,
  };

  // On-pace run -> RUNNING
  const runningClock = Array.from({ length: 70 }, (_, m) => ({ at: iso(m), answered: Math.round(m * 7.5) }));
  assert.equal(classifyRunHealth({ ...base, at: Math.floor((t0 + 69 * 60_000) / 1000), clock: runningClock }, t0 + 70 * 60_000).badge, 'RUNNING');

  // Long night (24 minutes flat while sealing a heavy 200-question night) -> still RUNNING, NOT STOPPED!
  const longNightClock = [
    ...Array.from({ length: 50 }, (_, m) => ({ at: iso(m), answered: Math.round(m * 8.0) })),
    ...Array.from({ length: 24 }, (_, k) => ({ at: iso(50 + k), answered: 392 })),
  ];
  // 24 min flat < 30 min STALL_STOP_MS; note last hour rate may be slow if flat 24m out of 60m, so verify it is NOT STOPPED.
  assert.notEqual(classifyRunHealth({ ...base, at: Math.floor((t0 + 73 * 60_000) / 1000), clock: longNightClock }, t0 + 74 * 60_000).badge, 'STOPPED');

  // 30 minutes flat with nothing sealed -> STOPPED
  const stalledClock = [
    { at: iso(0), answered: 0 },
    { at: iso(10), answered: 100 },
    { at: iso(40), answered: 100 },
  ];
  assert.equal(classifyRunHealth({ ...base, at: Math.floor((t0 + 40 * 60_000) / 1000), clock: stalledClock }, t0 + 40 * 60_000).badge, 'STOPPED');

  // 10+ minutes without a publisher message -> STOPPED
  assert.equal(classifyRunHealth({ ...base, at: Math.floor((t0 + 69 * 60_000) / 1000), clock: runningClock }, t0 + 80 * 60_000).badge, 'STOPPED');

  // race.py reports STOPPED / ALERT_STOPPED -> STOPPED
  assert.equal(classifyRunHealth({ ...base, state: 'ALERT_STOPPED', at: Math.floor((t0 + 69 * 60_000) / 1000), clock: runningClock }, t0 + 69 * 60_000).badge, 'STOPPED');

  // >15% behind plan over last hour (340 q/hr vs 445.9 planned = 24% behind) -> SLOW
  const slowClock = Array.from({ length: 70 }, (_, m) => ({ at: iso(m), answered: Math.round(m * 5.6) }));
  assert.equal(classifyRunHealth({ ...base, at: Math.floor((t0 + 69 * 60_000) / 1000), clock: slowClock }, t0 + 69 * 60_000).badge, 'SLOW');

  // Pre-run state before anything has started -> STARTS SOON (no error, no invented numbers)
  assert.deepEqual(classifyRunHealth({ state: 'PREPARING' }), { badge: 'STARTS SOON', tone: 'muted', label: 'Starts soon' });

  // Complete run stays COMPLETE even after 10 minutes of silence
  assert.equal(classifyRunHealth({ ...base, state: 'COMPLETE_SEALED', at: Math.floor((t0 + 69 * 60_000) / 1000), clock: runningClock }, t0 + 200 * 60_000).badge, 'COMPLETE');
  assert.equal(RUN_THRESHOLDS.STALL_STOP_MS, 30 * 60 * 1000);
  assert.equal(RUN_THRESHOLDS.NO_MESSAGE_STOP_MS, 10 * 60 * 1000);
  assert.equal(RUN_THRESHOLDS.SLOW_BEHIND_FRACTION, 0.15);
});

test('geniuses WebSocket stream requires same-origin upgrade and broadcasts monotonic snapshots', async () => {
  const { env, getFeed } = storage({ GENIUSES_PUBLIC_KEY: PUB_B64 });
  for (const [headers, status] of [[{}, 426], [{ Upgrade: 'websocket', Origin: 'https://example.com' }, 403]]) {
    assert.equal((await worker.fetch(req('/api/geniuses/live', { headers }), env)).status, status);
  }
  const feed = getFeed('geniuses-v1');
  const sent = [];
  feed.ctx.getWebSockets = () => [{ send() { throw new Error('dropped'); } }, { send: (v) => sent.push(JSON.parse(v).at) }];
  const t = Math.floor(Date.now() / 1000);
  await worker.fetch(signedPost(sampleStatus({ at: t })), env);
  await worker.fetch(signedPost(sampleStatus({ at: t - 5 })), env);
  assert.deepEqual(sent, [t]);
});
