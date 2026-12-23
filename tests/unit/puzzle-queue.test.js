import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickQueued, pickNear, markSeen } from '../../js/puzzle-queue-rules.js';

const P = (id, rating) => ({ id, rating });

test('never-played puzzles come first, then the one played longest ago', () => {
  const list = [P('a', 1500), P('b', 1500), P('c', 1500)];
  const seen = {};
  markSeen(seen, 'a'); markSeen(seen, 'b');
  assert.equal(pickQueued(list, seen).id, 'c');
  markSeen(seen, 'c');
  assert.equal(pickQueued(list, seen).id, 'a');       // oldest
  markSeen(seen, 'a');
  assert.equal(pickQueued(list, seen).id, 'b');
});

test('playing through a range never repeats until all of it is done', () => {
  const list = Array.from({ length: 40 }, (_, i) => P('p' + i, 1400 + i));
  const seen = {}, got = [];
  for (let i = 0; i < 40; i++) { const p = pickNear(list, 1420, seen); got.push(p.id); markSeen(seen, p.id); }
  assert.equal(new Set(got).size, 40);
  // The 41st is the first one played.
  assert.equal(pickNear(list, 1420, seen).id, got[0]);
});

test('an unplayed puzzle a bit further away beats repeating, the level stays near', () => {
  const list = [P('near', 1500), P('mid', 1680), P('far', 2400)];
  const seen = {}; markSeen(seen, 'near');
  assert.equal(pickNear(list, 1500, seen, { w0: 100, wMax: 400 }).id, 'mid');
  markSeen(seen, 'mid');
  // 'far' is 900 away: past wMax, so the oldest near one comes back instead.
  assert.equal(pickNear(list, 1500, seen, { w0: 100, wMax: 400 }).id, 'near');
});

test('a rush-sized window keeps at least `min` puzzles', () => {
  const list = Array.from({ length: 100 }, (_, i) => P('r' + i, 900 + i * 5));
  const seen = {};
  const p = pickNear(list, 900, seen, { w0: 50, wMax: 400, min: 30, rnd: () => 0.999 });
  assert.ok(p.rating <= 900 + 200);
});

test('the store forgets the oldest past its cap', () => {
  const seen = {};
  for (let i = 0; i < 12; i++) markSeen(seen, 'x' + i, 10);
  assert.equal(Object.keys(seen).length - 1, 10);
  assert.equal(seen.x0, undefined); assert.equal(seen.x1, undefined);
  assert.equal(seen.x11, 12);
});
