// Mini-games (Play tab): the four games with levels. The screen around them
// is js/minigames.js (MiniGames, passed in as `mg`); the rules are
// js/mg-rules.js. Each game is a prototype: MiniGames.play() makes a fresh
// object from it for every level played, so nothing is left over between two.
//
// A game has:  levelName(level, t)  tileArt(level, pieceImg)
//              start(mg, level, i)  tap(square)  stop()
import { t } from './i18n.js';
import { getPieceSet } from './board.js';
import { Sound } from './sound.js';
import { ENDGAMES } from './endgames-data.js';
import { PUZZLES, ensureForRating } from './puzzles.js';
import { MEMORY_SECONDS, FLASH_SECONDS } from './mg-levels.js';
import {
  idx, name, FILES, conflicts, covered, placeSolved, placeStars,
  pawnAttacks, huntMoves, huntOptimal, huntStars,
  tourSquares, tourMoves, tourHint, tourStars,
  memoryCheck, memoryStars, placementMap, mapToFen, flashStars,
} from './mg-rules.js';

const ALL = [...Array(64).keys()];
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const ic = {
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  hint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
};

// A clock that counts up from start(), painting a chip once a second.
function upClock(game, id) {
  game.t0 = Date.now();
  const paint = () => game.mg.chip(id, ic.clock + clock(game.secs()));
  game.secs = () => Math.floor((Date.now() - game.t0) / 1000);
  paint();
  game.timer = setInterval(paint, 1000);
}

// ════════════════ In peace: place the pieces ════════════════
export const PlaceGame = {
  levelName(lv, tr) { return `${lv.count} ${tr('mg_pc_' + lv.piece + (lv.count > 1 ? 's' : ''))}` + (lv.goal === 'cover' ? ' · ' + tr('mg_cover_short') : lv.fixed ? ' · ' + tr('mg_fixed_short') : ''); },
  tileArt(lv, img) { return img('w' + lv.piece.toUpperCase()); },

  start(mg, lv) {
    this.mg = mg; this.lv = lv;
    this.fixed = new Set((lv.fixed || []).map(idx));
    this.on = new Set(this.fixed);
    this.usedView = false;
    this.showView = lv.goal === 'cover';    // covering: what is reached IS the game
    this.done = false;
    const what = t('mg_pc_' + lv.piece + 's');
    mg.setGoal(t(lv.goal === 'cover' ? 'mg_place_goal_cover' : 'mg_place_goal').replace('{n}', lv.count).replace('{p}', what) +
      (lv.fixed ? ' ' + t('mg_place_fixed') : ''));
    mg.setChips([{ id: 'mg-c-time', html: '' }, { id: 'mg-c-count', html: '', cls: 'gold' }]);
    upClock(this, 'mg-c-time');
    const acts = [{ label: t('mg_reset'), icon: ic.reset, onClick: () => { this.on = new Set(this.fixed); this.paint(); } }];
    if (lv.goal !== 'cover') acts.unshift({ id: 'mg-view', label: t('mg_view'), icon: ic.eye, onClick: () => this.toggleView() });
    mg.setActions(acts);
    this.paint();
  },

  toggleView() {
    this.showView = !this.showView;
    if (this.showView) this.usedView = true;
    $id('mg-view')?.classList.toggle('on', this.showView);
    this.paint();
  },

  paint() {
    const mg = this.mg, P = this.lv.piece.toUpperCase();
    const map = {};
    for (const s of this.on) map[name(s)] = 'w' + P;
    mg.board.setPosition(mapToFen(map));
    mg.clearMarks();
    const list = [...this.on];
    if (this.showView) for (const s of covered(this.lv.piece, list)) if (!this.on.has(s)) mg.mark(name(s), 'mg-reach');
    if (this.lv.goal !== 'cover') for (const s of conflicts(this.lv.piece, list)) mg.mark(name(s), 'mg-bad');
    for (const s of this.fixed) mg.mark(name(s), 'mg-fixed');
    mg.chip('mg-c-count', `${this.on.size}/${this.lv.count}`);
  },

  tap(sq) {
    if (this.done) return;
    const s = idx(sq);
    if (this.fixed.has(s)) { this.mg.mark(sq, 'mg-nudge'); setTimeout(() => this.mg.clearMarks('mg-nudge'), 400); return; }
    if (this.on.has(s)) this.on.delete(s);
    else if (this.on.size >= this.lv.count) { flashChip('mg-c-count'); return; }
    else this.on.add(s);
    Sound.play('move');
    this.paint();
    if (placeSolved(this.lv, [...this.on])) {
      this.done = true;
      clearInterval(this.timer);
      const secs = this.secs();
      for (const s2 of this.on) this.mg.mark(name(s2), 'mg-win');
      setTimeout(() => this.mg.finish(placeStars(secs, this.lv.times, this.usedView),
        t('mg_line_time').replace('{t}', clock(secs)) + (this.usedView ? ' · ' + t('mg_line_view') : '')), 700);
    }
  },

  stop() { clearInterval(this.timer); this.done = true; },
};

