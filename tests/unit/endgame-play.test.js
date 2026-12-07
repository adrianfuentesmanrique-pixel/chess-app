import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENDGAMES } from '../../js/endgames-data.js';

// v308: a draw study names the side the player takes when it is not the side
// to move (the side that has to hold the draw; set from the tablebase).
test('`play` is only on draw studies, and only where it changes the side', () => {
  const marked = ENDGAMES.filter(e => 'play' in e);
  assert.equal(marked.length, 44);
  for (const e of marked) {
    assert.equal(e.result, 'draw', e.id);
    assert.ok(e.play === 'w' || e.play === 'b', e.id);
    assert.notEqual(e.play, e.fen.split(' ')[1], e.id);
  }
});

test('the defender plays: Philidor-type rook draws and queen-vs-pawn stalemate traps', () => {
  const by = id => ENDGAMES.find(e => e.id === id);
  assert.equal(by('r16').play, 'b');   // first-rank defence: the side with the lone rook
  assert.equal(by('q6').play, 'b');    // queen vs pawn: the pawn side finds the stalemate
  assert.equal(by('n1').play, undefined);   // knight vs pawn on the 7th: the knight holds, as it is to move
});
