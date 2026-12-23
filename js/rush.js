// Puzzle Rush: solve as many as you can in 3 or 5 minutes, three misses and it ends.
// Moved verbatim out of js/app.js (2026-12-08 split). Imports from
// js/app.js (cycle): used inside functions only.
import { egrAccept } from './egr-accept.js';
import { paintRunReview, recordEndgames, EgHistory } from './eg-history-ui.js';
import { Badges } from './badges.js';
import { Board } from './board.js';
import { Challenges } from './challenges.js';
import { Chess } from '../vendor/chess.js';
import { PUZZLES, ensureForRating } from './puzzles.js';
import { REPLY_MS } from './move-feel.js';
import { Sound } from './sound.js';
import { Survival } from './survival.js';
import * as db from './db.js';
import { logActivity } from './activity-log.js';
import { t } from './i18n.js';
import { timeLeft } from './play-clock.js';
import { uciToMove } from './engine.js';
import { ENDGAMES } from './endgames-data.js';
import { getLang } from './i18n.js';
import { paintModeStats } from './puzzle-hub.js';
import { finishKind } from './endgame.js';
import { $, KaelQuotes, PuzzleLog, STREAK_MIN_RUSH_SOLVED, Streak, engine, monthStr, practiceColor, segInit, segValue, shareStatCard, showScreen, toast } from './app.js';
import { pickFromQueue, playedPuzzle } from './puzzle-queue.js';

