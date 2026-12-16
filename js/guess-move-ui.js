// "Adivina la jugada" (v290): the screen `guess`. A list of classic games,
// then the game: the opening is played for you, then you guess each move of
// the winner; the master's move is always the one that goes on the board.
// Best score per game: kv guessBest {id: share}, this phone.
// Rules: js/guess-move.js. Imports from js/app.js (cycle): inside functions.
import { t, getLang } from './i18n.js';
import * as db from './db.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { $, esc, showScreen, setMenuArea, engine, Analysis, Streak } from './app.js';
import { parsePgn } from './tree.js';
import { blindSanLocal } from './blind-list.js';
import { judgeMove } from './custom-puzzles.js';
import { CLASSIC_GAMES } from './classic-games.js';
import { plies, maxScore, scoreOf, grade } from './guess-move.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const L = o => (typeof o === 'string' ? o : o[getLang()] || o.es);

export const Guess = {
  game: null,
  token: 0,

  init() {
    $('pzh-guess').onclick = () => this.open();
    $('guess-back').onclick = () => (this.game ? this.list() : showScreen('pzhub'));
    $('guess-hint').onclick = () => this.hint();
    $('guess-skip').onclick = () => this.skip();
  },

  open() {
    setMenuArea('guess', 'pzhub');
    showScreen('guess');
    this.list();
  },

  async list() {
    this.token++;
    this.game = null;
    $('guess-play').classList.add('hidden');
    const best = (await db.kvGet('guessBest', {})) || {};
    const el = $('guess-list');
    el.classList.remove('hidden');
    el.innerHTML = `<div class="rp-hero gm-hero"><b>🎯 ${esc(t('guess_title'))}</b><span>${esc(t('guess_lead'))}</span></div>`
      + CLASSIC_GAMES.map(g => {
        const b = best[g.id];
        return `<button class="gm-card" data-id="${g.id}"><span class="gm-year">${g.year}</span><span class="gm-txt"><b>${esc(L(g.event))}</b>`
          + `<small>${esc(L(g.white))} – ${esc(L(g.black))}</small><small class="gm-side">${esc(t(g.side === 'w' ? 'guess_as_white' : 'guess_as_black'))}`
          + `${b != null ? ` · ${esc(t('guess_best').replace('{p}', Math.round(b * 100)))}` : ''}</small></span><span class="rp-arrow">›</span></button>`;
      }).join('');
    el.querySelectorAll('[data-id]').forEach(b => { b.onclick = () => this.start(CLASSIC_GAMES.find(g => g.id === b.dataset.id)); });
    window.scrollTo(0, 0);
  },

  async start(g) {
    const token = ++this.token;
    this.game = g;
    this.list_ = plies(g);
    this.i = 0; this.score = 0; this.max = maxScore(this.list_); this.hinted = false;
    $('guess-list').classList.add('hidden');
    $('guess-play').classList.remove('hidden');
    $('guess-head').innerHTML = `<b>${esc(L(g.event))}, ${g.year}</b><small>${esc(L(g.white))} – ${esc(L(g.black))}</small>`;
    $('guess-story').textContent = L(g.story);
    if (!this.board) this.board = new Board($('guess-board'), { turnDot: true, interactive: false, onMove: mv => this.userMove(mv) });
    this.board.setOrientation(g.side);
    this.board.setPosition(new Chess().fen());
    this.board.setShapes({ squares: [], arrows: [] });
    this.paintScore();
    this.say(t('guess_opening'), '');
    window.scrollTo(0, 0);
    await sleep(700);
    // The opening, played for you.
    while (this.i < this.list_.length && !this.list_[this.i].guess) {
      if (token !== this.token) return;
      this.play(this.list_[this.i]);
      this.i++;
      await sleep(this.i < g.from ? 280 : 650);
    }
    this.ask();
  },

  name() { return L(this.game.side === 'w' ? this.game.white : this.game.black); },
  loc(p) { const no = p.fen.split(' ')[5]; return `${no}${p.color === 'w' ? '.' : '…'}${blindSanLocal(p.san, getLang())}`; },

  play(p) {
    const c = new Chess(p.fen);
    const m = c.move(p.san);
    this.board.setPosition(c.fen(), { from: m.from, to: m.to });
    this.paintMoves();
  },

  paintScore() { $('guess-score').textContent = t('guess_score').replace('{s}', this.score).replace('{m}', this.max); },
  paintMoves() {
    const done = this.list_.slice(0, this.i + 1);
    $('guess-moves').textContent = done.map((p, k) => (p.color === 'w' || k === 0 ? this.loc(p) : blindSanLocal(p.san, getLang()))).join(' ');
  },
  say(text, cls) { const el = $('guess-status'); el.textContent = text; el.className = 'gm-status ' + (cls || ''); },

  ask() {
    if (this.i >= this.list_.length) { this.end(); return; }
    const p = this.list_[this.i];
    if (!p.guess) {
      const token = this.token;
      this.board.interactive = false;
      setTimeout(() => { if (token !== this.token) return; this.play(p); this.i++; this.ask(); }, 650);
      return;
    }
    this.hinted = false;
    this.board.setShapes({ squares: [], arrows: [] });
    this.say(t('guess_your').replace('{p}', this.name()), '');
    $('guess-hint').disabled = false; $('guess-skip').disabled = false;
    this.board.interactive = true;
  },

  hint() {
    const p = this.list_[this.i];
    if (!p?.guess || !this.board.interactive) return;
    this.hinted = true;
    this.board.setShapes({ squares: [{ sq: p.uci.slice(0, 2), color: 'yellow' }], arrows: [] });
    this.say(t('guess_hint_said'), 'hint');
  },

  async skip() {
    const p = this.list_[this.i];
    if (!p?.guess || !this.board.interactive) return;
    this.board.interactive = false;
    await this.reveal(p, 'miss', null);
  },

  async userMove(mv) {
    const p = this.list_[this.i];
    if (!p?.guess || !this.board.interactive) return;
    const c = new Chess(p.fen);
    let m;
    try { m = c.move({ from: mv.from, to: mv.to, promotion: mv.promotion || 'q' }); } catch { this.board.setPosition(p.fen); return; }
    this.board.interactive = false;
    $('guess-hint').disabled = true; $('guess-skip').disabled = true;
    const uci = m.from + m.to + (m.promotion || '');
    if (uci === p.uci) { await this.reveal(p, 'exact', m); return; }
    this.board.setPosition(c.fen(), { from: m.from, to: m.to });
    this.say(t('guess_checking'), '');
    const token = this.token;
    let v = null;
    try { v = c.isCheckmate() ? { ok: true } : await judgeMove(engine, p.fen, c.fen(), 600); } catch { v = null; }
    if (token !== this.token) return;
    await this.reveal(p, v?.ok ? 'good' : 'miss', m);
  },

  async reveal(p, kind, m) {
    const token = this.token;
    const pts = scoreOf(kind, this.hinted);
    this.score += pts;
    this.paintScore();
    const move = this.loc(p);
    if (kind === 'exact') this.say(`✓ ${t('guess_exact').replace('{p}', this.name())} +${pts}`, 'ok');
    else if (kind === 'good') this.say(`👍 ${t('guess_good').replace('{p}', this.name()).replace('{m}', move)} +${pts}`, 'good');
    else this.say(`${t('guess_miss').replace('{p}', this.name()).replace('{m}', move)}`, 'bad');
    if (kind !== 'exact') {
      if (m) await sleep(700);
      if (token !== this.token) return;
      this.board.setPosition(p.fen);
      this.board.setShapes({ squares: [], arrows: [{ from: p.uci.slice(0, 2), to: p.uci.slice(2, 4), color: 'green' }] });
      await sleep(900);
      if (token !== this.token) return;
    }
    this.board.setShapes({ squares: [], arrows: [] });
    this.play(p);
    this.i++;
    await sleep(kind === 'exact' ? 500 : 700);
    if (token !== this.token) return;
    this.ask();
  },

  async end() {
    const g = this.game, share = this.max ? this.score / this.max : 0;
    const best = (await db.kvGet('guessBest', {})) || {};
    const record = best[g.id] == null || share > best[g.id];
    if (record) { best[g.id] = share; await db.kvSet('guessBest', best); }
    Streak.recordActivity();
    this.board.interactive = false;
    $('guess-hint').disabled = true; $('guess-skip').disabled = true;
    this.say(t('guess_over'), 'ok');
    const el = $('guess-end');
    el.classList.remove('hidden');
    el.innerHTML = `<b class="gm-pct">${Math.round(share * 100)}%</b><span>${esc(t('guess_total').replace('{s}', this.score).replace('{m}', this.max))}</span>`
      + `<b class="gm-grade">${esc(t('guess_grade_' + grade(share)))}</b>${record ? `<small>${esc(t('guess_record'))}</small>` : ''}`
      + `<div class="row"><button class="btn" id="guess-ana">${esc(t('guess_analyse'))}</button><button class="btn" id="guess-again">${esc(t('guess_again'))}</button><button class="btn primary" id="guess-other">${esc(t('guess_other'))}</button></div>`;
    $('guess-again').onclick = () => { el.classList.add('hidden'); this.start(g); };
    $('guess-other').onclick = () => { el.classList.add('hidden'); this.list(); };
    $('guess-ana').onclick = () => {
      const pgn = `[Event "${L(g.event)}"]\n[Date "${g.year}.??.??"]\n[White "${g.white}"]\n[Black "${g.black}"]\n[Result "${g.result}"]\n\n${g.moves} ${g.result}`;
      Analysis.loadTree(parsePgn(pgn), { baseId: null, gameId: null, fromGameReview: true });
    };
  },
};
