// v390 (Adrian): the history of the endgames played — in Endgame Rush and in
// Learn's practice — and the ones still "to review". The rules only: no DOM,
// no storage, so they run under node --test (tests/unit/eg-history.test.js).
// js/eg-history-ui.js stores the list (kv 'egHistory') and draws it.
//
// An entry: { id, ok, at (ms), src: 'rush3' | 'rush5' | 'learn', my?, best? }
// (my / best: the SAN of the move that missed and of the book's move).

export const EGH_KEY = 'egHistory';
export const EGH_MAX = 400;   // ~ a month of daily rushes; oldest go first

export function addEntries(list, entries) {
  const all = [...(Array.isArray(list) ? list : []), ...entries];
  return all.slice(-EGH_MAX);
}

// The endgames whose LAST try was a miss: newest first, one entry each.
export function toReview(list) {
  const last = new Map();
  for (const e of list || []) last.set(e.id, e);
  return [...last.values()].filter(e => !e.ok).sort((a, b) => b.at - a.at);
}

// The last 7 days: how many played, and the share solved (0..100).
export function weekStats(list, now = Date.now()) {
  const week = (list || []).filter(e => now - e.at < 7 * 864e5);
  const ok = week.filter(e => e.ok).length;
  return { played: week.length, pct: week.length ? Math.round(ok / week.length * 100) : 0 };
}

// What a filter chip keeps.
export function filterEntries(list, f) {
  const l = list || [];
  if (f === 'miss') return l.filter(e => !e.ok);
  if (f === 'rush') return l.filter(e => String(e.src).startsWith('rush'));
  if (f === 'learn') return l.filter(e => e.src === 'learn');
  return l;
}

// Newest first, grouped by the player's calendar day: [{ day: 'YYYY-MM-DD', items }].
export function byDay(list, dayOf) {
  const out = [];
  for (const e of [...(list || [])].sort((a, b) => b.at - a.at)) {
    const day = dayOf(e.at);
    if (!out.length || out[out.length - 1].day !== day) out.push({ day, items: [] });
    out[out.length - 1].items.push(e);
  }
  return out;
}

// v395: the history follows the account (js/firebase.js LIST_MERGE_KEYS).
// Two phones each add to it, so it is merged, never replaced: one entry per
// (endgame, moment, source). clean() keeps only the stored fields (Firestore
// refuses undefined).
const keyOf = e => `${e.id}|${e.at}|${e.src}`;
export function cleanEntry(e) {
  const o = { id: String(e.id), ok: !!e.ok, at: +e.at || 0, src: String(e.src || '') };
  if (typeof e.my === 'string') o.my = e.my;
  if (typeof e.best === 'string') o.best = e.best;
  return o;
}
export function mergeHistory(a, b) {
  const m = new Map();
  for (const e of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (e && e.id != null) m.set(keyOf(e), cleanEntry(e));
  }
  return [...m.values()].sort((x, y) => x.at - y.at).slice(-EGH_MAX);
}
// The entries of `list` that `known` does not have yet.
export function newerEntries(list, known) {
  const k = new Set((Array.isArray(known) ? known : []).map(keyOf));
  return (Array.isArray(list) ? list : []).filter(e => e && e.id != null && !k.has(keyOf(e))).map(cleanEntry);
}