// ═════════════════════ PUZZLE RUSH ═════════════════════
export const Rush = {
  board: null,
  chess: null,
  usedIds: null,   // Set of puzzle ids already served this run
  current: null,
  moveIdx: 0,
  score: 0,
  duration: 180,
  timeLeft: 0,
  timer: null,
  running: false,
  strikes: 0,
  // A single wrong move ending the whole run makes the mode punishing rather
  // than fast: one slip erases three minutes of work. Three strikes keeps the
  // pressure while letting a good run survive a mistake.
  MAX_STRIKES: 3,
  COUNTDOWN: 5,
  // Every element this engine touches is looked up as `${prefix}-name`, so a
  // second mode can run the same engine over its own screen by changing this.
  prefix: 'rush',
  el(name) { return $(this.prefix + '-' + name); },
  // v375 (Adrian): 'endgames' runs the same clock and strikes over our own
  // endgame studies (js/endgames-data.js) — practice only, no ELO, with its
  // own 3 and 5 minute boards. Survival and the Duel clone this object, so
  // each sets kind 'puzzles' for itself.
  kind: 'puzzles',
  eg() { return this.kind === 'endgames'; },

  init() {
    this.board = new Board(this.el('board'), { turnDot: true, onMove: mv => this.userMove(mv), onSound: type => Sound.play(type), premove: true });
    segInit(this.el('duration'), () => this.showBest());
    segInit(this.el('kind'), v => this.setKind(v));
    this.el('start').onclick = () => this.start();
    this.el('again').onclick = () => this.openIntro();
    // The result screen was a dead end — "play again" or "share" only, with no
    // way back to the other puzzle modes without using the device back button.
    this.el('exit').onclick = () => { this.stop(); showScreen('puzzles'); };
    this.el('share').onclick = () => this.share();
  },

  // 3-minute and 5-minute runs are different events, so each keeps its own
  // best score and its own leaderboard. 'rushBestScore' stays as the best
  // across both, since the achievements are phrased "N in a row" regardless
  // of clock and shouldn't be lost when the boards split.
  bestKey(duration = +segValue(this.el('duration'))) { return (this.eg() ? 'egRushBest' : 'rushBest') + duration; },

  async showBest() {
    this.el('best-score').textContent = await db.kvGet(this.bestKey(), 0);
    paintModeStats('rush');
  },

  // The two kinds share the screen: the switch at the top, the header's words
  // and icon, and the best scores under it change with it.
  setKind(kind) {
    this.kind = kind === 'endgames' ? 'endgames' : 'puzzles';
    const eg = this.eg();
    this.el('kind').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === this.kind));
    this.el('hero').classList.toggle('eg', eg);
    this.el('hero-title').textContent = t(eg ? 'egr_hero' : 'mode_hero_rush');
    this.el('hero-text').textContent = t(eg ? 'egr_explain' : 'rush_explain');
    const name = document.querySelector('#screen-rush .pz-mode-name');
    if (name) { name.dataset.puzzles ??= name.textContent; name.textContent = eg ? t('egr_entry_title') : name.dataset.puzzles; }
    this.showBest();
  },

  // Monthly boards give newer players something reachable: an all-time board
  // stops being a target once a few big scores are on it. The season is
  // cleared lazily on the first run of a new month rather than by a scheduled
  // job — there is no server here to run one.
  async recordSeasonScore() {
    const period = monthStr();
    if (await db.kvGet('rushMonthKey', null) !== period) {
      // One month key for both kinds (the boards filter on it), so a new
      // month clears all four together.
      for (const k of ['rushMonth180', 'rushMonth300', 'egRushMonth180', 'egRushMonth300']) await db.kvSet(k, 0);
      await db.kvSet('rushMonthKey', period);
    }
    const key = (this.eg() ? 'egRushMonth' : 'rushMonth') + this.duration;
    if (this.score > await db.kvGet(key, 0)) await db.kvSet(key, this.score);
  },

  async openIntro(kind) {
    showScreen('rush');
    if (kind) this.setKind(kind);
    this.el('intro').classList.remove('hidden');
    this.el('game').classList.add('hidden');
    this.el('result').classList.add('hidden');
    await this.showBest();
  },

  // Target rating ramps up directly with the current run's score (a rush
  // "streak" is just its score, since one mistake ends the run), rather than
  // walking a fixed sorted list — so difficulty visibly tracks performance.
  // Survival (js/survival.js) climbs from lower and more gently.
  target() { return Math.min(2400, 900 + this.score * 55); },

  pickNext() {
    if (this.eg()) return this.pickEndgame();
    const target = this.target();
    // A run climbs from ~900 to 2400, crossing most bands. Fetch the next one
    // ahead of time without blocking — the pool already loaded stays playable
    // if it hasn't arrived yet.
    ensureForRating(target).catch(() => {});
    let candidates = PUZZLES.filter(p => !this.usedIds.has(p.id));
    if (!candidates.length) { this.usedIds.clear(); candidates = PUZZLES; }
    // Any puzzle rated within 50 points of the target, chosen evenly. It used
    // to be one of the 5 CLOSEST, and with ties broken by file order those were
    // the same 5 every run — so every run opened with the same puzzles. The
    // window only widens when it holds too few to choose from (a band still
    // loading, or the thin top of the scale).
    // v432 (Adrian): and from the queue, so a new run does not open with the
    // puzzles of yesterday's runs: never played first, else the oldest played.
    const pick = pickFromQueue(candidates, target, { w0: 50, wMax: 400, min: 30 });
    this.usedIds.add(pick.id);
    playedPuzzle(pick.id);
    return pick;
  },

  async start() {
    this.el('start').disabled = true;
    try {
      if (!this.eg()) await ensureForRating(1000);            // where every run begins
    } catch {
      toast(t('puzzles_unavailable'));
      this.el('start').disabled = false;
      return;
    }
    this.el('start').disabled = false;
    this.usedIds = new Set();
    PuzzleLog.reset('rush');           // the strip shows one run at a time
    this.duration = +segValue(this.el('duration'));
    KaelQuotes.hide();                 // nothing of Kael's is left over the board
    this.timeLeft = this.duration;
    this.score = 0;
    this.strikes = 0;
    this.egPlayed = [];   // v390: this run's endgames, for the review
    this.running = true;
    // Every delayed step checks it is still in the run that queued it: leaving
    // and starting again inside a second used to let the old run's count-in
    // start a second clock, and its "next puzzle" swap the new run's first one.
    this.run = {};
    this.el('intro').classList.add('hidden');
    this.el('result').classList.add('hidden');
    this.el('game').classList.remove('hidden');
    this.updateHud();
    // Show the first puzzle immediately but frozen, so the count-in is spent
    // reading the position rather than staring at an empty board.
    // Flagged before loadNext(), so it does not arm a pre-move under the count-in.
    this.countingIn = true;
    this.loadNext();
    const run = this.run;
    this.countIn(() => {
      if (!this.live(run)) return;
      this.el('status').textContent = this.prompt ?? '';
      this.timer = setInterval(() => this.tick(), 1000);
      this.board.interactive = true;
    });
  },

  // Counts 5…1 then "Go!" over the board. The clock does not start until it
  // finishes, so the count-in never costs the player time.
  countIn(done) {
    const el = this.el('countdown');
    const label = el.firstElementChild;
    let n = this.COUNTDOWN;
    const run = this.run;
    this.countingIn = true;
    el.classList.remove('hidden');
    this.el('status').textContent = t('rush_get_ready');
    const tick = () => {
      if (!this.running) { el.classList.add('hidden'); return; }
      if (run !== this.run) return;       // a newer run owns the count-in now
      label.textContent = n > 0 ? n : t('rush_go');
      label.classList.remove('pop');
      void label.offsetWidth;            // restart the animation each step
      label.classList.add('pop');
      if (n-- <= 0) {
        setTimeout(() => {
          if (run !== this.run) return;
          el.classList.add('hidden');
          this.countingIn = false;
          done();
        }, 450);
        return;
      }
      setTimeout(tick, 1000);
    };
    tick();
  },

  live(run) { return this.running && run === this.run; },

  tick() {
    this.timeLeft--;
    this.updateHud();
    if (this.timeLeft <= 0) this.finish(t('rush_time_up'));
  },

  updateHud() {
    const m = Math.floor(Math.max(0, this.timeLeft) / 60), s = Math.max(0, this.timeLeft) % 60;
    this.el('timer').textContent = `⏱ ${m}:${String(s).padStart(2, '0')}`;
    this.el('score').textContent = `⚡ ${this.score}`;
    const el = this.el('strikes');
    el.innerHTML = Array.from({ length: this.MAX_STRIKES }, (_, i) =>
      `<span class="rush-strike${i < this.strikes ? ' used' : ''}">✕</span>`).join('');
    el.classList.toggle('danger', this.strikes >= this.MAX_STRIKES - 1);
  },

  loadNext() {
    if (this.eg()) { this.loadEndgame(); return; }
    this.board.clearPremove();
    this.current = this.pickNext();
    this.chess = new Chess(this.current.fen);
    this.moveIdx = 0;
    const playerColor = this.chess.turn() === 'w' ? 'b' : 'w';
    this.board.setOrientation(playerColor);
    this.board.setPosition(this.chess.fen());
    this.board.interactive = false;
    // The opening move is a wait like any other, so a move made during it is
    // queued — except under the count-in, when the clock has not started.
    if (!this.countingIn) this.board.armPremove();
    // Kept so the count-in can put it back — countIn() borrows the status line
    // for "Get ready!" and must not leave the player without the prompt.
    this.prompt = t(playerColor === 'w' ? 'white' : 'black') + ' ' + t('to_move_find');
    if (!this.countingIn) this.el('status').textContent = this.prompt;
    const run = this.run;
    setTimeout(() => {
      if (!this.live(run)) return;
      const m = this.applyUci(this.current.moves[0]);
      this.moveIdx = 1;
      this.board.setPosition(this.chess.fen(), m ? { from: m.from, to: m.to } : null);
      // Stays frozen while the count-in is on screen; countIn() hands control
      // back once the clock actually starts.
      this.board.interactive = !this.countingIn;
      if (!this.countingIn) this.board.firePremove();
    }, REPLY_MS.rushOpening);
  },

  applyUci(u) { try { return this.chess.move(uciToMove(u)); } catch { return null; } },

  userMove(mv) {
    if (!this.running || !this.current) return;
    if (this.eg()) { this.endgameMove(mv); return; }
    const run = this.run;
    const expected = this.current.moves[this.moveIdx];
    const tryUci = mv.from + mv.to + (mv.promotion ?? '');
    let m;
    try { m = this.chess.move(mv); } catch { return; }
    const isMate = this.chess.isCheckmate();
    if (tryUci === expected || (isMate && this.moveIdx === this.current.moves.length - 1)) {
      this.moveIdx++;
      this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      if (this.moveIdx >= this.current.moves.length || isMate) {
        this.onSolve(run);
        return;
      }
      this.board.interactive = false;
      this.board.armPremove();
      setTimeout(() => {
        if (!this.live(run)) return;
        const r = this.applyUci(this.current.moves[this.moveIdx]);
        this.moveIdx++;
        this.board.setPosition(this.chess.fen(), r ? { from: r.from, to: r.to } : null);
        this.board.interactive = true;
        this.board.firePremove();
      }, REPLY_MS.rushReply);
    } else {
      this.chess.undo();
      this.board.setPosition(this.chess.fen());
      this.board.interactive = false;
      this.onMistake(run);
    }
  },

  // What a solved puzzle and a wrong move are worth is the mode's own business
  // (as is pickNext, where the next puzzle comes from): a mode built on this
  // engine replaces these three and keeps the board handling in userMove().
  // `run` is the token to hand to live() before any delayed step.
  onSolve(run) {
    this.score++;
    if (this.eg()) this.egPlayed?.push({ id: this.current.id, ok: true, at: Date.now(), src: 'rush' + (this.duration / 60) });
    if (!this.eg()) PuzzleLog.add('rush', this.current, true);
    this.updateHud();
    setTimeout(() => { if (this.live(run)) this.loadNext(); }, REPLY_MS.rushNext);
  },

  onMistake(run) {
    this.strikes++;
    if (this.eg()) { this.egPlayed?.push({ id: this.current.id, ok: false, at: Date.now(), src: 'rush' + (this.duration / 60), ...(this.egMiss || {}) }); this.egMiss = null; }
    if (!this.eg()) PuzzleLog.add('rush', this.current, false);
    this.updateHud();
    Sound.play('puzzle-wrong');
    if (this.strikes >= this.MAX_STRIKES) { this.finish(t('rush_strikes_out')); return; }
    const left = this.MAX_STRIKES - this.strikes;
    this.el('status').textContent = left === 1
      ? t('rush_strike_last')
      : t('rush_strike_left').replace('{n}', left);
    // Long enough to read how many chances are left, short enough not to
    // feel like a penalty on a timed run.
    setTimeout(() => { if (this.live(run)) this.loadNext(); }, 1200);
  },

  async finish(reason) {
    if (!this.running) return;
    this.running = false;
    clearInterval(this.timer);
    this.board.clearPremove();
    this.board.interactive = false;
    // Score the run against its own clock, not the combined best — a 3-minute
    // record must not be beaten by a 5-minute one.
    const key = this.bestKey(this.duration);
    const best = await db.kvGet(key, 0);
    const isNewBest = this.score > best;
    if (isNewBest) await db.kvSet(key, this.score);
    await this.recordSeasonScore();
    // Badges, challenges and the activity log count Puzzle Rush only.
    if (!this.eg()) {
      const overall = await db.kvGet('rushBestScore', 0);
      if (this.score > overall) await db.kvSet('rushBestScore', this.score);
      if (this.duration === 180) Challenges.noteRush3(this.score);
      logActivity('rush', { best: this.score });
      Badges.checkNew();
    } else {
      // v389: Endgame Rush has its own trophies and the "Rey del final" banner
      Badges.checkNew();
      Challenges.check();
    }
    // A run that scores 0 or 1 is a run you bailed out of; three solved is a
    // real one. Starting a run and letting the clock die no longer counts.
    if (this.score >= STREAK_MIN_RUSH_SOLVED) Streak.recordActivity();
    this.el('game').classList.add('hidden');
    this.el('result').classList.remove('hidden');
    this.el('result-title').textContent = reason;
    this.el('result-score').textContent = this.score;
    this.el('result-best').textContent = isNewBest ? t('rush_new_best') : `${t('rush_best')}: ${Math.max(best, this.score)}`;
    // v390: Endgame Rush - the run's endgames under the score, kept in the history
    const rev = this.el('egr-review'), hist = this.el('egr-history');
    if (rev && hist) {
      const played = this.eg() ? this.egPlayed || [] : [];
      paintRunReview(rev, played);
      hist.classList.toggle('hidden', !this.eg());
      hist.onclick = () => EgHistory.open();
      if (played.length) recordEndgames(played);
    }
  },

  // ── Endgame Rush (v375) ──
  // Each study is played to the end of its line: the lines stop where the win
  // is plain (a queen, mate, or the drawn position held), so finishing the
  // line is making the result real, not "three moves and done" (Adrian).
  // Short studies come first and longer ones as the score grows.
  pickEndgame() {
    const pool = ENDGAMES.filter(e => (e.result === 'win' || e.result === 'draw') && e.moves.length > 1);
    const len = e => Math.ceil(e.moves.length / 2);
    const max = Math.min(8, 2 + Math.floor(this.score * 0.75));
    let left = pool.filter(e => !this.usedIds.has(e.id));
    if (!left.length) { this.usedIds.clear(); left = pool; }
    let pick = left.filter(e => len(e) <= max && len(e) >= max - 2);
    if (!pick.length) pick = left.filter(e => len(e) <= max);
    if (!pick.length) pick = left;
    const e = pick[Math.floor(Math.random() * pick.length)];
    this.usedIds.add(e.id);
    return e;
  },

  loadEndgame() {
    this.board.clearPremove();
    this.current = this.pickNext();
    this.chess = new Chess(this.current.fen);
    this.moveIdx = 0;
    // v379: the side the study is for (a draw study can name the side that
    // has to hold, `play`), as in practice. When that is not the side to move,
    // the book's first move is already played, shown as the last move.
    const me = practiceColor(this.current);
    let first = null;
    if (this.chess.turn() !== me) { first = this.applyUci(this.current.moves[0]); this.moveIdx = 1; }
    this.board.setOrientation(me);
    this.board.setPosition(this.chess.fen(), first ? { from: first.from, to: first.to } : null);
    const name = this.current.name?.[getLang()] ?? this.current.name?.en ?? '';
    this.prompt = t(me === 'w' ? 'white' : 'black') + ' ' + t(this.current.result === 'win' ? 'egr_to_win' : 'egr_to_draw') + (name ? ' · ' + name : '');
    if (!this.countingIn) this.el('status').textContent = this.prompt;
    this.board.interactive = !this.countingIn;
  },

  async endgameMove(mv) {
    if (this.checking) return;
    const run = this.run, line = this.current.moves;
    const expected = line[this.moveIdx];
    const tryUci = mv.from + mv.to + (mv.promotion ?? '');
    const pre = this.chess.fen();
    let m;
    try { m = this.chess.move(mv); } catch { return; }
    // A draw study is also done when the player's move ends the game drawn
    // (stalemate, bare kings): the draw is made, the line need go no further.
    const isMate = this.chess.isCheckmate() || (this.current.result === 'draw' && this.chess.isDraw());
    if (tryUci === expected || isMate) {
      this.moveIdx++;
      this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      if (this.moveIdx >= line.length || isMate) { this.onSolve(run); return; }
      this.board.interactive = false;
      // v376: solved as soon as the win is plain (a basic mate, or a queen
      // against harmless pawns), the engine agreeing — not at the line's end.
      if (this.current.result === 'win' && finishKind(this.chess, this.chess.turn() === 'w' ? 'b' : 'w')) {
        this.checking = true;
        const r = await engine.evaluateBest(this.chess.fen(), 300).catch(() => ({ ok: false }));
        this.checking = false;
        if (!this.live(run)) return;
        if (r.ok && (this.chess.turn() === 'w' ? -1 : 1) * r.score >= 400) { this.onSolve(run); return; }
      }
      this.board.armPremove();
      setTimeout(() => {
        if (!this.live(run)) return;
        const r = this.applyUci(line[this.moveIdx]);
        this.moveIdx++;
        this.board.setPosition(this.chess.fen(), r ? { from: r.from, to: r.to } : null);
        if (this.moveIdx >= line.length) { this.onSolve(run); return; }
        this.board.interactive = true;
        this.board.firePremove();
      }, REPLY_MS.rushReply);
      return;
    }
    // Not the line's move. v385 (players' reports): a move that keeps the
    // result about as well SOLVES the position — any move that holds a draw,
    // any win not much slower than the line's (egrAccept). A win that is far
    // slower is taken back without a strike and the line's move is asked for.
    // The clock keeps running meanwhile.
    this.checking = true;
    this.board.interactive = false;
    this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
    this.el('status').textContent = t('checking_move');
    const after = this.chess.fen();
    const book = new Chess(pre);
    let bookFen = null, bookSan = null;
    try { bookSan = book.move(uciToMove(expected)).san; bookFen = book.fen(); } catch { }
    let fine = false, good = false;
    try {
      const sign = this.chess.turn() === 'w' ? -1 : 1;   // the player is the side that just moved
      const mine = await engine.evaluateBest(after, 300);
      const best = bookFen ? await engine.evaluateBest(bookFen, 300) : mine;
      if (mine.ok && best.ok) {
        const a = sign * mine.score, b = sign * best.score;
        fine = this.current.result === 'win' ? (a >= 250 || b - a <= 50) : (a >= -100 || b - a <= 50);
        good = egrAccept(this.current.result, a, b);
      }
    } catch { }
    this.checking = false;
    if (!this.live(run)) return;
    if (good) {
      this.moveIdx = line.length;
      this.onSolve(run);
      this.el('status').textContent = t(this.current.result === 'win' ? 'egr_ok_win' : 'egr_ok_draw').replace('{m}', m.san);
      return;
    }
    this.chess.undo();
    this.board.setPosition(this.chess.fen());
    if (fine) {
      this.el('status').textContent = t(this.current.result === 'win' ? 'egr_also_win' : 'egr_also_draw').replace('{m}', m.san);
      this.board.interactive = true;
      return;
    }
    this.egMiss = { my: m.san, best: bookSan };   // v390: shown in the review
    this.onMistake(run);
  },

  stop() {
    this.running = false;
    clearInterval(this.timer);
    this.board?.clearPremove();
  },

  share() {
    shareStatCard({
      emoji: '⚡',
      title: t(this.eg() ? 'egr_card_title' : 'card_rush_title'),
      subtitle: `${this.score} ${t('rush_score_label')}`,
    }, 'puzzle-rush.png');
  },
};

