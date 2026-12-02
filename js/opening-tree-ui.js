// "Mi árbol" (v288): the third view of Openings (Library · My databases · My
// tree). My games as a tree on a board: in each position the moves played,
// how often and how I score; my most frequent move is "Tu jugada" (Adrian,
// 2026-12-02); on my turns the engine signs my moves (?? red, ? orange,
// ?! yellow) and, when my usual move is a mistake, shows the better one with
// "!" in green. Weak spots in red. "Practicar mi repertorio": the opponent
// plays what I meet most, I play my usual move; misses join the spaced review.
// Rules: js/opening-tree.js. Imports from js/app.js (cycle): inside functions.
import { t, tn, getLang } from './i18n.js';
import * as db from './db.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { $, esc, toast, engine, Puzzles } from './app.js';
import { Report, loadPlayGames } from './report-ui.js';
import { colorOf, outcomeOf, moveLoss } from './game-report.js';
import { buildTree, movesAt, isWeak, practiceLine, signOf, gamesIn } from './opening-tree.js';
import { uciLineToSan } from './engine.js';
import { blindSanLocal } from './blind-list.js';
import { scheduleMiss, dayStr } from './review-schedule.js';
import { WeekPlan } from './week-plan-ui.js';

const EVAL_MS = 300;        // per position, for the signs
const SIGNED = 4;           // my moves signed in a position
const PLAY_MAX = 500;       // games of the app read
const CLS = { '??': 'bl', '?': 'mi', '?!': 'in', '!': 'gd' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };
const pct = x => Math.round(x * 100);

