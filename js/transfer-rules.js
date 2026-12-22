// v399: the rules for moving everything from one place to another (the old
// Android app kept its data in Chrome, version 2 keeps its own) and for what
// the account merges. No DOM, no storage: tests/unit/transfer.test.js.
// js/transfer.js reads, writes and draws.
//
// One promise: bringing data in never takes anything away. A list gains what it
// lacked, a score keeps the higher number, a setting already made here stays.
import { mergeStreak } from './streak-rules.js';

// Progress that only ever grows: numbers keep the higher of the two, at any depth.
export const GROW_KEYS = ['activityLog', 'activeTime', 'guessBest', 'learnProgress', 'engineLevelsBeaten', 'bestDailyMissionStreak', 'mgStars'];
// The ones of those that travel with the account too (js/firebase.js): the
// season's days are counted from activityLog.
export const ACCOUNT_GROW_KEYS = ['activityLog', 'guessBest', 'learnProgress', 'engineLevelsBeaten', 'bestDailyMissionStreak'];
// Lists of items with an id.
const LIST_KEYS = ['puzzleMistakes', 'openingReview', 'readFolders', 'egHistory'];
// This phone's own, or a copy of something kept elsewhere: never moved.
const SKIP_KEYS = new Set(['pushSubId', 'pushSubLang', 'remindSynced', 'remindOn', 'widgetToken', 'widgetPending', 'studentsCache',
  'hwCounts', 'groupBadges', 'booksPersistAsked', 'dailyMissionsDate', 'dailyMissionsDone', 'accountNotice', 'missionLost', 'streakLost', 'rescueOffered']);
export const movable = key => !SKIP_KEYS.has(key) && !/^puzzleBand\d+$/.test(key);
// localStorage: the Lichess session is a password of sorts and stays behind. The width the app had (index.html) is this phone's.
export const movableLocal = key => !/lichess|firebase|torneosApi|ctc-app-width/i.test(key);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const empty = v => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);

// The higher of the two at every leaf.
export function grow(a, b) {
  if (a === undefined || a === null) return b;
  if (b === undefined || b === null) return a;
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;
  if (Array.isArray(a) && Array.isArray(b)) return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => grow(a[i], b[i]));
  if (isObj(a) && isObj(b)) {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = grow(a[k], b[k]);
    return out;
  }
  return a;
}

// The part of `mine` that is ahead of `theirs`, to send; undefined when none.
export function ahead(mine, theirs) {
  if (mine === undefined || mine === null) return undefined;
  if (theirs === undefined || theirs === null) return mine;
  if (isObj(mine) && isObj(theirs)) {
    const out = {};
    for (const k of Object.keys(mine)) { const v = ahead(mine[k], theirs[k]); if (v !== undefined) out[k] = v; }
    return Object.keys(out).length ? out : undefined;
  }
  const best = grow(mine, theirs);
  return JSON.stringify(best) === JSON.stringify(theirs) ? undefined : best;
}

const itemId = x => (isObj(x) && x.at != null ? `${x.id}@${x.at}` : isObj(x) && x.id != null ? String(x.id) : JSON.stringify(x));
export function joinLists(here, file) {
  const seen = new Set((here || []).map(itemId));
  return [...(here || []), ...(file || []).filter(x => !seen.has(itemId(x)))];
}

