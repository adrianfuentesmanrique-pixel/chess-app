// Mini-games (Play tab): the two played against the engine — "Unequal
// armies" and "Chess960". Same shape as the games in js/mg-games.js; the
// screen around them is js/minigames.js. You always have White.
//
// Chess960 castling: chess.js knows only the classical castle, so here the
// game is kept in chess.js with no castling rights at all, and castling is
// ours: the rooks' files that may still castle (`rights`), the two buttons
// that offer it when it is legal, and the board rewritten when it happens.
// The engine plays in its Chess960 mode (js/engine.js bestMove chess960) and
// castles by "taking" its own rook, which is read back here as a castle.
import { t } from './i18n.js';
import { Chess } from '../vendor/chess.js';
import { uciToMove } from './engine.js';
import { REPLY_MS } from './move-feel.js';
import { FILES, start960, shredderCastling, placementMap, mapToFen } from './mg-rules.js';
import { engine } from './app.js';

const ic = {
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 21V4"/><path d="M6 4.5h11l-2.5 4 2.5 4H6" fill="currentColor"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>',
  castle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21h14M6 21V11h12v10M6 11V5h2.5v2h2V5h3v2h2V5H18v6"/></svg>',
  bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg>',
};
const DECISIVE = 1000;     // centipawns: "the engine calls it won"
const LOST = -700;
const MAX_MOVES = 100;     // a game this long is a draw

// What both games share: the board, the move loop, the engine's reply.
const Versus = {
  begin(mg, fen) {
    this.mg = mg; this.done = false; this.thinking = false;
    this.chess = new Chess(fen);
    this.myMoves = 0;
    mg.board.setOrientation('w');
    mg.board.setPosition(fen);
    mg.board.onMove = mv => this.move(mv);
    mg.board.interactive = true;
  },

  async move(mv) {
    if (this.done || this.thinking || this.chess.turn() !== 'w') return;
    let m;
    try { m = this.chess.move(mv); } catch { this.mg.board.setPosition(this.chess.fen()); return; }
    this.myMoves++;
    this.afterMove?.(m);
    this.mg.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
    this.paintChips();
    if (await this.judge(m, true)) return;
    this.reply();
  },

  async reply() {
    if (this.done) return;
    this.thinking = true;
    this.mg.board.interactive = false;
    this.mg.chip('mg-c-turn', ic.bot + t('mg_thinking'));
    const t0 = Date.now();
    const uci = await this.engineMove().catch(() => null);
    await new Promise(r => setTimeout(r, Math.max(0, REPLY_MS.playBook) - (Date.now() - t0)));
    if (this.done) return;
    this.thinking = false;
    const m = uci && this.applyEngine(uci);
    this.mg.chip('mg-c-turn', t('mg_your_move'));
    if (!m) { this.end('draw'); return; }
    if (await this.judge(m, false)) return;
    this.mg.board.interactive = true;
    this.paintChips();
  },

  applyEngine(uci) {
    let m = null;
    try { m = this.chess.move(uciToMove(uci)); } catch { return null; }
    this.afterMove?.(m);
    this.mg.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
    return m;
  },

  // The rules every game ends by.
  rulesEnd() {
    const c = this.chess;
    if (c.isCheckmate()) return c.turn() === 'w' ? 'loss' : 'win';
    if (c.isDraw() || c.isStalemate() || this.myMoves >= MAX_MOVES) return 'draw';
    return null;
  },

  end(result) {
    if (this.done) return;
    this.done = true;
    this.mg.board.interactive = false;
    this.mg.setActions([]);
    this.mg.chip('mg-c-turn', t('mg_res_' + result + '_chip'));
    const stars = this.starsFor(result);
    setTimeout(() => this.mg.finish(stars, t('mg_line_' + result).replace('{m}', this.myMoves)), 900);
  },

  resign() { if (!this.done) this.end('loss'); },

  stop() {
    this.done = true;
    if (this.mg) { this.mg.board.interactive = false; this.mg.board.onMove = () => {}; }
  },
};

