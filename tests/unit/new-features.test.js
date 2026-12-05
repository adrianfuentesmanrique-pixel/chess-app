import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNews, NEWS } from '../../js/new-features.js';

test('every card shows, in order, and stays (nothing is removed by use)', () => {
  const N = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(pickNews(N).map(n => n.id), ['a', 'b', 'c']);
});
test('a teachers-only card shows only to a teacher', () => {
  const N = [{ id: 'x' }, { id: 't', teacherOnly: true }];
  assert.deepEqual(pickNews(N).map(n => n.id), ['x']);
  assert.deepEqual(pickNews(N, { teacher: true }).map(n => n.id), ['x', 't']);
});
test('every card has an id, a label and a colour, and ids are unique', () => {
  assert.equal(new Set(NEWS.map(n => n.id)).size, NEWS.length);
  for (const n of NEWS) assert.ok(n.id && n.tag && n.hue, n.id);
});
test('a season card shows only while its season runs (v301)', () => {
  const N = [{ id: 's', season: 'invierno' }, { id: 'x' }];
  assert.deepEqual(pickNews(N).map(n => n.id), ['x']);
  assert.deepEqual(pickNews(N, { season: 'invierno' }).map(n => n.id), ['s', 'x']);
  assert.deepEqual(pickNews(N, { season: 'primavera' }).map(n => n.id), ['x']);
});
