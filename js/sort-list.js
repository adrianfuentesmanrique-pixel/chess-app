// v316 (Adrian: "a sort button in Read and Bases: A-Z, Z-A, oldest and newest
// by the day added"). Pure, so it is tested (tests/unit/sort-list.test.js).
// 'recent' (Read's default: the last book opened first) keeps the order the
// list came in. Names compare the way a person reads them: case and accents
// ignored, "Book 2" before "Book 10".

const coll = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export function sortItems(list, mode, { name = x => x.name, added = x => x.addedAt ?? 0 } = {}) {
  const a = [...list];
  const by = f => a.sort(f);
  if (mode === 'az') by((x, y) => coll.compare(name(x) || '', name(y) || ''));
  else if (mode === 'za') by((x, y) => coll.compare(name(y) || '', name(x) || ''));
  else if (mode === 'new') by((x, y) => (added(y) || 0) - (added(x) || 0));
  else if (mode === 'old') by((x, y) => (added(x) || 0) - (added(y) || 0));
  return a;
}

// When a folder was made: its id is 'f' + the time in base 36 (read-folders.js).
export const folderAdded = f => parseInt(String(f.id || '').slice(1), 36) || 0;
