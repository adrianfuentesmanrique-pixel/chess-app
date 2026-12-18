// Endgame Rush: other moves that keep the result count as solved (v385,
// players' reports: Ra6+ holding a draw, Bc6 winning a little slower).
import test from 'node:test';
import assert from 'node:assert/strict';
import { egrAccept } from '../../js/egr-accept.js';

test('a draw study: any move that still holds', () => {
  assert.equal(egrAccept('draw', 0, 0), true);
  assert.equal(egrAccept('draw', -60, 20), true);
  assert.equal(egrAccept('draw', -400, 0), false);
});

test('a win: a little slower is fine, much slower is not', () => {
  assert.equal(egrAccept('win', 9980, 9985), true);    // mate in 20 against mate in 15
  assert.equal(egrAccept('win', 9960, 9985), false);   // 25 moves slower
  assert.equal(egrAccept('win', 650, 9990), true);     // a big win against a quick mate
  assert.equal(egrAccept('win', 320, 9990), false);
  assert.equal(egrAccept('win', 520, 700), true);      // a clear win, a bit below
  assert.equal(egrAccept('win', 320, 900), false);
  assert.equal(egrAccept('win', 40, 60), true);        // the engine sees both alike
  assert.equal(egrAccept('win', 100, 600), false);     // no longer clearly winning
});