// What to write here, given everything here and everything in the file.
// `accountKeys`: the keys the signed-in account already answers for (empty when
// signed out). Returns only the keys that change.
export function mergeKv(here, file, { accountKeys = [] } = {}) {
  const out = {}, acc = new Set(accountKeys);
  // Signed out: the rating and its history go together, from whoever played more.
  const played = kv => +(kv.puzzleAttemptCount || 0) + +(kv.blindfoldAttemptCount || 0) + +(kv.calcAttemptCount || 0);
  const fileAhead = !acc.size && played(file) > played(here);
  // v414: signed in, a rating the file played on a LATER day than the account
  // comes in too, with its history and its count (Adrian, 2026-12-22: a player
  // trained in Chrome signed out on the 19th-20th, reached 2647, restored into
  // the app and kept the account's 2506 from the 17th). Domain = 'puzzle', …
  const lastDay = h => (Array.isArray(h) ? h.map(e => (e && e.date) || '').sort().pop() : '') || '';
  const newer = new Set(Object.keys(file).filter(k => /EloHistory$/.test(k) && lastDay(file[k]) > lastDay(here[k])).map(k => k.replace(/EloHistory$/, '')));
  const domainOf = k => (k.match(/^(\w+?)(Elo|EloHistory|AttemptCount)$/) || [])[1];
  for (const [k, v] of Object.entries(file)) {
    if (!movable(k) || empty(v)) continue;
    if (acc.has(k) && !newer.has(domainOf(k))) continue;
    if (acc.has(k)) {
      const mine = here[k];
      const next = /History$/.test(k) ? joinDays(mine, v) : /Count$/.test(k) ? grow(mine, v) : v;
      if (JSON.stringify(next) !== JSON.stringify(mine)) out[k] = next;
      continue;
    }
    if (['streakCount', 'streakLastDate', 'bestStreak', 'dailyMissionStreak', 'dailyMissionLastCompleteDate', 'baseLooks', 'favGames'].includes(k)) continue;
    const mine = here[k];
    let next = mine;
    if (GROW_KEYS.includes(k)) next = grow(mine, v);
    else if (LIST_KEYS.includes(k)) next = joinLists(Array.isArray(mine) ? mine : [], Array.isArray(v) ? v : []);
    else if (empty(mine)) next = v;
    else if (fileAhead && /(Elo|EloHistory|Count|Solved|Best\w*|Converted|Badges|chDone)$/.test(k)) next = typeof v === 'number' && !/Elo$/.test(k) ? grow(mine, v) : v;
    if (JSON.stringify(next) !== JSON.stringify(mine)) out[k] = next;
  }
  // v414: the flame too when signed in. mergeStreak keeps the later run and
  // joins the two when one carries straight on from the other, so it never
  // takes anything away from the account.
  const runs = [['dailyMissionStreak', 'dailyMissionLastCompleteDate', 'bestDailyMissionStreak'], ['streakCount', 'streakLastDate', 'bestStreak']];
  for (const [n, d, b] of runs) {
    if (!file[d]) continue;
    const m = mergeStreak({ count: here[n], lastDate: here[d], best: here[b] }, { count: file[n], lastDate: file[d], best: file[b] });
    for (const [k, v] of [[n, m.count], [d, m.lastDate], [b, m.best]]) if (v && v !== here[k]) out[k] = v;
  }
  return out;
}

// A rating history: one entry a day; the file's entry wins a day both have.
function joinDays(here, file) {
  const by = new Map();
  for (const e of [...(Array.isArray(here) ? here : []), ...(Array.isArray(file) ? file : [])]) if (e && e.date) by.set(e.date, e);
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Games of the file's base that this base does not have yet.
const gameKey = g => [g.white, g.black, g.date, g.result, String(g.pgn || '').replace(/\s+/g, ' ').trim()].join('|');
export function newGames(here, file) {
  const left = new Map();
  for (const g of here) left.set(gameKey(g), (left.get(gameKey(g)) || 0) + 1);
  return file.filter(g => { const k = gameKey(g), n = left.get(k) || 0; if (n) left.set(k, n - 1); return !n; });
}
export { gameKey };

// ── the file ──
// MAGIC, the header's length (10 digits), the header (JSON: { parts: [{ kind,
// size, … }] }), then the parts one after another. A PDF goes in as it is, so a
// shelf of books is copied without reading it into memory.
export const MAGIC = 'CTCBACKUP1\n';

export function packFile(info, parts) {
  const blobs = parts.map(p => (p.blob instanceof Blob ? p.blob : new Blob([JSON.stringify(p.data)])));
  const head = new Blob([JSON.stringify({ ...info, parts: parts.map((p, i) => ({ kind: p.kind, ...(p.meta ? { meta: p.meta } : {}), size: blobs[i].size })) })]);
  return new Blob([MAGIC, String(head.size).padStart(10, '0'), head, ...blobs], { type: 'application/octet-stream' });
}

export async function isBackupFile(file) {
  return (await file.slice(0, MAGIC.length).text()) === MAGIC;
}

// → { info, parts: [{ kind, meta, blob }] }. Throws 'not-backup' or, when the
// file was cut short (a copy that did not finish), 'incomplete'.
export async function unpackFile(file) {
  if (!await isBackupFile(file)) throw new Error('not-backup');
  const at = MAGIC.length + 10;
  const len = +(await file.slice(MAGIC.length, at).text());
  if (!(len > 0) || at + len > file.size) throw new Error('incomplete');
  const info = JSON.parse(await file.slice(at, at + len).text());
  let pos = at + len;
  const parts = info.parts.map(p => { const blob = file.slice(pos, pos + p.size, p.meta?.type || ''); pos += p.size; return { kind: p.kind, meta: p.meta, blob }; });
  if (pos !== file.size) throw new Error('incomplete');
  return { info, parts };
}
