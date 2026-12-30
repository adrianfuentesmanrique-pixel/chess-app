// Play: a game against the engine (levels, clock, hints, resign, the result and its review).
// Moved verbatim out of js/app.js (2026-12-08 split). Imports from
// js/app.js (cycle): used inside functions only.
import { Badges } from './badges.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { Engine, LEVELS, uciToMove } from './engine.js';
import { GUARD_LINES, openingMove, playMove, usesGuardAllGame } from './play-book.js';
import * as History from './history.js';
import { LOW_MS, TIME_CONTROLS, controlById, controlLabel, createClock, flagOutcome, flagged, formatClock, pressClock, startClock, stopClock, thinkTime, timeLeft } from './play-clock.js';
import { REPLY_MS } from './move-feel.js';
import * as Read from './read.js';
import { GameTree, START_FEN } from './tree.js';
import { castleWing, engineCastleWing, engineFen, random960Fen, rightsAt, canCastle, threefold } from './c960.js';
import { Sound } from './sound.js';
import { Challenges } from './challenges.js';
import { Students } from './students.js';
import { WeekPlan } from './week-plan-ui.js';
import * as db from './db.js';
import { getLang, t } from './i18n.js';
import { renderMoveList } from './movelist.js';
import { $, Analysis, DailyMissions, GameReview, activeScreen, askConfirm, buildLevelSeg, engine, engineErrorText, esc, main, noteStreakMove, segInit, segValue, showScreen, sleep, todayStr, treeFromHistory } from './app.js';

