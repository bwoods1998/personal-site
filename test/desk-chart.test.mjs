import test from 'node:test';
import assert from 'node:assert/strict';
import { niceTicks, layoutValueTags, isTickCovered, buildTimeTicks, contrastText } from '../desk-chart.js';

test('niceTicks produces round Bloomberg axis intervals across dollar, point, and percent ranges', () => {
  const pts = niceTicks(-2583, 5191, 5);
  assert.deepEqual(pts.ticks, [6000, 4000, 2000, 0, -2000, -4000]);

  const pct = niceTicks(90, 110, 5);
  assert.deepEqual(pct.ticks, [110, 105, 100, 95, 90]);

  const usd = niceTicks(118, 487, 5);
  assert.ok(usd.ticks.every((t) => t % 100 === 0), JSON.stringify(usd.ticks));
  assert.ok(usd.max >= 487 && usd.min <= 118);

  const flat = niceTicks(0, 0, 5);
  assert.ok(flat.ticks.length >= 2 && flat.max > flat.min);
});

test('layoutValueTags separates colliding end-value tags while staying inside chart bounds', () => {
  const placed = layoutValueTags(
    [
      { key: 'a', y: 100 },
      { key: 'b', y: 102 },
      { key: 'c', y: 104 },
    ],
    16,
    200,
    17,
  );
  assert.equal(placed.length, 3);
  for (let i = 1; i < placed.length; i++) {
    assert.ok(placed[i].y - placed[i - 1].y >= 17 - 1e-6, JSON.stringify(placed));
  }
  assert.ok(placed[0].y >= 16 && placed.at(-1).y <= 200);

  // Near bottom edge: pushes upward cleanly instead of overflowing maxY
  const bottom = layoutValueTags([{ key: 'a', y: 196 }, { key: 'b', y: 199 }], 16, 200, 17);
  assert.ok(bottom[1].y <= 200);
  assert.ok(bottom[1].y - bottom[0].y >= 17 - 1e-6);

  // Hides right-axis tick labels that sit underneath a value tag
  assert.equal(isTickCovered(106, [{ y: 100 }], 14), true);
  assert.equal(isTickCovered(120, [{ y: 100 }], 14), false);
});

test('buildTimeTicks adapts cleanly for 24h hours, 7d/30d days, and multi-month + cross-year spans', () => {
  const h0 = Date.UTC(2026, 11, 29, 12, 0, 0);
  const h1 = h0 + 24 * 3600_000;
  const hours = buildTimeTicks(h0, h1, 'America/Los_Angeles');
  assert.equal(hours.mode, 'hours');
  assert.ok(hours.labels.length >= 4 && hours.subLabels.length >= 1);

  const d0 = Date.UTC(2026, 11, 22, 0, 0, 0);
  const d1 = Date.UTC(2026, 11, 29, 0, 0, 0);
  const days = buildTimeTicks(d0, d1, 'America/Los_Angeles');
  assert.equal(days.mode, 'days');
  assert.ok(days.labels.length >= 4);

  const m0 = Date.UTC(2026, 3, 1);
  const m1 = Date.UTC(2026, 10, 30);
  const months = buildTimeTicks(m0, m1, 'UTC');
  assert.equal(months.mode, 'months');
  assert.deepEqual(months.labels.map((l) => l.text), ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov']);
  assert.deepEqual(months.subLabels.map((s) => s.text), ['2026']);

  const cross = buildTimeTicks(Date.UTC(2025, 10, 1), Date.UTC(2026, 2, 31), 'UTC');
  assert.equal(cross.mode, 'months');
  assert.deepEqual(cross.subLabels.map((s) => s.text), ['2025', '2026']);
  assert.equal(cross.dividers.length, 1);
});

test('contrastText picks crisp foreground color for Bloomberg tag hues', () => {
  assert.equal(contrastText('#ffffff'), '#000000');
  assert.equal(contrastText('#ffa028'), '#000000');
  assert.equal(contrastText('#ff00ff'), '#000000');
  assert.equal(contrastText('#0051ba'), '#ffffff');
  assert.equal(contrastText('#870f1e'), '#ffffff');
});