// ════════════════ Star hunt, and the knight's tours ════════════════
export const HuntGame = {
  levelName(lv, tr) {
    if (lv.tour) return lv.tour === 8 ? tr('mg_tour_full') : `${tr('mg_tour')} ${lv.tour}×${lv.tour}`;
    const p = tr('mg_pc_' + lv.piece);
    return p[0].toUpperCase() + p.slice(1) + (lv.pawns?.length ? ' + ' + tr('mg_pawns') : '');
  },
  tileArt(lv, img) { return img('w' + lv.piece.toUpperCase()); },

  start(mg, lv) {
    this.mg = mg; this.lv = lv; this.done = false;
    this.pos = idx(lv.start);
    this.P = 'w' + lv.piece.toUpperCase();
    if (lv.tour) return this.startTour();
    this.pawns = (lv.pawns || []).map(idx);
    this.danger = pawnAttacks(this.pawns);
    this.left = new Set(lv.stars.map(idx));
    this.moves = 0;
    this.best = huntOptimal(lv);
    mg.setGoal(t('mg_hunt_goal').replace('{p}', t('mg_pc_' + lv.piece + '_the')) + (this.pawns.length ? ' ' + t('mg_hunt_pawns') : ''));
    mg.setChips([{ id: 'mg-c-stars', html: '', cls: 'gold' }, { id: 'mg-c-moves', html: '' }]);
    mg.setActions([{ label: t('mg_reset'), icon: ic.reset, onClick: () => this.mg.play(this.mg.i) }]);
    this.paint(null);
  },

  fen() {
    const map = { [name(this.pos)]: this.P };
    for (const p of this.pawns || []) map[name(p)] = 'bP';
    return mapToFen(map);
  },

  paint(last) {
    const mg = this.mg;
    mg.board.setPosition(this.fen(), last);
    mg.clearMarks();
    for (const s of this.danger) mg.mark(name(s), 'mg-danger');
    for (const s of this.left) mg.mark(name(s), 'mg-star', mg.star);
    if (!this.done) for (const s of huntMoves(this.lv.piece, this.pos, this.pawns)) mg.mark(name(s), 'mg-dest');
    const got = this.lv.stars.length - this.left.size;
    mg.chip('mg-c-stars', `${mg.star}${got}/${this.lv.stars.length}`);
    mg.chip('mg-c-moves', `${t('mg_moves')} ${this.moves}`);
  },

  tap(sq) {
    if (this.done) return;
    if (this.lv.tour) return this.tourTap(sq);
    const s = idx(sq);
    if (!huntMoves(this.lv.piece, this.pos, this.pawns).includes(s)) return;
    const from = name(this.pos);
    this.pos = s; this.moves++;
    const got = this.left.delete(s);
    if (!this.left.size) this.done = true;
    this.paint({ from, to: sq });
    if (got) {
      const m = this.mg.mark(sq, 'mg-star got', this.mg.star);
      setTimeout(() => m?.remove(), 600);
      Sound.play('capture');
    }
    if (this.done) {
      const stars = huntStars(this.moves, this.best);
      setTimeout(() => this.mg.finish(stars, t('mg_line_moves').replace('{m}', this.moves).replace('{b}', this.best)), 650);
    }
  },

  // ── the tours: every square of a size×size corner once ──
  startTour() {
    const mg = this.mg, n = this.lv.tour;
    this.region = tourSquares(n);
    this.path = [this.pos];
    this.helps = 0;
    mg.setGoal(t('mg_tour_goal').replace('{n}', n * n) + (n === 8 ? ' ' + t('mg_tour_classic') : ''));
    mg.setChips([{ id: 'mg-c-steps', html: '', cls: 'gold' }, { id: 'mg-c-help', html: '' }]);
    mg.setActions([
      { id: 'mg-undo', label: t('mg_undo'), icon: ic.undo, onClick: () => this.undo() },
      { label: t('mg_hint'), icon: ic.hint, onClick: () => this.hint() },
      { label: t('mg_reset'), icon: ic.reset, onClick: () => this.mg.play(this.mg.i) },
    ]);
    this.tourPaint(null);
  },

  tourPaint(last) {
    const mg = this.mg, visited = new Set(this.path);
    mg.board.setPosition(mapToFen({ [name(this.pos)]: this.P }), last);
    mg.clearMarks();
    for (const s of ALL) if (!this.region.has(s)) mg.mark(name(s), 'mg-off');
    this.path.forEach((s, k) => { if (s !== this.pos) mg.mark(name(s), 'mg-step', String(k + 1)); });
    const next = this.done ? [] : tourMoves(this.pos, visited, this.lv.tour);
    for (const s of next) mg.mark(name(s), 'mg-dest');
    const total = this.region.size;
    mg.chip('mg-c-steps', `${this.path.length}/${total}`);
    mg.chip('mg-c-help', `${t('mg_helps')} ${this.helps}`);
    const stuck = !this.done && !next.length;
    $id('mg-undo')?.classList.toggle('pulse', stuck);
    if (stuck) this.mg.setGoal(t('mg_tour_stuck'));
  },

  tourTap(sq) {
    const s = idx(sq);
    if (!tourMoves(this.pos, new Set(this.path), this.lv.tour).includes(s)) return;
    const from = name(this.pos);
    this.pos = s; this.path.push(s);
    if (this.path.length === this.region.size) this.done = true;
    this.tourPaint({ from, to: sq });
    if (this.done) setTimeout(() => this.mg.finish(tourStars(this.helps), t('mg_line_helps').replace('{h}', this.helps)), 700);
  },

  undo() {
    if (this.done || this.path.length < 2) return;
    this.path.pop();
    this.pos = this.path[this.path.length - 1];
    this.helps++;
    this.mg.setGoal(t('mg_tour_goal').replace('{n}', this.region.size));
    this.tourPaint(null);
  },

  hint() {
    if (this.done) return;
    const h = tourHint(this.pos, new Set(this.path), this.lv.tour);
    if (h == null) return;
    this.helps++;
    this.tourPaint(null);
    this.mg.mark(name(h), 'mg-hint');
  },

  stop() { this.done = true; },
};