export const OpeningTree = {
  color: 'w',
  source: 'play',
  games: [],
  tree: null,
  path: [],                 // SAN from the start
  evals: new Map(),         // fen → {best, signs: {san: sign}}
  evalToken: 0,
  practice: null,

  init() {
    if (this.board) return;
    this.board = new Board($('tree-board'), { interactive: false, onMove: mv => this.userMove(mv) });
    $('tree-color').addEventListener('click', e => {
      const b = e.target.closest('button[data-c]');
      if (!b || b.dataset.c === this.color) return;
      this.color = b.dataset.c;
      $('tree-color').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      this.rebuild();
    });
    $('tree-source').onchange = () => this.loadSource($('tree-source').value);
    $('tree-back').onclick = () => { if (this.practice || !this.path.length) return; this.path.pop(); this.paint(); };
    $('tree-start').onclick = () => { if (this.practice) return; this.path = []; this.paint(); };
    $('tree-moves').addEventListener('click', e => {
      const r = e.target.closest('[data-san]');
      if (!r || this.practice) return;
      this.path.push(r.dataset.san);
      this.paint();
    });
    $('tree-practise').onclick = () => (this.practice ? this.stopPractice() : this.startPractice());
  },

  // Each time the view shows.
  async enter() {
    this.init();
    await this.fillSources();
    if (!this.tree) await this.loadSource($('tree-source').value);
    else this.paint();
  },

  leave() { if (this.practice) this.stopPractice(true); this.evalToken++; },

  async fillSources() {
    const bases = await db.listBases().catch(() => []);
    const sel = $('tree-source');
    sel.innerHTML = `<option value="play">${esc(t('tree_src_play'))}</option>`
      + bases.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
    sel.value = [...sel.options].some(o => o.value === String(this.source)) ? String(this.source) : 'play';
  },

  async loadSource(v) {
    $('tree-moves').innerHTML = `<p class="hint">${esc(t('loading'))}</p>`;
    if (v === 'play') {
      this.games = await loadPlayGames(PLAY_MAX);
    } else {
      const games = await db.listGames(+v).catch(() => []);
      let names = (await db.kvGet('reportNames', [])) || [];
      if (games.length && !games.some(g => colorOf(g, names))) {
        names = await Report.askWho(games, names);
        if (!names) { $('tree-source').value = String(this.source); this.paint(); return; }
      }
      this.games = games.map(g => {
        const color = colorOf(g, names);
        return color && { pgn: g.pgn, color, outcome: outcomeOf(g.result, color) };
      }).filter(Boolean);
    }
    this.source = v;
    this.rebuild();
  },

  rebuild() {
    if (this.practice) this.stopPractice(true);
    this.tree = buildTree(this.games, this.color);
    this.path = [];
    this.board.setOrientation(this.color);
    this.paint();
  },

  chess() { const c = new Chess(); for (const s of this.path) c.move(s); return c; },
  loc(san) { return blindSanLocal(san, getLang()); },
  // "3.d4" / "2…d6"
  label(fen, san) { const [, turn, , , , no] = fen.split(' '); return `${no}${turn === 'w' ? '.' : '…'}${this.loc(san)}`; },

  crumb() {
    if (!this.path.length) return esc(t('tree_start'));
    const c = new Chess();
    return this.path.map(s => { const f = c.fen(); c.move(s); return f.split(' ')[1] === 'w' || c.history().length === 1 ? this.label(f, s) : this.loc(s); }).join(' ');
  },

  paint() {
    if (!this.tree) return;
    const token = ++this.evalToken;
    const c = this.chess(), fen = c.fen(), mine = c.turn() === this.color;
    const last = c.history({ verbose: true }).pop();
    this.board.interactive = false;
    this.board.setPosition(fen, last ? { from: last.from, to: last.to } : null);
    this.board.setShapes({ squares: [], arrows: [] });
    $('tree-count').textContent = tn('tree_games', gamesIn(this.tree));
    $('tree-crumb').innerHTML = `${this.crumb()} <span>· ${esc(t(mine ? 'tree_your_turn' : 'tree_their_turn'))}</span>`;
    $('tree-back').disabled = !this.path.length;
    $('tree-note').textContent = '';
    $('tree-eng').textContent = '';
    const rows = movesAt(this.tree, fen);
    const el = $('tree-moves');
    $('tree-practise').classList.toggle('hidden', !gamesIn(this.tree));
    if (!rows.length) {
      el.innerHTML = `<p class="hint tr-empty">${esc(t(this.path.length ? 'tree_end' : 'tree_empty'))}</p>`;
      $('tree-tip').classList.add('hidden');
      return;
    }
    el.innerHTML = rows.map((r, i) => {
      const tags = (mine && i === 0 ? `<span class="tr-tag mine">${esc(t('tree_mine'))}</span>` : '')
        + (!mine && isWeak(r) ? `<span class="tr-tag weak">${esc(t('tree_weak'))}</span>` : '');
      return `<button class="tr-mv${!mine && isWeak(r) ? ' weak' : ''}" data-san="${esc(r.san)}"><b>${esc(this.label(fen, r.san))}<span class="tr-sign"></span></b>`
        + `<span class="tr-mid"><small>${esc(tn('tree_games', r.n))} ${tags}</small>`
        + `<span class="rp-bar"><i class="w" style="width:${pct(r.w / r.n)}%"></i><i class="d" style="width:${pct(r.d / r.n)}%"></i><i class="l" style="width:${pct(r.l / r.n)}%"></i></span></span>`
        + `<span class="tr-pc">${pct(r.pct)}%</span></button>`;
    }).join('') + (mine ? `<p class="hint tr-legend">${esc(t('tree_legend'))}</p>` : '');
    // Kael's tip: the reply I lose most against.
    const weak = !mine && rows.filter(isWeak).sort((a, b) => a.pct - b.pct)[0];
    this.tip(weak ? t('tree_tip_weak').replace('{m}', this.label(fen, weak.san)).replace('{l}', weak.l).replace('{n}', weak.n) : '');
    if (mine) this.sign(fen, rows, token);
  },

  tip(text) {
    $('tree-tip').classList.toggle('hidden', !text);
    $('tree-tip').innerHTML = text ? `<img src="icons/kael/kael-idea.png" alt=""><span><b>Kael:</b> ${esc(text)}</span>` : '';
  },

  // The engine's word on my moves here: {best, signs}, kept per position.
  async evaluate(fen, rows, token) {
    if (this.evals.has(fen)) return this.evals.get(fen);
    const turn = fen.split(' ')[1];
    const before = await engine.evaluateBest(fen, EVAL_MS).catch(() => ({ ok: false }));
    if (!before.ok || token !== this.evalToken) return null;
    const signs = {};
    for (const r of rows.slice(0, SIGNED)) {
      const c = new Chess(fen); c.move(r.san);
      const after = await engine.evaluateBest(c.fen(), EVAL_MS).catch(() => ({ ok: false }));
      if (token !== this.evalToken) return null;
      if (after.ok) signs[r.san] = r.uci === before.best ? '' : signOf(Math.min(1000, moveLoss(before.score, after.score, turn)));
    }
    let bestSan = null;
    try { bestSan = before.best ? uciLineToSan(fen, [before.best])[0] : null; } catch { bestSan = null; }
    const e = { best: before.best, bestSan, signs };
    this.evals.set(fen, e);
    return e;
  },

  async sign(fen, rows, token) {
    $('tree-eng').textContent = this.evals.has(fen) ? '' : t('tree_checking');
    const e = await this.evaluate(fen, rows, token);
    if (token !== this.evalToken) return;
    $('tree-eng').textContent = '';
    if (!e) return;
    const el = $('tree-moves');
    for (const r of rows) {
      const s = e.signs[r.san];
      if (!s) continue;
      const b = el.querySelector(`[data-san="${CSS.escape(r.san)}"]`);
      if (b) { b.querySelector('.tr-sign').textContent = s; b.classList.add('s-' + CLS[s]); }
    }
    // My usual move is a mistake: the better one, "!" in green — one of
    // mine if I have played it, else the engine's.
    const main = rows[0], s = e.signs[main.san];
    if (!s || !e.bestSan) return;
    const mineBest = rows.find(r => r.uci === e.best);
    if (mineBest) {
      const b = el.querySelector(`[data-san="${CSS.escape(mineBest.san)}"]`);
      if (b) { b.querySelector('.tr-sign').textContent = '!'; b.classList.add('s-gd'); }
    } else {
      el.querySelector('.tr-legend')?.insertAdjacentHTML('beforebegin', `<div class="tr-mv s-gd tr-engine"><b>${esc(this.label(fen, e.bestSan))}<span class="tr-sign">!</span></b>`
        + `<span class="tr-mid"><small>${esc(t('tree_engine'))}</small></span><span class="tr-pc"></span></div>`);
    }
    const u = e.best;
    this.board.setShapes({ squares: [], arrows: [{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'green' }] });
    this.tip(t('tree_tip_sign').replace('{m}', this.label(fen, main.san)).replace('{s}', s).replace('{b}', this.label(fen, e.bestSan)));
  },

  // ── practice ──
  startPractice() {
    $('tree-eng').textContent = '';
    const line = practiceLine(this.tree, this.color);
    if (!line.some(x => x.mine)) { toast(t('tree_practice_none')); return; }
    this.evalToken++;
    this.practice = { line, i: 0, ok: 0, total: 0, misses: [] };
    $('trainer-tree').classList.add('practising');
    $('tree-practise').textContent = t('tree_practice_stop');
    this.tip('');
    this.path = [];
    this.board.setOrientation(this.color);
    this.step();
  },

  stopPractice(silent = false) {
    this.practice = null;
    $('trainer-tree').classList.remove('practising');
    $('tree-practise').textContent = t('tree_practice');
    this.board.interactive = false;
    this.path = [];
    if (!silent) this.paint();
  },

  step() {
    const p = this.practice;
    if (!p) return;
    const c = this.chess(), last = c.history({ verbose: true }).pop();
    this.board.setPosition(c.fen(), last ? { from: last.from, to: last.to } : null);
    this.board.setShapes({ squares: [], arrows: [] });
    $('tree-crumb').innerHTML = `${this.crumb()}`;
    if (p.i >= p.line.length) { this.endPractice(); return; }
    const x = p.line[p.i];
    if (!x.mine) {
      this.board.interactive = false;
      setTimeout(() => { if (this.practice !== p) return; this.path.push(x.san); p.i++; this.step(); }, 600);
      return;
    }
    $('tree-moves').innerHTML = `<p class="tr-status">${esc(t('tree_practice_your'))}</p>`;
    this.board.interactive = true;
  },

  async userMove(mv) {
    const p = this.practice;
    if (!p) return;
    const x = p.line[p.i], c = this.chess();
    let m;
    try { m = c.move({ from: mv.from, to: mv.to, promotion: mv.promotion || 'q' }); } catch { this.board.setPosition(c.fen()); return; }
    this.board.interactive = false;
    p.total++;
    const good = m.from + m.to + (m.promotion || '') === x.uci;
    const st = $('tree-moves');
    if (good) {
      p.ok++;
      st.innerHTML = `<p class="tr-status ok">${esc(t('tree_practice_ok'))}</p>`;
      this.board.setPosition(c.fen(), { from: m.from, to: m.to });
    } else {
      p.misses.push(x);
      st.innerHTML = `<p class="tr-status bad">${esc(t('tree_practice_miss').replace('{m}', this.label(x.fen, x.san)))}</p>`;
      this.board.setPosition(c.fen(), { from: m.from, to: m.to }, 'red');
      await sleep(900);
      if (this.practice !== p) return;
      this.board.setPosition(x.fen);
      this.board.setShapes({ squares: [], arrows: [{ from: x.uci.slice(0, 2), to: x.uci.slice(2, 4), color: 'green' }] });
      await sleep(1100);
      if (this.practice !== p) return;
    }
    this.path.push(x.san);
    p.i++;
    // Is my usual move a mistake? Said under the board, from the engine.
    const token = this.evalToken;
    this.evaluate(x.fen, movesAt(this.tree, x.fen), token).then(e => {
      const s = e?.signs[x.san];
      if (!s || this.practice !== p || !e.bestSan) return;
      st.insertAdjacentHTML('beforeend', `<p class="tr-status sign s-${CLS[s]}">${esc(t('tree_practice_sign').replace('{m}', this.label(x.fen, x.san) + s).replace('{b}', this.label(x.fen, e.bestSan) + '!'))}</p>`);
    });
    setTimeout(() => this.step(), good ? 700 : 300);
  },

  async endPractice() {
    const p = this.practice;
    this.board.interactive = false;
    const added = await this.toReview(p.misses);
    WeekPlan.note('tree');
    $('tree-moves').innerHTML = `<div class="tr-end"><b>${esc(t('tree_practice_end').replace('{ok}', p.ok).replace('{n}', p.total))}</b>`
      + (added ? `<small>${esc(tn('tree_review_added', added))}</small>` : '')
      + `<div class="row"><button class="btn" id="tree-p-back">${esc(t('tree_practice_back'))}</button><button class="btn primary" id="tree-p-again">${esc(t('tree_practice_again'))}</button></div></div>`;
    $('tree-p-again').onclick = () => this.startPractice();
    $('tree-p-back').onclick = () => this.stopPractice();
  },

  // Misses as "find your move" puzzles in the spaced review (v284), due
  // today. When the engine says my usual move is a mistake (? or ??), the
  // puzzle asks for the better one instead.
  async toReview(misses) {
    if (!misses.length) return 0;
    if (!Puzzles.loaded) await Puzzles.ensureLoaded();
    const list = Puzzles.mistakes, today = dayStr();
    let added = 0;
    for (const x of misses) {
      const e = this.evals.get(x.fen);
      const bad = e && ['?', '??'].includes(e.signs[x.san]) && e.best;
      const uci = bad ? e.best : x.uci;
      const id = 'c_my_' + hash(x.fen + uci);
      if (list.some(y => y.id === id)) continue;
      list.push({ ...scheduleMiss({ id, fen: x.fen, moves: [uci], rating: 0, themes: [], mine: true }, today), due: today });
      added++;
    }
    if (list.length > 300) list.splice(0, list.length - 300);
    await db.kvSet('puzzleMistakes', list);
    return added;
  },
};
