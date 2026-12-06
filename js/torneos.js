// Torneos (v303, Adrian 2026-12-05): the world's top events, live. The list,
// one event (games / standings / info), one game (board, clocks, evaluation,
// step through it, open it in Analysis). Menu: Comunidad, under Clase.
//
// Everything comes from OUR Worker (tools/torneos/worker.js), never from
// Lichess directly: TORNEOS_API. A live round is asked again every 20 s while
// it is on screen. Rules in js/torneos-rules.js.
// Imports from js/app.js (cycle): used inside functions only.
import { t, getLang } from './i18n.js';
import { $, esc, showScreen, activeScreen, Analysis } from './app.js';
import { miniBoardHtml } from './board.js';
import { parsePgn } from './tree.js';
import { splitPgn, parseGame, clocksAt, evalAt, evalPct, resultMarks, halfScore, pickRound, roundShort, isMatch, surname, liveOne } from './torneos-rules.js';

export const TORNEOS_API = 'https://torneos.chesstrainingcenter.app';
// The browser tests (and trying it before the Worker is live) point it at
// tools/torneos/serve-local.mjs.
const api = () => localStorage.getItem('torneosApi') || TORNEOS_API;
const LIVE_MS = 20000;

async function get(path, text = false) {
  const r = await fetch(api() + path, { cache: 'no-store' });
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
const pl = (title, name, elo) => `${title ? `<i>${esc(title)}</i>` : ''}${esc(surname(name))}${elo ? `<small>${esc(elo)}</small>` : ''}`;

export const Torneos = {
  view: 'list',        // 'list' | 'event' | 'game'
  tour: null, rounds: [], round: null, games: [], tab: 'games', players: null,
  game: null, ply: -1, follow: true, timer: null,

  // The menu shows Torneos once our Worker answers: before it is set up (and
  // with no connection) the tab stays out of sight instead of opening on an error.
  async probe() {
    try { this.events = await get('/events'); this.eventsAt = Date.now(); document.querySelector('#tabbar button[data-screen="torneos"]')?.classList.remove('hidden'); } catch { /* next opening */ }
    this.paintHome(false);
  },

  // ── Home's "live now" strip (v305, Adrian) ──
  // Shown only while a top event has a round being played, from the same
  // /events answer the tab uses (asked again at most every 2 minutes). Hidden
  // when nothing is live, offline, or before our server is set up.
  events: null, eventsAt: 0,
  async paintHome(fetchIfOld = true) {
    const el = $('home-live'); if (!el) return;
    if (fetchIfOld && this.eventsAt && Date.now() - this.eventsAt > 120000) {
      try { this.events = await get('/events'); this.eventsAt = Date.now(); } catch { this.events = null; }
    }
    const b = this.events && liveOne(this.events);
    el.classList.toggle('hidden', !b);
    if (!b) return;
    el.innerHTML = `<span class="tr-live">${esc(t('tr_live'))}</span><span class="hl-txt"><b>${esc(b.tour.name)}</b>`
      + `<small>${esc(rname(b.round.name))}</small></span><span class="hl-go">${esc(t('tr_open'))} →</span>`;
    el.onclick = () => { showScreen('torneos'); this.openEvent(b.tour.id); };
  },

  onEnter() { this.view === 'list' ? this.list() : this.view === 'event' ? this.paintEvent() : this.paintGame(); this.tick(); },

  body() { return $('tr-body'); },
  state(msg, retry = true) {
    this.body().innerHTML = `<div class="tr-state"><span aria-hidden="true">♟️</span><p>${esc(msg)}</p>${retry ? `<button type="button" class="btn" id="tr-retry">${esc(t('tr_retry'))}</button>` : ''}</div>`;
    const b = $('tr-retry'); if (b) b.onclick = () => this.onEnter();
  },

  // ── The list ──
  async list() {
    this.view = 'list';
    const body = this.body();
    if (!body.querySelector('.tr-hero')) body.innerHTML = `<p class="tr-loading">${esc(t('loading'))}</p>`;
    let d;
    try { d = await get('/events'); } catch { this.state(t('tr_offline')); return; }
    if (this.view !== 'list') return;
    const card = (b, live) => {
      const tr = b.tour, r = b.round, info = tr.info || {};
      const sub = [info.format, info.location].filter(Boolean).join(' · ');
      const foot = live && r?.ongoing ? `<span><span class="tr-live">${esc(t('tr_playing'))}</span> ${esc(rname(r.name))}</span>`
        : live && r ? `<span>${esc(rname(r.name))}${r.startsAt ? ` · ${esc(when(r.startsAt))}` : ''}</span>`
        : `<span>${esc(r?.startsAt ? when(r.startsAt) : dateRange(tr.dates))}</span>`;
      return `<button type="button" class="tr-ev" data-id="${esc(tr.id)}"><span class="k">${esc(info.location || t('tr_event'))}</span><b>${esc(tr.name)}</b>`
        + `${sub ? `<small>${esc(sub)}</small>` : ''}${isMatch(tr) ? `<span class="tr-score" data-score="${esc(tr.id)}"></span>` : ''}`
        + `<span class="row2">${foot}<span class="tr-go">${esc(t('tr_open'))} →</span></span></button>`;
    };
    const sec = (title, list, live, live0) => list.length ? `<h3 class="tr-sec">${live0 ? `<span class="tr-live">${esc(t('tr_live'))}</span>` : esc(title)}</h3>${list.map(b => card(b, live)).join('')}` : '';
    body.innerHTML = `<div class="tr-hero"><b>${esc(t('tab_torneos'))}</b><small>${esc(t('tr_hero'))}</small></div>`
      + (d.active.length + d.upcoming.length + d.past.length ? '' : `<div class="tr-state"><span aria-hidden="true">🏆</span><p>${esc(t('tr_none'))}</p></div>`)
      + sec('', d.active, true, true) + sec(t('tr_upcoming'), d.upcoming, false) + sec(t('tr_past'), d.past, false)
      + `<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    body.querySelectorAll('.tr-ev').forEach(b => { b.onclick = () => this.openEvent(b.dataset.id); });
    // A match shows its score: the standings of its two players.
    body.querySelectorAll('[data-score]').forEach(async el => {
      try {
        const ps = await get('/players/' + el.dataset.score);
        if (ps.length === 2) el.innerHTML = `<span>${esc(surname(ps[0].name))}<small>${esc(ps[0].rating ?? '')}</small></span><em>${halfScore(ps[0].score)} – ${halfScore(ps[1].score)}</em><span>${esc(surname(ps[1].name))}<small>${esc(ps[1].rating ?? '')}</small></span>`;
      } catch { /* the card stands without it */ }
    });
  },

  // ── One event ──
  async openEvent(id) {
    this.view = 'event'; this.tab = 'games'; this.players = null; this.games = [];
    this.body().innerHTML = `<p class="tr-loading">${esc(t('loading'))}</p>`;
    document.querySelector('main').scrollTop = 0;
    try {
      const d = await get('/event/' + id);
      this.tour = d.tour; this.rounds = d.rounds; this.round = pickRound(d.rounds);
      await this.loadRound();
    } catch { this.state(t('tr_offline')); return; }
    this.paintEvent();
  },
  async loadRound() {
    if (!this.round) { this.games = []; return; }
    const text = await get('/round/' + this.round.id, true);
    this.games = splitPgn(text).map(parseGame);
  },
  back() { return `<button type="button" class="btn tr-back" id="tr-back">← ${esc(t('back'))}</button>`; },
  paintEvent() {
    if (this.view !== 'event' || !this.tour) return;
    const tr = this.tour, info = tr.info || {};
    const tabs = ['games', 'standings', 'info'].map(k => `<button type="button" role="tab" data-t="${k}" class="${this.tab === k ? 'on' : ''}" aria-selected="${this.tab === k}"><span>${esc(t('tr_tab_' + k))}</span></button>`).join('');
    let inner = '';
    if (this.tab === 'games') {
      inner = `<div class="tr-rounds" role="tablist">${this.rounds.map(r => `<button type="button" data-r="${esc(r.id)}" class="${r.id === this.round?.id ? 'on' : ''}${r.ongoing ? ' lv' : ''}" title="${esc(rname(r.name))}">${esc(roundShort(r.name, t('tr_game_short')))}</button>`).join('')}</div>`
        + `<p class="tr-round-name">${esc(rname(this.round?.name))}${this.round?.startsAt && !this.round.finished && !this.round.ongoing ? ` · ${esc(when(this.round.startsAt))}` : ''}</p>`
        + (this.games.length ? this.games.map((g, i) => this.gameRow(g, i)).join('') : `<div class="tr-state small"><p>${esc(t('tr_no_games'))}</p></div>`);
    } else if (this.tab === 'standings') {
      inner = this.players ? (this.players.length ? `<div class="tr-table">${this.players.map(p => `<div><span class="n">${esc(p.rank ?? '')}</span><span class="p">${pl(p.title, p.name, p.rating)}</span><b>${halfScore(p.score)}</b><small>/${esc(p.played)}</small></div>`).join('')}</div>`
        : `<div class="tr-state small"><p>${esc(t('tr_no_standings'))}</p></div>`) : `<p class="tr-loading">${esc(t('loading'))}</p>`;
    } else {
      const row = (k, v) => (v ? `<div><span>${esc(t(k))}</span><b>${esc(v)}</b></div>` : '');
      inner = `<div class="tr-info">${row('tr_i_format', info.format)}${row('tr_i_tc', info.tc)}${row('tr_i_place', info.location)}${row('tr_i_players', info.players)}${row('tr_i_dates', dateRange(tr.dates))}</div>`;
    }
    this.body().innerHTML = `${this.back()}<div class="tr-ev tr-ev-head"><span class="k">${esc(info.location || t('tr_event'))}</span><b>${esc(tr.name)}</b>`
      + `${info.format || info.tc ? `<small>${esc([info.format, info.tc].filter(Boolean).join(' · '))}</small>` : ''}</div>`
      + `<div class="pseg tr-tabs" role="tablist">${tabs}</div>${inner}<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    $('tr-back').onclick = () => { this.view = 'list'; this.list(); };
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
    this.body().querySelectorAll('.tr-g').forEach(row => { row.onclick = () => this.openGame(+row.dataset.i); });
    this.body().querySelector('.tr-rounds .on')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  },
  gameRow(g, i) {
    const last = g.plies.at(-1), fen = (last?.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR').split(' ')[0];
    const [a, b] = resultMarks(g.result), c = clocksAt(g, g.plies.length - 1);
    const st = g.live ? (g.plies.length ? `<span class="tr-live">${esc(t('tr_playing'))}</span> · ${esc(t('tr_move').replace('{n}', Math.ceil(g.plies.length / 2)))}` : esc(t('tr_not_started'))) : esc(t('tr_finished'));
    return `<button type="button" class="tr-g" data-i="${i}"><span class="mini-board">${miniBoardHtml(fen, { last: last ? { from: last.from, to: last.to } : null })}</span><span class="ps">`
      + `<span><span>${pl(g.whiteTitle, g.white, g.whiteElo)}</span><em>${g.live ? esc(c.w || '') : a}</em></span>`
      + `<span><span>${pl(g.blackTitle, g.black, g.blackElo)}</span><em>${g.live ? esc(c.b || '') : b}</em></span>`
      + `<span class="st">${st}</span></span></button>`;
  },

  // ── One game ──
  openGame(i) {
    this.view = 'game'; this.gameIdx = i; this.game = this.games[i]; this.ply = this.game.plies.length - 1; this.follow = true;
    document.querySelector('main').scrollTop = 0;
    this.paintGame();
  },
  paintGame() {
    const g = this.game; if (this.view !== 'game' || !g) return;
    const n = g.plies.length, p = this.ply, cur = g.plies[p];
    const fen = (cur?.fen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR').split(' ')[0];
    const c = clocksAt(g, p), ev = evalAt(g, p), toMove = p % 2 === 0 ? 'b' : 'w';
    const moves = g.plies.map((m, k) => `${k % 2 === 0 ? `<b>${k / 2 + 1}.</b>` : ''}<span data-k="${k}" class="${k === p ? 'on' : ''}">${esc(m.san)}</span>`).join(' ');
    const [ra, rb] = resultMarks(g.result);
    this.body().innerHTML = `${this.back()}<div class="tr-ev tr-ev-head small"><span class="k">${esc(this.tour?.name || '')} · ${esc(rname(this.round?.name))}</span>`
      + `<b>${esc(surname(g.white))} – ${esc(surname(g.black))}${g.live ? '' : ` · ${ra}–${rb}`}</b>${g.live ? `<span class="tr-live">${esc(t('tr_playing'))}</span>` : ''}</div>`
      + `<div class="tr-pl"><span>${pl(g.blackTitle, g.black, g.blackElo)}</span><span class="tr-clk${g.live && toMove === 'b' && p === n - 1 ? ' on' : ''}">${esc(c.b || '–')}</span></div>`
      + `<div class="tr-bd"><div class="tr-ev-bar" title="${ev == null ? '' : (ev > 0 ? '+' : '') + ev}"><i style="height:${evalPct(ev)}%"></i></div><div class="mini-board">${miniBoardHtml(fen, { last: cur ? { from: cur.from, to: cur.to } : null })}</div></div>`
      + `<div class="tr-pl"><span>${pl(g.whiteTitle, g.white, g.whiteElo)}</span><span class="tr-clk${g.live && toMove === 'w' && p === n - 1 ? ' on' : ''}">${esc(c.w || '–')}</span></div>`
      + `<div class="tr-nav"><button type="button" data-go="first" aria-label="${esc(t('tr_first'))}">⏮</button><button type="button" data-go="prev" aria-label="${esc(t('tr_prev'))}">◀</button>`
      + `<button type="button" data-go="next" aria-label="${esc(t('tr_next'))}">▶</button><button type="button" data-go="last" aria-label="${esc(t('tr_last'))}">⏭</button></div>`
      + `<div class="tr-mv">${moves || esc(t('tr_not_started'))}</div>`
      + `<button type="button" class="btn big tr-analyze" id="tr-analyze">🔍 ${esc(t('tr_analyze'))}</button>`
      + `<p class="tr-credit">${esc(t('tr_credit'))}</p>`;
    $('tr-back').onclick = () => { this.view = 'event'; this.paintEvent(); };
    this.body().querySelector('.tr-nav').onclick = e => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      const k = b.dataset.go;
      this.ply = k === 'first' ? -1 : k === 'prev' ? Math.max(-1, this.ply - 1) : k === 'next' ? Math.min(n - 1, this.ply + 1) : n - 1;
      this.follow = this.ply === n - 1;
      this.paintGame();
    };
    this.body().querySelector('.tr-mv').onclick = e => {
      const s = e.target.closest('[data-k]'); if (!s) return;
      this.ply = +s.dataset.k; this.follow = this.ply === n - 1; this.paintGame();
    };
    this.body().querySelector('.tr-mv .on')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
    $('tr-analyze').onclick = () => {
      const tree = parsePgn(g.pgn.replace(/\{[^}]*\}/g, ''));
      Analysis.loadTree(tree, { baseId: null, gameId: null, fromGameReview: true });
    };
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
              this.game = g; if (this.follow) this.ply = g.plies.length - 1; this.paintGame();
            }
          }
        } catch { /* try again next time */ }
      }
      this.tick();
    }, LIVE_MS);
  },
};

document.addEventListener('visibilitychange', () => { if (!document.hidden && activeScreen === 'torneos') Torneos.tick(); });
