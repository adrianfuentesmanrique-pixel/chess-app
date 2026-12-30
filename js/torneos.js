// Torneos (v303, Adrian 2026-12-05): the world's top events, live. The list,
// one event (games / standings / info), one game (board, clocks, evaluation,
// step through it, open it in Analysis). Menu: Comunidad, under Clase.
// v337 (Adrian, 2026-12-09, design B): the game is a real board with the
// Analysis move list. Your own moves become YOUR variations (node.official
// false, drawn apart); the players' moves stay the main line, and new live
// moves always join it. 🖥 runs the engine; DIRECTO goes back to the live move.
//
// Everything comes from OUR Worker (tools/torneos/worker.js), never from
// Lichess directly: TORNEOS_API. A live round is asked again every 20 s while
// it is on screen. Rules in js/torneos-rules.js.
// Imports from js/app.js (cycle): used inside functions only.
import { t, tn, getLang } from './i18n.js';
import { $, esc, showScreen, activeScreen, Analysis, toast, chooseBase, engine } from './app.js';
import * as db from './db.js';
import { miniBoardHtml, Board } from './board.js';
import { parsePgn, GameTree } from './tree.js';
import { renderMoveList } from './movelist.js';
import { pvWithNumbers } from './engine.js';
import { NATIVE, nativeShareText } from './native.js';
import { splitPgn, parseGame, clocksAt, evalAt, evalPct, resultMarks, halfScore, pickRound, roundShort, isMatch, surname, liveOne, groupItems, partLabel } from './torneos-rules.js';

export const TORNEOS_API = 'https://torneos.chesstrainingcenter.app';
// The browser tests (and trying it before the Worker is live) point it at
// tools/torneos/serve-local.mjs.
const api = () => localStorage.getItem('torneosApi') || TORNEOS_API;
const LIVE_MS = 20000;

async function get(path, text = false) {
  // A Wi-Fi with no internet can leave a request hanging: give up after 12 s
  // so the screen shows its "check your connection" message instead. v445: a
  // round's games get 25 s — Lichess makes a big round (100 games) in ~9 s the
  // first time, and then it still has to reach the phone.
  // Lichess also turns such a request away now and then (the Worker answers
  // 502): one more try, for every request, before the "check your connection" message.
  const slow = /^\/(round|games|player)\//.test(path);
  let r;
  for (let n = 0; ; n++) {
    try { r = await fetch(api() + path, { cache: 'no-store', signal: AbortSignal.timeout(slow ? 25000 : 12000) }); } catch (e) { if (n) throw e; r = null; }
    if (r?.ok || n || (r && r.status < 500)) break;
    await new Promise(res => setTimeout(res, 1500));
  }
  if (!r.ok) throw new Error('torneos ' + r.status);
  return text ? r.text() : r.json();
}

const loc = () => (getLang() === 'en' ? 'en-GB' : 'es-ES');
function when(ms) {
  if (!ms) return '';
  const d = new Date(ms), now = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(now)) / 864e5);
  const hm = d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return t('tr_today').replace('{t}', hm);
  if (diff === 1) return t('tr_tomorrow').replace('{t}', hm);
  return d.toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) + ` · ${hm}`;
}
const dateRange = dates => (dates?.length ? dates.map(x => new Date(x).toLocaleDateString(loc(), { day: 'numeric', month: 'short' })).join(' – ') : '');
// The feed names rounds in English: "Round 5", "Game 10".
const rname = n => String(n || '').replace(/^Round\b/i, t('tr_round')).replace(/^Game\b/i, t('tr_game'));
const endOf = b => { const d = b.tour?.dates || []; return d.length ? d[d.length - 1] : 0; };
// ── Saving to Bases (2026-12-08, Adrian) ──
// A broadcast game as a Bases record, with every header the feed sends
// (players, ratings, event, round, opening…) and without the clock/eval
// comments. `src` is the game's own address on the feed: saving the same game
// again finds it by that and updates it instead of adding a copy.
export function gameRec(baseId, pgnRaw) {
  const tree = parsePgn(pgnRaw.replace(/\{[^}]*\}/g, ''));
  const H = tree.headers;
  return { baseId, white: H['White'] ?? '?', black: H['Black'] ?? '?', event: H['Event'] ?? '', date: H['Date'] ?? '',
    result: H['Result'] ?? '*', pgn: tree.toPgn(), src: H['GameURL'] || '', orientation: 'w', updatedAt: Date.now() };
}
// Adds the new ones, updates the ones already there whose moves or result
// changed (a game still being played), leaves the rest. → { added, updated }
export async function saveRecs(baseId, recs) {
  const known = new Map();
  for (const ev of new Set(recs.map(r => r.event))) {
    const sums = await db.findGamesBy(baseId, 'event', { equals: ev }, { limit: 100000 });
    for (const g of await Promise.all(sums.map(x => db.getGame(x.id)))) if (g?.src) known.set(g.src, g);
  }
  const fresh = []; let updated = 0;
  for (const r of recs) {
    const old = r.src && known.get(r.src);
    if (!old) { fresh.push(r); if (r.src) known.set(r.src, r); continue; }
    if (old.id && (old.pgn !== r.pgn || old.result !== r.result)) { await db.updateGame({ ...old, ...r, id: old.id, orientation: old.orientation }); updated++; }
  }
  if (fresh.length) await db.addGamesBatch(fresh);
  return { added: fresh.length, updated };
}
const savedMsg = ({ added, updated }) => (added || updated
  ? t('tr_saved').replace('{n}', added) + (updated ? ' ' + t('tr_saved_upd').replace('{n}', updated) : '')
  : t('tr_saved_none'));

// ── v443 (Adrian, 2026-12-29): share links, players, favourite games, pins ──
// A shared link: ?tr=<event>[&r=<round>&g=<game>]. The game is Lichess's own
// id, the last part of its GameURL, so the link still finds it after the round
// adds games. Favourites and pins live on this phone (kv trFavs / trPins).
const LINK = 'https://chesstrainingcenter.app/?tr=';
const ID8 = /^\w{8}$/;
const gidOf = g => { const id = String(g?.h?.GameURL || '').split('/').pop(); return ID8.test(id) ? id : `${g?.white}|${g?.black}|${g?.h?.Round || ''}`; };
const doneRounds = new Map();   // a finished round's games never change: fetched once per visit
const PAST_DAYS = 30;   // a finished event stays in the list this long (tools/torneos/worker.js)
const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const I = {
  star: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.2 6-5.5-3-5.5 3 1.2-6-4.5-4.2 6.1-.8z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6l-1 6 3 3H7l3-3-1-6zM12 12v9"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/></svg>',
  find: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
};
const act = (id, icon, label, on = false) => `<button type="button" class="tr-act${on ? ' on' : ''}" id="${id}" aria-label="${esc(label)}" title="${esc(label)}" aria-pressed="${on}">${icon}</button>`;
async function shareText(text) {
  if (NATIVE) { nativeShareText(text); return; }
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast(t('tr_share_copied'), 3000); } catch { toast(text, 6000); }
}

const pl = (title, name, elo) => `${title ? `<i>${esc(title)}</i>` : ''}${esc(surname(name))}${elo ? `<small>${esc(elo)}</small>` : ''}`;

