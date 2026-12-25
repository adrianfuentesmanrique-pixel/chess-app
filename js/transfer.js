// v399 (Adrian, 2026-12-19): "Save everything" and "Bring it back". The Android
// app 1.x ran inside Chrome and kept its bases, books and progress in Chrome's
// storage. Version 2 is an app of its own with its own storage, so whoever
// updated found it empty; the old data is still in Chrome, where no app can
// reach it. So: the page opened in Chrome (?backup=1) writes one file with
// everything, and the app reads it. The same file moves a player to a new phone.
//
// The rules (what wins when both sides have something) are js/transfer-rules.js.
// Imports from js/app.js (cycle): every binding is only touched inside a function.
import * as db from './db.js';
import { t, tn } from './i18n.js';
import { NATIVE, NATIVE_IOS, NATIVE_ANDROID, nativeSaveBig, nativeShareSaved } from './native.js';
import { mergeMarks } from './read-marks.js';
import { $, modal, esc, toast, showScreen } from './app.js';
import { Auth, SYNCED_KEYS } from './firebase.js';
import { packFile, unpackFile, isBackupFile, mergeKv, movableLocal, newGames, gameKey, joinLists } from './transfer-rules.js';

export { isBackupFile };
const SITE = 'https://chesstrainingcenter.app/';
// Version 2 reached Google Play on this day: accounts older than it may have
// data in Chrome. The card on Home leaves by itself after NOTICE_UNTIL.
const V2_DAY = Date.parse('2026-12-20T00:00:00Z');
const NOTICE_UNTIL = Date.parse('2027-04-01T00:00:00Z');

const mb = n => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');

// What this place holds: { bases, games, books, bytes }.
export async function holdings() {
  const [bases, books, log] = await Promise.all([db.listBases(), db.listBookSummaries(), db.kvGet('activityLog', {})]);
  const full = bases.filter(b => b.count > 0);
  return { bases: full.length, games: full.reduce((n, b) => n + b.count, 0), books: books.length,
    bytes: books.reduce((n, b) => n + (b.size || 0), 0), days: Object.keys(log || {}).length };
}

export async function buildBackup() {
  const parts = [{ kind: 'kv', data: await db.kvAll() }];
  const local = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (movableLocal(k)) local[k] = localStorage.getItem(k); }
  parts.push({ kind: 'local', data: local });
  for (const b of await db.listBases()) {
    // `id` only ties the covers and the favourites to the base and its games.
    parts.push({ kind: 'base', meta: { id: b.id, name: b.name }, data: (await db.listGames(b.id)).map(({ baseId, ...g }) => g) });
  }
  parts.push({ kind: 'history', data: (await db.allHistoryGames()).map(({ id, ...g }) => g) });
  for (const s of await db.listBookSummaries()) {
    const rec = await db.getBook(s.id);
    if (!rec?.blob) continue;
    const { id, blob, ...meta } = rec;
    parts.push({ kind: 'book', meta: { ...meta, type: 'application/pdf' }, blob });
  }
  return packFile({ app: 'chess-training-center', type: 'everything', version: 1, exportedAt: Date.now(), uid: Auth.user?.uid || null }, parts);
}

const json = async p => JSON.parse(await p.blob.text());