// ════════════════ Photo memory ════════════════
// Positions with the level's number of pieces: our endgame studies, and the
// puzzles already on the phone (bands 0 and 3 are in the service worker's
// cache, so this works offline).
async function memoryPool(n) {
  const count = f => f.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
  let pool = ENDGAMES.filter(e => count(e.fen) === n).map(e => e.fen);
  if (pool.length < 20) {
    try { await ensureForRating(1000); } catch { /* the endgames alone, then */ }
    try { await ensureForRating(1800); } catch { }
    pool = pool.concat(PUZZLES.filter(p => count(p.fen) === n).map(p => p.fen));
  }
  return pool;
}

const PALETTE = ['K', 'Q', 'R', 'B', 'N', 'P'];

export const MemoryGame = {
  levelName(lv, tr) { return `${lv.pieces} ${tr('mg_pieces')}`; },
  tileArt(lv, img) { return img(lv.pieces < 6 ? 'wK' : lv.pieces < 10 ? 'wR' : 'wQ'); },

  async start(mg, lv) {
    this.mg = mg; this.lv = lv; this.done = false; this.phase = 'wait';
    mg.setGoal(t('mg_mem_goal').replace('{s}', MEMORY_SECONDS));
    mg.setChips([{ id: 'mg-c-mem', html: '', cls: 'gold' }]);
    mg.board.setPosition('8/8/8/8/8/8/8/8 w - - 0 1');
    const pool = await memoryPool(lv.pieces);
    if (this.done) return;
    if (!pool.length) { mg.setGoal(t('puzzles_unavailable')); return; }
    this.fen = pool[Math.floor(Math.random() * pool.length)];
    this.target = placementMap(this.fen);
    this.placed = {};
    this.pick = 'wK';
    this.look();
  },

  look() {
    const mg = this.mg;
    this.phase = 'look';
    mg.board.setPosition(mapToFen(this.target));
    mg.setActions([]);
    mg.$below.innerHTML = '<div class="mg-mem-bar"><i></i></div>';
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const bar = mg.$below.querySelector('.mg-mem-bar i');
      if (bar) { bar.style.transitionDuration = MEMORY_SECONDS + 's'; bar.style.width = '0%'; }
    }));
    const end = Date.now() + MEMORY_SECONDS * 1000;
    const paint = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      mg.chip('mg-c-mem', ic.clock + left + ' s');
      if (left <= 0) { clearInterval(this.timer); this.build(); }
    };
    paint();
    this.timer = setInterval(paint, 200);
  },

  build() {
    if (this.done) return;
    const mg = this.mg;
    this.phase = 'build';
    mg.chip('mg-c-mem', `0/${Object.keys(this.target).length}`);
    mg.setGoal(t('mg_mem_build'));
    mg.board.el.classList.add('mg-wipe');
    setTimeout(() => mg.board.el.classList.remove('mg-wipe'), 450);
    this.paint();
    mg.$below.innerHTML = `<div class="mg-palette">${['w', 'b'].map(c => `<div class="mg-pal-row">${PALETTE.map(p =>
      `<button type="button" class="mg-pal${this.pick === c + p ? ' on' : ''}" data-p="${c + p}">${mg.pieceImg(c + p)}</button>`).join('')}</div>`).join('')}</div>`;
    mg.$below.querySelectorAll('.mg-pal').forEach(b => b.onclick = () => {
      this.pick = b.dataset.p;
      mg.$below.querySelectorAll('.mg-pal').forEach(x => x.classList.toggle('on', x === b));
    });
    mg.setActions([
      { label: t('mg_clear'), icon: ic.reset, onClick: () => { this.placed = {}; this.paint(); } },
      { label: t('mg_check'), icon: ic.check, primary: true, onClick: () => this.check() },
    ]);
  },

  paint() {
    this.mg.board.setPosition(mapToFen(this.placed));
    this.mg.chip('mg-c-mem', `${Object.keys(this.placed).length}/${Object.keys(this.target).length}`);
  },

  tap(sq) {
    if (this.phase !== 'build' || this.done) return;
    if (this.placed[sq] === this.pick) delete this.placed[sq];
    else this.placed[sq] = this.pick;
    Sound.play('move');
    this.paint();
  },

  check() {
    if (this.done) return;
    this.done = true;
    const mg = this.mg, r = memoryCheck(this.target, this.placed);
    mg.clearMarks();
    for (const s of r.right) mg.mark(s, 'mg-ok');
    for (const s of r.wrong) mg.mark(s, 'mg-bad');
    for (const s of r.missing) mg.mark(s, 'mg-ghost', mg.pieceImg(this.target[s]));
    mg.setActions([]);
    const stars = memoryStars(r.errors);
    setTimeout(() => mg.finish(stars, r.errors ? t('mg_line_errors').replace('{n}', r.errors) : t('mg_line_perfect')), 1400);
  },

  stop() { this.done = true; clearInterval(this.timer); },
};

