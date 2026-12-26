// Mini-games (v380, Adrian): a section of the Play tab with short games that
// train how the pieces move, board vision and memory. No rating and no
// leaderboard, only stars per level (Adrian: "an informal stuff").
//
// One screen, three faces: the games (#mg-hub), one game's levels
// (#mg-levels), and a level being played (#mg-game). The games themselves
// are in js/mg-games.js; their rules, with no screen, in js/mg-rules.js; the
// levels in js/mg-levels.js.
//
// Stars: kv 'mgStars' = { 'hunt-0': 3, ... }, the best of each level. It
// follows the account (js/firebase.js SYNCED_KEYS). A level opens once the
// one before it has a star.
//
// Imports from js/app.js (cycle): touched inside functions only.
import { t } from './i18n.js';
import { Board, getPieceSet } from './board.js';
import * as db from './db.js';
import { Sound } from './sound.js';
import { PLACE_LEVELS, HUNT_LEVELS, MEMORY_LEVELS, FLASH_LEVELS, ARMY_LEVELS, C960_LEVELS } from './mg-levels.js';
import { ArmyGame, Chess960Game } from './mg-engine-games.js';
import { PlaceGame, HuntGame, MemoryGame, FlashGame } from './mg-games.js';
import { CoordUI } from './coord-ui.js';
import { $, esc, showScreen } from './app.js';
import { Play } from './play.js';

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.85 5.95 6.5.82-4.78 4.5 1.22 6.45L12 17.2l-5.79 3.12 1.22-6.45-4.78-4.5 6.5-.82z"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICON = {
  memory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.5"/></svg>',
  flash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 12h17M12 3.5v17"/><rect x="12" y="3.5" width="8.5" height="8.5" fill="currentColor" stroke="none" opacity=".55"/></svg>',
  army: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4l9 9M4 9l5-5M7.5 15.5 4 19l1 1 3.5-3.5"/><path d="M19 4l-9 9M20 9l-5-5M16.5 15.5 20 19l-1 1-3.5-3.5"/></svg>',
  c960: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3.5c2.5 0 3.5 1.5 5 5s2.5 5 5 5H21"/><path d="M18 14l3 3-3 3"/><path d="M3 17h3.5c1.3 0 2.2-.4 3-1.2M14.5 8.2c.8-.8 1.7-1.2 3-1.2H21"/><path d="M18 4l3 3-3 3"/></svg>',
  coords: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4v16M4 16h16"/><path d="M12 8h4v4h-4z"/></svg>',
};
const pieceImg = (p, cls = '') => `<img class="${cls}" src="${getPieceSet()}/${p}.svg" alt="" draggable="false">`;

// The games, in the order of the list. `coords` is the Coordinates trainer
// of the Learn tab, listed here too so every quick game is in one place.
const GAMES = [
  { id: 'hunt', levels: HUNT_LEVELS, game: HuntGame, icon: () => pieceImg('wN'), glyph: '♞' },
  { id: 'place', levels: PLACE_LEVELS, game: PlaceGame, icon: () => pieceImg('wQ'), glyph: '♛' },
  { id: 'memory', levels: MEMORY_LEVELS, game: MemoryGame, icon: () => ICON.memory, glyph: '♜' },
  { id: 'flash', levels: FLASH_LEVELS, game: FlashGame, icon: () => ICON.flash, glyph: '♝' },
  { id: 'army', levels: ARMY_LEVELS, game: ArmyGame, icon: () => ICON.army, glyph: '♜' },
  { id: 'c960', levels: C960_LEVELS, game: Chess960Game, icon: () => ICON.c960, glyph: '♚' },
  { id: 'coords', icon: () => ICON.coords, glyph: '♟' },
];
const game = id => GAMES.find(g => g.id === id);