// Reads a file in and joins it to what is here. Each part stands on its own: a
// book that does not fit is counted in `failed` and the rest still comes in.
// Doing it twice brings nothing twice.
export async function restoreBackup(file, onStep = () => {}) {
  const { info, parts } = await unpackFile(file);
  const got = { bases: 0, games: 0, books: 0, progress: false, failed: 0 };
  const of = k => parts.filter(p => p.kind === k);
  const total = parts.length; let n = 0;
  const step = () => onStep(++n / total);
  const fileKv = of('kv').length ? await json(of('kv')[0]) : {};

  // Progress: unless the file is another account's.
  const uid = Auth.user?.uid || null;
  if (!uid || !info.uid || info.uid === uid) {
    const changes = mergeKv(await db.kvAll(), fileKv, { accountKeys: uid ? SYNCED_KEYS : [] });
    for (const [k, v] of Object.entries(changes)) await db.kvSet(k, v);
    got.progress = Object.keys(changes).length > 0;
    for (const p of of('local')) {
      for (const [k, v] of Object.entries(await json(p))) if (movableLocal(k) && localStorage.getItem(k) === null) localStorage.setItem(k, v);
    }
  }
  step(); step();

  const looks = { ...(await db.kvGet('baseLooks', {}) || {}) }, fileFav = new Set((fileKv.favGames || []).map(String)), favs = [];
  for (const p of of('base')) {
    try {
      const games = await json(p), name = p.meta.name;
      const here = (await db.listBases()).find(b => b.name === name);
      // An empty base of the same name is the one the app makes on its first start.
      const id = here ? here.id : games.length || p.meta.name ? await db.createBase(name) : null;
      if (id == null) continue;
      const mine = here ? await db.listGames(id) : [];
      const add = newGames(mine, games);
      for (let i = 0; i < add.length; i += 500) {
        await db.addGamesBatch(add.slice(i, i + 500).map(({ id: _, ...g }) => ({ ...g, baseId: id })));
      }
      if (add.length) { got.games += add.length; got.bases++; }
      if (fileKv.baseLooks?.[p.meta.id] && !looks[id]) looks[id] = fileKv.baseLooks[p.meta.id];
      const starred = new Set(games.filter(g => fileFav.has(String(g.id))).map(gameKey));
      if (starred.size) for (const g of await db.listGames(id)) if (starred.has(gameKey(g))) favs.push(String(g.id));
    } catch (e) { console.error('[transfer] base', e); got.failed++; }
    step();
  }
  await db.kvSet('baseLooks', looks);
  if (favs.length) await db.kvSet('favGames', joinLists(await db.kvGet('favGames', []), favs));

  for (const p of of('history')) {
    try {
      const key = g => g.playedAt + '|' + (g.pgn || '');
      const have = new Set((await db.allHistoryGames()).map(key));
      for (const g of await json(p)) if (!have.has(key(g))) { await db.addHistoryGame(g); have.add(key(g)); }
    } catch (e) { console.error('[transfer] history', e); got.failed++; }
    step();
  }

  const shelf = await db.listBookSummaries();
  const folders = new Set(((await db.kvGet('readFolders', [])) || []).map(f => f.id));
  for (const p of of('book')) {
    try {
      const { type, ...meta } = p.meta;
      const same = shelf.find(b => b.size === meta.size && b.name === meta.name);
      if (same) {
        if ((meta.page || 1) > (same.page || 1)) await db.updateBookMeta(same.id, { page: meta.page });
        if (meta.bookmarks?.length) await db.updateBookMeta(same.id, { bookmarks: mergeMarks(same.bookmarks, meta.bookmarks) });
      }
      else {
        if (meta.folder && !folders.has(meta.folder)) delete meta.folder;
        // A real copy: a slice of the chosen file would point back at that file.
        await db.addBook({ ...meta, blob: new Blob([await p.blob.arrayBuffer()], { type }) });
        got.books++;
      }
    } catch (e) { console.error('[transfer] book', e); got.failed++; }
    step();
  }
  return got;
}

function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 600000);   // a shelf of books takes a while to write
}

const line = h => [h.bases && tn('tr_bases', h.bases), h.games && tn('tr_games', h.games), h.books && tn('tr_books', h.books), h.bytes && mb(h.bytes)].filter(Boolean).join(' · ');
const btn = (label, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = label; b.onclick = fn; return b; };

// ── saving (a browser, or the Android app from 2.0.2) ──
export function openSaveSheet() {
  return modal(async (box, close) => {
    box.classList.add('tr-sheet');
    const h = await holdings();
    const has = h.bases || h.books || h.days;
    box.innerHTML = `<h3>${esc(t(has ? 'tr_save_title' : 'tr_none_title'))}</h3>
      ${has ? `<p class="tr-found">${esc(line(h) || t('tr_only_progress'))}</p>` : ''}
      <p class="hint">${esc(t(has ? (NATIVE ? 'tr_save_text_app' : 'tr_save_text') : NATIVE ? 'backup_empty' : 'tr_none_text'))}</p>`;
    const acts = document.createElement('div'); acts.className = 'cap-actions';
    const done = btn(t('close'), 'cap-close', () => close(null));
    if (has) {
      const go = btn(t('tr_save_btn'), 'big stage-gold', async () => {
        go.disabled = true; go.textContent = t('tr_working');
        try {
          const d = new Date(), p = n => String(n).padStart(2, '0');
          const file = await buildBackup();
          const name = `chess-training-center-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.ctc`;
          if (NATIVE) await nativeSaveBig(file, name, f => { go.textContent = t('tr_working') + ' ' + Math.round(f * 100) + '%'; });
          else saveBlob(file, name);
          box.querySelector('h3').textContent = t('tr_saved_title');
          box.querySelector('.hint').textContent = t(NATIVE_IOS ? 'tr_saved_text_ios' : NATIVE ? 'tr_saved_text_app' : 'tr_saved_text').replace('{mb}', mb(file.size));
          go.remove();
          if (NATIVE) acts.prepend(btn(t('tr_share'), 'big stage-gold', () => nativeShareSaved(t('tr_share'))));
          else if (/Android/.test(navigator.userAgent)) {
            const back = btn(t('tr_open_app'), 'big stage-gold', () => {
              location.href = 'intent://chesstrainingcenter.app/?restore=1#Intent;scheme=https;package=com.chesstrainingcenter.app;end';
            });
            acts.prepend(back);
          }
        } catch (e) { console.error('[transfer] save', e); go.disabled = false; go.textContent = t('tr_save_btn'); toast(t(e.message === 'no-room' ? 'tr_no_room' : 'tr_save_failed'), 5000); }
      });
      acts.append(go);
    }
    acts.append(done); box.append(acts);
  });
}

// ── bringing it back ──
export function pickBackup(onFile) {
  const input = document.createElement('input');
  input.type = 'file'; input.style.display = 'none';   // no `accept`: Android greys out a .ctc file otherwise
  document.body.appendChild(input);
  input.addEventListener('change', () => { const f = input.files[0]; if (f) onFile(f); setTimeout(() => input.remove(), 0); });
  input.click();
}

