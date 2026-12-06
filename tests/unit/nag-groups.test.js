// v305 (Adrian): one sign per group on a move — move signs (!! ! !? ?! ? ??)
// and position signs (± = ∞ …) each allow only one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toggleNag } from '../../js/tree.js';

test('a new move sign replaces the old one, a position sign stays', () => {
  assert.deepEqual(toggleNag([1, 16], 2), [16, 2]);       // ! → ?, ± kept
  assert.deepEqual(toggleNag([2, 16], 10), [2, 10]);      // ± → =, ? kept
  assert.deepEqual(toggleNag([], 3), [3]);
});
test('tapping the sign that is on takes it off', () => {
  assert.deepEqual(toggleNag([5, 13], 5), [13]);
  assert.deepEqual(toggleNag([5, 13], 13), [5]);
});
test('a move with two signs of a group (an old PGN) is left with one', () => {
  assert.deepEqual(toggleNag([1, 3, 18], 4), [18, 4]);
});
