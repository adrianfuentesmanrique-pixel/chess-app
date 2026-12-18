import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEntries, toReview, weekStats, filterEntries, byDay, EGH_MAX } from '../../js/eg-history.js';

const H = 36e5, now = Date.UTC(2026, 11, 18, 12);
const list = [
  { id: 'p1', ok: false, at: now - 50 * H, src: 'rush3' },
  { id: 'p1', ok: true, at: now - 30 * H, src: 'learn' },
  { id: 'r4', ok: false, at: now - 20 * H, src: 'rush3', my: 'Ra7', best: 'Ra6+' },
  { id: 'b2', ok: false, at: now - 2 * H, src: 'rush5', my: 'Bc8', best: 'Bc6' },
  { id: 'q1', ok: true, at: now - 1 * H, src: 'rush5' },
];

test('to review: the endgames whose last try missed, newest first', () => {
  assert.deepEqual(toReview(list).map(e => e.id), ['b2', 'r4']);
});

test('the week: played and the share solved', () => {
  assert.deepEqual(weekStats(list, now), { played: 5, pct: 40 });
  assert.deepEqual(weekStats([], now), { played: 0, pct: 0 });
});

test('filters and days', () => {
  assert.equal(filterEntries(list, 'miss').length, 3);
  assert.equal(filterEntries(list, 'rush').length, 4);
  assert.equal(filterEntries(list, 'learn').length, 1);
  const days = byDay(list, ms => new Date(ms).toISOString().slice(0, 10));
  assert.equal(days[0].items[0].id, 'q1');
  assert.equal(days.reduce((a, d) => a + d.items.length, 0), 5);
});

test('the list keeps the newest ' + EGH_MAX, () => {
  const big = addEntries(Array.from({ length: EGH_MAX }, (_, i) => ({ id: 'x' + i, ok: true, at: i })), [{ id: 'new', ok: false, at: 1e12 }]);
  assert.equal(big.length, EGH_MAX);
  assert.equal(big[0].id, 'x1');
  assert.equal(big.at(-1).id, 'new');
});
