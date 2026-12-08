import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortItems, folderAdded } from '../../js/sort-list.js';

const books = [
  { name: 'Ñandú', addedAt: 3 }, { name: 'ataque', addedAt: 1 }, { name: 'Book 10', addedAt: 4 }, { name: 'Book 2', addedAt: 2 },
];
const names = l => l.map(b => b.name);

test('A-Z and Z-A ignore case and read numbers as numbers', () => {
  assert.deepEqual(names(sortItems(books, 'az')), ['ataque', 'Book 2', 'Book 10', 'Ñandú']);
  assert.deepEqual(names(sortItems(books, 'za')), ['Ñandú', 'Book 10', 'Book 2', 'ataque']);
});

test('newest and oldest by the day added; recent keeps the given order', () => {
  assert.deepEqual(names(sortItems(books, 'new')), ['Book 10', 'Ñandú', 'Book 2', 'ataque']);
  assert.deepEqual(names(sortItems(books, 'old')), ['ataque', 'Book 2', 'Ñandú', 'Book 10']);
  assert.deepEqual(names(sortItems(books, 'recent')), names(books));
  assert.notEqual(sortItems(books, 'recent'), books);   // a copy, never the caller's list
});

test('custom keys, and a folder\'s date from its id', () => {
  const bases = [{ name: 'B', createdAt: 5 }, { name: 'A', createdAt: 9 }];
  assert.deepEqual(names(sortItems(bases, 'new', { added: b => b.createdAt })), ['A', 'B']);
  assert.equal(folderAdded({ id: 'f' + (123456).toString(36) }), 123456);
  assert.equal(folderAdded({ id: 'x' }), 0);
});
