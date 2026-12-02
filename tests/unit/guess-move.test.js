// "Adivina la jugada" (v290): the classic games are legal to the last move,
// the mates are mates, and the points add up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../vendor/chess.js';
import { CLASSIC_GAMES } from '../../js/classic-games.js';
import { plies, maxScore, scoreOf, grade } from '../../js/guess-move.js';

test('every classic game is legal move by move and ends as its result says', () => {
  const ids = new Set();
  for (const g of CLASSIC_GAMES) {
    assert.ok(!ids.has(g.id), g.id); ids.add(g.id);
    const list = plies(g);
    const c = new Chess();
    for (const p of list) { assert.equal(c.fen(), p.fen, g.id); c.move(p.san); }
    // The winner is the side you play, and the guessing starts after the opening.
    assert.equal(g.result, g.side === 'w' ? '1-0' : '0-1', g.id);
    assert.ok(list.filter(p => p.guess).length >= 3, g.id);
    assert.ok(g.story.es && g.story.en && g.event.es && g.event.en, g.id);
    if (c.isCheckmate()) assert.equal(c.turn() === 'w' ? '0-1' : '1-0', g.result, g.id);
  }
  // The famous finishes really are mate.
  for (const id of ['opera', 'immortal', 'evergreen', 'legal', 'reti', 'lasker-thomas']) {
    const c = new Chess(); for (const p of plies(CLASSIC_GAMES.find(g => g.id === id))) c.move(p.san);
    assert.ok(c.isCheckmate(), id);
  }
});

test('the Opera game: you play White from move 4, 14 moves to guess', () => {
  const list = plies(CLASSIC_GAMES.find(g => g.id === 'opera'));
  const mine = list.filter(p => p.guess);
  assert.equal(mine[0].san, 'dxe5');
  assert.equal(mine[mine.length - 1].san, 'Rd8#');
  assert.equal(mine.length, 14);
  assert.equal(maxScore(list), 42);
  assert.ok(list.every(p => !p.guess || p.color === 'w'));
});

test('points: the master\'s move 3 (1 after a hint), a good one 1 (0), a miss 0; the verdicts', () => {
  assert.equal(scoreOf('exact', false), 3);
  assert.equal(scoreOf('exact', true), 1);
  assert.equal(scoreOf('good', false), 1);
  assert.equal(scoreOf('good', true), 0);
  assert.equal(scoreOf('miss', false), 0);
  assert.equal(grade(0.9), 'gm'); assert.equal(grade(0.7), 'master'); assert.equal(grade(0.5), 'club'); assert.equal(grade(0.2), 'keep');
});