export const Torneos = {
  view: 'list',        // 'list' | 'archive' | 'search' | 'event' | 'game'
  from: 'list',        // where the event's Back goes: 'list' | 'archive' | 'search'
  query: '',           // v429: the last search, kept when coming back to it
  tour: null, rounds: [], round: null, games: [], tab: 'games', players: null,
  game: null, ply: -1, follow: true, timer: null,
  favs: null, pins: null,   // v443: kv trFavs / trPins, read once
  link: null,               // v443: the ?tr= link the app was opened with
  gameBack: 'event',        // where the game's Back goes: 'event' | 'player' | 'list'
  player: null, allRounds: null, psearch: false, psq: '',

  // ── v443: the link, read once and taken out of the address ──
  init() {
    const q = new URLSearchParams(location.search), tr = q.get('tr');
    if (tr === null) return;
    const r = q.get('r'), g = q.get('g');
    for (const k of ['tr', 'r', 'g']) q.delete(k);
    const rest = q.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    if (ID8.test(tr)) this.link = { tr, r: ID8.test(r || '') ? r : null, g: ID8.test(g || '') ? g : null };
  },
  // Called once the app's first screen is up (js/app.js).
  async boot() {
    const l = this.link; if (!l) return;
    this.link = null;
    this.view = 'list'; this.from = 'list';   // the list paints behind; openEvent takes over
    showScreen('torneos');
    await this.openEvent(l.tr, l.r);
    if (l.g && this.view === 'event') { const i = this.games.findIndex(x => gidOf(x) === l.g); if (i >= 0) { this.gameBack = 'event'; this.openGame(i); } }
  },
  async loadMine() {
    if (this.favs) return;
    this.favs = (await db.kvGet('trFavs', null)) || [];
    this.pins = (await db.kvGet('trPins', null)) || [];
  },
  share(kind) {
    const tr = this.tour; if (!tr) return;
    if (kind === 'game' && this.game) {
      const g = this.game, id = gidOf(g);
      const url = LINK + tr.id + (this.round && ID8.test(id) ? `&r=${this.round.id}&g=${id}` : '');
      shareText(t('tr_share_game').replace('{w}', surname(g.white)).replace('{b}', surname(g.black)).replace('{e}', tr.name) + '\n' + url);
    } else shareText(t('tr_share_event').replace('{e}', tr.name) + '\n' + LINK + tr.id);
  },

  // ── v443: favourite games ──
  favKey(g) { return (this.tour?.id || '') + ':' + gidOf(g); },
  isFav(g) { return !!this.favs?.some(f => f.key === this.favKey(g)); },
  async toggleFav(g) {
    await this.loadMine();
    const key = this.favKey(g), i = this.favs.findIndex(f => f.key === key);
    if (i >= 0) { this.favs.splice(i, 1); toast(t('tr_fav_removed')); }
    else {
      const last = g.plies.at(-1);
      this.favs.unshift({ key, tour: this.tour.id, tname: this.tour.name, round: this.round?.id || '', rname: this.round?.name || '', gid: gidOf(g),
        white: g.white, black: g.black, wt: g.whiteTitle, bt: g.blackTitle, result: g.result, fen: (last?.fen || '').split(' ')[0], at: Date.now() });
      toast(t('tr_fav_added'));
    }
    await db.kvSet('trFavs', this.favs);
  },
  async openFav(key) {
    const f = this.favs.find(x => x.key === key); if (!f) return;
    await this.openEvent(f.tour, f.round);
    if (this.view !== 'event') return;
    const i = this.games.findIndex(x => gidOf(x) === f.gid);
    if (i < 0) { toast(t('tr_fav_gone')); return; }
    const g = this.games[i], last = g.plies.at(-1);
    f.result = g.result; f.fen = (last?.fen || f.fen || '').split(' ')[0];
    db.kvSet('trFavs', this.favs);
    this.gameBack = 'list'; this.openGame(i);
  },
  favsHtml() {
    if (!this.favs?.length) return '';
    return `<h3 class="tr-sec">${esc(t('tr_favs'))}</h3>` + this.favs.map(f => {
      const [a, b] = resultMarks(f.result);
      return `<div class="tr-gw"><button type="button" class="tr-g tr-fav-g" data-fav="${esc(f.key)}"><span class="mini-board">${miniBoardHtml(f.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR')}</span><span class="ps">`
        + `<span><span>${pl(f.wt, f.white, '')}</span><em>${f.result === '*' ? '' : a}</em></span><span><span>${pl(f.bt, f.black, '')}</span><em>${f.result === '*' ? '' : b}</em></span>`
        + `<span class="st">${esc(f.tname)}${f.rname ? ' · ' + esc(rname(f.rname)) : ''}</span></span></button>`
        + `<button type="button" class="tr-star on" data-unfav="${esc(f.key)}" aria-label="${esc(t('tr_fav_remove'))}">${I.star}</button></div>`;
    }).join('');
  },

  // ── v443: pinned events ──
  isPinned(id) { return !!this.pins?.some(p => p.id === id); },
  async togglePin() {
    await this.loadMine();
    const tr = this.tour, i = this.pins.findIndex(p => p.id === tr.id);
    if (i >= 0) { this.pins.splice(i, 1); toast(t('tr_unpinned')); }
    else {
      const d = tr.dates || [];
      this.pins.unshift({ id: tr.id, name: tr.name, loc: tr.info?.location || '', end: d.length ? d[d.length - 1] : 0, at: Date.now() });
      toast(t('tr_pinned'));
    }
    await db.kvSet('trPins', this.pins);
  },
  // The pinned events, on top of the list. One that ended shows how long it
  // stays; past that it is unpinned (it has left the list too, but search and
  // the archive still find it).
  pinsHtml(d) {
    if (!this.pins?.length) return '';
    const now = Date.now(), live = new Map([...d.active, ...d.upcoming].map(b => [b.tour.id, b])), past = new Map(d.past.map(b => [b.tour.id, b]));
    const keep = [], cards = [];
    for (const p of this.pins) {
      const b = live.get(p.id) || past.get(p.id) || { tour: { id: p.id, name: p.name, info: { location: p.loc }, dates: p.end ? [p.end] : [] }, round: null };
      const end = endOf(b) || p.end, over = !live.has(p.id) && end && end < now;
      const left = over ? Math.ceil(PAST_DAYS - (now - end) / 864e5) : null;
      if (over && left <= 0) continue;
      keep.push(p);
      const note = over ? `<span class="tr-pin-note">${I.pin}${esc(tn('tr_pin_finished', left).replace('{n}', left))}</span>` : `<span class="tr-pin-note">${I.pin}${esc(t('tr_pinned_tag'))}</span>`;
      cards.push(this.card(b, live.has(p.id)).replace('<span class="k">', note + '<span class="k">'));
    }
    if (keep.length !== this.pins.length) { this.pins = keep; db.kvSet('trPins', keep); }
    return cards.length ? `<h3 class="tr-sec">${esc(t('tr_pins'))}</h3>${cards.join('')}` : '';
  },

  // ── v443: one player in this event — the standings line and every game ──
  async roundsAll() {
    const id = this.tour.id;
    if (this.allRounds?.id === id && Date.now() - this.allRounds.at < 60000) return this.allRounds.list;
    // v443: the Worker's /games gives the whole event in one request; only the
    // games of the player asked for are read (parseGame plays every move).
    // Until that Worker is live: one round after another, gently — Lichess
    // turns away a burst (502) — and a round that fails is left out, said so.
    const list = []; let missed = 0, fetched = 0;
    try {
      const byRound = new Map();
      for (const pgn of splitPgn(await get('/games/' + id, true))) {
        const rid = String(pgn.match(/\[GameURL "[^"]*\/(\w{8})\/\w{8}"\]/)?.[1] || '');
        if (!byRound.has(rid)) byRound.set(rid, []);
        byRound.get(rid).push(pgn);
      }
      for (const r of this.rounds) if (byRound.has(r.id)) list.push({ r, pgns: byRound.get(r.id) });
      if (list.length) { this.allRounds = { id, at: Date.now(), list, missed: 0 }; return list; }
    } catch { /* not live yet, or a hiccup: the rounds one by one */ }
    for (const r of this.rounds.filter(r => r.ongoing || r.finished)) {
      let games = doneRounds.get(r.id) || (r.id === this.round?.id && this.games.length ? this.games : null);
      if (!games) {
        if (fetched++) await new Promise(res => setTimeout(res, 120));
        try { games = splitPgn(await get('/round/' + r.id, true)).map(parseGame); } catch { missed++; continue; }
      }
      if (r.finished) doneRounds.set(r.id, games);
      list.push({ r, games, pgns: null });
    }
    if (!list.length && missed) throw new Error('offline');
    this.allRounds = { id, at: Date.now(), list, missed };
    return list;
  },
  async openPlayer(name) {
    if (this.view === 'event' || this.view === 'game') this.playerBack = this.view;
    this.stopEngine();
    this.view = 'player'; this.player = name; this.psearch = false; this.pdata = null;
    // v444: the event as it was, to come back to (a game of the lower boards opens its own part).
    this.pctx = { tour: this.tour, rounds: this.rounds, round: this.round, games: this.games, players: this.players, game: this.game, gameIdx: this.gameIdx };
    this.body().innerHTML = `${this.back()}<p class="tr-loading">${esc(t('loading'))}</p>`;
    $('tr-back').onclick = () => this.leavePlayer();
    document.querySelector('main').scrollTop = 0;
    try {
      if (!this.players) { try { this.players = await get('/players/' + this.tour.id); } catch { this.players = []; } }
      this.pctx.players = this.players;
      // v444: the Worker's /player — every game in the whole event, one request.
      // Before that Worker is live: the rounds of this part (v443).
      const p = this.players.find(x => norm(x.name) === norm(name));
      try { this.pdata = await get(`/player/${this.tour.id}/${encodeURIComponent(p?.fideId || name)}`); this.playerGames = []; }
      catch { this.pdata = null; this.playerGames = await this.roundsAll(); }
    } catch { this.playerGames = null; }
    this.paintPlayer();
  },
  // v444: a game named by the player page — maybe in another part of the event.
  async openExact(tourId, roundId, gid) {
    this.body().innerHTML = `${this.back()}<p class="tr-loading">${esc(t('loading'))}</p>`;
    $('tr-back').onclick = () => this.paintPlayer();
    try {
      if (tourId !== this.tour.id) { const d = await get('/event/' + tourId); this.tour = d.tour; this.rounds = d.rounds; this.players = null; }
      this.round = this.rounds.find(r => r.id === roundId) || { id: roundId, name: '' };
      this.games = splitPgn(await get('/round/' + roundId, true)).map(parseGame);
      if (this.view !== 'player') return;
      const i = this.games.findIndex(g => gidOf(g) === gid);
      if (i < 0) { toast(t('tr_fav_gone')); this.paintPlayer(); return; }
      this.gameBack = 'player'; this.openGame(i);
    } catch { toast(t('tr_offline')); this.paintPlayer(); }
  },
  leavePlayer() {
    const c = this.pctx;
    if (c) { Object.assign(this, { tour: c.tour, rounds: c.rounds, round: c.round, games: c.games, players: c.players, game: c.game, gameIdx: c.gameIdx }); this.pctx = null; }
    if (this.playerBack === 'game' && this.game) { this.view = 'game'; this.paintGame(); return; }
    this.view = 'event'; this.paintEvent();
  },
  paintPlayer() {
    if (this.view !== 'player') return;
    const name = this.player, me = norm(name);
    const p = this.pdata || (this.pctx?.players || this.players || []).find(x => norm(x.name) === me);
    const rows = [];
    for (const g of this.pdata?.games || []) {
      const mine = g.points == null ? null : g.points === '1/2' ? '½' : String(g.points);
      rows.push(`<button type="button" class="tr-pg" data-t="${esc(g.tour)}" data-r="${esc(g.round)}" data-g="${esc(g.id)}"><span class="rd">${esc(g.rname ? roundShort(g.rname, t('tr_game_short')) : '·')}</span>`
        + `<span class="cl ${g.color === 'white' ? 'w' : 'b'}" aria-label="${esc(t(g.color === 'white' ? 'white' : 'black'))}"></span><span class="op">${pl(g.opp.title, g.opp.name, g.opp.rating || '')}</span>`
        + `<em>${mine == null ? `<span class="tr-live">${esc(t('tr_playing'))}</span>` : esc(mine)}</em></button>`);
    }
    for (const x of this.playerGames || []) {
      const { r } = x;
      // Raw PGN: only this player's games are read (by the header), not the round.
      const head = (p, k) => norm(p.match(new RegExp(`\\[${k} "([^"]*)"\\]`))?.[1]);
      const idx = x.games ? x.games.map((_, i) => i) : x.pgns.map((p, i) => (head(p, 'White') === me || head(p, 'Black') === me ? i : -1)).filter(i => i >= 0);
      x.one = x.one || new Map();
      idx.forEach(i => {
        const g = x.games ? x.games[i] : (x.one.get(i) || x.one.set(i, parseGame(x.pgns[i])).get(i));
        const w = norm(g.white) === me, b = norm(g.black) === me;
        if (!w && !b) return;
        const [ra, rb] = resultMarks(g.result), mine = w ? ra : rb;
        const opp = w ? pl(g.blackTitle, g.black, g.blackElo) : pl(g.whiteTitle, g.white, g.whiteElo);
        rows.push(`<button type="button" class="tr-pg" data-r="${esc(r.id)}" data-i="${i}"><span class="rd">${esc(roundShort(r.name, t('tr_game_short')))}</span>`
          + `<span class="cl ${w ? 'w' : 'b'}" aria-label="${esc(t(w ? 'white' : 'black'))}"></span><span class="op">${opp}</span>`
          + `<em>${g.live ? `<span class="tr-live">${esc(t('tr_playing'))}</span>` : mine}</em></button>`);
      });
    }
    const title = p?.title || '', elo = p?.rating || '';
    const stats = p ? `<div class="tr-pstats"><div><b>${esc(p.rank ?? '–')}</b><span>${esc(t('tr_p_rank'))}</span></div><div><b>${halfScore(p.score)}</b><span>${esc(t('tr_p_points').replace('{n}', p.played ?? 0))}</span></div>${p.fed ? `<div><b>${esc(p.fed)}</b><span>${esc(t('tr_p_fed'))}</span></div>` : ''}</div>` : '';
    this.body().innerHTML = `${this.back()}<div class="tr-ev tr-ev-head tr-phead"><span class="k">${esc((this.pctx?.tour || this.tour)?.name || '')}</span><b>${title ? `<i>${esc(title)}</i> ` : ''}${esc(name)}${elo ? ` <small class="elo">${esc(elo)}</small>` : ''}</b>${stats}</div>`
      + `<h3 class="tr-sec">${esc(t('tr_p_games'))}</h3>`
      + (this.allRounds?.missed ? `<p class="tr-search-hint">${esc(t('tr_p_partial'))}</p>` : '')
      + (this.playerGames == null ? `<div class="tr-state small"><p>${esc(t('tr_offline'))}</p></div>` : rows.length ? `<div class="tr-pgs">${rows.join('')}</div>` : `<div class="tr-state small"><p>${esc(t('tr_p_none'))}</p></div>`)
      + (rows.length ? `<button type="button" class="btn tr-save-all" id="tr-save-player">📚 ${esc(t('tr_save_player'))}</button>` : '')
      + `<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    $('tr-back').onclick = () => this.leavePlayer();
    const sp = $('tr-save-player'); if (sp) sp.onclick = () => this.savePlayer(sp);
    this.body().querySelectorAll('.tr-pg').forEach(b => b.onclick = () => {
      if (b.dataset.g) { this.openExact(b.dataset.t, b.dataset.r, b.dataset.g); return; }
      const x = this.playerGames.find(y => y.r.id === b.dataset.r); if (!x) return;
      this.round = x.r; this.games = this.gamesOf(x); this.gameBack = 'player'; this.openGame(+b.dataset.i);
    });
  },
  // v455 (Adrian): only this player's games, into a base of their own name.
  // From the player page of the feed (/player): each game is fetched with its
  // round (rounds one after another, as Save all does) and picked by its id;
  // from the rounds already read, the game's own PGN is used. Lichess now and
  // then refuses a round for a moment: each one is tried three times, a round
  // still refused is left out and said, and saving again fills it in (a game
  // already in the base is never added twice).
  async savePlayer(btn) {
    const name = this.player, me = norm(name), tour = this.pctx?.tour || this.tour;
    const baseId = await chooseBase(true, `${name} · ${tour?.name || ''}`); if (!baseId) return;
    const label = btn.innerHTML; btn.disabled = true;
    try {
      const recs = [];
      const want = new Map();   // round id → the game ids wanted from it
      for (const g of this.pdata?.games || []) if (g.round && g.id) (want.get(g.round) || want.set(g.round, new Set()).get(g.round)).add(g.id);
      let k = 0, missing = 0;
      const wait = ms => new Promise(res => setTimeout(res, ms));
      for (const [rid, ids] of want) {
        btn.textContent = t('tr_saving').replace('{k}', ++k).replace('{n}', want.size);
        let text = null;
        for (let n = 0; n < 3 && text == null; n++) {
          try { text = await get('/round/' + rid, true); } catch { if (n < 2) await wait(2500 * (n + 1)); }
        }
        if (text == null) { missing += ids.size; continue; }
        await wait(250);
        for (const pgn of splitPgn(text)) {
          const gid = pgn.match(/\[GameURL "[^"]*\/(\w{8})"\]/)?.[1];
          if (gid && ids.has(gid) && parseGame(pgn).plies.length) recs.push(gameRec(baseId, pgn));
        }
      }
      if (!want.size) for (const x of this.playerGames || []) {
        const list = x.games ? x.games.map(g => g.pgn) : x.pgns;
        for (const pgn of list || []) {
          const g = parseGame(pgn);
          if ((norm(g.white) === me || norm(g.black) === me) && g.plies.length) recs.push(gameRec(baseId, pgn));
        }
      }
      if (!recs.length && missing) throw new Error('none');
      toast(savedMsg(await saveRecs(baseId, recs)) + (missing ? ' ' + t('tr_save_missing').replace('{n}', missing) : ''), missing ? 6000 : 3500);
    } catch { toast(t('tr_save_fail')); }
    if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; }
  },
  // A round's games, read on first need (a /games round arrives as raw PGN).
  gamesOf(x) {
    if (!x.games) x.games = x.pgns.map(parseGame);
    return x.games;
  },
  // Every name the event knows: the standings, else the players of the games loaded.
  playerNames() {
    const set = new Map();
    for (const p of this.players || []) set.set(norm(p.name), { name: p.name, title: p.title, elo: p.rating });
    for (const g of [...(this.allRounds?.id === this.tour?.id ? this.allRounds.list.flatMap(x => x.games || []) : []), ...this.games]) {
      for (const [n, ti, e] of [[g.white, g.whiteTitle, g.whiteElo], [g.black, g.blackTitle, g.blackElo]]) if (n && n !== '?' && !set.has(norm(n))) set.set(norm(n), { name: n, title: ti, elo: e });
    }
    return [...set.values()];
  },
  paintFind() {
    const box = $('tr-pfind-res'); if (!box) return;
    const q = norm(this.psq).trim();
    if (q.length < 2) { box.innerHTML = `<p class="tr-search-hint">${esc(t('tr_find_hint'))}</p>`; return; }
    const hits = this.playerNames().filter(p => q.split(/\s+/).every(w => norm(p.name).includes(w))).slice(0, 30);
    box.innerHTML = hits.length ? hits.map(p => `<button type="button" class="tr-pfind-hit" data-player="${esc(p.name)}">${pl(p.title, p.name, p.elo).replace(esc(surname(p.name)), esc(p.name))}</button>`).join('')
      : `<p class="tr-search-hint">${esc(t('tr_find_none'))}</p>`;
  },

  // The tab is always in the menu (Adrian, 2026-12-09); with no connection the
  // screen says so and offers Try again. This only fills Home's card.
  async probe() {
    try { this.events = await get('/events'); this.eventsAt = Date.now(); } catch { /* next opening */ }
    this.paintHome(false);
  },

  // ── Home's tournament card (v305 strip; design "B", Adrian 2026-12-08) ──
  // The current top event, from the same /events answer the tab uses (asked
  // again at most every 2 minutes): a live round first, else the next one of an
  // event under way. A match shows its score. Hidden when there is none,
  // offline, or before our server answers.
  events: null, eventsAt: 0, homeScore: null,
  async paintHome(fetchIfOld = true) {
    const el = $('home-live'); if (!el) return;
    if (fetchIfOld && this.eventsAt && Date.now() - this.eventsAt > 120000) {
      try { this.events = await get('/events'); this.eventsAt = Date.now(); } catch { this.events = null; }
    }
    const b = this.events && (liveOne(this.events) || (this.events.active || []).find(x => x.round && x.tour?.id));
    el.classList.toggle('hidden', !b);
    if (!b) return;
    const tr = b.tour, r = b.round, live = !!r.ongoing, place = tr.info?.location;
    const foot = live ? `${esc(rname(r.name))} · ${esc(t('tr_now'))}` : `${esc(rname(r.name))}${r.startsAt ? ` · ${esc(when(r.startsAt))}` : ''}`;
    el.innerHTML = `<span class="k">${live ? `<span class="tr-live">${esc(t('tr_live'))}</span>` : '🏆'} ${esc(t('tab_torneos'))}${place ? ` · ${esc(place)}` : ''}</span>`
      + `<b>${esc(tr.name)}</b>${isMatch(tr) ? '<span class="tr-score" id="home-live-score"></span>' : ''}`
      + `<span class="row2"><span>${foot}</span><span class="tr-go">${esc(t('tr_open'))} →</span></span>`;
    el.onclick = () => { this.view = 'list'; this.from = 'list'; showScreen('torneos'); this.openEvent(tr.id); };
    if (!isMatch(tr)) return;
    const hs = this.homeScore;
    let ps = hs && hs.id === tr.id && Date.now() - hs.at < 120000 ? hs.ps : null;
    if (!ps) { try { ps = await get('/players/' + tr.id); this.homeScore = { id: tr.id, ps, at: Date.now() }; } catch { return; } }
    const box = $('home-live-score');
    if (box && ps.length === 2) box.innerHTML = `<span>${esc(surname(ps[0].name))}<small>${esc(ps[0].rating ?? '')}</small></span><em>${halfScore(ps[0].score)} – ${halfScore(ps[1].score)}</em><span>${esc(surname(ps[1].name))}<small>${esc(ps[1].rating ?? '')}</small></span>`;
  },

  // Leaving the screen stops the app's engine (showScreen): start it again here.
  onEnter() { this.engineRunning = false; this.view === 'list' ? this.list() : this.view === 'archive' ? this.openArchive() : this.view === 'search' ? this.openSearch() : this.view === 'event' ? this.paintEvent() : this.view === 'player' ? this.paintPlayer() : this.paintGame(); this.tick(); },

  body() { return $('tr-body'); },
  state(msg, retry = true) {
    this.body().innerHTML = `<div class="tr-state"><span aria-hidden="true">♟️</span><p>${esc(msg)}</p>${retry ? `<button type="button" class="btn" id="tr-retry">${esc(t('tr_retry'))}</button>` : ''}</div>`;
    const b = $('tr-retry'); if (b) b.onclick = () => this.onEnter();
  },

  // ── The list ──
  async list() {
    this.view = 'list'; this.from = 'list';
    const body = this.body();
    if (!body.querySelector('.tr-hero')) body.innerHTML = `<p class="tr-loading">${esc(t('loading'))}</p>`;
    let d;
    try { d = await get('/events'); } catch { this.state(t('tr_offline')); return; }
    await this.loadMine();
    if (this.view !== 'list') return;
    // v443: my pinned events first (taken out of their own section), then my favourite games.
    const mine = this.pinsHtml(d) + this.favsHtml();
    const pinned = new Set(this.pins.map(p => p.id));
    d = { ...d, active: d.active.filter(b => !pinned.has(b.tour?.id)), upcoming: d.upcoming.filter(b => !pinned.has(b.tour?.id)), past: d.past.filter(b => !pinned.has(b.tour?.id)) };
    const sec = (title, list, live, live0) => this.sections(title, list, live, live0);
    body.innerHTML = `<div class="tr-hero has-find"><b>${esc(t('tab_torneos'))}</b><small>${esc(t('tr_hero'))}</small>`
      + `<button type="button" class="tr-find" id="tr-find" aria-label="${esc(t('tr_search'))}" title="${esc(t('tr_search'))}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg></button></div>`
      + mine
      + (d.active.length + d.upcoming.length + d.past.length ? '' : `<div class="tr-state"><span aria-hidden="true">🏆</span><p>${esc(t('tr_none'))}</p></div>`)
      // LIVE only while a game is being played; an event between rounds is
      // "in progress" (Adrian, 2026-12-09).
      + sec('', d.active.filter(b => b.round?.ongoing), true, true)
      + sec(t('tr_ongoing'), d.active.filter(b => !b.round?.ongoing), true)
      + sec(t('tr_upcoming'), d.upcoming, false) + sec(t('tr_past_month'), d.past, false)
      // Only a Worker that keeps the archive sends `group` (v427): the button waits for it.
      + ([...d.active, ...d.upcoming, ...d.past].some(b => 'group' in b) ? `<button type="button" class="btn tr-archive-btn" id="tr-archive">🗂 ${esc(t('tr_archive_open'))}</button>` : '')
      + `<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    this.wire(body);
    const arc = $('tr-archive'); if (arc) arc.onclick = () => this.openArchive();
    body.querySelectorAll('[data-fav]').forEach(b => { b.onclick = () => this.openFav(b.dataset.fav); });
    body.querySelectorAll('[data-unfav]').forEach(b => { b.onclick = async () => { const f = this.favs.find(x => x.key === b.dataset.unfav); if (!f) return; this.favs = this.favs.filter(x => x !== f); await db.kvSet('trFavs', this.favs); toast(t('tr_fav_removed')); this.list(); }; });
    $('tr-find').onclick = () => this.openSearch();
    // A match shows its score: the standings of its two players.
    body.querySelectorAll('[data-score]').forEach(async el => {
      try {
        const ps = await get('/players/' + el.dataset.score);
        if (ps.length === 2) el.innerHTML = `<span>${esc(surname(ps[0].name))}<small>${esc(ps[0].rating ?? '')}</small></span><em>${halfScore(ps[0].score)} – ${halfScore(ps[1].score)}</em><span>${esc(surname(ps[1].name))}<small>${esc(ps[1].rating ?? '')}</small></span>`;
      } catch { /* the card stands without it */ }
    });
  },

  card(b, live) {
    const tr = b.tour, r = b.round, info = tr.info || {};
    const sub = [info.format, info.location].filter(Boolean).join(' · ');
    const foot = live && r?.ongoing ? `<span><span class="tr-live">${esc(t('tr_playing'))}</span> ${esc(rname(r.name))}</span>`
      : live && r ? `<span>${esc(rname(r.name))}${r.startsAt ? ` · ${esc(when(r.startsAt))}` : ''}</span>`
      : `<span>${esc(r?.startsAt ? when(r.startsAt) : dateRange(tr.dates))}</span>`;
    return `<button type="button" class="tr-ev" data-id="${esc(tr.id)}"><span class="k">${esc(info.location || t('tr_event'))}</span><b>${esc(tr.name)}</b>`
      + `${sub ? `<small>${esc(sub)}</small>` : ''}${isMatch(tr) ? `<span class="tr-score" data-score="${esc(tr.id)}"></span>` : ''}`
      + `<span class="row2">${foot}<span class="tr-go">${esc(t('tr_open'))} →</span></span></button>`;
  },
  // One event with several parts: its name once, then a button per part.
  groupCard(g, live) {
    const first = g.items[0], info = first.tour.info || {};
    const ds = g.items.flatMap(b => b.tour.dates || []);
    const span = ds.length ? dateRange([Math.min(...ds), Math.max(...ds)]) : '';
    const parts = g.items.map(b => {
      const r = b.round, on = live && r?.ongoing;
      return `<button type="button" class="tr-part${on ? ' lv' : ''}" data-id="${esc(b.tour.id)}">${esc(partLabel(b.tour.name, g.group) || t('tr_event'))}`
        + `${live && r ? `<small>${on ? esc(t('tr_playing')) + ' · ' : ''}${esc(rname(r.name))}${!on && r.startsAt ? ` · ${esc(when(r.startsAt))}` : ''}</small>` : ''}</button>`;
    }).join('');
    return `<div class="tr-ev tr-ev-group"><span class="k">${esc(info.location || t('tr_event'))}</span><b>${esc(g.group)}</b>`
      + `${span ? `<small>${esc(span)}</small>` : ''}<div class="tr-parts">${parts}</div></div>`;
  },
  sections(title, list, live, live0) {
    if (!list.length) return '';
    const cards = groupItems(list).map(g => (g.items.length > 1 && g.group ? this.groupCard(g, live) : g.items.map(b => this.card(b, live)).join(''))).join('');
    return `<h3 class="tr-sec">${live0 ? `<span class="tr-live">${esc(t('tr_live'))}</span>` : esc(title)}</h3>${cards}`;
  },
  wire(body) {
    body.querySelectorAll('button.tr-ev, .tr-part').forEach(b => { b.onclick = () => this.openEvent(b.dataset.id); });
  },

  // ── The archive (v427): every finished top event our server has kept, by month ──
  async openArchive() {
    this.view = 'archive'; this.from = 'archive';
    const body = this.body();
    body.innerHTML = `<p class="tr-loading">${esc(t('loading'))}</p>`;
    document.querySelector('main').scrollTop = 0;
    let list;
    try { list = await get('/archive'); } catch { this.state(t('tr_offline')); return; }
    if (this.view !== 'archive') return;
    const months = [];
    for (const b of list) {
      const e = endOf(b), key = e ? new Date(e).toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) : '—';
      if (!months.length || months[months.length - 1].key !== key) months.push({ key, items: [] });
      months[months.length - 1].items.push(b);
    }
    body.innerHTML = `${this.back()}<div class="tr-hero"><b>${esc(t('tr_archive'))}</b><small>${esc(t('tr_archive_hint'))}</small></div>`
      + (list.length ? months.map(m => this.sections(m.key.charAt(0).toUpperCase() + m.key.slice(1), m.items, false)).join('')
        : `<div class="tr-state"><span aria-hidden="true">🗂</span><p>${esc(t('tr_none'))}</p></div>`)
      + `<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    this.wire(body);
    $('tr-back').onclick = () => { this.from = 'list'; this.view = 'list'; this.list(); };
  },

  // ── Search (v429, Adrian 2026-12-22) ──
  // The Worker's /search asks Lichess's whole broadcast history (every year and
  // tier). A Worker without it (404) leaves the search to what this screen has:
  // the list and the archive's two months, matched here.
  async openSearch() {
    this.view = 'search'; this.from = 'search';
    const body = this.body();
    body.innerHTML = `${this.back()}<div class="tr-search"><input type="search" id="tr-q" enterkeyhint="search" autocomplete="off" placeholder="${esc(t('tr_search_ph'))}" aria-label="${esc(t('tr_search'))}"></div><div id="tr-results"></div>`;
    document.querySelector('main').scrollTop = 0;
    const q = $('tr-q'); q.value = this.query;
    let timer = null;
    q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => this.runSearch(q.value), 450); };
    q.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(timer); q.blur(); this.runSearch(q.value); } };
    $('tr-back').onclick = () => { this.from = 'list'; this.view = 'list'; this.list(); };
    if (this.query) this.runSearch(this.query); else { this.searchHint(); q.focus(); }
  },
  searchHint(msg = t('tr_search_hint')) { const r = $('tr-results'); if (r) r.innerHTML = `<p class="tr-search-hint">${esc(msg)}</p>`; },
  async runSearch(text) {
    const q = String(text || '').trim();
    this.query = q;
    if (q.length < 2) { this.searchHint(); return; }
    const box = $('tr-results'); if (!box) return;
    box.innerHTML = `<p class="tr-loading">${esc(t('loading'))}</p>`;
    let list = null;
    try { list = await get('/search?q=' + encodeURIComponent(q)); }
    catch (e) {
      if (!/ 404$/.test(e.message)) { if (this.query === q) this.searchHint(t('tr_offline')); return; }
      list = await this.searchHere(q);
      if (list == null) { if (this.query === q) this.searchHint(t('tr_offline')); return; }
    }
    if (this.view !== 'search' || this.query !== q || !$('tr-results')) return;
    $('tr-results').innerHTML = list.length ? this.sections(t('tr_search_found').replace('{n}', groupItems(list).length), list, true) : `<p class="tr-search-hint">${esc(t('tr_search_none'))}</p>`;
    this.wire($('tr-results'));
  },
  async searchHere(q) {
    let a, b;
    try { [a, b] = await Promise.all([get('/events'), get('/archive').catch(() => [])]); } catch { return null; }
    const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const words = norm(q).split(/\s+/).filter(Boolean), seen = new Set();
    return [...a.active, ...a.upcoming, ...a.past, ...b].filter(x => {
      const hay = norm([x.tour?.name, x.group, x.tour?.info?.location, x.tour?.info?.players].join(' '));
      if (seen.has(x.tour?.id) || !words.every(w => hay.includes(w))) return false;
      seen.add(x.tour.id); return true;
    });
  },

  // ── One event ──
  async openEvent(id, roundId = null) {
    this.view = 'event'; this.tab = 'games'; this.players = null; this.games = []; this.psearch = false; this.psq = ''; this.allRounds = null;
    await this.loadMine();
    this.body().innerHTML = `<p class="tr-loading">${esc(t('loading'))}</p>`;
    document.querySelector('main').scrollTop = 0;
    try {
      const d = await get('/event/' + id);
      this.tour = d.tour; this.rounds = d.rounds; this.round = (roundId && d.rounds.find(r => r.id === roundId)) || pickRound(d.rounds);
      await this.loadRound();
    } catch { this.state(t('tr_offline')); return; }
    this.paintEvent();
  },
  async loadRound() {
    if (!this.round) { this.games = []; return; }
    const text = await get('/round/' + this.round.id, true);
    this.games = splitPgn(text).map(parseGame);
  },
  back() { return `<button type="button" class="nav-back tr-back" id="tr-back"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${esc(t('back'))}</span></button>`; },
  paintEvent() {
    if (this.view !== 'event' || !this.tour) return;
    const tr = this.tour, info = tr.info || {};
    const tabs = ['games', 'standings', 'info'].map(k => `<button type="button" role="tab" data-t="${k}" class="${this.tab === k ? 'on' : ''}" aria-selected="${this.tab === k}"><span>${esc(t('tr_tab_' + k))}</span></button>`).join('');
    let inner = '';
    if (this.tab === 'games') {
      inner = `<div class="tr-rounds" role="tablist">${this.rounds.map(r => `<button type="button" data-r="${esc(r.id)}" class="${r.id === this.round?.id ? 'on' : ''}${r.ongoing ? ' lv' : ''}" title="${esc(rname(r.name))}">${esc(roundShort(r.name, t('tr_game_short')))}</button>`).join('')}</div>`
        + `<p class="tr-round-name">${esc(rname(this.round?.name))}${this.round?.startsAt && !this.round.finished && !this.round.ongoing ? ` · ${esc(when(this.round.startsAt))}` : ''}</p>`
        + (this.games.length ? this.games.map((g, i) => this.gameRow(g, i)).join('') : `<div class="tr-state small"><p>${esc(t('tr_no_games'))}</p></div>`)
        + (this.rounds.some(r => r.ongoing || r.finished) ? `<button type="button" class="btn tr-save-all" id="tr-save-all">📚 ${esc(t('tr_save_all'))}</button>` : '');
    } else if (this.tab === 'standings') {
      inner = this.players ? (this.players.length ? `<div class="tr-table">${this.players.map(p => `<button type="button" data-player="${esc(p.name)}"><span class="n">${esc(p.rank ?? '')}</span><span class="p">${pl(p.title, p.name, p.rating)}</span><b>${halfScore(p.score)}</b><small>/${esc(p.played)}</small></button>`).join('')}</div>`
        : `<div class="tr-state small"><p>${esc(t('tr_no_standings'))}</p></div>`) : `<p class="tr-loading">${esc(t('loading'))}</p>`;
    } else {
      const row = (k, v) => (v ? `<div><span>${esc(t(k))}</span><b>${esc(v)}</b></div>` : '');
      inner = `<div class="tr-info">${row('tr_i_format', info.format)}${row('tr_i_tc', info.tc)}${row('tr_i_place', info.location)}${row('tr_i_players', info.players)}${row('tr_i_dates', dateRange(tr.dates))}</div>`;
    }
    const acts = `<div class="tr-acts-row">${act('tr-pin', I.pin, t(this.isPinned(tr.id) ? 'tr_unpin' : 'tr_pin'), this.isPinned(tr.id))}${act('tr-pfind', I.find, t('tr_find_player'), this.psearch)}${act('tr-share', I.share, t('tr_share'))}</div>`;
    const find = this.psearch ? `<div class="tr-search tr-pfind"><input type="search" id="tr-pq" enterkeyhint="search" autocomplete="off" placeholder="${esc(t('tr_find_ph'))}" aria-label="${esc(t('tr_find_player'))}"></div><div id="tr-pfind-res" class="tr-pfind-res"></div>` : '';
    this.body().innerHTML = `${this.back()}<div class="tr-ev tr-ev-head">${acts}<span class="k">${esc(info.location || t('tr_event'))}</span><b>${esc(tr.name)}</b>`
      + `${info.format || info.tc ? `<small>${esc([info.format, info.tc].filter(Boolean).join(' · '))}</small>` : ''}</div>`
      + find + `<div class="pseg tr-tabs" role="tablist">${tabs}</div>${inner}<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    $('tr-pin').onclick = async () => { await this.togglePin(); this.paintEvent(); };
    $('tr-share').onclick = () => this.share('event');
    $('tr-pfind').onclick = async () => {
      this.psearch = !this.psearch; this.paintEvent();
      if (this.psearch) { $('tr-pq').focus(); if (!this.players) { try { this.players = await get('/players/' + this.tour.id); } catch { this.players = []; } this.paintFind(); } }
    };
    if (this.psearch) {
      const q = $('tr-pq'); q.value = this.psq; this.paintFind();
      q.oninput = () => { this.psq = q.value; this.paintFind(); };
      $('tr-pfind-res').onclick = e => { const b = e.target.closest('[data-player]'); if (b) this.openPlayer(b.dataset.player); };
    }
    this.body().querySelectorAll('.tr-table [data-player]').forEach(b => { b.onclick = () => this.openPlayer(b.dataset.player); });
    this.body().querySelectorAll('[data-star]').forEach(b => { b.onclick = async e => { e.stopPropagation(); const g = this.games[+b.dataset.star]; if (!g) return; await this.toggleFav(g); const on = this.isFav(g); b.classList.toggle('on', on); b.setAttribute('aria-label', t(on ? 'tr_fav_remove' : 'tr_fav_add')); }; });
    $('tr-back').onclick = () => { if (this.from === 'archive') this.openArchive(); else if (this.from === 'search') this.openSearch(); else { this.view = 'list'; this.list(); } };
    this.body().querySelector('.tr-tabs').onclick = async e => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      this.tab = b.dataset.t; this.paintEvent();
      if (this.tab === 'standings' && !this.players) {
        try { this.players = await get('/players/' + this.tour.id); } catch { this.players = []; }
        this.paintEvent();
      }
    };
    this.body().querySelector('.tr-rounds')?.addEventListener('click', async e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      this.round = this.rounds.find(r => r.id === b.dataset.r);
      this.games = []; this.paintEvent();
      try { await this.loadRound(); } catch { /* shows "no games" */ }
      this.paintEvent();
    });
    this.body().querySelectorAll('.tr-g').forEach(row => { row.onclick = () => { this.gameBack = 'event'; this.openGame(+row.dataset.i); }; });
    const all = $('tr-save-all'); if (all) all.onclick = () => this.saveAll(all);
    this.body().querySelector('.tr-rounds .on')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  },
  // Every round that has started, every game with at least one move.
  async saveAll(btn) {
    const tour = this.tour, baseId = await chooseBase(true, tour.name); if (!baseId) return;
    const rounds = this.rounds.filter(r => r.ongoing || r.finished);
    const label = btn.innerHTML; btn.disabled = true;
    try {
      const recs = [];
      for (const [k, r] of rounds.entries()) {
        btn.textContent = t('tr_saving').replace('{k}', k + 1).replace('{n}', rounds.length);
        for (const pgn of splitPgn(await get('/round/' + r.id, true))) if (parseGame(pgn).plies.length) recs.push(gameRec(baseId, pgn));
      }
      toast(savedMsg(await saveRecs(baseId, recs)), 3500);
    } catch { toast(t('tr_save_fail')); }
    if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; }
  },
  gameRow(g, i) {
    const last = g.plies.at(-1), fen = (last?.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR').split(' ')[0];
    const [a, b] = resultMarks(g.result), c = clocksAt(g, g.plies.length - 1);
    const st = g.live ? (g.plies.length ? `<span class="tr-live">${esc(t('tr_playing'))}</span> · ${esc(t('tr_move').replace('{n}', Math.ceil(g.plies.length / 2)))}` : esc(t('tr_not_started'))) : esc(t('tr_finished'));
    const fav = this.isFav(g);
    return `<div class="tr-gw"><button type="button" class="tr-g" data-i="${i}"><span class="mini-board">${miniBoardHtml(fen, { last: last ? { from: last.from, to: last.to } : null })}</span><span class="ps">`
      + `<span><span>${pl(g.whiteTitle, g.white, g.whiteElo)}</span><em>${g.live ? esc(c.w || '') : a}</em></span>`
      + `<span><span>${pl(g.blackTitle, g.black, g.blackElo)}</span><em>${g.live ? esc(c.b || '') : b}</em></span>`
      + `<span class="st">${st}</span></span></button>`
      + `<button type="button" class="tr-star${fav ? ' on' : ''}" data-star="${i}" aria-label="${esc(t(fav ? 'tr_fav_remove' : 'tr_fav_add'))}">${I.star}</button></div>`;
  },

  // ── One game ──
  openGame(i) {
    this.view = 'game'; this.gameIdx = i; this.game = this.games[i];
    this.tree = new GameTree();
    this.tree.headers = { ...this.game.h };
    this.merge(this.game);
    this.tree.current = this.liveNode(); this.follow = true; this.flipped = false;
    document.querySelector('main').scrollTop = 0;
    this.paintGame();
  },
  // The players' moves into the tree: each one marked official and put first
  // among its brothers, so a move of mine at the live end turns into a
  // variation the moment the real one arrives.
  merge(g) {
    let n = this.tree.root;
    for (const p of g.plies) {
      let c = n.children.find(x => x.san === p.san);
      if (!c) { const keep = this.tree.current; this.tree.current = n; c = this.tree.play(p.san); this.tree.current = keep; if (!c) break; }
      c.official = true;
      const sib = n.children;
      if (sib[0] !== c) { sib.splice(sib.indexOf(c), 1); sib.unshift(c); }
      n = c;
    }
    this.game = g;
  },
  // The last move the players made.
  liveNode() { let n = this.tree.root; while (n.children[0]?.official) n = n.children[0]; return n; },
  // The players' move a node hangs from (itself when it is one).
  officialOf(node) { let n = node; while (n.parent && !n.official) n = n.parent; return n; },
  plyOf(node) { let k = -1, n = this.officialOf(node); while (n.parent) { k++; n = n.parent; } return k; },

  paintGame() {
    const g = this.game; if (this.view !== 'game' || !g) return;
    const [ra, rb] = resultMarks(g.result);
    const fav = this.isFav(g);
    this.body().innerHTML = `${this.back()}<div class="tr-ev tr-ev-head small"><div class="tr-acts-row">${act('tr-gfav', I.star, t(fav ? 'tr_fav_remove' : 'tr_fav_add'), fav)}${act('tr-gshare', I.share, t('tr_share'))}</div><span class="k">${esc(this.tour?.name || '')} · ${esc(rname(this.round?.name))}</span>`
      + `<b>${esc(surname(g.white))} – ${esc(surname(g.black))}${g.live ? '' : ` · ${ra}–${rb}`}</b>${g.live ? `<span class="tr-live">${esc(t('tr_playing'))}</span>` : ''}</div>`
      + `<div class="tr-pl"><button type="button" class="tr-pname" data-player="${esc(g.black)}">${pl(g.blackTitle, g.black, g.blackElo)}</button><span class="tr-clk" id="tr-clk-b">–</span></div>`
      + `<div class="tr-bd"><div class="tr-ev-bar" id="tr-evbar"><i></i></div><div id="tr-board-slot"></div></div>`
      + `<div class="tr-pl"><button type="button" class="tr-pname" data-player="${esc(g.white)}">${pl(g.whiteTitle, g.white, g.whiteElo)}</button><span class="tr-clk" id="tr-clk-w">–</span></div>`
      + `<div class="tr-nav"><button type="button" data-go="first" aria-label="${esc(t('tr_first'))}">⏮</button><button type="button" data-go="prev" aria-label="${esc(t('tr_prev'))}">◀</button>`
      + `<button type="button" data-go="next" aria-label="${esc(t('tr_next'))}">▶</button><button type="button" data-go="last" aria-label="${esc(t('tr_last'))}">⏭</button>`
      + `<button type="button" data-go="engine" id="tr-eng-btn" aria-label="${esc(t('tr_engine'))}" aria-pressed="false">🖥</button>`
      + `<button type="button" data-go="flip" id="tr-flip-btn" aria-label="${esc(t('flip_board'))}">🔄</button>`
      + `${g.live ? `<button type="button" data-go="live" id="tr-live-btn" class="tr-live-btn">● ${esc(t('tr_live_btn'))}</button>` : ''}</div>`
      + `<div class="tr-eng hidden" id="tr-eng"></div>`
      + `<div class="tr-var hidden" id="tr-var"><span></span><button type="button" id="tr-var-back">⟲ ${esc(t('tr_var_back'))}</button></div>`
      + `<div class="tr-mvs"><div class="tr-mvs-h"><span>${esc(t('tr_moves'))}</span><span class="tr-mvs-acts">`
      + `<button type="button" class="tr-analyze" id="tr-analyze" aria-label="${esc(t('tr_open_ana_aria'))}">🔍 ${esc(t('tr_open_ana'))}</button>`
      + `${g.plies.length ? `<button type="button" class="tr-save" id="tr-save">📚 ${esc(t('tr_save_short'))}</button>` : ''}</span></div>`
      + `<div class="movelist tr-moves" id="tr-moves">${g.plies.length ? '' : esc(t('tr_not_started'))}</div></div>`
      + `<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    // One board for the whole visit, moved into each new page: a new Board per
    // paint would pile up (board.js keeps every board it made).
    if (!this.board) {
      const el = document.createElement('div');
      el.className = 'tr-board';
      this.board = new Board(el, { onMove: mv => { if (this.tree.play(mv)) { this.follow = false; this.update(); } } });
    }
    $('tr-board-slot').replaceWith(this.board.el);
    this.applyFlip();
    $('tr-back').onclick = () => {
      this.stopEngine();
      if (this.gameBack === 'player' && this.player) { this.gameBack = 'event'; this.view = 'player'; this.paintPlayer(); return; }
      if (this.gameBack === 'list') { this.gameBack = 'event'; this.view = 'list'; this.list(); return; }
      this.view = 'event'; this.paintEvent();
    };
    $('tr-gfav').onclick = async () => { await this.toggleFav(g); const on = this.isFav(g), b = $('tr-gfav'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', t(on ? 'tr_fav_remove' : 'tr_fav_add')); };
    $('tr-gshare').onclick = () => this.share('game');
    this.body().querySelectorAll('.tr-pname').forEach(b => { b.onclick = () => { this.gameBack = 'event'; this.openPlayer(b.dataset.player); }; });
    this.body().querySelector('.tr-nav').onclick = e => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      const k = b.dataset.go, tr = this.tree;
      if (k === 'engine') return this.toggleEngine();
      if (k === 'flip') { this.flipped = !this.flipped; return this.applyFlip(); }
      if (k === 'first') tr.toStart(); else if (k === 'prev') tr.prev(); else if (k === 'next') tr.next();
      else if (k === 'last') tr.toEnd(); else if (k === 'live') tr.current = this.liveNode();
      this.follow = tr.current === this.liveNode();
      this.update();
    };
    $('tr-moves').onclick = e => {
      const s = e.target.closest('[data-node]'); if (!s) return;
      const n = this.tree.findById(+s.dataset.node); if (!n) return;
      this.tree.goto(n); this.follow = n === this.liveNode(); this.update();
    };
    $('tr-var-back').onclick = () => {
      this.tree.current = this.game.live ? this.liveNode() : this.officialOf(this.tree.current);
      this.follow = this.tree.current === this.liveNode(); this.update();
    };
    $('tr-analyze').onclick = () => this.toAnalysis();
    const sv = $('tr-save');
    if (sv) sv.onclick = async () => {
      const baseId = await chooseBase(true, this.tour?.name); if (!baseId) return;
      try { toast(savedMsg(await saveRecs(baseId, [gameRec(baseId, g.pgn)]))); } catch { toast(t('tr_save_fail')); }
    };
    this.update();
  },

  // Everything that follows the current move, without rebuilding the page.
  update() {
    const g = this.game, tr = this.tree; if (this.view !== 'game' || !g || !tr || !$('tr-moves')) return;
    const cur = tr.current, live = this.liveNode(), mine = !cur.official && cur !== tr.root;
    this.board.setPosition(cur.fen, cur.san ? { from: cur.from, to: cur.to } : null);
    this.board.setLiveShapes(null);
    const p = this.plyOf(cur), c = clocksAt(g, p), toMove = cur.fen.split(' ')[1];
    for (const side of ['w', 'b']) {
      const el = $('tr-clk-' + side);
      el.textContent = c[side] || '–';
      el.classList.toggle('on', g.live && cur === live && toMove === side);
    }
    if (!this.engineOn) this.setBar(mine ? null : evalAt(g, p));
    const box = $('tr-moves');
    if (g.plies.length || tr.root.children.length) {
      renderMoveList(box, tr, cur);
      for (const s of box.querySelectorAll('[data-node]')) if (!tr.findById(+s.dataset.node)?.official) s.classList.add('mine');
      const ce = box.querySelector('.mv.current');
      if (ce) {
        const cr = ce.getBoundingClientRect(), er = box.getBoundingClientRect();
        if (cr.top < er.top) box.scrollTop -= er.top - cr.top; else if (cr.bottom > er.bottom) box.scrollTop += cr.bottom - er.bottom;
      }
    }
    const v = $('tr-var');
    v.classList.toggle('hidden', !mine);
    v.querySelector('span').innerHTML = t(g.live ? 'tr_var_live' : 'tr_var_done');
    $('tr-live-btn')?.classList.toggle('on', cur === live);
    if (this.engineOn) this.runEngine();
  },
  // Turned board: Black at the bottom, so the players' rows and the
  // evaluation bar turn with it.
  applyFlip() {
    const f = !!this.flipped, bd = this.body().querySelector('.tr-bd');
    this.board.setOrientation(f ? 'b' : 'w');
    bd.before($(f ? 'tr-clk-w' : 'tr-clk-b').parentElement);
    bd.after($(f ? 'tr-clk-b' : 'tr-clk-w').parentElement);
    bd.classList.toggle('flip', f);
  },
  setBar(ev) { const i = $('tr-evbar')?.querySelector('i'); if (i) i.style.height = evalPct(ev) + '%'; },

  // ── The engine (🖥): the app's one Stockfish, one line, an arrow ──
  toggleEngine() {
    this.engineOn = !this.engineOn;
    if (!this.engineOn) this.stopEngine(false);
    this.update();
  },
  stopEngine(off = true) {
    if (off) this.engineOn = false;
    if (this.engineRunning) { engine.stop(); this.engineRunning = false; }
    $('tr-eng')?.classList.add('hidden');
    $('tr-eng-btn')?.classList.remove('on');
    $('tr-eng-btn')?.setAttribute('aria-pressed', 'false');
    this.board?.setLiveShapes(null);
  },
  runEngine() {
    const fen = this.tree.current.fen, box = $('tr-eng');
    $('tr-eng-btn').classList.add('on'); $('tr-eng-btn').setAttribute('aria-pressed', 'true');
    box.classList.remove('hidden');
    if (this.engineFen === fen && this.engineRunning) return;
    this.engineFen = fen; this.engineRunning = true;
    box.innerHTML = `<span class="m">${esc(t('loading'))}</span>`;
    engine.onLine = lines => {
      if (!this.engineOn || this.view !== 'game' || activeScreen !== 'torneos' || this.tree.current.fen !== fen) return;
      const l = lines[0]; if (!l) return;
      box.innerHTML = `<b>${esc(l.scoreText)}</b><span>${esc(pvWithNumbers(fen, l.pvSan.slice(0, 8)))}</span><small>${esc(t('tr_depth').replace('{n}', l.depth))}</small>`;
      this.setBar(Math.abs(l.scoreNum) >= 9000 ? (l.scoreNum > 0 ? 10 : -10) : Math.max(-10, Math.min(10, l.scoreNum / 100)));
      const u = l.firstUci;
      this.board.setLiveShapes(u ? { squares: [], arrows: [{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'green' }] } : null);
    };
    engine.analyse(fen, 1).catch(() => { box.innerHTML = `<span class="m">⚠️ ${esc(t('engine_timeout'))}</span>`; this.engineRunning = false; });
  },

  // Into Analysis for everything else, with my variations and at the same move.
  toAnalysis() {
    const tr = this.tree, path = [];
    for (let n = tr.current; n.parent; n = n.parent) path.unshift(n.parent.children.indexOf(n));
    this.stopEngine();
    const copy = parsePgn(tr.toPgn());
    Analysis.loadTree(copy, { baseId: null, gameId: null, fromGameReview: true, showHead: true });
    let n = copy.root;
    for (const i of path) n = n.children[i] || n;
    copy.goto(n); Analysis.refresh();
  },

  // A live round is read again every 20 s while Torneos is on screen; a game
  // being watched follows the new moves unless the player stepped back.
  tick() {
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      if (activeScreen !== 'torneos' || document.hidden) return;
      if (this.view !== 'list' && this.round?.ongoing) {
        try {
          await this.loadRound();
          if (this.view === 'event') this.paintEvent();
          else if (this.view === 'game') {
            const g = this.games[this.gameIdx];
            if (g && g.white === this.game.white && g.black === this.game.black) {
              const was = this.game.live; this.merge(g); if (this.follow) this.tree.current = this.liveNode();
              if (was !== g.live) this.paintGame(); else this.update();
            }
          }
        } catch { /* try again next time */ }
      }
      this.tick();
    }, LIVE_MS);
  },
};

document.addEventListener('visibilitychange', () => { if (!document.hidden && activeScreen === 'torneos') Torneos.tick(); });
