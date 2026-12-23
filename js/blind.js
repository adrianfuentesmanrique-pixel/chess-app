// Blindfold puzzles: look at the position (or read it as a list), then solve it without seeing the pieces.
// Moved verbatim out of js/app.js (2026-12-08 split). Imports from
// js/app.js (cycle): used inside functions only.
import { BLIND_LIST_PAY_SECONDS, BLIND_LIST_PEEK_SECONDS, BLIND_LIST_READ_SECONDS, BLIND_SECONDS_DEFAULT, blindEloResult, blindExtraFactor, blindExtraPreview, blindLongLookFactor, clampBlindSeconds } from './blind-elo.js';
import { BLIND_PICK_MIN, blindPick } from './blind-pick.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { KAEL_BLINDFOLD, KAEL_HINT_WARNING, KAEL_MISTAKE, KAEL_PRAISE } from './quotes-data.js';
import { PUZZLES, ensureForRating } from './puzzles.js';
import { REPLY_MS } from './move-feel.js';
import { Sound } from './sound.js';
import { Students } from './students.js';
import { WeekPlan } from './week-plan-ui.js';
import { blindPieceList, blindSanLocal } from './blind-list.js';
import * as db from './db.js';
import { getLang, t } from './i18n.js';
import { isCustom, judgeMove } from './custom-puzzles.js';
import { logActivity } from './activity-log.js';
import { paintModeStats } from './puzzle-hub.js';
import { uciToMove } from './engine.js';
import { $, confirmCost, KaelQuotes, PuzzleLog, Puzzles, Streak, activeScreen, engine, esc, modal, paintHwBar, pickKael, recordEloHistory, shareStatCard, showScreen, sleep, toast } from './app.js';
import { pickOldest, playedPuzzle } from './puzzle-queue.js';

