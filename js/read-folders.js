// v308: folders on the Read shelf (Adrian: "group the books as per folder").
// A folder is { id, name, c, i } — its name, and a cover coloured and signed
// like a base's (BASE_COLORS / BASE_SIGNS in js/app.js). The list is kv
// 'readFolders' on this phone; a book is in a folder when its record carries
// `folder: <id>` (db.updateBookMeta). Pure helpers only, so they are tested.

export const FOLDER_NAME_MAX = 40;

// The name as it will be saved: trimmed, inner runs of spaces made one, cut to
// the limit. Empty means "not a name".
export function cleanFolderName(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, FOLDER_NAME_MAX).trim();
}

export function newFolder(name, look, now = Date.now()) {
  return { id: 'f' + now.toString(36), name: cleanFolderName(name), c: look.c, i: look.i };
}

// What the shelf shows. At the top level: every folder (with how many books it
// holds) and then the books in no folder. A book whose folder was deleted, or
// never existed, counts as in no folder. Inside a folder (`open` = its id):
// no folders, only its books. The books keep the order they came in (most
// recently opened first, from db.listBookSummaries).
export function shelfView(books, folders, open = null) {
  const ids = new Set(folders.map(f => f.id));
  const home = b => (b.folder && ids.has(b.folder) ? b.folder : null);
  if (open && ids.has(open)) return { folders: [], books: books.filter(b => home(b) === open) };
  return {
    folders: folders.map(f => ({ ...f, count: books.filter(b => home(b) === f.id).length })),
    books: books.filter(b => home(b) === null),
  };
}