// ═════════════════════ PLAY vs ENGINE ═════════════════════
export const Play = {
  board: null,
  chess: null,
  playerColor: 'w',
  level: 2,
  startFen: START_FEN,
  over: false,
  thinking: false,
  playedAt: 0,
  saved: false,
  // A game with a clock (js/play-clock.js). All three stay null in a game
  // without one, which is the default and plays exactly as it did before.
  timeControl: null, // { id, base, inc } as chosen on the setup screen
  clock: null,       // the running clock; dropped when the game is left
  flag: null,        // 'w' or 'b' once that side has run out of time
  clockTimer: null,
  // The id of the 'position' homework this game is (js/students.js), or null.
  // Such a game has no clock and no taking back, and its end is reported.
  hwId: null,
  recent: [],
  // v434: a Chess960 game (setup "Modalidad"). Its moves live in `tree`, a
  // Chess960 GameTree: chess.js knows no Chess960 castling and forgets its
  // history at every castle, so `chess` is only the current position then.
  c960: false,
  tree: null,
  rep: false,        // a Chess960 game drawn by threefold repetition

  // The moves of the game, as SAN, whichever kind it is.
  sans() {
    if (!this.c960) return this.chess.history();
    const out = [];
    for (let n = this.tree.current; n && n.parent; n = n.parent) out.unshift(n.san);
    return out;
  },
  // The game as a tree, for the move list, the review and Analysis.
  gameTree() {
    return treeFromHistory(this.startFen, this.sans(), { chess960: this.c960 });
  },

  // v274: what the fixed start button will start — colour · clock · level.
  paintStartSum() {
    const c = segValue($('play-color')), lv = +(segValue($('play-level')) ?? 2);
    const tc = controlById(segValue($('play-tc')));
    $('play-start-sum').textContent = [segValue($('play-variant')) === '960' ? t('play_v960') : '',
      t(c === 'b' ? 'black' : c === 'r' ? 'random' : 'white'),
      tc ? controlLabel(tc) : t('play_no_clock'), t('level_names')[lv]].filter(Boolean).join(' · ');
  },

  // v274: the last three games, newest first, under the setup.
  async drawRecent() {
    const page = await db.pageHistory({ count: 3 }).catch(() => ({ items: [] }));
    this.recent = page.items || [];
    const el = $('play-recent');
    // The block stays with no games too: its "See all" is the way to the
    // game history, which also keeps the games played against people.
    if (!this.recent.length) { el.innerHTML = `<p class="hint">${esc(t('play_recent_none'))}</p>`; return; }
    el.innerHTML = this.recent.map((rec, i) => {
      const { white, black } = History.namesFor(rec);
      const foe = rec.playerColor === 'w' ? black : white;
      const sub = [rec.opening, t('play_moves_n').replace('{n}', rec.moveCount || 0), History.formatWhen(rec.playedAt)].filter(Boolean).join(' · ');
      return `<button type="button" class="play-game" data-i="${i}"><span class="play-res ${esc(rec.outcome || '')}">${esc(History.displayResult(rec))}</span>` +
        `<span class="play-game-txt"><b>${History.variantTag(rec)}${esc(t('play_vs').replace('{n}', foe))}</b><small>${esc(sub)}</small></span>` +
        `<span class="play-game-go">${esc(t('play_review'))}</span></button>`;
    }).join('');
  },

  init() {
    buildLevelSeg($('play-level'), 2, true);
    // v274: the colours as three cards with their king.
    for (const b of $('play-color').querySelectorAll('button')) {
      const k = b.dataset.v === 'b' ? 'bK' : 'wK';
      b.insertAdjacentHTML('afterbegin', b.dataset.v === 'r'
        ? '<span class="play-kings" aria-hidden="true"><img src="pieces/wK.svg" alt=""><img src="pieces/bK.svg" alt=""></span>'
        : `<img class="play-king" src="pieces/${k}.svg" alt="" aria-hidden="true">`);
    }
    const sum = () => this.paintStartSum();
    segInit($('play-variant'), sum);
    segInit($('play-color'), sum);
    segInit($('play-level'), sum);
    for (const c of TIME_CONTROLS) {
      const b = document.createElement('button');
      b.dataset.v = c.id;
      b.textContent = controlLabel(c);
      $('play-tc').appendChild(b);
    }
    segInit($('play-tc'), sum);
    this.paintStartSum();
    // A browser in the background ticks slowly or not at all. The clock is
    // read off real time, so coming back shows the true reading at once, and
    // a flag that fell meanwhile ends the game there and then.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.tickClock(); });
    this.board = new Board($('play-board'), { onMove: mv => this.userMove(mv), onSound: type => Sound.play(type), premove: true });
    $('play-start').onclick = () => {
      this.level = +segValue($('play-level'));
      let c = segValue($('play-color'));
      if (c === 'r') c = Math.random() < 0.5 ? 'w' : 'b';
      const v960 = segValue($('play-variant')) === '960';
      this.begin(c, v960 ? random960Fen() : START_FEN, controlById(segValue($('play-tc'))), null, v960);
    };
    $('play-oo').onclick = () => this.castleMine('k');
    $('play-ooo').onclick = () => this.castleMine('q');
    $('play-history-btn').onclick = () => History.open();
    $('play-recent').addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      const rec = b && this.recent[+b.dataset.i];
      if (rec) History.openGame(rec);
    });
    $('play-resign').onclick = async () => {
      if (this.over) return;
      if (await askConfirm(t('resign') + '?')) this.finish(t('you_resigned'));
    };
    // v344 (Adrian): leaving a game still in play abandons it, so ask first,
    // from this button and from Back alike (Back presses this button).
    $('play-back').onclick = async () => {
      if (!this.over && this.chess && this.sans().length && !(await askConfirm(t('play_abandon_q')))) return;
      engine.stop();
      this.closeOpening();
      if (!this.over) this.saveToHistory({ abandoned: true });
      // A homework game that was left does not count: the card starts it again.
      this.hwId = null;
      // A game that was left has no clock any more: nothing may flag it later.
      clearInterval(this.clockTimer);
      this.clock = null;
      this.board.clearPremove();
      $('play-game').classList.add('hidden');
      $('play-setup').classList.remove('hidden');
    };
    $('play-analyze').onclick = () => this.toAnalysis();
    $('play-undo').onclick = () => this.undo();
  },

  undo() {
    // No taking back on the clock or in a homework game; the button is hidden
    // too (showClocks).
    if (this.clock || this.hwId) return;
    if (this.thinking) return;
    if (this.chess.turn() !== this.playerColor) return;
    if (this.sans().length < 2) return;
    if (this.c960) {
      for (let i = 0; i < 2; i++) { const n = this.tree.current; this.tree.prev(); this.tree.deleteNode(n); }
      this.chess = new Chess(this.tree.fen());
      this.rep = false;
    } else {
      this.chess.undo();
      this.chess.undo();
    }
    this.over = false;
    this.board.clearPremove();
    this.board.interactive = true;
    this.board.setPosition(this.chess.fen());
    this.renderMoves();
    this.setStatus(t('your_turn'));
    this.paintCastle();
  },

  // v434: the Chess960 mini-game's "Free game": Play, with that mode chosen.
  // A game still being played stays on the board; a finished one makes way
  // for the setup.
  openVariant(v) {
    showScreen('play');
    if (!$('play-history').classList.contains('hidden')) History.close();
    if (this.over && !$('play-game').classList.contains('hidden')) $('play-back').click();
    const seg = $('play-variant'), b = seg.querySelector(`[data-v="${v}"]`);
    if (!b) return;
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    this.paintStartSum();
    if ($('play-setup').classList.contains('hidden')) return;
    b.scrollIntoView({ block: 'nearest' });
    b.classList.remove('pv-pulse'); void b.offsetWidth; b.classList.add('pv-pulse');
  },

  startFromFen(fen) {
    showScreen('play');
    const turn = fen.split(' ')[1];
    this.level = +(segValue($('play-level')) ?? 2);
    this.begin(turn, fen, controlById(segValue($('play-tc')))); // you play the side to move
  },

  // A 'position' homework (js/students.js hwOpenPosition): the teacher's
  // position, side and level, nothing to choose. A game still on the board is
  // put away as unfinished first, as Back does.
  startHomework({ id, fen, color, level }) {
    showScreen('play');
    engine.stop();
    if (this.chess && !this.over) this.saveToHistory({ abandoned: true });
    this.level = level;
    this.begin(color, fen, null, id);
  },

  begin(color, fen, timeControl = null, hwId = null, c960 = false) {
    this.hwId = hwId;
    this.c960 = !!c960;
    this.rep = false;
    this.tree = null;
    if (this.c960) { this.tree = new GameTree(fen); this.tree.chess960 = true; }
    this.playerColor = color;
    this.startFen = fen;
    this.chess = new Chess(fen);
    this.over = false;
    this.thinking = false;
    this.playedAt = Date.now();
    this.saved = false;
    this.streakMoves = 0;
    this.flag = null;
    this.timeControl = timeControl;
    // The side to move is on the clock from the first moment, as over the board.
    this.clock = timeControl
      ? startClock(createClock({ base: timeControl.base, inc: timeControl.inc, turn: this.chess.turn() }), Date.now())
      : null;
    this.showClocks();
    $('play-setup').classList.add('hidden');
    $('play-game').classList.remove('hidden');
    this.board.setOrientation(color);
    this.board.clearPremove();
    this.board.setPosition(fen);
    this.renderMoves();
    this.setStatus(this.c960 ? t('play_960_hint') : t('your_turn'));
    this.paintCastle();
    this.closeOpening();
    // The opening is played without the main engine; started now, it is
    // ready by the time the opening ends instead of loading on that move.
    if (fen === START_FEN || this.c960) engine.init().catch(() => {});
    if (this.chess.turn() !== color) this.engineMove();
  },

  setStatus(msg) { $('play-status').textContent = msg; },

  // ── the clock ──
  // Shows or hides the clock row for this game and starts its ticker. Undo
  // goes with it: there is no taking back in a timed game.
  showClocks() {
    clearInterval(this.clockTimer);
    this.clockTimer = null;
    $('play-clocks').classList.toggle('hidden', !this.clock);
    $('play-undo').classList.toggle('hidden', !!this.clock || !!this.hwId);
    if (!this.clock) return;
    this.renderClocks();
    this.clockTimer = setInterval(() => this.tickClock(), 200);
  },

  renderClocks(now = Date.now()) {
    const c = this.clock;
    if (!c) return;
    const bot = this.playerColor === 'w' ? 'b' : 'w';
    const names = {
      'play-clock-me': t('play_clock_me'),
      'play-clock-bot': t('history_bot_name').replace('{lvl}', t('level_names')[this.level]),
    };
    for (const [id, side] of [['play-clock-me', this.playerColor], ['play-clock-bot', bot]]) {
      const el = $(id), left = timeLeft(c, side, now);
      el.querySelector('.pc-name').textContent = names[id];
      el.querySelector('.pc-time').textContent = formatClock(left);
      el.classList.toggle('run', c.since !== null && c.turn === side);
      el.classList.toggle('low', left < LOW_MS);
    }
  },

  // Five times a second, and once more whenever the app comes back to the
  // front. It only draws while the player is elsewhere: the game is ended on
  // their return, in front of them, not behind another screen.
  tickClock() {
    if (!this.clock || this.over) return;
    this.renderClocks();
    if (document.hidden || activeScreen !== 'play') return;
    this.checkFlag();
  },

  // Ends the game if a flag is down. True when it did.
  checkFlag() {
    if (!this.clock || this.over) return false;
    const side = flagged(this.clock, Date.now());
    if (!side) return false;
    this.flag = side;
    engine.stop();
    const { outcome } = flagOutcome({ flag: side, playerColor: this.playerColor, fen: this.chess.fen() });
    Sound.play(outcome === 'win' ? 'game-win' : outcome === 'loss' ? 'game-lose' : 'game-draw');
    this.finish(t('play_flag_' + outcome));
    // A win is a win: beating a level on time counts for its badge.
    if (outcome === 'win') this.recordLevelBeaten();
    return true;
  },

  // The side to move has moved: its clock stops, the other one starts.
  pressClock() {
    if (!this.clock) return;
    pressClock(this.clock, Date.now());
    this.renderClocks();
  },

  // The engine's search time for this move: its level's own, cut down only
  // when its clock is nearly gone (thinkTime in js/play-clock.js).
  thinkMs(lv) {
    if (!this.clock) return lv.movetime;
    return thinkTime(lv.movetime, timeLeft(this.clock, this.clock.turn, Date.now()));
  },

  async userMove(mv) {
    // No game started yet means no position to move in. The board is hidden
    // behind the setup panel so this is hard to reach by hand, but reaching it
    // threw a null dereference straight into the global crash overlay.
    if (!this.chess || this.over || this.thinking) return;
    if (this.chess.turn() !== this.playerColor) return;
    // A move made after the time has gone is not a move.
    if (this.checkFlag()) return;
    const m = this.applyMove(mv);
    if (!m) return;
    this.pressClock();
    this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
    this.renderMoves();
    // Banked on the tenth move, not at the end of the game: a 40-move game you
    // walk away from without resigning is still a day's work.
    noteStreakMove(this);
    if (this.checkEnd()) return;
    this.engineMove();
  },

  async engineMove() {
    this.thinking = true;
    this.paintCastle();
    this.board.interactive = false;
    this.board.armPremove();
    this.setStatus(t('thinking'));
    const lv = LEVELS[this.level];
    const chess = this.chess;
    const movetime = this.thinkMs(lv);
    try {
      // The opening is not left to the limited engine: it gave pieces away at
      // every level (js/play-book.js has the measurement and the rules).
      let m = null;
      // v434: Chess960 — the engine plays it as the mini-game's does, in
      // UCI_Chess960 (castling = the king onto its own rook). No book, no guard:
      // both are made for the ordinary start.
      if (this.c960) {
        const fen = chess.fen(), rights = rightsAt(this.tree, this.tree.current);
        const uci = await engine.bestMove(engineFen(fen, rights), { movetime, elo: lv.elo, chess960: true });
        if (!uci || this.over || this.chess !== chess || this.checkFlag()) return;
        const w = engineCastleWing(fen, rights, uci);
        m = this.applyMove(w ? { castle: w } : uciToMove(uci));
        if (!m) throw new Error('engine move ' + uci);
      }
      if (!m && this.startFen === START_FEN) {
        const pick = await openingMove({
          sans: chess.history(), level: this.level,
          topMoves: count => this.openingSearch(chess.fen(), movetime, count),
        }).catch(() => null);
        if (pick && pick.book) await sleep(REPLY_MS.playBook);
        if (this.over || this.chess !== chess || this.checkFlag()) return;
        if (pick) { try { m = chess.move(pick.book ? pick.san : uciToMove(pick.uci)); } catch { m = null; } }
      }
      if (!m) {
        // The rest of the game is not left to the limiter alone either: a
        // full-strength search on the second engine checks its move, or picks
        // the move at the two levels below the top (js/play-book.js).
        const fen = chess.fen();
        const limited = () => engine.bestMove(fen, { movetime, elo: lv.elo });
        let uci = null;
        if (usesGuardAllGame(this.level)) {
          uci = await playMove({
            level: this.level, limited,
            topMoves: count => this.openingSearch(fen, movetime, count),
            scoreAfter: move => this.scoreAfter(fen, move, movetime),
          }).catch(() => null);
        } else this.closeOpening();
        if (this.over || this.chess !== chess) return;
        if (!uci) uci = await limited();
        if (!uci || this.over || this.chess !== chess || this.checkFlag()) return;
        m = chess.move(uciToMove(uci));
      }
      this.pressClock();
      this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      this.renderMoves();
      if (this.checkEnd()) return;
      this.setStatus(t('your_turn'));
    } catch (e) {
      this.setStatus('⚠️ ' + engineErrorText(e));
    } finally {
      this.thinking = false;
      this.board.interactive = true;
      // In the finally, not after the try: every success path above returns
      // from inside it. A queued pre-move that is no longer legal is discarded
      // by firePremove() itself, so the error path needs no guard of its own.
      this.paintCastle();
      if (!this.over) this.board.firePremove();
    }
  },

  // v434: one move in either kind of game: {from,to,promotion}, SAN, or in
  // Chess960 { castle: 'k' | 'q' }. Returns { from, to } or null if illegal.
  applyMove(mv) {
    if (!this.c960) {
      try { const m = this.chess.move(mv); return m ? { from: m.from, to: m.to } : null; } catch { return null; }
    }
    const node = this.tree.play(mv);
    if (!node) return null;
    this.chess = new Chess(node.fen);
    return { from: node.from, to: node.to };
  },

  // Chess960 castling, from the O-O / O-O-O buttons.
  castleMine(w) {
    if (!this.c960 || !this.chess || this.over || this.thinking || this.chess.turn() !== this.playerColor) return;
    if (this.checkFlag()) return;
    const m = this.applyMove({ castle: w });
    if (!m) return;
    Sound.play('castle');
    this.board.clearPremove();
    this.pressClock();
    this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
    this.renderMoves();
    noteStreakMove(this);
    this.paintCastle();
    if (this.checkEnd()) return;
    this.engineMove();
  },

  // The castle buttons: only in a Chess960 game, on the player's turn, while legal.
  paintCastle() {
    const show = w => this.c960 && this.chess && !this.over && !this.thinking && this.chess.turn() === this.playerColor
      && canCastle(this.chess.fen(), rightsAt(this.tree, this.tree.current), this.playerColor, w);
    $('play-oo').classList.toggle('hidden', !show('k'));
    $('play-ooo').classList.toggle('hidden', !show('q'));
  },

  // The guard's full-strength search. It has an engine of its own, so the main
  // one is never switched between one line and several mid-game, and so both
  // can search the same position at once. Only the top level lets it go after
  // the opening; the others keep it to the end of the game.
  async openingSearch(fen, movetime, count) {
    this.openEngine ||= new Engine();
    return (await this.openEngine.topMoves(fen, { movetime, count })).lines;
  },

  // What a move leaves the mover with, by the same full-strength engine: the
  // other side's best answer, turned round. For a move the search did not list.
  async scoreAfter(fen, uci, movetime) {
    const c = new Chess(fen);
    c.move(uciToMove(uci));
    if (c.isCheckmate()) return 10000;
    if (c.isGameOver()) return 0;
    const lines = await this.openingSearch(c.fen(), movetime, GUARD_LINES);
    return lines.length ? -Math.max(...lines.map(l => l.score)) : null;
  },

  closeOpening() {
    if (this.openEngine) { this.openEngine.terminate(); this.openEngine = null; }
  },

  checkEnd() {
    if (this.chess.isCheckmate()) {
      const winner = this.chess.turn() === 'w' ? 'b' : 'w';
      const won = winner === this.playerColor;
      Sound.play(won ? 'game-win' : 'game-lose');
      this.finish(won ? t('checkmate_win') : t('checkmate_loss'));
      if (won) this.recordLevelBeaten();
      return true;
    }
    if (this.chess.isDraw() || this.chess.isStalemate()) { Sound.play('game-draw'); this.finish(t('draw')); return true; }
    // chess.js cannot see repetitions across a Chess960 castle: counted on the tree.
    if (this.c960 && this.repeated()) { this.rep = true; Sound.play('game-draw'); this.finish(t('draw')); return true; }
    return false;
  },

  repeated() {
    const fens = [];
    for (let n = this.tree.current; n; n = n.parent) fens.push(n.fen);
    return threefold(fens);
  },

  async recordLevelBeaten() {
    Challenges.noteBest('engine', this.level);   // v456: a season can ask to beat a level
    const beaten = await db.kvGet('engineLevelsBeaten', {});
    if (!beaten[this.level]) {
      beaten[this.level] = true;
      await db.kvSet('engineLevelsBeaten', beaten);
      Badges.checkNew();
    }
  },

  finish(msg) {
    this.over = true;
    this.paintCastle();
    this.closeOpening();
    this.board.clearPremove();
    this.setStatus(msg);
    // Both clocks stop where they are and stay on show.
    clearInterval(this.clockTimer);
    if (this.clock) { stopClock(this.clock, Date.now()); this.renderClocks(); }
    const hist = this.sans();
    if (hist.length >= 2) { DailyMissions.complete('play'); WeekPlan.note('play'); }
    if (hist.length >= 4) {
      const names = t('level_names');
      const me = getLang() === 'es' ? 'Yo' : 'Me';
      const sf = `Stockfish (${names[this.level]})`;
      const outcome = this.chess.isCheckmate()
        ? ((this.chess.turn() === 'w' ? 'b' : 'w') === this.playerColor ? 'win' : 'loss')
        : this.flag ? flagOutcome({ flag: this.flag, playerColor: this.playerColor, fen: this.chess.fen() }).outcome
        : (this.chess.isDraw() || this.chess.isStalemate() || this.rep) ? 'draw'
        : (msg === t('you_resigned') ? 'loss' : 'draw');
      GameReview.open({
        startFen: this.startFen,
        sanHistory: hist,
        chess960: this.c960,
        whiteName: this.playerColor === 'w' ? me : sf,
        blackName: this.playerColor === 'b' ? me : sf,
        outcome,
      });
    }
    const resigned = msg === t('you_resigned');
    // A homework game is done when it ends, whatever the result: how it ended
    // and its moves (UCI, as a puzzle's are stored) go to the teacher.
    if (this.hwId) {
      const id = this.hwId;
      this.hwId = null;
      Students.hwPositionDone(id, {
        outcome: History.resultOf(this.chess, this.playerColor, { resigned }).outcome,
        end: History.endReasonOf(this.chess, { resigned }),
        moves: this.chess.history({ verbose: true }).map(m => m.from + m.to + (m.promotion || '')).join(' '),
      });
    }
    this.saveToHistory({ resigned });
  },

  // The teacher's "Open game" on a finished 'position' homework: the moves the
  // student's phone sent, replayed from the position onto the Analysis board.
  // False when they do not replay (nothing is opened then).
  openHomeworkGame({ fen, moves, white, black, result }) {
    const chess = new Chess(fen);
    try {
      for (const m of moves.split(' ').filter(Boolean)) {
        if (!chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })) return false;
      }
    } catch (e) { return false; }
    const tree = treeFromHistory(fen, chess.history());
    tree.setHeader('White', white);
    tree.setHeader('Black', black);
    if (result) tree.setHeader('Result', result);
    Analysis.loadTree(tree, { baseId: null, gameId: null });
    return true;
  },

  // Saves the finished game to history. `resigned` and `abandoned` are the two
  // things the final position cannot tell us. Guarded by `saved` so a game
  // cannot be recorded twice — leaving the screen after a normal finish must
  // not add a second, "abandoned" copy of the same game.
  async saveToHistory({ resigned = false, abandoned = false } = {}) {
    if (this.saved || !this.chess) return;
    const hist = this.sans();
    if (hist.length < History.HISTORY_MIN_PLIES) return;
    this.saved = true;
    // Read now: the awaits below give the player time to start another game
    // (a homework game starts in the same breath, see startHomework).
    const flag = this.flag, timeControl = this.timeControl;
    const chess = this.chess, startFen = this.startFen, playerColor = this.playerColor;
    const level = this.level, playedAt = this.playedAt;
    const c960 = this.c960, rep = this.rep;
    try {
      const profileName = await db.kvGet('profileName', '');
      const me = profileName || t('history_you');
      const bot = t('history_bot_name').replace('{lvl}', t('level_names')[level]);
      const tree = treeFromHistory(startFen, hist, { chess960: c960 });
      tree.setHeader('White', playerColor === 'w' ? me : bot);
      tree.setHeader('Black', playerColor === 'b' ? me : bot);
      tree.setHeader('Date', todayStr().replace(/-/g, '.'));
      tree.setHeader('Event', t('history_event'));
      // The PGN standard's own form: seconds, then the seconds added per move.
      if (timeControl) tree.setHeader('TimeControl', `${timeControl.base}+${timeControl.inc}`);
      const rec = History.buildRecord({
        chess, startFen, playerColor, level,
        levelElo: LEVELS[level].elo,
        playedAt,
        pgn: '',
        resigned, abandoned, flag, timeControl,
        // v434: a Chess960 game carries its moves and its kind; a repetition
        // there is a draw chess.js could not see.
        ...(c960 ? { sans: hist, variant: 'chess960' } : {}),
        ...(rep && !resigned ? { ended: { result: '1/2-1/2', outcome: 'draw', endReason: 'repetition' } } : {}),
      });
      tree.setHeader('Result', rec.result);
      rec.pgn = tree.toPgn();
      await History.saveGame(rec);
    } catch (e) {
      console.error('history save failed', e);
    }
  },

  renderMoves() {
    const el = $('play-moves');
    renderMoveList(el, this.gameTree());
    el.scrollTop = el.scrollHeight;
  },

  toAnalysis() {
    const tree = this.gameTree();
    const names = t('level_names');
    const me = getLang() === 'es' ? 'Yo' : 'Me';
    const sf = `Stockfish (${names[this.level]})`;
    tree.setHeader('White', this.playerColor === 'w' ? me : sf);
    tree.setHeader('Black', this.playerColor === 'b' ? me : sf);
    tree.setHeader('Date', todayStr().replace(/-/g, '.'));
    if (this.over && this.chess.isCheckmate()) tree.setHeader('Result', this.chess.turn() === 'w' ? '0-1' : '1-0');
    else if (this.over && this.flag) tree.setHeader('Result', flagOutcome({ flag: this.flag, playerColor: this.playerColor, fen: this.chess.fen() }).result);
    else if (this.over && (this.chess.isDraw() || this.rep)) tree.setHeader('Result', '1/2-1/2');
    engine.stop();
    Analysis.loadTree(tree, { baseId: null, gameId: null, fromGameReview: true });
  },
};
