// Mini-games (js/mg-rules.js, js/mg-levels.js): every level can be done, and
// the rules that decide stars hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../../js/mg-rules.js';
import { PLACE_LEVELS, HUNT_LEVELS, MEMORY_LEVELS, FLASH_LEVELS } from '../../js/mg-levels.js';

test('square names round-trip', () => {
  for (let i = 0; i < 64; i++) assert.equal(R.idx(R.name(i)), i);
  assert.equal(R.idx('a1'), 0); assert.equal(R.idx('h8'), 63);
});

test('every star hunt level can be done, from a safe start, with safe stars', () => {
  HUNT_LEVELS.forEach((lv, i) => {
    if (lv.tour) return;
    const pawns = (lv.pawns || []).map(R.idx), hit = R.pawnAttacks(pawns);
    assert.ok(!hit.has(R.idx(lv.start)) && !pawns.includes(R.idx(lv.start)), `level ${i + 1}: start`);
    for (const s of lv.stars) assert.ok(!hit.has(R.idx(s)) && !pawns.includes(R.idx(s)), `level ${i + 1}: star ${s}`);
    assert.ok(R.huntOptimal(lv) > 0, `level ${i + 1} cannot be done`);
  });
});

test('the knight tours can be done from their start', () => {
  for (const lv of HUNT_LEVELS.filter(l => l.tour)) {
    const path = R.solveTour(R.idx(lv.start), lv.tour);
    assert.ok(path && path.length === lv.tour * lv.tour, `tour ${lv.tour}`);
    assert.equal(new Set(path).size, path.length);
  }
  assert.equal(HUNT_LEVELS.at(-1).tour, 8, 'the last level is the whole board (Adrian)');
});

test('placement levels have an answer (queens with given squares, covers)', () => {
  // Eight queens through every given square: a column-by-column search.
  const queens = fixed => {
    const col = Array(8).fill(-1);
    for (const s of fixed) col[R.idx(s) % 8] = Math.floor(R.idx(s) / 8);
    const free = (c, r) => col.every((r2, c2) => c2 === c || r2 < 0 || (r2 !== r && Math.abs(r2 - r) !== Math.abs(c2 - c)));
    const go = c => c === 8 || (col[c] >= 0 ? free(c, col[c]) && go(c + 1)
      : [0, 1, 2, 3, 4, 5, 6, 7].some(r => { if (!free(c, r)) return false; col[c] = r; if (go(c + 1)) return true; col[c] = -1; return false; }));
    return go(0) ? col.map((r, c) => c + 8 * r) : null;
  };
  for (const lv of PLACE_LEVELS.filter(l => l.piece === 'q' && l.goal !== 'cover')) {
    const sol = queens(lv.fixed || []);
    assert.ok(sol && R.placeSolved(lv, sol), JSON.stringify(lv.fixed));
  }
  const known = {
    r: [0, 9, 18, 27, 36, 45, 54, 63],
    b: [0, 1, 2, 3, 4, 5, 6, 7, 57, 58, 59, 60, 61, 62],
    k: [0, 2, 4, 6, 16, 18, 20, 22, 32, 34, 36, 38, 48, 50, 52, 54],
    n: [...Array(64).keys()].filter(i => (i % 8 + Math.floor(i / 8)) % 2 === 0),
  };
  for (const lv of PLACE_LEVELS.filter(l => l.goal !== 'cover' && l.piece !== 'q')) {
    assert.ok(R.placeSolved(lv, known[lv.piece].slice(0, lv.count)), `${lv.count} ${lv.piece}`);
  }
  assert.ok(R.placeSolved({ piece: 'q', count: 5, goal: 'cover' }, ['a1', 'b1', 'f2', 'a5', 'e6'].map(R.idx)));
  const knights12 = ['c2', 'g3', 'f7', 'b6', 'c3', 'f3', 'f6', 'c6', 'd3', 'f4', 'e6', 'c5'].map(R.idx);
  assert.equal(R.covered('n', knights12).size, 64);
});

test('conflicts and covering', () => {
  assert.deepEqual([...R.conflicts('r', [R.idx('a1'), R.idx('a8')])].sort(), [0, 56]);
  assert.equal(R.conflicts('q', [R.idx('a1'), R.idx('b3')]).size, 0);
  assert.equal(R.conflicts('n', [R.idx('a1'), R.idx('b3')]).size, 2);
  assert.ok(!R.placeSolved({ piece: 'r', count: 8 }, [0, 9, 18]));
});

test('stars', () => {
  assert.equal(R.huntStars(5, 5), 3); assert.equal(R.huntStars(7, 5), 2); assert.equal(R.huntStars(12, 5), 1);
  assert.equal(R.tourStars(0), 3); assert.equal(R.tourStars(5), 2); assert.equal(R.tourStars(6), 1);
  assert.equal(R.placeStars(30, [40, 90], false), 3); assert.equal(R.placeStars(30, [40, 90], true), 2);
  assert.equal(R.placeStars(60, [40, 90], false), 2); assert.equal(R.placeStars(100, [40, 90], false), 1);
  assert.deepEqual([0, 1, 2, 3].map(R.memoryStars), [3, 2, 1, 0]);
  assert.deepEqual([7, 8, 15, 22].map(n => R.flashStars(n, [8, 15, 22])), [0, 1, 2, 3]);
});

test('memory: rebuilt positions are compared square by square', () => {
  const target = R.placementMap('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1');
  assert.deepEqual(target, { e5: 'bK', e2: 'wP', e1: 'wK' });
  assert.equal(R.memoryCheck(target, { ...target }).errors, 0);
  const r = R.memoryCheck(target, { e5: 'bK', e2: 'wN', h8: 'bQ' });
  assert.deepEqual(r.wrong.sort(), ['e2', 'h8']);
  assert.deepEqual(r.missing, ['e1']);
  assert.equal(R.mapToFen(target), '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1');
});

test('memory and flash levels are in order', () => {
  MEMORY_LEVELS.forEach((l, i) => i && assert.ok(l.pieces > MEMORY_LEVELS[i - 1].pieces));
  for (const l of FLASH_LEVELS) assert.ok(l.goals[0] < l.goals[1] && l.goals[1] < l.goals[2]);
});

test('Chess960 starting ranks follow the rules', () => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seen = new Set();
  for (let n = 0; n < 2000; n++) {
    const r = R.start960(rand);
    seen.add(r);
    assert.equal([...r].sort().join(''), 'BBKNNQRR');
    const b = [...r].map((p, i) => p === 'B' ? i % 2 : null).filter(x => x !== null);
    assert.notEqual(b[0], b[1], r);
    const k = r.indexOf('K');
    assert.ok(r.indexOf('R') < k && r.lastIndexOf('R') > k, r);
  }
  assert.ok(seen.size > 800, 'many different starts');
  assert.equal(R.shredderCastling({ w: { k: 7, q: 0 }, b: { k: 7, q: null } }), 'HAh');
  assert.equal(R.shredderCastling({ w: { k: null, q: null }, b: { k: null, q: null } }), '-');
});
