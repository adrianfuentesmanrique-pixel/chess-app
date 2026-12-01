// A teacher's own problems (v273): a base game → a puzzle the homework
// carries, and Sealed Moves reading one with no opening move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameToPuzzle, isCustom, CUSTOM_PREFIX } from '../../js/custom-puzzles.js';
import { calcMainLine } from '../../js/calc.js';

const PGN = `[Event "Problemas"]
[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]
[SetUp "1"]

1. Rd8# *`;

test('a game with a FEN and a main line becomes a problem the student starts', () => {
  const p = gameToPuzzle(PGN);
  assert.ok(p);
  assert.ok(p.id.startsWith(CUSTOM_PREFIX) && isCustom(p));
  assert.equal(p.fen, '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
  assert.deepEqual(p.moves, ['d1d8']);
  assert.equal(p.rating, 0);
  assert.deepEqual(p.themes, []);
});

test('the same problem always gets the same id; another answer another id', () => {
  assert.equal(gameToPuzzle(PGN).id, gameToPuzzle(PGN).id);
  const other = gameToPuzzle(PGN.replace('1. Rd8#', '1. Rd7'));
  assert.notEqual(other.id, gameToPuzzle(PGN).id);
});

test('a promotion keeps its piece; only the main line counts', () => {
  const p = gameToPuzzle(`[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8=Q (1. a8=N) 1... Kg6 *`);
  assert.deepEqual(p.moves, ['a7a8q', 'h7g6']);
});

test('a game with no moves is not a problem; a game from the start still is', () => {
  assert.equal(gameToPuzzle('[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]\n\n*'), null);
  const start = gameToPuzzle('1. e4 e5 *');
  assert.ok(start && start.moves.length === 2);
});

test('the app\'s own puzzles are not custom', () => {
  assert.equal(isCustom({ id: 'dXR5i' }), false);
  assert.equal(isCustom(null), false);
});

test('Sealed Moves: a custom problem has no lead and starts on the player\'s move', () => {
  const p = { ...gameToPuzzle(`[FEN "6k1/8/8/8/8/8/8/R5K1 w - - 0 1"]\n\n1. Ra8+ Kf7 2. Ra7+ *`), noLead: true };
  const main = calcMainLine(p);
  assert.equal(main.lead, null);
  assert.equal(main.fen, p.fen);
  assert.equal(main.turn, 'w');
  // The line ends on the player's move: 3 moves stay 3, an even line drops its last.
  assert.equal(main.line.length, 3);
  const even = calcMainLine({ ...gameToPuzzle(`[FEN "6k1/8/8/8/8/8/8/R5K1 w - - 0 1"]\n\n1. Ra8+ Kf7 *`), noLead: true });
  assert.equal(even.line.length, 1);
});

test('Sealed Moves: the app\'s puzzles still play their opening move', () => {
  const main = calcMainLine({ fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1', moves: ['g8h8', 'd1d8'] });
  assert.ok(main.lead);
  assert.equal(main.turn, 'w');
});
