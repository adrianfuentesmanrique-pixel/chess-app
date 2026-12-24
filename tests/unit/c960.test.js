// v434: Chess960 rules for game trees (js/c960.js, js/tree.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chess.js';
import { random960Fen, initialRights, loseRights, castle, castleWing, engineFen, engineCastleWing, threefold, plainFen } from '../../js/c960.js';
import { GameTree, parsePgn } from '../../js/tree.js';

// King f1 between rooks e1 and g1: O-O is legal at once, O-O-O is blocked.
const FEN = 'bqnbrkrn/pppppppp/8/8/8/8/PPPPPPPP/BQNBRKRN w - - 0 1';

test('random start positions are legal and give full rights', () => {
  for (let i = 0; i < 200; i++) {
    const fen = random960Fen();
    assert.doesNotThrow(() => new Chess(fen));
    const r = initialRights(fen);
    for (const c of ['w', 'b']) {
      assert.ok(r[c].q < r[c].K && r[c].K < r[c].k, fen);
    }
  }
});

test('castling: king to g, rook to f; blocked wing refused', () => {
  const r = initialRights(FEN);
  assert.deepEqual(r.w, { K: 5, q: 4, k: 6 });
  const c = castle(FEN, r, 'k');
  assert.equal(c.san, 'O-O');
  assert.equal(c.fen.split(' ')[0].split('/')[7], 'BQNBRRKN');
  assert.equal(c.from, 'f1'); assert.equal(c.to, 'g1');
  assert.equal(castle(FEN, r, 'q'), null);
});

test('rights go when the king or that rook moves or is taken', () => {
  const r = initialRights(FEN);
  assert.deepEqual(loseRights(r, 'f1', 'f2').w, { K: 5, q: null, k: null });
  assert.deepEqual(loseRights(r, 'g1', 'g2').w, { K: 5, q: 4, k: null });
  assert.deepEqual(loseRights(r, 'a7', 'e1').w, { K: 5, q: null, k: 6 });
});

test('no castling out of, through or into check', () => {
  // A black rook on f8 with the f-file open checks the king on f1.
  const fen = '4kr2/8/8/8/8/8/8/4RKR1 w - - 0 1';
  const r = { w: { K: 5, q: 4, k: 6 }, b: { K: null, q: null, k: null } };
  assert.equal(castle(fen, r, 'k'), null);
  // A black rook on g8 attacks g1, where the king would land.
  const fen2 = '4k1r1/8/8/8/8/8/8/4RKR1 w - - 0 1';
  assert.equal(castle(fen2, r, 'k'), null);
});

test('SAN, engine FEN and the engine castling king-onto-rook', () => {
  assert.equal(castleWing('O-O+'), 'k');
  assert.equal(castleWing('0-0-0'), 'q');
  assert.equal(castleWing('Nf3'), null);
  const r = initialRights(FEN);
  assert.equal(engineFen(FEN, r).split(' ')[2], 'GEge');
  assert.equal(engineCastleWing(FEN, r, 'f1g1'), 'k');
  assert.equal(engineCastleWing(FEN, r, 'f1f2'), null);
  assert.equal(plainFen('x w GEge - 0 1'), 'x w - - 0 1');
});

test('threefold repetition along a line', () => {
  const a = 'k7/8/8/8/8/8/8/K7 w - - 0 1', b = 'k7/8/8/8/8/8/8/1K6 b - - 1 1';
  assert.equal(threefold([a, b, a, b]), false);
  assert.equal(threefold([a, b, a, b, a]), true);
});

test('a Chess960 tree castles, writes a Chess960 PGN and reads it back', () => {
  const tree = new GameTree(FEN);
  tree.chess960 = true;
  assert.ok(tree.play('e4'));
  assert.ok(tree.play('O-O'));          // Black castles too: king f8 -> g8
  assert.ok(tree.play('O-O'));          // ...White, from the same start
  assert.equal(tree.play('O-O'), null); // Black has castled already
  const pgn = tree.toPgn();
  assert.match(pgn, /\[Variant "Chess960"\]/);
  assert.match(pgn, /\[FEN "bqnbrkrn\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/BQNBRKRN w GEge - 0 1"\]/);
  const back = parsePgn(pgn);
  assert.equal(back.chess960, true);
  assert.equal(back.startFen, FEN);
  const sans = []; let n = back.root;
  while (n.children[0]) { n = n.children[0]; sans.push(n.san); }
  assert.deepEqual(sans, ['e4', 'O-O', 'O-O']);
  assert.equal(n.fen, tree.current.fen);
});

test('an ordinary tree is untouched: no O-O without the flag', () => {
  const tree = new GameTree(FEN);
  assert.equal(tree.play('O-O'), null);
  assert.doesNotMatch(tree.toPgn(), /Variant/);
});
