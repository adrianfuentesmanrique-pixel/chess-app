// v361: favourites (Adrian, 2026-12-15) — a gold star on endgames (Learn),
// openings (Openings library) and games in my bases, so each list can be
// narrowed to them and the homework pickers can offer them first.
//
// Endgames and openings are kept by their stable ids (endgame id, opening
// name) and synced with the account (SYNCED_KEYS in js/firebase.js). Base
// games are kept on this device only: their ids are IndexedDB numbers that
// mean nothing on another phone, like the bases themselves.
import * as db from './db.js';
import { t } from './i18n.js';

const KEYS = { endgame: 'favEndgames', opening: 'favOpenings', game: 'favGames' };
const sets = { endgame: new Set(), opening: new Set(), game: new Set() };

export const Fav = {
  // Call at start and after a sign-in replaced the synced keys.
  async load() {
    for (const k of Object.keys(KEYS)) {
      const v = await db.kvGet(KEYS[k], []);
      sets[k] = new Set(Array.isArray(v) ? v.map(String) : []);
    }
  },
  has(kind, id) { return sets[kind].has(String(id)); },
  count(kind) { return sets[kind].size; },
  // Flips the star; resolves to the new state.
  toggle(kind, id) {
    const s = sets[kind], k = String(id);
    const on = !s.has(k);
    if (on) s.add(k); else s.delete(k);
    db.kvSet(KEYS[kind], [...s]);
    return on;
  },
  // A deleted game takes its star with it.
  forget(kind, id) {
    if (sets[kind].delete(String(id))) db.kvSet(KEYS[kind], [...sets[kind]]);
  },
};

// The star inside a list row. It is a span (a row is a <button>, and buttons
// cannot nest); the list's click handler calls onStarClick first.
export function starHtml(kind, id) {
  const on = Fav.has(kind, id);
  return `<span class="fav-star${on ? ' on' : ''}" role="button" tabindex="0" data-fav="${kind}" data-fav-id="${String(id).replace(/"/g, '&quot;')}"`
    + ` aria-pressed="${on}" aria-label="${t(on ? 'fav_remove' : 'fav_add')}">★</span>`;
}

// For a click anywhere in a list: if it hit a star, flip it, repaint the star
// and return true (the row must NOT open). `after` runs with the new state.
export function onStarClick(e, after) {
  const s = e.target.closest('.fav-star');
  if (!s) return false;
  e.preventDefault();
  e.stopPropagation();
  const on = Fav.toggle(s.dataset.fav, s.dataset.favId);
  s.classList.toggle('on', on);
  s.setAttribute('aria-pressed', String(on));
  s.setAttribute('aria-label', t(on ? 'fav_remove' : 'fav_add'));
  if (after) after(on);
  return true;
}
