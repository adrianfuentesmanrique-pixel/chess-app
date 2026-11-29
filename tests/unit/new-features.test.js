import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNew } from '../../js/new-features.js';

const F = [{ id: 'a', doneKey: 'aBest' }, { id: 'b' }, { id: 'c', doneKey: 'cBest' }];

test('every feature not tried, oldest first', () => {
  assert.deepEqual(pickNew(F, []).map(f => f.id), ['a', 'b', 'c']);
});
test('a tried feature leaves the carousel', () => {
  assert.deepEqual(pickNew(F, ['b']).map(f => f.id), ['a', 'c']);
});
test('a feature already used before the carousel (its doneKey set) counts as tried', () => {
  assert.deepEqual(pickNew(F, [], { aBest: 12, cBest: 0 }).map(f => f.id), ['b', 'c']);
});
test('nothing new: an empty list', () => {
  assert.deepEqual(pickNew(F, ['a', 'b', 'c']), []);
});
