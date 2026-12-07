import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFolderName, newFolder, shelfView, FOLDER_NAME_MAX } from '../../js/read-folders.js';

test('cleanFolderName trims, squeezes spaces and caps the length', () => {
  assert.equal(cleanFolderName('  Aperturas   del  Rey '), 'Aperturas del Rey');
  assert.equal(cleanFolderName('   '), '');
  assert.equal(cleanFolderName(null), '');
  assert.equal(cleanFolderName('x'.repeat(60)).length, FOLDER_NAME_MAX);
});

test('newFolder keeps the look and a clean name', () => {
  const f = newFolder('  Openings ', { c: '#1d4e89', i: '♞' }, 1000);
  assert.deepEqual(f, { id: 'f' + (1000).toString(36), name: 'Openings', c: '#1d4e89', i: '♞' });
});

test('shelfView: folders with counts on top, loose books after', () => {
  const folders = [{ id: 'a', name: 'Openings' }, { id: 'b', name: 'Endgames' }];
  const books = [{ id: 1, folder: 'a' }, { id: 2 }, { id: 3, folder: 'gone' }, { id: 4, folder: 'a' }];
  const v = shelfView(books, folders);
  assert.deepEqual(v.folders.map(f => [f.id, f.count]), [['a', 2], ['b', 0]]);
  assert.deepEqual(v.books.map(b => b.id), [2, 3]);   // a deleted folder's book is loose
});

test('shelfView inside a folder shows only its books', () => {
  const folders = [{ id: 'a', name: 'Openings' }];
  const books = [{ id: 1, folder: 'a' }, { id: 2 }, { id: 4, folder: 'a' }];
  assert.deepEqual(shelfView(books, folders, 'a'), { folders: [], books: [{ id: 1, folder: 'a' }, { id: 4, folder: 'a' }] });
  // A folder that no longer exists opens the top level instead.
  assert.deepEqual(shelfView(books, folders, 'zz').books.map(b => b.id), [2]);
});
