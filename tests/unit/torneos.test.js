import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitPgn, parseGame, clocksAt, evalAt, evalPct, resultMarks, halfScore, pickRound, roundShort, isMatch, surname, groupItems, partLabel } from '../../js/torneos-rules.js';

// World Championship 2026, game 9, as the broadcast sends it (clocks, evals).
const WC9 = readFileSync(new URL('./fixtures/torneos-wc9.pgn', import.meta.url), 'utf8');

test('a broadcast game reads with its clocks and evaluations', () => {
  const games = splitPgn(WC9 + '\n\n\n' + WC9);
  assert.equal(games.length, 2);
  const g = parseGame(games[0]);
  assert.equal(g.white, 'Sindarov, Javokhir'); assert.equal(g.result, '1/2-1/2'); assert.equal(g.live, false);
  assert.equal(g.plies.length, 81);                 // 41. Rd3, then the draw
  assert.equal(g.plies.at(-1).san, 'Rd3');
  const c = clocksAt(g, g.plies.length - 1);
  assert.equal(c.w, '0:29:23'); assert.equal(c.b, '0:31:05');
  assert.equal(evalAt(g, g.plies.length - 1), 0);
  assert.equal(evalAt(g, -1), null);
});

test('a game in progress, a game with no moves yet', () => {
  const live = parseGame('[Event "x"]\n[White "A, B"]\n[Black "C"]\n[Result "*"]\n\n1. e4 { [%clk 0:15:00] } 1... e5 { [%eval 0.3] [%clk 0:14:58] } *');
  assert.equal(live.live, true); assert.equal(live.plies.length, 2);
  assert.deepEqual(clocksAt(live, 1), { w: '0:15:00', b: '0:14:58' });
  assert.equal(evalAt(live, 1), 0.3);
  assert.equal(parseGame('[Event "x"]\n[Result "*"]\n\n*').plies.length, 0);
  assert.equal(evalAt(parseGame('[Result "*"]\n\n1. e4 { [%eval #-3] } *'), 0), -10);
  assert.equal(surname('Carlsen, Magnus'), 'Carlsen'); assert.equal(surname('Nihal Sarin'), 'Nihal Sarin');
});

test('small helpers: results, scores, rounds, the evaluation bar', () => {
  assert.deepEqual(resultMarks('1/2-1/2'), ['½', '½']); assert.deepEqual(resultMarks('*'), ['', '']);
  assert.equal(halfScore(4.5), '4½'); assert.equal(halfScore(0.5), '½'); assert.equal(halfScore(0), '0'); assert.equal(halfScore(5), '5');
  const R = [{ id: 'a', finished: true }, { id: 'b', ongoing: true }, { id: 'c' }];
  assert.equal(pickRound(R).id, 'b');
  assert.equal(pickRound([{ id: 'a', finished: true }, { id: 'b', finished: true }, { id: 'c' }]).id, 'b');
  assert.equal(pickRound([{ id: 'a' }]).id, 'a'); assert.equal(pickRound([]), null);
  assert.equal(roundShort('Round 5'), 'R5'); assert.equal(roundShort('Game 10'), 'P10');
  assert.equal(isMatch({ info: { format: 'Match' } }), true); assert.equal(isMatch({ info: { format: '10-round Swiss' } }), false);
  assert.equal(evalPct(null), 50); assert.equal(evalPct(10), 95); assert.equal(evalPct(-10), 5);
});

test('Home strip: only an event whose round is being played', async () => {
  const { liveOne } = await import('../../js/torneos-rules.js');
  assert.equal(liveOne(null), null);
  assert.equal(liveOne({ active: [{ tour: { id: 'a' }, round: { ongoing: false } }] }), null);
  const d = { active: [{ tour: { id: 'a' }, round: { ongoing: false } }, { tour: { id: 'b' }, round: { ongoing: true, name: 'Round 3' } }] };
  assert.equal(liveOne(d).tour.id, 'b');
});

test('v427: the parts of one event share one card, in order; lone events stand alone', () => {
  const G = 'FIDE World Rapid & Blitz Championships 2026';
  const list = [
    { tour: { id: 'r1', name: G + ' | Rapid | Open | Boards 1-30' }, group: G },
    { tour: { id: 'x', name: 'Chessfestival Groningen 2026' }, group: null },
    { tour: { id: 'r2', name: G + ' | Rapid | Women' }, group: G },
    { tour: { id: 'b1', name: G + ' Blitz | Stage 1 | Open | Boards 1-30' }, group: G },
    { tour: { id: 'y', name: 'Ladder Legends' } },
  ];
  const g = groupItems(list);
  assert.deepEqual(g.map(x => x.items.map(b => b.tour.id)), [['r1', 'r2', 'b1'], ['x'], ['y']]);
  assert.equal(g[0].group, G);
  assert.equal(partLabel(list[0].tour.name, G), 'Rapid · Open');
  assert.equal(partLabel(list[2].tour.name, G), 'Rapid · Women');
  assert.equal(partLabel(list[3].tour.name, G), 'Blitz · Stage 1 · Open');
  assert.equal(partLabel('Other | Final', 'Nope'), 'Other · Final');
  assert.deepEqual(groupItems(null), []);
});
