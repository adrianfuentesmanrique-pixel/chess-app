// "Mi árbol" (v288): my moves and theirs, how often, how I score; practice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTree, movesAt, isWeak, practiceLine, signOf, gamesIn, START } from '../../js/opening-tree.js';

const G = (pgn, color, outcome) => ({ pgn, color, outcome });
const games = [
  G('1. e4 c5 2. Nf3 d6 3. d4 *', 'w', 'loss'),
  G('1. e4 c5 2. Nf3 d6 3. d4 *', 'w', 'loss'),
  G('1. e4 c5 2. Nf3 d6 3. Bb5+ *', 'w', 'win'),
  G('1. e4 c5 2. Nf3 Nc6 *', 'w', 'win'),
  G('1. e4 e5 2. Nf3 *', 'w', 'draw'),
  G('1. d4 d5 *', 'b', 'win'),            // a Black game: not in White's tree
];

test('the tree counts my moves and theirs, with my score', () => {
  const tree = buildTree(games, 'w');
  assert.equal(gamesIn(tree), 5);
  const first = movesAt(tree, START);
  assert.deepEqual(first.map(r => [r.san, r.n]), [['e4', 5]]);
  const afterE4 = movesAt(tree, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  assert.deepEqual(afterE4.map(r => [r.san, r.n]), [['c5', 4], ['e5', 1]]);
  const afterD6 = movesAt(tree, 'rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3');
  assert.equal(afterD6[0].san, 'd4');          // the most frequent is my move
  assert.equal(afterD6[0].pct, 0);
  assert.equal(afterD6[1].uci, 'f1b5');
});

test('a reply I meet 3 times and score under 40% against is a weak spot', () => {
  const tree = buildTree(games, 'w');
  const replies = movesAt(tree, 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
  const d6 = replies.find(r => r.san === 'd6');
  assert.equal(d6.n, 3);
  assert.ok(isWeak(d6));
  assert.ok(!isWeak(replies.find(r => r.san === 'Nc6')));
});

test('practice: my most frequent move, their moves by frequency, ends on my move', () => {
  const tree = buildTree(games, 'w');
  const line = practiceLine(tree, 'w', () => 0);   // always the first (most met) reply
  assert.deepEqual(line.map(x => x.san), ['e4', 'c5', 'Nf3', 'd6', 'd4']);
  assert.ok(line[line.length - 1].mine);
  assert.deepEqual(line.filter(x => x.mine).map(x => x.san), ['e4', 'Nf3', 'd4']);
});

test('the signs: ?? ? ?! by what the move cost', () => {
  assert.equal(signOf(350), '??');
  assert.equal(signOf(150), '?');
  assert.equal(signOf(60), '?!');
  assert.equal(signOf(20), '');
});
