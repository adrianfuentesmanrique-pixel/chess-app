import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomPlan, scheduleFromPlan, addMinutes, hours, nowOrNext, fmtDur, minutesBetween, endOf, sortBlocks, note, progress, isDone, buildPlan } from '../../js/week-plan.js';

const SCHED = {
  0: [{ id: 'a', kind: 'opening', min: 120, start: '14:00', line: { o: 1, l: 2, name: 'Sicilian Defense: Najdorf Variation' } }, { id: 'b', kind: 'endgame', min: 120, start: '08:00' }],
  5: [{ id: 'c', kind: 'puzzles', min: 120, start: null, theme: 'fork' }, { id: 'd', kind: 'other', min: 60, start: null, note: 'Club' }],
};

test('durations and hours read as people say them', () => {
  assert.equal(fmtDur(45), '45 min'); assert.equal(fmtDur(60), '1 h'); assert.equal(fmtDur(90), '1 h 30'); assert.equal(fmtDur(600), '10 h');
  assert.equal(minutesBetween('14:00', '16:00'), 120); assert.equal(minutesBetween('23:00', '01:00'), 120);
  assert.equal(endOf('08:00', 150), '10:30');
});

test('a schedule becomes the week: blocks by hour, as many hours as wanted', () => {
  const p = buildCustomPlan(SCHED, '2026-11-30');
  assert.deepEqual(p.days, [0, 5]);
  assert.deepEqual(p.tasks[0].map(x => x.start), ['08:00', '14:00']);
  assert.equal(hours(p).totalMin, 420);
  assert.equal(progress(p).total, 4);
});

test('time studied fills the blocks of its kind; puzzles solved do not tick a time block', () => {
  const p = buildCustomPlan(SCHED, '2026-11-30');
  assert.equal(note(p, 5, 'puzzles', { themes: ['fork'] }), null);
  assert.equal(p.tasks[5][0].done, 0);
  assert.equal(addMinutes(p, 5, 'puzzles', 100), null);
  assert.equal(p.tasks[5][0].done, 100);
  const fin = addMinutes(p, 5, 'puzzles', 30);
  assert.equal(fin.block, 'c'); assert.ok(isDone(p.tasks[5][0]));
  assert.equal(hours(p).doneMin, 120);
});

test('now or next: the block whose hour is on, else the next one', () => {
  const p = buildCustomPlan(SCHED, '2026-11-30');
  assert.equal(nowOrNext(p.tasks[0], '09:00').block.kind, 'endgame'); assert.equal(nowOrNext(p.tasks[0], '09:00').now, true);
  assert.equal(nowOrNext(p.tasks[0], '11:00').block.kind, 'opening'); assert.equal(nowOrNext(p.tasks[0], '11:00').now, false);
  assert.equal(nowOrNext(p.tasks[5], '11:00').block.kind, 'puzzles');
});

test("Kael's plan can be turned into a schedule to change", () => {
  const kael = buildPlan({ goal: 'tactics', days: [0, 2], minutes: 30 }, { elos: {}, reviewDue: 0, weakTheme: 'pin' }, '2026-11-30');
  const s = scheduleFromPlan(kael);
  assert.deepEqual(Object.keys(s), ['0', '2']);
  assert.equal(s[0].reduce((a, x) => a + x.min, 0), kael.tasks[0].reduce((a, x) => a + x.min, 0));
  assert.ok(s[0].some(x => x.theme === 'pin'));
  assert.equal(sortBlocks([{ start: null }, { start: '10:00' }])[0].start, '10:00');
});

import { cleanSchedule, weekEntry, mergeProgress, pctOf } from '../../js/week-plan.js';
test('a teacher schedule from the server is cleaned', () => {
  const s = cleanSchedule({ 0: [{ id: 'a1', kind: 'endgame', min: 120, start: '08:00', evil: 1 }, { kind: 'hack', min: 30 }, { id: 'x', kind: 'book', min: 45, start: '25:00', book: { id: 9, title: 'Mi sistema' } }],
    2: 'no', 7: [{ kind: 'play', min: 30 }], 5: [{ id: 'b', kind: 'opening', min: 9999 }] });
  assert.deepEqual(Object.keys(s), ['0']);
  assert.deepEqual(s[0][0], { id: 'a1', kind: 'endgame', min: 120, start: '08:00' });
  assert.deepEqual(s[0][1], { id: 'x', kind: 'book', min: 45, start: null, book: { title: 'Mi sistema' } });
});
test('the week entry the teacher sees, and the 6 weeks kept', () => {
  const plan = buildCustomPlan({ 1: [{ id: 'a', kind: 'puzzles', min: 60, start: null }], 3: [{ id: 'b', kind: 'endgame', min: 30, start: '08:00' }] }, '2026-11-30');
  addMinutes(plan, 1, 'puzzles', 45);
  const e = weekEntry(plan);
  assert.equal(e.done, 45); assert.equal(e.total, 90);
  assert.deepEqual(e.m, { '1|a': 45 }); assert.equal(e.days[1], 45); assert.equal(e.tot[3], 30);
  assert.equal(pctOf(e), 50);
  let p = {};
  for (let i = 1; i <= 8; i++) p = mergeProgress(p, `2026-10-0${i}`, { done: i });
  assert.deepEqual(Object.keys(p), ['2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08']);
});
