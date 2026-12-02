// Spaced review (v284): 1, 3, 7, 21 days; a miss starts over; learned at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTERVALS, addDays, scheduleMiss, scheduleSolve, isDue, dueItems, nextDue } from '../../js/review-schedule.js';

const T = '2026-12-02';

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
});

test('a miss starts the item over, due tomorrow', () => {
  assert.deepEqual(scheduleMiss({ id: 'a', step: 2, due: '2026-11-01' }, T), { id: 'a', step: 0, due: '2026-12-03' });
});

test('clean solves walk the steps 1 → 3 → 7 → 21 days, then it is learned', () => {
  let it = scheduleMiss({ id: 'a' }, T);
  let day = it.due;
  const gaps = [];
  for (let i = 0; i < INTERVALS.length - 1; i++) {
    const next = scheduleSolve(it, day);
    gaps.push((new Date(next.due) - new Date(day)) / 864e5);
    it = next; day = it.due;
  }
  assert.deepEqual(gaps, [3, 7, 21]);
  assert.equal(scheduleSolve(it, day), null);
});

test('solving an item that is not due yet changes nothing', () => {
  const it = { id: 'a', step: 1, due: '2026-12-05' };
  assert.equal(scheduleSolve(it, T), it);
});

test('an item saved before v284 (no step, no due) is due, and moves on', () => {
  assert.ok(isDue({ id: 'old' }, T));
  assert.deepEqual(scheduleSolve({ id: 'old' }, T), { id: 'old', step: 1, due: '2026-12-05' });
});

test('due items, the longest waiting first; the next date', () => {
  const list = [{ id: 'b', due: '2026-12-01' }, { id: 'c', due: '2026-12-09' }, { id: 'a', due: '2026-11-20' }, { id: 'old' }];
  assert.deepEqual(dueItems(list, T).map(x => x.id), ['old', 'a', 'b']);
  assert.equal(nextDue(list), '2026-11-20');
  assert.equal(nextDue([]), null);
});
