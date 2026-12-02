// "Kael explica" (v286): what a move does, in chess words, from simple rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainMove, dangers, isSlip, factText, describe } from '../../js/move-explain.js';

const ks = facts => facts.map(f => f.k);

test('a knight fork of king and rook is a fork', () => {
  const f = explainMove('4k3/8/8/8/2r1N3/8/8/4K3 w - - 0 1', 'Nd6+');
  assert.equal(f[0].k, 'fork');
  assert.deepEqual([f[0].p1, f[0].p2], ['k', 'r']);
});

test('taking a defended pawn with the queen: a capture that hangs the queen', () => {
  const f = explainMove('4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1', 'Qxd5');
  assert.ok(ks(f).includes('capture'));
  assert.ok(ks(f).includes('hangs'));
  assert.ok(isSlip(f));
});

test('a back-rank mate is just mate', () => {
  assert.deepEqual(ks(explainMove('6k1/5ppp/8/8/8/8/8/3RK3 w - - 0 1', 'Rd8#')), ['mate']);
});

test('castling kingside, and a bishop pinning a knight to the king', () => {
  assert.ok(ks(explainMove('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'O-O')).includes('castle_k'));
  const pin = explainMove('4k3/8/2n5/8/B7/8/8/4K3 w - - 0 1', 'Bb5').find(f => f.k === 'pin');
  assert.ok(pin);
  assert.deepEqual([pin.p1, pin.sq1, pin.p2], ['n', 'c6', 'k']);
});

test('opening moves: a knight develops, a pawn takes the centre', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert.ok(ks(explainMove(start, 'Nf3')).includes('develop'));
  assert.ok(ks(explainMove(start, 'e4')).includes('center'));
});

test('a move that lets the other side mate at once is a slip', () => {
  // The Scholar's mate trap: 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#.
  const f = explainMove('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'Nf6');
  assert.equal(f[0].k, 'allows_mate');   // the slip is said first
  assert.ok(isSlip(f));
});

test('dangers: a mate the opponent threatens, and a piece that can be lost', () => {
  const d = dangers('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3');
  assert.equal(d[0].k, 'rival_mate');
  assert.equal(d[0].san, 'Qxf7#');
  const h = dangers('4k3/8/8/3p4/4Q3/8/8/4K3 w - - 0 1');
  assert.ok(h.some(x => x.k === 'hanging' && x.p === 'q' && x.sq === 'e4'));
});

test('the words: Spanish articles and terms, English terms', () => {
  assert.equal(factText({ k: 'capture', p: 'r', sq: 'c4' }, 'es'), 'Captura la torre de c4.');
  assert.equal(factText({ k: 'capture', p: 'n', sq: 'c4' }, 'es'), 'Captura el caballo de c4.');
  assert.equal(factText({ k: 'fork', p1: 'k', sq1: 'e8', p2: 'q', sq2: 'd8' }, 'en'), 'Fork: attacks the king on e8 and the queen on d8.');
  assert.equal(factText({ k: 'pin', p1: 'n', sq1: 'f6', p2: 'q' }, 'es'), 'Clava el caballo de f6 contra la dama.');
  assert.equal(factText({ k: 'promote', p: 'q' }, 'es'), 'Corona: el peón se convierte en una dama.');
  assert.equal(factText({ k: 'castle_k' }, 'en'), 'Castles kingside and brings the king to safety.');
  assert.deepEqual(describe([], 'es'), ['Jugada tranquila que mejora la posición.']);
});
