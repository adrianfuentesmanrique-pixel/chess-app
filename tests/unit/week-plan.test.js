// Weekly plan (v289): goal, days, minutes, weak points → tasks that tick themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekStart, dayIndex, lowestDomain, buildPlan, note, progress, isDone } from '../../js/week-plan.js';

test('weeks start on Monday', () => {
  assert.equal(weekStart('2026-12-02'), '2026-11-30');   // a Wednesday
  assert.equal(weekStart('2026-12-06'), '2026-11-30');   // Sunday
  assert.equal(weekStart('2026-11-30'), '2026-11-30');
  assert.equal(dayIndex('2026-12-03'), 3);                // Thursday
});

const facts = { elos: { puzzle: 1400, opening: 1250, endgame: 1050, blindfold: 1300 }, weakTheme: 'fork', reviewDue: 8, treeWeak: null, lastRatio: null };

test('only the chosen days, within the minutes, the review first', () => {
  const p = buildPlan({ goal: 'elo', days: [0, 1, 3, 5, 6], minutes: 20 }, facts, '2026-11-30');
  assert.deepEqual(Object.keys(p.tasks).map(Number), [0, 1, 3, 5, 6]);
  for (const list of Object.values(p.tasks)) {
    assert.equal(list[0].kind, 'review');
    assert.equal(list[0].n, 5);
    assert.ok(list.reduce((s, x) => s + x.min, 0) <= 20);
  }
});

test('"raise my rating" leans on the lowest rating; its reason says so', () => {
  assert.deepEqual(lowestDomain(facts.elos), { domain: 'endgame', elo: 1050 });
  const p = buildPlan({ goal: 'elo', days: [0, 1, 2, 3, 4, 5, 6], minutes: 30 }, facts, '2026-11-30');
  const all = Object.values(p.tasks).flat();
  const end = all.filter(x => x.kind === 'endgame');
  assert.ok(end.length >= 3);
  assert.deepEqual(end[0].why, { k: 'lowest', domain: 'endgame', elo: 1050 });
  const pz = all.find(x => x.kind === 'puzzles');
  assert.equal(pz.theme, 'fork');
});

test('"endgames" is mostly endgames; a week left half done makes the next lighter', () => {
  const p = buildPlan({ goal: 'endgames', days: [0, 2, 4], minutes: 30 }, { ...facts, reviewDue: 0 }, '2026-11-30');
  const kinds = Object.values(p.tasks).flat().map(x => x.kind);
  assert.ok(kinds.filter(k => k === 'endgame').length >= 3);
  const light = buildPlan({ goal: 'tactics', days: [0], minutes: 40 }, { ...facts, reviewDue: 0, lastRatio: 0.3 }, '2026-11-30');
  assert.ok(light.tasks[0].reduce((s, x) => s + x.min, 0) <= 30);
});

test('tasks tick themselves; a themed puzzle task counts only its theme', () => {
  const p = buildPlan({ goal: 'tactics', days: [2], minutes: 20 }, { ...facts, reviewDue: 0 }, '2026-11-30');
  const pz = p.tasks[2].find(x => x.kind === 'puzzles');
  assert.equal(pz.theme, 'fork');
  assert.equal(note(p, 2, 'puzzles', { themes: ['pin'] }), null);
  assert.equal(pz.done, 0);
  for (let i = 0; i < 9; i++) note(p, 2, 'puzzles', { themes: ['fork'] });
  assert.equal(note(p, 2, 'puzzles', { themes: ['fork', 'short'] }), pz);
  assert.ok(isDone(pz));
  assert.equal(note(p, 4, 'puzzles', { themes: ['fork'] }), null);   // not a plan day
  const { done, total } = progress(p);
  assert.equal(done, 1); assert.equal(total, p.tasks[2].length);
});