// ════════════════ Unequal armies ════════════════
export const ArmyGame = {
  ...Versus,
  levelName(lv, tr) { return tr('mg_army_' + lv.id); },
  tileArt(lv, img) { return img({ pawnwar: 'wP', rv4: 'wR', rrv8: 'wR', minors: 'wN', qv8: 'wQ', rbv8: 'wB', qvrn: 'wQ' }[lv.id]); },

  start(mg, lv) {
    this.lv = lv;
    this.begin(mg, lv.fen);
    mg.setGoal(t(lv.goal === 'promote' ? 'mg_army_goal_promote' : 'mg_army_goal_win'));
    mg.setChips([{ id: 'mg-c-turn', html: t('mg_your_move') }, { id: 'mg-c-moves', html: '', cls: 'gold' }]);
    mg.setActions([
      { label: t('mg_reset'), icon: ic.reset, onClick: () => mg.play(mg.i) },
      { label: t('resign'), icon: ic.flag, onClick: () => this.resign() },
    ]);
    this.paintChips();
  },

  paintChips() { this.mg.chip('mg-c-moves', `${t('mg_moves')} ${this.myMoves}`); },
  engineMove() { return engine.bestMove(this.chess.fen(), { movetime: 600, elo: this.lv.elo }); },

  async judge(m, mine) {
    const r = this.rulesEnd();
    if (r) { this.end(r); return true; }
    if (this.lv.goal === 'promote') {
      if (m.promotion) { this.end(mine ? 'win' : 'loss'); return true; }
      return false;
    }
    // Only a king left on the other side: nothing more to prove.
    const theirs = this.chess.board().flat().filter(p => p && p.color === (mine ? 'b' : 'w'));
    if (theirs.length === 1) { this.end(mine ? 'win' : 'loss'); return true; }
    // A queen made by the side that started without one decides it.
    if (!mine && m.promotion) { this.end('loss'); return true; }
    // The engine's own verdict, at full strength, ends a game that is decided.
    this.thinking = true;
    const e = await engine.evaluateBest(this.chess.fen(), 250).catch(() => ({ ok: false }));
    this.thinking = false;
    if (this.done) return true;
    if (e.ok && e.score >= DECISIVE && mine) { this.end('win'); return true; }
    if (e.ok && e.score <= LOST && !mine) { this.end('loss'); return true; }
    return false;
  },

  starsFor(result) {
    if (result !== 'win') return 0;
    return this.myMoves <= this.lv.moves[0] ? 3 : this.myMoves <= this.lv.moves[1] ? 2 : 1;
  },
};

