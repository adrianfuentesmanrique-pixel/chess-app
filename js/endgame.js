// Learn: the Learn page, the endgame studies (study, walk through, practise against the engine) and their per-category rating.
// Moved verbatim out of js/app.js (2026-12-08 split). Imports from
// js/app.js (cycle): used inside functions only.
import { Badges } from './badges.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { CoordUI } from './coord-ui.js';
import { ENDGAMES, ENDGAME_CATEGORIES } from './endgames-data.js';
import { KAEL_ALT_MOVE, KAEL_MISTAKE } from './quotes-data.js';
import { LEARNING_CATEGORIES } from './learning-data.js';
import { REPLY_MS, THINK_MS } from './move-feel.js';
import * as Read from './read.js';
import { Sound } from './sound.js';
import { StagesUI } from './stages-ui.js';
import { Students } from './students.js';
import { WeekPlan } from './week-plan-ui.js';
import * as db from './db.js';
import { freshState } from './endgame-fresh.js';
import { getLang, t, tn } from './i18n.js';
import { logActivity } from './activity-log.js';
import { numbered } from './opening-lib.js';
import { pvWithNumbers, uciToMove } from './engine.js';
import { $, Analysis, KaelQuotes, NOMINAL_PRACTICE_RATING, StagesL, Streak, VIEWS, askConfirm, createWalker, engine, esc, pickKael, practiceColor, recordEloHistory, shareStatCard, sleep, todayStr } from './app.js';

