// Bookmarks in a book (Adrian 2026-12-25: one book read with several students,
// each needs to know where they are). A bookmark is { id, page, label, at } in
// the book record's `bookmarks` (db.updateBookMeta), so the full backup carries
// it. They never touch `page`: the book still reopens where it was left.
import * as db from './db.js';
import { t } from './i18n.js';
import { esc, modal, askText, askConfirm, sheet, toast } from './app.js';

export const MARK_MAX = 40;

export const sorted = marks => [...(marks || [])].sort((a, b) => a.page - b.page || a.at - b.at);

// The next bookmark after `page` (dir 1) or the one before it (dir -1).
export function neighbour(marks, page, dir) {
  const s = sorted(marks);
  return dir > 0 ? s.find(m => m.page > page) : s.reverse().find(m => m.page < page);
}

// The bookmarks on the pages from `first` to `last` (two-page view shows two).
export const onPages = (marks, first, last = first) => (marks || []).filter(m => m.page >= first && m.page <= last);

export const cleanLabel = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, MARK_MAX);

// Joins bookmarks from a backup into the ones here (same id = same bookmark).
export function mergeMarks(here, incoming) {
  const out = [...(here || [])];
  for (const m of incoming || []) if (m && m.id && !out.some(x => x.id === m.id)) out.push(m);
  return out;
}

const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ctx: { id, marks, page(), pageCount, go(n), changed() }. `marks` is the
// reader's own array, changed in place, then saved.
async function save(ctx) {
  await db.updateBookMeta(ctx.id, { bookmarks: ctx.marks.map(({ id, page, label, at }) => ({ id, page, label, at })) });
  ctx.changed();
}

async function askLabel(title, initial) {
  const v = await askText(esc(title), initial);
  return v == null ? null : cleanLabel(v);
}

export async function addMark(ctx) {
  const page = ctx.page();
  const label = await askLabel(t('read_mark_new_title').replace('{p}', page), '');
  if (label == null) return;
  ctx.marks.push({ id: newId(), page, label: label || t('read_mark_default').replace('{p}', page), at: Date.now() });
  await save(ctx);
  toast(t('read_mark_added').replace('{p}', page));
}

function markMenu(ctx, m) {
  const here = ctx.page();
  const items = [
    { label: '✏️ ' + t('read_mark_rename'), action: async () => {
      const label = await askLabel(t('read_mark_rename'), m.label);
      if (label) { m.label = label; await save(ctx); }
      openMarks(ctx);
    } },
  ];
  if (m.page !== here) items.push({ label: '📍 ' + t('read_mark_move').replace('{p}', here), action: async () => {
    m.page = here; m.at = Date.now(); await save(ctx);
    toast(t('read_mark_moved').replace('{p}', here));
    openMarks(ctx);
  } });
  items.push({ label: '🗑 ' + t('delete'), danger: true, action: async () => {
    if (await askConfirm(t('read_mark_delete_confirm').replace('{name}', esc(m.label)))) {
      ctx.marks.splice(ctx.marks.indexOf(m), 1); await save(ctx);
    }
    openMarks(ctx);
  } });
  sheet(items);
}

// The list: every bookmark by page, tap to go there; ‹ › step to the one
// before or after the page on screen; ⋯ renames, moves here or deletes.
export function openMarks(ctx) {
  return modal((box, close) => {
    const here = ctx.page();
    const list = sorted(ctx.marks);
    const prev = neighbour(ctx.marks, here, -1), next = neighbour(ctx.marks, here, 1);
    box.classList.add('rm-sheet');
    box.innerHTML =
      `<h3>${esc(t('read_marks'))}</h3>` +
      `<p class="hint">${esc(t('read_mark_here').replace('{p}', here).replace('{n}', ctx.pageCount))}</p>` +
      (list.length ? `<div class="rm-nav">
          <button type="button" class="btn rm-step" data-go="${prev ? prev.page : ''}" ${prev ? '' : 'disabled'}>‹ ${esc(t('read_mark_prev'))}</button>
          <button type="button" class="btn rm-step" data-go="${next ? next.page : ''}" ${next ? '' : 'disabled'}>${esc(t('read_mark_next'))} ›</button>
        </div>
        <ul class="rm-list">${list.map(m => `
          <li class="rm-item${m.page === here ? ' here' : ''}">
            <button type="button" class="rm-go" data-go="${m.page}">
              <i class="rm-ribbon" aria-hidden="true"></i>
              <span class="rm-txt"><b class="ellipsis">${esc(m.label)}</b><small>${esc(t('read_mark_page').replace('{p}', m.page))}${m.page === here ? ' · ' + esc(t('read_mark_on_screen')) : ''}</small></span>
            </button>
            <button type="button" class="rm-more" data-id="${esc(m.id)}" aria-label="${esc(t('read_mark_options'))}">⋯</button>
          </li>`).join('')}</ul>`
      : `<p class="rm-empty">${esc(t('read_marks_empty'))}</p>`);
    const acts = document.createElement('div');
    acts.className = 'cap-actions';
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'btn primary rm-add';
    add.textContent = '＋ ' + t('read_mark_add').replace('{p}', here);
    add.onclick = async () => { close(null); await addMark(ctx); };
    const done = document.createElement('button');
    done.type = 'button'; done.className = 'btn cap-close'; done.textContent = t('close');
    done.onclick = () => close(null);
    acts.append(add, done);
    box.append(acts);
    box.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
      const n = parseInt(b.dataset.go, 10);
      if (n) { close(null); ctx.go(n); }
    }));
    box.querySelectorAll('.rm-more').forEach(b => b.addEventListener('click', () => {
      const m = ctx.marks.find(x => x.id === b.dataset.id);
      if (m) { close(null); markMenu(ctx, m); }
    }));
  });
}