export async function bringIn(file) {
  let bar = null;
  const sheet = modal(box => {
    box.classList.add('tr-sheet');
    box.innerHTML = `<h3>${esc(t('tr_bringing'))}</h3><div class="tr-bar"><i></i></div><p class="hint">${esc(t('tr_keep_open'))}</p>`;
    bar = box.querySelector('i');
  });
  let got = null, err = null;
  try { got = await restoreBackup(file, f => { if (bar) bar.style.width = Math.round(f * 100) + '%'; }); }
  catch (e) { console.error('[transfer] restore', e); err = e; }
  bar?.closest('.modal-back')?.click();
  await sheet;
  if (got && !got.failed) await db.kvSet('transferDone', true);
  const any = got && (got.games || got.books || got.progress);
  await modal((box, close) => {
    box.classList.add('tr-sheet');
    const text = err ? t(err.message === 'incomplete' ? 'tr_incomplete' : err.message === 'not-backup' ? 'restore_bad' : 'tr_failed')
      : any ? (line(got) || t('tr_only_progress')) : t('tr_nothing_new');
    box.innerHTML = `<h3>${esc(t(err ? 'tr_failed_title' : 'tr_done_title'))}</h3><p class="${err ? 'hint' : 'tr-found'}">${esc(text)}</p>
      ${got?.failed ? `<p class="hint">${esc(tn('tr_some_failed', got.failed))}</p>` : ''}`;
    const acts = document.createElement('div'); acts.className = 'cap-actions';
    acts.append(btn(t(err ? 'close' : 'tr_done_btn'), 'big stage-gold', () => close(null)));
    box.append(acts);
  });
  // Every screen keeps its own copy of what it read: start again from storage.
  // Not at once: closing the sheet takes its Back entry away 350 ms later
  // (syncInner in js/app.js), and that step back cancels a reload under way.
  if (any) {
    await new Promise(done => { addEventListener('popstate', () => setTimeout(done, 50), { once: true }); setTimeout(done, 1200); });
    location.reload();
  }
}

// In the app: the three steps.
export function openMoveSheet() {
  return modal((box, close) => {
    box.classList.add('tr-sheet');
    box.innerHTML = `<h3>${esc(t('tr_move_title'))}</h3><p class="hint">${esc(t('tr_move_text'))}</p>
      <ol class="tr-steps"><li>${esc(t('tr_step1'))}</li><li>${esc(t('tr_step2'))}</li><li>${esc(t('tr_step3'))}</li></ol>`;
    const acts = document.createElement('div'); acts.className = 'cap-actions';
    if (NATIVE_ANDROID) acts.append(btn(t('tr_open_chrome'), 'big stage-gold', () => window.CTCNative.openExternal('googlechrome://navigate?url=' + SITE + '?backup=1')));
    acts.append(btn(t('tr_pick'), NATIVE_ANDROID ? 'big' : 'big stage-gold', () => pickBackup(f => { close(null); bringIn(f); })),
      btn(t('close'), 'cap-close', () => close(null)));
    box.append(acts, Object.assign(document.createElement('p'), { className: 'hint tr-note', textContent: t('tr_note') }));
  });
}

export const Transfer = {
  // Home's card, only in the Android app, only for someone who may have left
  // data in Chrome: nothing in the bases and no books here, and an account
  // older than version 2 (or no account, which says nothing either way).
  async paintHome() {
    const el = $('home-move');
    if (!el) return;
    let show = NATIVE_ANDROID && Date.now() < NOTICE_UNTIL && !(await db.kvGet('transferDone', false));
    if (show && Auth.user) { const made = Date.parse(Auth.user.metadata?.creationTime); show = !(made >= V2_DAY); }
    if (show) { const h = await holdings(); show = !h.bases && !h.books; }
    el.classList.toggle('hidden', !show);
    if (!show || el.dataset.lang === document.documentElement.lang + t('tr_card_title')) return;
    el.dataset.lang = document.documentElement.lang + t('tr_card_title');
    el.innerHTML = `<button type="button" class="tr-x" aria-label="${esc(t('close'))}">✕</button><b>${esc(t('tr_card_title'))}</b><p>${esc(t('tr_card_text'))}</p>`;
    el.append(btn(t('tr_card_btn'), 'stage-gold', () => openMoveSheet()));
    el.querySelector('.tr-x').onclick = async () => { await db.kvSet('transferDone', true); el.classList.add('hidden'); toast(t('tr_later_hint'), 5000); };
  },

  // ?backup=1 (Chrome, sent by the app) and ?restore=1 (back in the app).
  // Returns true when it opened something: the first-run welcome then waits for
  // the next start, since the data may well bring the answer with it.
  boot() {
    const q = new URLSearchParams(location.search);
    const save = q.has('backup') && !NATIVE, back = q.has('restore');
    if (!save && !back) return false;
    history.replaceState(history.state, '', location.pathname);
    showScreen('home');
    if (save) openSaveSheet(); else openMoveSheet();
    return true;
  },
};