export const Endgame = {
  board: null,
  category: null,
  current: null,        // endgame position object
  mode: 'study',         // 'study' | 'practice'
  walker: null,          // guided walkthrough; unrated, separate from `mode`
  chess: null,
  playerColor: 'w',
  over: false,
  thinking: false,
  engineOn: false,
  elo: {},               // per-category rating
  solvedAt: {},          // endgame id → the day it was last solved

  init() {
    this.board = new Board($('endgame-board'), { onMove: mv => this.userMove(mv), onSound: type => Sound.play(type), premove: true });
    $('endgame-back-sections').onclick = () => this.showSections();
    $('endgame-back-cat').onclick = () => this.showCategories();
    $('endgame-back-pos').onclick = () => this.openCategory(this.category);
    $('endgame-flip').onclick = () => this.board.flip();
    $('endgame-engine-toggle').onclick = () => this.toggleEngine();
    $('endgame-practice-start').onclick = () => this.startPractice();
    // The same guided walkthrough the Basic Checkmates use, over the study's
    // own tablebase line. It never reaches finishPractice, so it can never
    // move `endgameElo` — the study stays unrated until you really play it.
    this.walker = createWalker({
      board: () => this.board,
      fen: () => this.current.fen,
      line: () => this.current.moves,
      orientation: () => practiceColor(this.current),
      // In a "the side to move is lost" study the player takes the winning
      // side, so the book's first move belongs to the opponent.
      playerFirst: () => this.current.fen.split(' ')[1] === practiceColor(this.current),
      ids: {
        nav: 'endgame-walk-nav', back: 'endgame-walk-back',
        show: 'endgame-walk-show', counter: 'endgame-walk-counter',
        status: 'endgame-status',
      },
      onStart: () => {
        engine.stop();
        this.engineOn = false;
        $('endgame-engine').classList.add('hidden');
        $('endgame-engine-toggle').classList.remove('on');
        $('endgame-study-actions').classList.add('hidden');
        $('endgame-walk-row').classList.add('hidden');
      },
      onFinish: () => {
        $('endgame-study-actions').classList.remove('hidden');
        $('endgame-walk-row').classList.remove('hidden');
      },
    });
    $('endgame-walk-btn').onclick = () => this.walker.start();
    $('endgame-walk-back').onclick = () => this.walker.back();
    $('endgame-walk-show').onclick = () => this.walker.showMe();
    $('endgame-undo').onclick = () => this.undo();
    $('endgame-resign').onclick = async () => {
      if (this.over) return;
      if (await askConfirm(t('resign') + '?')) this.finishPractice(false);
    };
    $('endgame-share').onclick = () => shareStatCard({
      emoji: '🏁',
      title: t('card_endgame_title'),
      subtitle: t('cat_' + this.current.category),
    }, 'final-convertido.png');
    this.Lessons.init();
    this.showSections();
  },

  async ensureLoaded() {
    this.elo = await db.kvGet('endgameElo', {});
    await this.loadSolved();
  },

  // { endgameId: 'YYYY-MM-DD' } — the player's own calendar day each endgame
  // was last solved in Practice. Drives the colour of its row (js/endgame-fresh.js).
  async loadSolved() {
    const m = await db.kvGet('endgameSolvedAt', {});
    this.solvedAt = (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  },

  // The Learn screen holds nine sibling views; exactly one is ever visible.
  showView(id) {
    if (id !== 'coord-view') CoordUI.stop();   // a Coordinates run ends with its view
    if (id !== 'stage-view') StagesUI.stop();  // so does a level's pending step
    for (const v of VIEWS) $(v).classList.toggle('hidden', v !== id);
  },

  // ── the three sections ──
  // Rules and Basic Checkmates are lessons and persist NOTHING. Only Endings
  // feeds `endgameElo` / the profile radar, so its categories stay in their own
  // list (ENDGAME_CATEGORIES) and never mix with LEARNING_CATEGORIES.
  showSections() {
    this.showView('endgame-sections-view');
    this.renderSections();
  },

  // v275 (design audit "A"): "continue where you left off" on top, then the
  // courses as a path — Rules, Basic checkmates, then the stage courses with
  // their bars — and "Practise": Endings and Coordinates. The rows keep
  // .list-item (the tour taps the second one: Basic checkmates).
  renderSections() {
    const next = StagesUI.nextUp();
    const hero = $('learn-hero');
    hero.classList.toggle('hidden', !next);
    if (next) {
      $('learn-hero-kicker').textContent = t(next.started ? 'learn_continue' : 'learn_start_here');
      $('learn-hero-title').textContent = `${StagesL(next.section.title)} · ${StagesL(next.stage.title)}`;
      $('learn-hero-bar').style.width = `${Math.round(next.pct * 100)}%`;
      $('learn-hero-go').onclick = () => StagesUI.continueNext();
    }
    const el = $('endgame-section-list');
    el.innerHTML = '';
    const ART = { rules: '♟', mates: '♚' };
    const cards = [];
    for (const cat of LEARNING_CATEGORIES) {
      const item = document.createElement('button');
      item.className = 'list-item lp-card';
      item.dataset.state = 'lesson';
      item.innerHTML = `<span class="lp-ic lp-glyph" aria-hidden="true">${ART[cat.id] || '♞'}</span>`
        + `<span class="stage-txt"><b>${esc(cat.title[getLang()])}</b><span class="sub">${cat.lessons.length} ${tn('lessons_count', cat.lessons.length)}</span></span>`;
      item.onclick = () => this.Lessons.openCategory(cat);
      cards.push(item);
      // Fundamentos and the later stage sections (js/stages-ui.js) follow
      // Basic Checkmates. Their progress is on the phone and never rated.
      if (cat.id === 'mates') cards.push(...StagesUI.sectionItems());
    }
    // The path: a numbered dot beside each card, gold on the one to do now.
    const nowId = next ? next.section.id : null;
    cards.forEach((c, i) => {
      const done = c.dataset.state === 'done';
      const now = c.dataset.section && c.dataset.section === nowId;
      c.classList.toggle('lp-now', !!now);
      c.insertAdjacentHTML('afterbegin', `<span class="lp-dot${done ? ' done' : now ? ' now' : ''}" aria-hidden="true">${done ? '✓' : i + 1}</span>`);
      el.appendChild(c);
    });
    const head = document.createElement('h3');
    head.className = 'group-head lp-head';
    head.textContent = t('learn_practise');
    const pr = $('learn-practise');
    pr.innerHTML = '';
    pr.appendChild(head);
    const endings = document.createElement('button');
    endings.className = 'list-item lp-card lp-practise';
    endings.innerHTML = `<img class="lp-ic" src="icons/badges/endgame_rook.png" alt="" aria-hidden="true">`
      + `<span class="stage-txt"><b>${t('sec_endings')}</b><span class="sub">${ENDGAMES.length} ${tn('games', ENDGAMES.length)}</span></span>`;
    endings.onclick = () => this.showCategories();
    pr.appendChild(endings);
    // Coordinates (js/coord-ui.js): a trainer, not lessons. No rating behind it.
    const coord = document.createElement('button');
    coord.className = 'list-item lp-card lp-practise';
    coord.id = 'learn-coord-item';
    coord.innerHTML = `<span class="lp-ic lp-glyph" aria-hidden="true">🎯</span>`
      + `<span class="stage-txt"><b>${esc(t('coord_title'))}</b><span class="sub">${esc(t('coord_sub'))}</span></span>`;
    coord.onclick = () => CoordUI.open();
    pr.appendChild(coord);
  },

  // Re-render whichever list is on screen after a language change or a sign-in
  // that replaced the ratings — without switching views under the user's feet.
  refreshLists() {
    if (!$('endgame-sections-view').classList.contains('hidden')) this.renderSections();
    else if (!$('endgame-list-view').classList.contains('hidden')) this.showCategories();
    else if (!$('endgame-positions-view').classList.contains('hidden') && this.category) this.openCategory(this.category);
  },

  showCategories() {
    this.showView('endgame-list-view');
    const el = $('endgame-cat-list');
    el.innerHTML = '';
    const today = todayStr();
    for (const cat of ENDGAME_CATEGORIES) {
      const inCat = ENDGAMES.filter(e => e.category === cat);
      const count = inCat.length;
      const rating = this.elo[cat] ? Math.round(this.elo[cat]) : '—';
      // How many of them are green today (solved in the last 60 days).
      const green = inCat.filter(e => freshState(this.solvedAt[e.id], today).state === 'green').length;
      const item = document.createElement('button');
      item.className = 'list-item';
      item.dataset.cat = cat;
      item.innerHTML = `<b>${t('cat_' + cat)}</b><span class="sub">${count} ${tn('games', count)} · ${t('endgame_elo')}: ${rating} · `
        + `<span class="eg-key eg-green"><span class="eg-mark" aria-hidden="true"></span>${green} ${t('eg_green_n')}</span></span>`;
      item.onclick = () => this.openCategory(cat);
      el.appendChild(item);
    }
  },

  openCategory(cat) {
    this.category = cat;
    this.showView('endgame-positions-view');
    $('endgame-cat-title').textContent = t('cat_' + cat);
    const el = $('endgame-pos-list');
    el.innerHTML = '';
    // The line that explains the four colours, with the same dots as the rows.
    const legend = $('endgame-legend');
    const key = (state, words) => `<span class="eg-key eg-${state}"><span class="eg-mark" aria-hidden="true"></span>${esc(words)}</span>`;
    legend.innerHTML = `<span>${esc(t('eg_legend'))}</span>` + key('green', t('eg_k_green')) + key('orange', t('eg_k_orange'))
      + key('red', t('eg_k_red')) + key('never', t('eg_k_never'));
    const today = todayStr();
    for (const pos of ENDGAMES.filter(e => e.category === cat)) {
      const item = document.createElement('button');
      const f = freshState(this.solvedAt[pos.id], today);
      item.className = 'list-item eg-item eg-' + f.state;
      item.dataset.eg = pos.id;
      const sub = pos.subtitle ? `<span class="sub">${esc(pos.subtitle[getLang()])}</span>` : '';
      // The number of days says the same as the colour, for whoever cannot tell
      // the colours apart; a never-solved row has an empty ring and no number.
      // Any practice that ends in success counts (Adrian, 2026-10-13).
      const age = f.days === null ? '' : f.days === 0 ? t('eg_today') : `${f.days} ${t('eg_d')}`;
      item.innerHTML = `<span class="eg-mark" aria-hidden="true"></span><span class="eg-text"><b>${esc(pos.name[getLang()])}</b>${sub}</span>`
        + `<span class="eg-age">${esc(age)}</span>`;
      item.onclick = () => this.openPosition(pos);
      el.appendChild(item);
    }
  },

  openPosition(pos) {
    this.current = pos;
    this.mode = 'study';
    this.engineOn = false;
    engine.stop();
    this.walker.stop();
    $('endgame-study-actions').classList.remove('hidden');
    // Only studies with a line to follow can be walked through. Every entry in
    // ENDGAMES has one today; the guard is here so a future one without a line
    // cannot offer a button that would do nothing.
    $('endgame-walk-row').classList.toggle('hidden', !(pos.moves && pos.moves.length));
    this.showView('endgame-viewer-view');
    $('endgame-pos-title').innerHTML = `<span class="ttl">${esc(pos.name[getLang()])}</span>`
      + (pos.subtitle ? `<span class="sub">${esc(pos.subtitle[getLang()])}</span>` : '');
    $('endgame-comment').textContent = pos.comment[getLang()];
    $('endgame-comment').classList.remove('hidden');
    $('endgame-status').classList.add('hidden');
    $('endgame-engine').classList.add('hidden');
    $('endgame-engine-toggle').classList.remove('on');
    $('endgame-practice-actions').style.display = 'none';
    $('endgame-practice-start').classList.remove('hidden');
    this.board.interactive = false;
    // Show the board from the side the player will actually take, so the
    // preview and the practice run never face opposite ways.
    this.board.setOrientation(practiceColor(pos));
    this.board.setPosition(pos.fen);
  },

  toggleEngine() {
    this.engineOn = !this.engineOn;
    $('endgame-engine').classList.toggle('hidden', !this.engineOn);
    $('endgame-engine-toggle').classList.toggle('on', this.engineOn);
    if (this.engineOn) this.refreshEngine();
    else { clearTimeout(this._engineWatchdog); engine.stop(); }
  },

  // (Re)start the 🖥️ analysis on the position now on the board. Practice
  // calls it after every move and reply: its own move check and replies use
  // the same engine, which ends the analysis, so the lines used to stay on the
  // old position for good (2026-10-16). While practice is using the engine it
  // only says "loading" — the analysis starts once practice is done with it,
  // so the watchdog never counts practice's own thinking against it.
  refreshEngine() {
    if (!this.engineOn) return;
    clearTimeout(this._engineWatchdog);
    this._engineGen = (this._engineGen || 0) + 1;
    const gen = this._engineGen;
    $('endgame-engine-lines').innerHTML = `<div class="engine-line">${t('loading')}</div>`;
    if (this.mode === 'practice' && this.thinking) return;
    engine.onLine = lines => this.showLines(lines);
    // Two lines here, one for practice's own searches: engine.js starts a new
    // worker at each switch. Do not "save" that by analysing with one line in
    // practice — reusing a worker after `go infinite` crashed this build
    // ("RuntimeError: unreachable") on every wrong move (tried 2026-10-16).
    engine.analyse(this.board.fen, 2).catch(() => {});
    // See Analysis.restartEngine — guards a worker that spawns but never
    // emits a line (no crash event fires, so nothing else would notice).
    this._engineWatchdog = setTimeout(() => {
      if (gen !== this._engineGen || !this.engineOn) return;
      $('endgame-engine-lines').innerHTML = `<div class="engine-line">⚠️ ${t('engine_timeout')} <button class="btn small" id="endgame-engine-retry">${t('retry_btn')}</button></div>`;
      $('endgame-engine-retry').onclick = () => this.refreshEngine();
    }, 8000);
  },

  showLines(lines) {
    if (!this.engineOn) return;
    // Lines still coming in for a position the board has left.
    if (engine.analysisFen !== this.board.fen) return;
    clearTimeout(this._engineWatchdog);
    const el = $('endgame-engine-lines');
    el.innerHTML = '';
    for (const ln of lines) {
      const div = document.createElement('div');
      div.className = 'engine-line';
      div.innerHTML = `<b class="${ln.scoreNum >= 0 ? 'good' : 'bad'}">${ln.scoreText}</b> <span class="depth">d${ln.depth}</span> ${pvWithNumbers(this.board.fen, ln.pvSan)}`;
      el.appendChild(div);
    }
  },

  startPractice() {
    engine.stop();
    this.walker.stop();
    $('endgame-walk-row').classList.add('hidden');
    this.engineOn = false;
    $('endgame-engine').classList.add('hidden');
    $('endgame-engine-toggle').classList.remove('on');
    this.mode = 'practice';
    this.chess = new Chess(this.current.fen);
    this.over = false;
    this.thinking = false;
    this.bookMode = true;      // still replaying the book's move sequence
    this.moveIdx = 0;          // index into current.moves
    this.mistakes = 0;
    Students.hwEndgameTry(this.current.id);   // an endgame homework counts its tries
    this.playerColor = practiceColor(this.current);
    $('endgame-comment').classList.add('hidden');
    $('endgame-status').classList.remove('hidden');
    $('endgame-practice-actions').style.display = 'flex';
    $('endgame-share').classList.add('hidden');
    $('endgame-practice-start').classList.add('hidden');
    this.board.setOrientation(this.playerColor);
    this.board.setPosition(this.chess.fen());
    // In a "the side to move is lost" study the player takes the winning side,
    // so the book has to make the losing move first — the same shape as a
    // tactics puzzle, where the opponent moves and you find the answer.
    if (this.chess.turn() !== this.playerColor) {
      this.board.interactive = false;
      this.setStatus(t('practice_opponent_first'));
      setTimeout(() => this.playOpeningBookMove(), REPLY_MS.endgameOpening);
      return;
    }
    this.board.interactive = true;
    this.setStatus(`${t('practice_you_are')} ${t(this.playerColor === 'w' ? 'white' : 'black')}`);
  },

  // Plays the losing side's first move so the player starts from the position
  // where the winning procedure actually has to be found.
  playOpeningBookMove() {
    if (this.mode !== 'practice' || this.over) return;
    let mv = null;
    try { mv = this.chess.move(uciToMove(this.current.moves[0])); } catch { mv = null; }
    if (mv) {
      this.moveIdx = 1;
      this.board.setPosition(this.chess.fen(), { from: mv.from, to: mv.to });
      this.refreshEngine();
    }
    this.board.interactive = true;
    this.setStatus(`${t('practice_you_are')} ${t(this.playerColor === 'w' ? 'white' : 'black')}`);
  },

  setStatus(msg) { $('endgame-status').textContent = msg; },

  async userMove(mv) {
    // Ahead of the practice check on purpose: the walkthrough runs while
    // `mode` is still 'study', which is what keeps it out of the rated path.
    if (this.walker.active) { this.walker.checkMove(mv); return; }
    if (this.mode !== 'practice' || this.over || this.thinking) return;
    if (this.chess.turn() !== this.playerColor) return;
    const preFen = this.chess.fen();
    const tryUci = mv.from + mv.to + (mv.promotion ?? '');
    let m;
    try { m = this.chess.move(mv); } catch { return; }
    const afterFen = this.chess.fen();

    if (!this.bookMode) {
      // Already off the book line — free play against the engine.
      this.board.setPosition(afterFen, { from: m.from, to: m.to });
      if (this.checkEnd()) return;
      this.engineReply();
      return;
    }

    const bookUci = this.current.moves[this.moveIdx];
    if (tryUci === bookUci) {
      this.moveIdx++;
      this.board.setPosition(afterFen, { from: m.from, to: m.to });
      this.refreshEngine();
      Sound.play('puzzle-correct');
      if (this.moveIdx >= this.current.moves.length) { this.finishPractice(true); return; }
      this.playBookReply();
      return;
    }

    // A different move — check with the engine whether it's still sound
    // before treating it as a mistake.
    this.thinking = true;
    this.board.interactive = false;
    this.board.setPosition(afterFen, { from: m.from, to: m.to });
    this.setStatus(t('checking_move'));
    this.refreshEngine();   // waits: the check needs the engine
    const bookChess = new Chess(preFen);
    let bookAfterFen = null;
    try { bookChess.move(uciToMove(bookUci)); bookAfterFen = bookChess.fen(); } catch { }
    const evalMine = await engine.evaluate(afterFen, 400);
    const evalBook = bookAfterFen ? await engine.evaluate(bookAfterFen, 400) : evalMine;
    this.thinking = false;
    const sign = this.playerColor === 'w' ? 1 : -1;
    const cpLoss = Math.max(0, sign * (evalBook - evalMine));
    if (cpLoss <= 50) {
      this.bookMode = false;
      Sound.play('puzzle-correct');
      KaelQuotes.chatter(pickKael(KAEL_ALT_MOVE));
      if (this.checkEnd()) { this.refreshEngine(); return; }
      // Off the book now, so the engine answers, as in all free play. It used
      // to hand the board back with the opponent still to move: nobody could
      // move again (testers, 2026-10-16 — most often in the draw studies,
      // where every holding move scores 0 like the book's).
      this.engineReply();
    } else {
      this.mistakes++;
      this.chess.undo();
      this.board.setPosition(preFen);
      Sound.play('puzzle-wrong');
      KaelQuotes.chatter(pickKael(KAEL_MISTAKE));
      this.setStatus(t('wrong_try'));
      $('endgame-board').classList.add('shake');
      setTimeout(() => $('endgame-board').classList.remove('shake'), 500);
      this.board.interactive = true;
      this.refreshEngine();
    }
  },

  async playBookReply() {
    this.board.interactive = false;
    this.board.armPremove();
    this.setStatus(t('correct'));
    await sleep(REPLY_MS.endgameBook);
    const bookUci = this.current.moves[this.moveIdx];
    let mv;
    try { mv = this.chess.move(uciToMove(bookUci)); } catch { mv = null; }
    if (!mv) { this.finishPractice(true); return; }
    this.moveIdx++;
    this.board.setPosition(this.chess.fen(), { from: mv.from, to: mv.to });
    this.refreshEngine();
    // Running the book line to its end is a completed technique, so check that
    // before the game-over test. Some studies are "the side to move is lost" —
    // the player defends the losing side and the line ends in mate against
    // them. Testing checkEnd() first scored a perfect replay as a failure.
    if (this.moveIdx >= this.current.moves.length) { this.finishPractice(true); return; }
    if (this.checkEnd()) return;
    this.board.interactive = true;
    this.setStatus(`${t('practice_you_are')} ${t(this.playerColor === 'w' ? 'white' : 'black')}`);
    this.board.firePremove();
  },

  async engineReply() {
    this.thinking = true;
    this.board.interactive = false;
    this.board.armPremove();
    this.setStatus(t('thinking'));
    this.refreshEngine();   // waits for the reply
    try {
      const uci = await engine.bestMove(this.chess.fen(), { movetime: THINK_MS.endgame });
      if (!uci || this.over) return;
      const m = this.chess.move(uciToMove(uci));
      this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      if (this.checkEnd()) return;
      this.setStatus(`${t('practice_you_are')} ${t(this.playerColor === 'w' ? 'white' : 'black')}`);
    } finally {
      this.thinking = false;
      this.board.interactive = true;
      this.refreshEngine();
      if (!this.over) this.board.firePremove();
    }
  },

  checkEnd() {
    if (this.chess.isCheckmate()) {
      const winner = this.chess.turn() === 'w' ? 'b' : 'w';
      this.finishPractice(winner === this.playerColor);
      return true;
    }
    // A draw (repetition, stalemate, 50 moves, too little to mate) is the goal
    // only in a draw study. In a study to win it is a miss: Adrian, 2026-12-07,
    // was told "you converted the position" after a repetition in "The Pawn
    // Wins against the Rook".
    if (this.chess.isDraw() || this.chess.isStalemate()) {
      const held = this.current.result === 'draw';
      if (!held) this.drawnInstead = true;
      this.finishPractice(held);
      return true;
    }
    return false;
  },

  undo() {
    if (this.thinking || this.bookMode) return;
    if (this.chess.turn() !== this.playerColor) return;
    if (this.chess.history().length < 2) return;
    this.chess.undo();
    this.chess.undo();
    this.over = false;
    this.board.clearPremove();
    this.board.interactive = true;
    this.board.setPosition(this.chess.fen());
    this.refreshEngine();
    this.setStatus(`${t('practice_you_are')} ${t(this.playerColor === 'w' ? 'white' : 'black')}`);
  },

  // success: true (completed the technique — full book line, an approved
  // alternative that reached a natural end, or checkmate/draw along the way)
  // or false (resigned, or lost after leaving the book line).
  finishPractice(success) {
    this.over = true;
    this.board.clearPremove();
    Sound.play(success ? 'game-win' : 'game-lose');
    this.setStatus(success ? t(this.current.result === 'draw' ? 'practice_held' : 'practice_win')
      : t(this.drawnInstead ? 'practice_fail_draw' : 'practice_fail'));
    this.drawnInstead = false;
    $('endgame-share').classList.toggle('hidden', !success);
    logActivity('endgame', success ? { ok: true } : { miss: true });
    const cat = this.current.category;
    const cur = this.elo[cat] ?? 1200;
    const expScore = 1 / (1 + Math.pow(10, (NOMINAL_PRACTICE_RATING - cur) / 400));
    // A perfect replay scores a full point; each mistake made along the way
    // chips away at the credit, down to zero (same as an outright fail).
    const score = success ? Math.max(0, 1 - this.mistakes * 0.34) : 0;
    this.elo[cat] = Math.max(600, cur + 24 * (score - expScore));
    db.kvSet('endgameElo', this.elo);
    const cats = Object.keys(this.elo);
    const avg = cats.reduce((s, c) => s + this.elo[c], 0) / cats.length;
    recordEloHistory('endgameEloHistory', avg);
    // Converted only — the ELO still moves either way, but a failed practice
    // no longer banks the day.
    if (success) { Streak.recordActivity(); WeekPlan.note('endgame'); }
    if (success) this.recordConversion(cat);
    if (success) this.recordSolved(this.current.id);
    // An endgame given as homework is done here and nowhere else, so the
    // walkthrough (which never gets here) cannot finish it.
    Students.hwEndgameDone(this.current.id, success, this.mistakes);
    Badges.checkNew();
  },

  // Read, change, write: the list may not have been opened yet (homework goes
  // straight to the board), and one entry must never replace the whole map.
  async recordSolved(id) {
    const m = await db.kvGet('endgameSolvedAt', {});
    const map = (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
    map[id] = todayStr();
    this.solvedAt = map;
    await db.kvSet('endgameSolvedAt', map);
  },

  async recordConversion(cat) {
    const conv = await db.kvGet('endgameConverted', {});
    if (!conv[cat]) { conv[cat] = true; await db.kvSet('endgameConverted', conv); }
  },
};