// ═════════════════════ BLIND PUZZLES ═════════════════════
// Look at the position for the chosen time (1-20 s, default 10), then the
// pieces vanish — moves still work normally (Board only hides the <img>, it
// never gates interaction on visibility). "Peek" is the equivalent of a hint:
// reveal pieces for 5s. The rating maths lives in js/blind-elo.js.
//
// List mode (`mode === 'list'`) never shows the position: the player reads it
// as a written list (js/blind-list.js) for up to 60 s, and a peek brings the
// list back for 30 s — never the pieces. Same rating, paid as a 2-second look.
export const Blind = {
  board: null,
  current: null,
  chess: null,
  moveIdx: 0,
  peeksUsed: 0,
  peekedThis: false,
  failedThis: false,
  eloRecorded: false,
  lastDelta: null,        // ELO the current puzzle has moved, for the badge and the strip
  countdownTimer: null,
  startTimer: null,       // the half-second beat before the countdown begins
  peekTimer: null,
  memorising: false,      // true while the pieces are on show for the opening look — Peek is off
  timeLocked: false,      // true from Go / Next until the puzzle is scored
  changeArmed: false,     // "Change time" tapped mid-puzzle: start panel instead of the next puzzle
  paidLine: '',           // what the last scored puzzle paid, and at what time
  loaded: false,
  logged: false,
  elo: 1200,
  attemptCount: 0,                       // blindfold puzzles rated so far — the first 10 calibrate fast
  seconds: BLIND_SECONDS_DEFAULT,        // the player's chosen memorising time
  secondsThis: BLIND_SECONDS_DEFAULT,    // the time the CURRENT puzzle was shown for
  mode: 'look',           // 'look' (see the position) or 'list' (read it); changed only on the start panel
  // Blindfold's own theme, difficulty and auto-next: nothing here is shared
  // with the Puzzles screen. The theme is not stored, like the Puzzles one.
  themeFilter: 'random',  // 'random' | Set<themeId>
  themeMissSaid: false,   // "none of this theme at your level" already shown for this choice
  difficulty: 0,          // ELO offset applied when picking the next puzzle (kv blindfoldDifficulty)
  autoNext: false,        // kv blindfoldAutoNext
  listOnDone: null,       // set while the list is on screen: what to do when it closes
  // v273: a homework of the teacher's own problems played blindfold —
  // {id, title, list, doneIds, count, done, engine}. Its problems only, in
  // order, never rated. `offBook`: on the engine's line ({left}).
  homework: null,
  offBook: null,
  hintWarningSeen: false,
  greetedThisOpen: false,

  init() {
    $('blind-hw-exit').onclick = () => this.exitHomework();
    this.board = new Board($('blind-board'), { turnDot: true, onMove: mv => this.userMove(mv), onSound: type => Sound.play(type), premove: true });
    const range = $('blind-time-range');
    // The time is chosen on the start panel or between puzzles. While a puzzle
    // is running the slider is disabled, so what is on screen is what is paid.
    range.oninput = () => {
      if (this.timeLocked) { range.value = this.seconds; return; }
      this.seconds = clampBlindSeconds(range.value);
      this.updateTimeControl();
    };
    range.onchange = () => { if (!this.timeLocked) db.kvSet('blindfoldSeconds', this.seconds); };
    $('blind-mode-seg').querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        this.mode = b.dataset.v === 'list' ? 'list' : 'look';
        db.kvSet('blindfoldMode', this.mode);
        this.updateTimeControl();
      };
    });
    $('blind-theme-btn').onclick = () => Puzzles.openThemePicker({
      filter: this.themeFilter,
      apply: f => { this.themeFilter = f; this.themeMissSaid = false; this.updateTimeControl(); },
    });
    $('blind-options').onclick = () => Puzzles.openOptions({
      owner: this, keys: { difficulty: 'blindfoldDifficulty', autoNext: 'blindfoldAutoNext' },
    });
    $('blind-ready').onclick = () => this.closeList();
    $('blind-go').onclick = () => this.go();
    $('blind-change-time').onclick = () => this.changeTime();
    $('blind-peek').onclick = () => this.peek();
    $('blind-solution').onclick = () => this.showSolution();
    // One handler on the bar, as on Puzzles: a tap on the button bubbles here.
    $('blind-status').onclick = e => {
      if (e.target.closest('#blind-next') || e.currentTarget.classList.contains('done')) this.nextPuzzle();
    };
    $('blind-share').onclick = () => this.share();
  },

  async ensureLoaded() {
    if (this.loaded) return;
    this.elo = await db.kvGet('blindfoldElo', 1200);
    this.hintWarningSeen = await db.kvGet('blindfoldHintWarningSeen', false);
    await this.loadTimeSettings();
    await ensureForRating(this.elo);
    this.loaded = true;
  },

  async loadTimeSettings() {
    this.attemptCount = await db.kvGet('blindfoldAttemptCount', 0);
    this.solved = await db.kvGet('blindfoldSolved', {});
    this.seconds =clampBlindSeconds(await db.kvGet('blindfoldSeconds', BLIND_SECONDS_DEFAULT));
    // Not a synced key: the mode is remembered on this device only.
    this.mode = (await db.kvGet('blindfoldMode', 'look')) === 'list' ? 'list' : 'look';
    // Not synced either, like the Puzzles pair they were split from.
    this.difficulty = +(await db.kvGet('blindfoldDifficulty', 0)) || 0;
    this.autoNext = !!(await db.kvGet('blindfoldAutoNext', false));
    this.updateTimeControl();
  },

  updateEloBadge() {
    $('blind-elo').textContent = `${t('blindfold_elo')}: ${Math.round(this.elo)}`;
  },

  updateTimeControl() {
    const range = $('blind-time-range');
    const list = this.mode === 'list';
    range.value = this.seconds;
    range.disabled = this.timeLocked;
    range.closest('.blind-time').classList.toggle('locked', this.timeLocked);
    // List mode has no seconds to choose: the picker goes, the pay line says why.
    range.closest('.blind-time').classList.toggle('list', list);
    $('blind-mode-seg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === this.mode));
    $('blind-explain-look').classList.toggle('hidden', list);
    $('blind-explain-list').classList.toggle('hidden', !list);
    $('blind-time-label').textContent = (this.timeLocked ? '🔒 ' : '') + t('blind_time_label').replace('{n}', this.seconds);
    $('blind-time-hint').textContent = t(this.timeLocked ? 'blind_time_locked' : 'blind_time_hint');
    $('blind-change-time').textContent = t(this.changeArmed ? 'blind_change_time_armed' : 'blind_change_time');
    // The theme button says what is chosen: Random, the one theme, or how many.
    const tf = this.themeFilter;
    $('blind-theme-btn').textContent =
      tf === 'random' ? t('blind_theme_btn').replace('{x}', t('blind_theme_any'))
      : tf.size === 1 ? t('blind_theme_btn').replace('{x}', t('theme_' + [...tf][0]))
      : t('blind_theme_btn_many').replace('{n}', tf.size);
    // Start panel: what the chosen time pays, as a rule — there is no puzzle yet
    // to work the points out from.
    const s = this.seconds;
    $('blind-pays').textContent =
      list ? t('blind_list_pays')
      : s > BLIND_SECONDS_DEFAULT ? t('blind_bonus_reduced').replace('{s}', s).replace('{p}', Math.round(blindLongLookFactor(s) * 100))
      : s === BLIND_SECONDS_DEFAULT ? t('blind_bonus_none')
      : t('blind_pays_extra').replace('{s}', s).replace('{p}', Math.round(blindExtraFactor(s) * 100));
  },

  // The start panel: choose the time, see what it pays, then Go. Shown every
  // time Blindfold opens, and again from "Change time".
  showStart() {
    this.cleanup();
    paintModeStats('blind');   // v280: the start screen's number tiles
    this.timeLocked = false;
    this.changeArmed = false;
    $('blind-pays').before($('blind-time-range').closest('.blind-time'));
    $('blind-start-elo').textContent = Math.round(this.elo);
    $('blind-last-paid').textContent = this.paidLine ? t('blind_last_paid').replace('{x}', this.paidLine) : '';
    $('blind-game').classList.add('hidden');
    $('blind-start').classList.remove('hidden');
    $('screen-blind').classList.remove('playing');
    this.updateTimeControl();
  },

  go() {
    if ($('blind-start').classList.contains('hidden')) return;
    $('blind-log').before($('blind-time-range').closest('.blind-time'));
    $('blind-start').classList.add('hidden');
    $('blind-game').classList.remove('hidden');
    $('screen-blind').classList.add('playing');
    this.nextPuzzle();
  },

  // With auto-next on there are only 1.4 s between puzzles. Between puzzles
  // this opens the start panel at once; during a puzzle it changes nothing now
  // and books the panel for when Next (or auto-next) would have run.
  changeTime() {
    if (!this.timeLocked) { this.showStart(); return; }
    this.changeArmed = !this.changeArmed;
    this.updateTimeControl();
    if (this.changeArmed) toast(t('blind_change_time_toast'));
  },

  // Before scoring: what the current puzzle's look is worth — the extra a clean
  // solve earns, and that a peek gives it up. After scoring: what was paid.
  updateBonus() {
    const el = $('blind-bonus');
    const list = this.mode === 'list';
    const s = list ? BLIND_LIST_PAY_SECONDS : this.secondsThis;
    let msg = '';
    if (this.current && this.eloRecorded) {
      msg = this.paidLine;
    } else if (this.current) {
      if (s > BLIND_SECONDS_DEFAULT) {
        msg = t('blind_bonus_reduced').replace('{s}', s).replace('{p}', Math.round(blindLongLookFactor(s) * 100));
      } else if (s === BLIND_SECONDS_DEFAULT) {
        msg = t('blind_bonus_none');
      } else if (this.peekedThis) {
        msg = t(list ? 'blind_list_bonus_lost' : 'blind_bonus_lost');
      } else {
        const extra = Math.max(1, Math.round(blindExtraPreview({ elo: this.elo, rating: this.current.rating, seconds: s })));
        msg = t(list ? 'blind_list_bonus_extra' : 'blind_bonus_extra').replace('{s}', s).replace('{n}', extra);
      }
    }
    el.textContent = msg;
    el.classList.toggle('lost', !this.eloRecorded && this.peekedThis && s < BLIND_SECONDS_DEFAULT);
  },

  async open() {
    showScreen('blind');
    this.paidLine = '';
    this.showStart();
    // v372: with no puzzles at all (offline, nothing saved) say so and go back
    // to the modes, instead of a half-open screen.
    try { await this.ensureLoaded(); } catch { toast(t('puzzles_unavailable')); showScreen('pzhub'); return; }
    this.updateEloBadge();
    this.greetedThisOpen = false;
    this.showStart();
  },

  cleanup() {
    clearTimeout(this.startTimer);
    clearTimeout(this.countdownTimer);
    clearTimeout(this.peekTimer);
    $('blind-countdown').classList.add('hidden');
    // A list on screen goes without running what its closing would have done.
    this.listOnDone = null;
    $('blind-list').classList.add('hidden');
    $('blind-board').classList.remove('hidden');
    this.memorising = false;
    // A reply about to land or a solution being played out stops here too:
    // they belong to the puzzle that is being left.
    this.token = {};
    // Next, the start panel and leaving the screen all come through here.
    // Never armed during the memorising countdown or a peek: the pieces are
    // on show then, and a move queued in sight of them is not blindfold.
    this.board?.clearPremove();
  },

  recordResult(win) {
    if (this.eloRecorded || !this.current) return;
    this.eloRecorded = true;
    logActivity('blind', win ? { ok: true } : { miss: true });
    // Rated once, as in Puzzles: a puzzle solved here before pays and costs
    // nothing. A teacher's own problem (v273) is never rated.
    if (this.wasSolved || isCustom(this.current)) {
      this.lastDelta = 0;
      this.paidLine = t(isCustom(this.current) ? 'custom_no_elo' : 'puzzle_rated_once');
      this.timeLocked = false;
      this.updateTimeControl();
      this.updateBonus();
      return;
    }
    if (win) {
      this.solved[this.current.id] = 1;
      db.kvSet('blindfoldSolved', this.solved);
    }
    // A peek gives up only the extra for a short look; the puzzle's normal
    // points are still paid in full. All the maths is in js/blind-elo.js.
    const before = this.elo;
    // List mode is paid as a 2-second look, however long the list was read.
    const list = this.mode === 'list';
    const paySeconds = list ? BLIND_LIST_PAY_SECONDS : this.secondsThis;
    const res = blindEloResult({
      elo: this.elo, rating: this.current.rating, win,
      seconds: paySeconds, peeked: this.peekedThis, attemptCount: this.attemptCount,
    });
    this.elo = res.elo;
    this.attemptCount++;
    db.kvSet('blindfoldAttemptCount', this.attemptCount);
    this.lastDelta = Math.round(this.elo) - Math.round(before);
    db.kvSet('blindfoldElo', this.elo);
    // The paid-at line. The two parts are rounded so they add up to the move
    // the badge and the log show (lastDelta).
    const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
    const extra = Math.round(res.extra);
    // blind_paid_loss / _extra / _peeked / _normal, or the blind_paid_list_ four.
    const kind = !win ? 'loss' : extra > 0 ? 'extra' : this.peekedThis && blindExtraFactor(paySeconds) > 0 ? 'peeked' : 'normal';
    this.paidLine = t((list ? 'blind_paid_list_' : 'blind_paid_') + kind).replace('{s}', this.secondsThis)
      .replace('{a}', signed(this.lastDelta - extra)).replace('{b}', signed(extra));
    this.timeLocked = false;
    this.updateTimeControl();
    this.updateEloBadge();
    this.updateBonus();
    recordEloHistory('blindfoldEloHistory', this.elo);
  },

  updateTurnIndicator() {
    if (!this.chess) return;
    const turnColor = this.chess.turn() === 'w' ? 'white' : 'black';
    $('blind-turn').textContent = `${t(turnColor)} ${t('to_move_short')}`;
  },

  // Blindfold's own difficulty offset, chosen with the ⚙ on the start panel.
  targetRating() {
    return Math.max(600, Math.min(3000, this.elo + this.difficulty));
  },

  async nextPuzzle() {
    // Nothing starts behind the start panel: a late auto-next lands here.
    if (!$('blind-start').classList.contains('hidden')) return;
    if (this.current && !this.logged && this.failedThis) this.log(false);
    if (this.changeArmed) { this.showStart(); return; }
    this.cleanup();
    this.setDone(false);
    $('blind-share').classList.add('hidden');
    if (this.homework) {
      const hw = this.homework;
      const left = hw.list.filter(p => !hw.doneIds.includes(p.id));
      if (!left.length) { this.exitHomework(); return; }
      const at = this.current ? left.findIndex(p => p.id === this.current.id) : -1;
      this.loadPicked(left[(at + 1) % left.length]);
      return;
    }
    const target = this.targetRating();
    try { await ensureForRating(target); } catch { /* play what is already loaded */ }
    if (!PUZZLES.length) return;
    // Which puzzles qualify is a rule of its own: js/blind-pick.js.
    const themes = this.themeFilter === 'random' ? null : this.themeFilter;
    let pick = blindPick(PUZZLES, target, themes);
    if (themes && (pick.fallback || pick.list.length < BLIND_PICK_MIN)) {
      // A thin theme: bring in the rating files further out before settling.
      try { await ensureForRating(target, 3); } catch { /* play what is already loaded */ }
      pick = blindPick(PUZZLES, target, themes);
    }
    if (pick.fallback && !this.themeMissSaid) { this.themeMissSaid = true; toast(t('blind_theme_none')); }
    // Ones not solved here before come first; a solved one moves nothing (v262).
    const fresh = pick.list.filter(p => !this.solved[p.id]);
    const list = fresh.length ? fresh : pick.list;
    // v432: and from the puzzle queue, the oldest played last.
    const next = pickOldest(list);
    playedPuzzle(next.id);
    this.loadPicked(next);
  },

  // Puts one puzzle on the board for its memorising look (or its list).
  loadPicked(puzzle) {
    this.current = puzzle;
    this.offBook = null;
    this.wasSolved = !!this.solved[this.current.id];
    this.chess = new Chess(this.current.fen);
    this.moveIdx = 0;
    this.peeksUsed = 0;
    this.peekedThis = false;
    this.failedThis = false;
    this.eloRecorded = false;
    this.lastDelta = null;
    this.logged = false;
    this.secondsThis = this.seconds;
    this.timeLocked = true;
    this.updateTimeControl();
    this.updateBonus();
    // A teacher's own problem (v273) has no opening move: the student moves first.
    const custom = isCustom(this.current);
    const playerColor = custom ? this.chess.turn() : this.chess.turn() === 'w' ? 'b' : 'w';
    this.board.setOrientation(playerColor);
    const listMode = this.mode === 'list';
    // List mode: the pieces are hidden before the position is set, so it is
    // never on the board, and the opponent's first move is played unseen —
    // the list is of the position the player has to solve.
    this.board.setPiecesHidden(listMode);
    let first = null;
    if (listMode && !custom) { first = this.applyUci(this.current.moves[0]); this.moveIdx = 1; }
    this.board.setPosition(this.chess.fen(), first ? { from: first.from, to: first.to } : null);
    this.board.interactive = false;
    this.memorising = true;
    this.setStatus(t(listMode ? 'blind_list_read_now' : 'blind_watch_now'));
    this.updatePeekBtn();
    this.updateTurnIndicator();
    if (!this.greetedThisOpen) {
      this.greetedThisOpen = true;
      setTimeout(() => KaelQuotes.chatter(pickKael(KAEL_BLINDFOLD), 5000), 900);
    }
    if (listMode) {
      clearTimeout(this.startTimer);
      this.showList(BLIND_LIST_READ_SECONDS, () => this.hidePieces());
      return;
    }
    // Two quick taps on Next used to leave two of these pending, and so two
    // countdowns — one of which then hid the pieces every second, for good.
    clearTimeout(this.startTimer);
    if (custom) {
      this.startCountdown(this.secondsThis, () => this.hidePieces());
      return;
    }
    this.startTimer = setTimeout(() => {
      const m = this.applyUci(this.current.moves[0]);
      this.moveIdx = 1;
      this.board.setPosition(this.chess.fen(), m ? { from: m.from, to: m.to } : null);
      this.updateTurnIndicator();
      this.startCountdown(this.secondsThis, () => this.hidePieces());
    }, REPLY_MS.blindOpening);
  },

  startCountdown(seconds, onDone) {
    let n = seconds;
    const el = $('blind-countdown');
    el.classList.remove('hidden');
    el.textContent = n;
    this.countdownTimer = setInterval(() => {
      n--;
      if (n <= 0) {
        clearInterval(this.countdownTimer);
        el.classList.add('hidden');
        onDone();
      } else {
        el.textContent = n;
      }
    }, 1000);
  },

  // List mode: the written position stands where the board is, with a
  // countdown. It closes at 0 or on "I'm ready", then runs `onDone`.
  showList(seconds, onDone) {
    this.listOnDone = onDone;
    this.fillList();
    $('blind-board').classList.add('hidden');
    $('blind-list').classList.remove('hidden');
    clearInterval(this.countdownTimer);
    this.startCountdown(seconds, () => this.closeList());
  },

  // The position as it stands now, and the last move played to reach it.
  fillList() {
    const lang = getLang();
    const pieces = blindPieceList(this.chess.fen(), lang);
    // Not .at(-1): Chrome before 92 lacks it, and installed copies run old ones
    // (Chrome 90 seen in Sentry, 2026-10-16).
    const hist = this.chess.history({ verbose: true });
    const last = hist[hist.length - 1];
    $('blind-list-last').textContent = last
      ? t(last.color === 'w' ? 'blind_list_last_w' : 'blind_list_last_b').replace('{m}', blindSanLocal(last.san, lang)) : '';
    $('blind-list-w-label').textContent = `${t('white')}:`;
    $('blind-list-b-label').textContent = `${t('black')}:`;
    $('blind-list-w').textContent = pieces.w.join(', ');
    $('blind-list-b').textContent = pieces.b.join(', ');
  },

  closeList() {
    const done = this.listOnDone;
    if (!done) return;
    this.listOnDone = null;
    clearInterval(this.countdownTimer);
    $('blind-countdown').classList.add('hidden');
    $('blind-list').classList.add('hidden');
    $('blind-board').classList.remove('hidden');
    done();
  },

  hidePieces() {
    this.board.setPiecesHidden(true);
    this.board.interactive = true;
    this.memorising = false;
    this.updatePeekBtn();
    this.setStatus(t('blind_solve_now'));
  },

  // Solved, or Show solution pressed: both write the log line, and only
  // nextPuzzle clears it. The pieces are on show for good from then on.
  isOver() { return this.logged; },

  async updatePeekBtn() {
    const btn = $('blind-peek');
    const left = Math.max(0, 2 - this.peeksUsed);
    btn.textContent = `👁 ${t('blind_peek_btn')} (${left})`;
    btn.disabled = left === 0 || this.isOver() || this.memorising;
  },

  setStatus(msg) { $('blind-status-text').textContent = msg; },
  // The puzzle is over: the whole bar is gold and is the Next button.
  setDone(on) { $('blind-status').classList.toggle('done', on); },

  async peek() {
    if (!this.current) return;
    // Nothing left to peek at — and its timer would hide the pieces again and
    // hand back a board with no puzzle on it.
    if (this.isOver()) return;
    // The pieces are already on show. A peek here would be spent on nothing,
    // and its 5 s timer would hide them under a countdown still running.
    if (this.memorising) return;
    // List mode: the list of an earlier peek is still up.
    if (this.listOnDone) return;
    if (this.peeksUsed >= 2) {
      toast(t('blind_no_peeks_toast'));
      return;
    }
    // v360: asked on every peek while the puzzle is still rated (it was once
    // ever), so a stray tap never costs the bonus.
    if (!this.eloRecorded) {
      const proceed = await modal((box, close) => {
        const msg = KAEL_HINT_WARNING[getLang()];
        box.innerHTML = `<h3 class="kael-mini-head"><img src="icons/kael/kael-thinking.png" alt="" width="36" height="36"> Kael</h3><p>${esc(msg.text)}</p>`;
        const row = document.createElement('div'); row.className = 'row';
        const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = msg.okBtn;
        const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = msg.dismissBtn;
        ok.onclick = () => close(true);
        ca.onclick = () => close(false);
        row.append(ok, ca);
        box.append(row);
      });
      if (!proceed) return;
    }
    this.peeksUsed++;
    this.peekedThis = true;
    this.updatePeekBtn();
    this.updateBonus();
    this.board.clearPremove();
    // List mode: a peek is the LIST again, never the pieces.
    if (this.mode === 'list') {
      this.board.interactive = false;
      this.showList(BLIND_LIST_PEEK_SECONDS, () => { this.board.interactive = !this.isOver(); });
      return;
    }
    this.board.setPiecesHidden(false);
    this.board.interactive = false;
    clearTimeout(this.peekTimer);
    this.peekTimer = setTimeout(() => {
      this.board.setPiecesHidden(true);
      this.board.interactive = true;
    }, 5000);
  },

  applyUci(u) {
    try { return this.chess.move(uciToMove(u)); } catch { return null; }
  },

  async userMove(mv) {
    if (this.offBook) return this.offBookMove(mv);
    if (!this.current || this.moveIdx >= this.current.moves.length) return;
    const expected = this.current.moves[this.moveIdx];
    const tryUci = mv.from + mv.to + (mv.promotion ?? '');
    let m;
    try { m = this.chess.move(mv); } catch { return; }
    const isMate = this.chess.isCheckmate();
    if (tryUci === expected || (isMate && (this.moveIdx === this.current.moves.length - 1 || isCustom(this.current)))) {
      this.moveIdx++;
      this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      if (this.moveIdx >= this.current.moves.length || isMate) {
        this.solvedNow();
        return;
      }
      this.setStatus(t('correct'));
      this.board.interactive = false;
      this.board.armPremove();
      const token = this.token;
      await sleep(REPLY_MS.blindReply);
      if (token !== this.token) return;   // Next or Show solution got in first
      this.playReply(this.current.moves[this.moveIdx]);
      this.moveIdx++;
      // Back through userMove, so a wrong pre-move is charged like a hand move.
      this.board.firePremove();
    } else {
      if (this.engineMoves() && await this.engineAccepts(m)) return;
      this.wrongMove();
    }
  },

  // An answer on the board, the way the opponent's moves always land: a peek
  // started inside the wait has the pieces on show and its own timer hides
  // them; a list on screen is brought up to date.
  playReply(uci) {
    const r = this.applyUci(uci);
    this.board.setPosition(this.chess.fen(), r ? { from: r.from, to: r.to } : null);
    this.board.interactive = this.board.piecesHidden && !this.listOnDone;
    if (this.listOnDone) this.fillList();
    this.updateTurnIndicator();
  },

  // v273, as in Puzzles: a teacher's own problem whose homework allows it.
  engineMoves() {
    return isCustom(this.current) && this.homework && this.homework.engine > 0 ? this.homework.engine : 0;
  },
  async engineAccepts(m) {
    const token = this.token;
    const fenAfter = this.chess.fen();
    this.chess.undo();
    const fenBefore = this.chess.fen();
    this.chess.move(m.san);
    this.board.setPosition(fenAfter, { from: m.from, to: m.to });
    const was = this.board.interactive;
    this.board.interactive = false;
    this.setStatus(t('custom_engine_checking'));
    let v = null;
    try { v = await judgeMove(engine, fenBefore, fenAfter); } catch { v = null; }
    if (token !== this.token) return true;
    this.board.interactive = was;
    if (!v || !v.ok) return false;
    this.offBook ||= { left: this.engineMoves() };
    if (this.offBook.left <= 0 || !v.reply) { this.solvedNow(); return true; }
    this.setStatus(t('correct'));
    this.board.interactive = false;
    await sleep(REPLY_MS.blindReply);
    if (token !== this.token) return true;
    this.offBook.left--;
    this.playReply(v.reply);
    this.setStatus(t('custom_engine_your_move'));
    return true;
  },
  async offBookMove(mv) {
    let m;
    try { m = this.chess.move(mv); } catch { return; }
    if (this.chess.isCheckmate()) { this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to }); this.solvedNow(); return; }
    if (await this.engineAccepts(m)) return;
    this.wrongMove();
  },

  wrongMove() {
    const firstMistake = !this.failedThis;
    this.markFailed();
    this.chess.undo();
    this.board.setPosition(this.chess.fen());
    Sound.play('puzzle-wrong');
    if (firstMistake) KaelQuotes.chatter(pickKael(KAEL_MISTAKE));
    this.setStatus(t('wrong_try'));
    $('blind-board').classList.add('shake');
    setTimeout(() => $('blind-board').classList.remove('shake'), 500);
  },

  solvedNow() {
    this.offBook = null;
    clearTimeout(this.peekTimer);
    this.board.clearPremove();
    this.board.setPiecesHidden(false);
    Sound.play('puzzle-correct');
    KaelQuotes.chatter(pickKael(KAEL_PRAISE));
    this.setStatus(t('solved'));
    this.recordResult(true);
    this.log(!this.failedThis);
    this.setDone(true);
    this.updatePeekBtn();
    $('blind-share').classList.remove('hidden');
    Streak.recordActivity();
    WeekPlan.note('blind');
    if (this.autoNext) {
      const solvedPuzzle = this.current;
      setTimeout(() => {
        if (activeScreen === 'blind' && this.current === solvedPuzzle) this.nextPuzzle();
      }, 1400);   // a beat longer than Puzzles: the pieces reappear first
    }
  },

  // Same rule as the Puzzles tab: a wrong move is charged when it happens, not
  // when the puzzle ends, so moving on cannot dodge it.
  markFailed() {
    if (this.failedThis) return;
    this.failedThis = true;
    this.recordResult(false);
  },

  log(solved) {
    if (this.logged || !this.current) return;
    this.logged = true;
    // A homework's problem: the teacher sees the attempt, and a first-try
    // solve counts (Students.hwSolved keeps the list's doneIds).
    const hw = this.homework;
    if (hw && hw.list.some(p => p.id === this.current.id) && !hw.doneIds.includes(this.current.id)) {
      Students.hwResult(this.current, solved);
      if (solved) {
        Students.hwSolved(this.current.id);
        if (!hw.doneIds.includes(this.current.id)) hw.doneIds.push(this.current.id);
        hw.done = Math.min(hw.count, hw.done + 1);
        this.paintHomework();
      }
    }
    PuzzleLog.add('blind', this.current, solved, this.lastDelta,
      this.mode === 'list' ? { icon: '📋', text: t('blind_log_list') } : null);
  },

  async showSolution() {
    if (!this.current) return;
    if (!this.failedThis && !this.eloRecorded && !isCustom(this.current)) {
      const p = this.current;
      if (!await confirmCost('solution') || p !== this.current) return;
    }
    // Stops the memorising countdown and a peek as well — either would hide
    // the pieces again in the middle of the solution.
    this.cleanup();
    // Off the answer on the engine's line (v273): shown from the start.
    if (this.offBook) { this.offBook = null; this.chess = new Chess(this.current.fen); this.moveIdx = 0; }
    const token = this.token;
    this.markFailed();
    this.log(false);
    this.setDone(true);
    this.updatePeekBtn();
    this.board.setPiecesHidden(false);
    this.board.interactive = false;
    while (this.moveIdx < this.current.moves.length) {
      const m = this.applyUci(this.current.moves[this.moveIdx]);
      this.moveIdx++;
      this.board.setPosition(this.chess.fen(), m ? { from: m.from, to: m.to } : null);
      await sleep(700);
      if (token !== this.token) return;
    }
    this.setStatus(t('solved'));
  },

  // ── v273: a homework of the teacher's own problems, played blindfold ──
  async startHomework(hw) {
    this.homework = hw;
    this.current = null;
    await this.open();
    this.paintHomework();
  },
  exitHomework() {
    if (!this.homework) return;
    if (this.current && !this.logged && this.failedThis) this.log(false);
    const finished = this.homework.done >= this.homework.count;
    this.homework = null;
    Students.hwStop();
    this.paintHomework();
    if (finished) toast(t('hw_all_done'));
    this.showStart();
  },
  paintHomework() { paintHwBar('blind-hw', this.homework); },

  share() {
    if (!this.current) return;
    shareStatCard({
      emoji: '🙈',
      title: t('card_blind_title'),
      subtitle: `${this.current.rating}`,
    }, 'puzzle-ciego.png');
  },
};