export const MiniGames = {
  board: null,
  stars: {},          // kv mgStars
  read: null,
  g: null,            // the game open in #mg-levels / #mg-game
  i: 0,               // its level
  cur: null,          // the running game object (js/mg-games.js)

  init() {
    this.board = new Board($('mg-board'), { interactive: false, onSound: type => Sound.play(type) });
    this.board.el.addEventListener('pointerdown', e => {
      const sq = e.target.closest('.sq');
      if (sq && this.cur?.tap) this.cur.tap(sq.dataset.sq);
    });
    $('mg-levels-back').onclick = () => this.showHub();
    $('mg-game-back').onclick = () => this.openGame(this.g.id);
    $('mg-retry').onclick = () => this.play(this.i);
    $('mg-to-levels').onclick = () => this.openGame(this.g.id);
    $('mg-next').onclick = () => this.play(this.i + 1);
  },

  load() {
    return this.read ||= (async () => { this.stars = (await db.kvGet('mgStars', null)) || {}; })();
  },
  // After a sign-in the account's stars may have replaced these.
  async reload() { this.read = null; await this.load(); if (!$('mg-hub').classList.contains('hidden')) this.paintHub(); },

  starsOf(id, i) { return +this.stars[`${id}-${i}`] || 0; },
  total(g) { return g.levels.reduce((a, _, i) => a + this.starsOf(g.id, i), 0); },
  open(i) { return i === 0 || this.starsOf(this.g.id, i - 1) > 0; },

  async onEnter() {
    this.stop();
    await this.load();
    this.showHub();
  },

  view(v) {
    for (const k of ['hub', 'levels', 'game']) $('mg-' + k).classList.toggle('hidden', k !== v);
    document.querySelector('main').scrollTop = 0;
  },

  stop() {
    this.cur?.stop?.();
    this.cur = null;
    $('mg-result')?.classList.add('hidden');
  },

  // ── the games ──
  showHub() {
    this.stop();
    this.view('hub');
    this.paintHub();
  },

  paintHub() {
    const withLevels = GAMES.filter(g => g.levels);
    const got = withLevels.reduce((a, g) => a + this.total(g), 0);
    const max = withLevels.reduce((a, g) => a + g.levels.length * 3, 0);
    $('mg-total').innerHTML = `${STAR}<b>${got}</b><span>/ ${max}</span>`;
    $('mg-bar').style.width = (max ? Math.round(100 * got / max) : 0) + '%';
    $('mg-games').innerHTML = GAMES.map((g, k) => {
      const pill = g.levels ? `<span class="mg-pill">${STAR}${this.total(g)}<small>/${g.levels.length * 3}</small></span>` : '';
      const bar = g.levels ? `<span class="mg-card-bar"><i style="width:${Math.round(100 * this.total(g) / (g.levels.length * 3))}%"></i></span>` : '';
      return `<button type="button" class="mg-card" data-g="${g.id}" style="--d:${k * 55}ms">${pill}` +
        `<span class="mg-ic">${g.icon()}</span><b>${esc(t('mg_' + g.id))}</b>` +
        `<span class="mg-sub">${esc(t('mg_' + g.id + '_sub'))}</span>${bar}<i class="mg-glyph" aria-hidden="true">${g.glyph}</i></button>`;
    }).join('');
    for (const b of $('mg-games').querySelectorAll('.mg-card')) b.onclick = () => this.openGame(b.dataset.g);
  },

  // ── one game's levels ──
  openGame(id) {
    this.stop();
    if (id === 'coords') { CoordUI.openFrom('minigames'); return; }
    this.g = game(id);
    this.view('levels');
    $('mg-levels-ic').innerHTML = this.g.icon();
    $('mg-levels-title').textContent = t('mg_' + id);
    $('mg-levels-how').textContent = t('mg_' + id + '_how');
    const max = this.g.levels.length * 3;
    $('mg-levels-stars').innerHTML = `${STAR}<b>${this.total(this.g)}</b>/${max}`;
    const firstOpen = this.g.levels.findIndex((_, i) => this.open(i) && !this.starsOf(id, i));
    $('mg-level-grid').innerHTML = this.g.levels.map((lv, i) => {
      const s = this.starsOf(id, i), open = this.open(i);
      const stars = [0, 1, 2].map(k => `<i class="${k < s ? 'on' : ''}">${STAR}</i>`).join('');
      const art = open ? this.g.game.tileArt(lv, pieceImg) : LOCK;
      return `<button type="button" class="mg-lv${open ? '' : ' locked'}${i === firstOpen ? ' next' : ''}${s === 3 ? ' full' : ''}" data-i="${i}" style="--d:${i * 30}ms"${open ? '' : ' disabled'}>` +
        `<span class="mg-lv-n">${i + 1}</span><span class="mg-lv-art">${art}</span>` +
        `<span class="mg-lv-name">${esc(this.g.game.levelName(lv, t))}</span><span class="mg-lv-stars">${stars}</span></button>`;
    }).join('');
    for (const b of $('mg-level-grid').querySelectorAll('.mg-lv:not(.locked)')) b.onclick = () => this.play(+b.dataset.i);
    // v434: Chess960 can also be played freely, in Play, set up as any game.
    $('mg-c960-free').classList.toggle('hidden', id !== 'c960');
    // Chess960 is played to the end, so say plainly what 1, 2 and 3 stars mean.
    const rule = $('mg-levels-rule');
    rule.classList.toggle('hidden', id !== 'c960');
    rule.innerHTML = id !== 'c960' ? '' : [1, 2, 3].map(n =>
      `<li><span class="mg-rule-st">${STAR.repeat(n)}</span><span>${esc(t('mg_c960_star' + n).replace('{n}', this.g.levels[0].fast))}</span></li>`).join('');
    $('mg-c960-free').onclick = () => Play.openVariant('960');
  },

  // ── a level ──
  play(i) {
    this.stop();
    if (!this.g?.levels?.[i]) { this.openGame(this.g.id); return; }
    this.i = i;
    this.view('game');
    $('mg-game-title').textContent = `${t('mg_level')} ${i + 1} · ${this.g.game.levelName(this.g.levels[i], t)}`;
    $('mg-board').classList.remove('mg-nocoords', 'mg-veiled');
    $('mg-below').innerHTML = '';
    $('mg-actions').innerHTML = '';
    this.setChips([]);
    this.setGoal('');
    this.clearMarks();
    this.board.interactive = false;
    this.board.onMove = () => {};
    this.board.setOrientation('w');
    this.cur = Object.create(this.g.game);
    this.cur.start(this, this.g.levels[i], i);
  },

  // What the running game puts on the screen.
  setGoal(text) { $('mg-goal').textContent = text; },
  setChips(chips) {
    $('mg-chips').innerHTML = chips.map(c => `<span class="mg-chip${c.cls ? ' ' + c.cls : ''}" id="${c.id || ''}">${c.html}</span>`).join('');
  },
  chip(id, html) { const el = $(id); if (el) el.innerHTML = html; },
  setActions(acts) {
    const box = $('mg-actions');
    box.innerHTML = '';
    for (const a of acts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn mg-act' + (a.primary ? ' primary' : '');
      if (a.id) b.id = a.id;
      b.innerHTML = (a.icon || '') + `<span>${esc(a.label)}</span>`;
      b.onclick = a.onClick;
      box.append(b);
    }
  },
  // A mark drawn on a square, under the piece (css .mg-mark).
  mark(sq, cls, html = '') {
    const s = this.board.squares[sq];
    if (!s) return null;
    const m = document.createElement('span');
    m.className = 'mg-mark ' + cls;
    m.innerHTML = html;
    s.append(m);
    return m;
  },
  clearMarks(cls = '') {
    this.board.el.querySelectorAll('.mg-mark' + (cls ? '.' + cls : '')).forEach(m => m.remove());
  },
  star: STAR,
  pieceImg,
  get $below() { return $('mg-below'); },
  get $board() { return $('mg-board'); },

  // The level is over: keep its best, open the next, show the stars.
  async finish(stars, line) {
    const key = `${this.g.id}-${this.i}`;
    const before = this.starsOf(this.g.id, this.i);
    if (stars > before) {
      this.stars = { ...this.stars, [key]: stars };
      await db.kvSet('mgStars', this.stars);
      // v389: the mini-game trophies and the "Constelación" banner
      import('./badges.js').then(m => m.Badges.checkNew(1500));
      import('./challenges.js').then(m => m.Challenges.check());
    }
    const card = $('mg-result');
    const last = this.i + 1 >= this.g.levels.length;
    $('mg-result-title').textContent = t(stars === 0 ? 'mg_res_fail' : stars === 3 ? 'mg_res_3' : 'mg_res_ok');
    $('mg-result-line').textContent = line || '';
    $('mg-result-best').textContent = stars > before && before ? t('mg_res_better') : '';
    $('mg-result-stars').innerHTML = [0, 1, 2].map(k => `<i class="${k < stars ? 'on' : ''}" style="--d:${200 + k * 220}ms">${STAR}</i>`).join('');
    $('mg-next').classList.toggle('hidden', stars === 0 || last);
    $('mg-next').textContent = t('mg_next');
    $('mg-retry').textContent = t(stars === 0 ? 'mg_try_again' : 'mg_retry');
    $('mg-retry').classList.toggle('primary', stars === 0 || last);
    card.classList.remove('hidden');
    Sound.play(stars ? 'puzzle-correct' : 'puzzle-wrong');
  },
};
