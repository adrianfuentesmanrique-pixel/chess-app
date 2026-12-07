import { test } from 'node:test';
import assert from 'node:assert/strict';
import { welcomeChips, welcomeFace } from '../../js/home.js';

test('the first shortcut is the next mission to do, then the challenges', () => {
  assert.deepEqual(welcomeChips({}), ['puzzle', 'plan']);
  assert.deepEqual(welcomeChips({ puzzle: true }), ['play', 'plan']);
  assert.deepEqual(welcomeChips({ puzzle: true, play: true }), ['opening', 'plan']);
  assert.deepEqual(welcomeChips({ play: true }), ['puzzle', 'plan']);
  assert.deepEqual(welcomeChips({ puzzle: true, play: true, opening: true }), ['challenges', 'plan']);
});

test("Kael's face follows his line", () => {
  assert.equal(welcomeFace('alldone'), 'proud');
  assert.equal(welcomeFace('pending'), 'encouraging');
  assert.equal(welcomeFace('welcome'), 'welcome');
});