// ════════════════ Square flash: 3 minutes ════════════════
export const FlashGame = {
  levelName(lv, tr) {
    const side = tr(lv.side === 'w' ? 'white' : lv.side === 'b' ? 'black' : 'mg_side_random');
    return lv.seq > 1 ? tr('mg_flash_two') : `${side} · ${lv.show / 1000} s`;
  },
  tileArt() { return '<span class="mg-flash-art"><i></i></span>'; },

  start(mg, lv) {
    this.mg = mg; this.lv = lv; this.done = false; this.running = false;
    this.score = 0;
    mg.$board.classList.add('mg-nocoords');
    mg.board.setPosition('8/8/8/8/8/8/8/8 w - - 0 1');
    mg.board.setOrientation(lv.side === 'b' ? 'b' : 'w');
    mg.setGoal(t(lv.seq > 1 ? 'mg_flash_goal2' : 'mg_flash_goal').replace('{s}', lv.show / 1000));
    mg.setChips([{ id: 'mg-c-left', html: ic.clock + clock(FLASH_SECONDS) }, { id: 'mg-c-score', html: ic.check + '0', cls: 'gold' }]);
    mg.setActions([{ label: t('mg_start'), icon: ic.play, primary: true, onClick: () => this.go() }]);
    mg.$below.innerHTML = '';
  },

  go() {
    const mg = this.mg;
    this.running = true;
    mg.setActions([]);
    mg.$below.innerHTML = `<div class="mg-answer" id="mg-answer"></div><div class="mg-keys" id="mg-keys">` +
      `<div class="mg-keyrow">${[...FILES].map(f => `<button type="button" data-k="${f}">${f}</button>`).join('')}</div>` +
      `<div class="mg-keyrow">${[1, 2, 3, 4, 5, 6, 7, 8].map(r => `<button type="button" data-k="${r}">${r}</button>`).join('')}</div></div>`;
    $id('mg-keys').addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.key(b.dataset.k); });
    this.end = Date.now() + FLASH_SECONDS * 1000;
    this.timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((this.end - Date.now()) / 1000));
      mg.chip('mg-c-left', ic.clock + clock(left));
      if (left <= 0) this.over();
    }, 250);
    this.round();
  },

  keysOn(on) { $id('mg-keys')?.classList.toggle('off', !on); },

  async round() {
    if (this.done) return;
    const mg = this.mg, lv = this.lv;
    let side = null;
    if (lv.side === 'r') { side = Math.random() < .5 ? 'w' : 'b'; mg.board.setOrientation(side); }
    this.asked = [];
    while (this.asked.length < lv.seq) {
      const s = name(Math.floor(Math.random() * 64));
      if (!this.asked.includes(s) && s !== this.lastSq) this.asked.push(s);
    }
    this.lastSq = this.asked[this.asked.length - 1];
    this.given = [];
    this.entry = '';
    this.paintAnswer();
    this.keysOn(false);
    mg.clearMarks();
    mg.$board.classList.remove('mg-veiled');
    if (side) await this.showSide(side);
    for (const s of this.asked) {
      await wait(250);
      if (this.done) return;
      const m = mg.mark(s, 'mg-flash');
      await wait(lv.show);
      m?.remove();
    }
    if (this.done) return;
    mg.$board.classList.add('mg-veiled');
    mg.setGoal(t(lv.seq > 1 ? 'mg_flash_q2' : 'mg_flash_q'));
    this.keysOn(true);
  },

  // Random level: say which side the board is seen from before the square lights up,
  // and keep saying it on the goal line, so the answer is a skill and not a guess.
  async showSide(side) {
    const mg = this.mg, key = side === 'w' ? 'mg_side_from_w' : 'mg_side_from_b';
    mg.setGoal(t(key));
    mg.$board.querySelector('.mg-side-card')?.remove();
    const card = document.createElement('div');
    card.className = 'mg-side-card ' + side;
    card.innerHTML = `<img src="${getPieceSet()}/${side}K.svg" alt=""><span>${t(key)}</span>`;
    mg.$board.appendChild(card);
    await wait(1100);
    card.classList.add('out');
    await wait(220);
    card.remove();
  },

  paintAnswer() {
    const parts = this.asked.map((_, k) => this.given[k] || (k === this.given.length ? (this.entry || '') + '_' : '·'));
    const a = $id('mg-answer');
    if (a) a.textContent = parts.join('  →  ');
  },

  key(k) {
    if (!this.running || this.done || $id('mg-keys')?.classList.contains('off')) return;
    const isFile = FILES.includes(k);
    if (isFile) this.entry = k;
    else if (this.entry) { this.given.push(this.entry + k); this.entry = ''; }
    this.paintAnswer();
    if (this.given.length === this.asked.length) this.judge();
  },

  async judge() {
    const mg = this.mg;
    this.keysOn(false);
    const ok = this.given.every((g, k) => g === this.asked[k]);
    if (ok) { this.score++; Sound.play('puzzle-correct'); } else Sound.play('puzzle-wrong');
    mg.chip('mg-c-score', ic.check + this.score);
    mg.$board.classList.remove('mg-veiled');
    this.asked.forEach((s, k) => mg.mark(s, this.given[k] === s ? 'mg-ok' : 'mg-was', `<b>${s}</b>`));
    if (!ok) this.given.forEach((g, k) => { if (g !== this.asked[k]) mg.mark(g, 'mg-bad'); });
    $id('mg-answer')?.classList.add(ok ? 'right' : 'wrong');
    await wait(ok ? 650 : 1300);
    $id('mg-answer')?.classList.remove('right', 'wrong');
    mg.setGoal(t(this.lv.seq > 1 ? 'mg_flash_goal2' : 'mg_flash_goal').replace('{s}', this.lv.show / 1000));
    this.round();
  },

  over() {
    if (this.done) return;
    this.done = true; this.running = false;
    clearInterval(this.timer);
    this.mg.$board.classList.remove('mg-veiled');
    this.mg.clearMarks();
    this.mg.finish(flashStars(this.score, this.lv.goals), t('mg_line_flash').replace('{n}', this.score).replace('{g}', this.lv.goals.join(' / ')));
  },

  stop() { this.done = true; this.running = false; clearInterval(this.timer); this.mg?.$board.querySelector('.mg-side-card')?.remove(); },
};

const wait = ms => new Promise(r => setTimeout(r, ms));
const $id = id => document.getElementById(id);
function flashChip(id) {
  const el = $id(id);
  if (!el) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
}