// ════════════════ Chess960 ════════════════
export const Chess960Game = {
  ...Versus,
  levelName(lv, tr) { return `${tr('mg_c960_engine')} ${lv.elo}`; },
  tileArt(lv, img) { return img('wK'); },

  start(mg, lv) {
    this.lv = lv;
    const rank = start960();
    this.back = rank;
    const fen = `${rank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${rank} w - - 0 1`;
    const k = rank.indexOf('K');
    this.rights = { w: { q: rank.indexOf('R'), k: rank.lastIndexOf('R') }, b: { q: rank.indexOf('R'), k: rank.lastIndexOf('R') } };
    this.kingFile = k;
    this.begin(mg, fen);
    mg.setGoal(t('mg_c960_goal'));
    mg.setChips([{ id: 'mg-c-turn', html: t('mg_your_move') }, { id: 'mg-c-moves', html: '', cls: 'gold' }]);
    this.paintActions();
    this.paintChips();
    // The new back rank arrives with a little flourish.
    mg.board.el.classList.add('mg-shuffle');
    setTimeout(() => mg.board.el.classList.remove('mg-shuffle'), 700);
  },

  paintChips() { this.mg.chip('mg-c-moves', `${t('mg_moves')} ${this.myMoves}`); this.paintActions(); },

  paintActions() {
    if (this.done) return;
    const mine = !this.thinking && this.chess.turn() === 'w';
    const acts = [];
    for (const w of ['k', 'q']) {
      if (mine && this.canCastle('w', w)) acts.push({ label: w === 'k' ? 'O-O' : 'O-O-O', icon: ic.castle, primary: true, onClick: () => this.castleMine(w) });
    }
    acts.push({ label: t('resign'), icon: ic.flag, onClick: () => this.resign() });
    this.mg.setActions(acts);
  },

  // Rights lost: a king that moved loses both; a rook that left its corner,
  // or was taken there, loses its side.
  afterMove(m) {
    const r = this.rights;
    if (m.piece === 'k') r[m.color] = { k: null, q: null };
    for (const c of ['w', 'b']) {
      const rank = c === 'w' ? '1' : '8';
      for (const w of ['k', 'q']) {
        const f = r[c][w];
        if (f == null) continue;
        const sq = FILES[f] + rank;
        if (m.from === sq || m.to === sq) r[c][w] = null;
      }
    }
  },

  // Chess960 castling: the king to the g- or c-file, the rook beside it on
  // the f- or d-file. Every square either crosses must be empty (but for the
  // two of them), and the king may not be in check, pass through check, or
  // land in it.
  castlePlan(c, w) {
    const rf = this.rights[c][w];
    if (rf == null) return null;
    const rank = c === 'w' ? '1' : '8';
    const map = placementMap(this.chess.fen());
    const kf = FILES.indexOf(Object.keys(map).find(s => map[s] === c + 'K' && s[1] === rank)?.[0]);
    if (kf < 0) return null;
    const kt = w === 'k' ? 6 : 2, rt = w === 'k' ? 5 : 3;
    return { rank, kf, rf, kt, rt, map };
  },

  canCastle(c, w) {
    const p = this.castlePlan(c, w);
    if (!p) return false;
    const opp = c === 'w' ? 'b' : 'w';
    const lo = Math.min(p.kf, p.rf, p.kt, p.rt), hi = Math.max(p.kf, p.rf, p.kt, p.rt);
    for (let f = lo; f <= hi; f++) {
      if (f === p.kf || f === p.rf) continue;
      if (p.map[FILES[f] + p.rank]) return false;
    }
    const a = Math.min(p.kf, p.kt), b = Math.max(p.kf, p.kt);
    for (let f = a; f <= b; f++) if (this.chess.isAttacked(FILES[f] + p.rank, opp)) return false;
    return true;
  },

  doCastle(c, w) {
    const p = this.castlePlan(c, w);
    const map = { ...p.map };
    delete map[FILES[p.kf] + p.rank];
    delete map[FILES[p.rf] + p.rank];
    map[FILES[p.kt] + p.rank] = c + 'K';
    map[FILES[p.rt] + p.rank] = c + 'R';
    const parts = this.chess.fen().split(' ');
    const fen = mapToFen(map).split(' ')[0] + ` ${c === 'w' ? 'b' : 'w'} - - ${+parts[4] + 1} ${+parts[5] + (c === 'b' ? 1 : 0)}`;
    this.chess.load(fen);
    this.rights[c] = { k: null, q: null };
    this.mg.board.setPosition(fen, { from: FILES[p.kf] + p.rank, to: FILES[p.kt] + p.rank });
    return { from: FILES[p.kf] + p.rank, to: FILES[p.kt] + p.rank, color: c, piece: 'k' };
  },

  async castleMine(w) {
    if (this.done || this.thinking || this.chess.turn() !== 'w' || !this.canCastle('w', w)) return;
    const m = this.doCastle('w', w);
    this.myMoves++;
    this.paintChips();
    if (await this.judge(m, true)) return;
    this.reply();
  },

  engineMove() {
    const parts = this.chess.fen().split(' ');
    parts[2] = shredderCastling(this.rights);
    return engine.bestMove(parts.join(' '), { movetime: 600, elo: this.lv.elo, chess960: true });
  },

  // The engine castles by moving its king onto its own rook.
  applyEngine(uci) {
    const from = uci.slice(0, 2), to = uci.slice(2, 4);
    const map = placementMap(this.chess.fen());
    if (map[from] === 'bK' && map[to] === 'bR') {
      const w = FILES.indexOf(to[0]) > FILES.indexOf(from[0]) ? 'k' : 'q';
      if (this.canCastle('b', w)) return this.doCastle('b', w);
      return null;
    }
    return Versus.applyEngine.call(this, uci);
  },

  async judge() {
    const r = this.rulesEnd();
    if (r) { this.end(r); return true; }
    return false;
  },

  starsFor(result) {
    if (result === 'win') return this.myMoves <= this.lv.fast ? 3 : 2;
    return result === 'draw' ? 1 : 0;
  },
};
