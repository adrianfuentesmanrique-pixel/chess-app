// Openings: the opening library, practising a line against the book, the explorer and its variations.
// Moved verbatim out of js/app.js (2026-12-08 split). Imports from
// js/app.js (cycle): used inside functions only.
import { Badges } from './badges.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { Engine, LEVELS, uciToMove } from './engine.js';
import { GUARD_LINES, playMove, usesGuardAllGame } from './play-book.js';
import { Play } from './play.js';
import { REPLY_MS } from './move-feel.js';
import { START_FEN, parsePgn } from './tree.js';
import { Sound } from './sound.js';
import { WeekPlan } from './week-plan-ui.js';
import { classifyOpening } from './openings-eco.js';
import * as db from './db.js';
import { fenKey } from './explore-index.js';
import { getLang, t, tn } from './i18n.js';
import { logActivity } from './activity-log.js';
import { renderMoveList } from './movelist.js';
import { $, Analysis, DailyMissions, KaelQuotes, NOMINAL_PRACTICE_RATING, Puzzles, askConfirm, buildLevelSeg, debounce, engine, esc, gameRowHtml, modal, normalizeSearch, noteStreakMove, openingFlavorMsg, recordEloHistory, segInit, segValue, sheet, sleep, toast, treeFromHistory } from './app.js';

// ═════════════════════ OPENING TRAINER ═════════════════════
export const Trainer = {
  board: null,
  chess: null,
  playerColor: 'w',
  level: 2,
  book: null,        // Map fenKey -> {san: count}
  bookKey: null,     // what `book` was built from: "baseId|gameId" (gameId empty = whole base)
  oneGame: false,    // "practice one game only" toggle
  game: null,        // summary of the chosen game while oneGame is on
  restored: false,   // the remembered base/toggle/game is read back once per launch
  host: null,        // a study game from the Library: { back(), changed() }; null for My databases
  previewSeq: 0,
  inBook: true,
  over: false,
  thinking: false,
  posHistory: [],      // [{fen, lastMove, inBook}] snapshots for the nav buttons
  viewIdx: -1,
  liveInteractive: false,
  announcedOpening: null,

  init() {
    buildLevelSeg($('trainer-level'));
    segInit($('trainer-color'));
    segInit($('trainer-level'));
    this.board = new Board($('trainer-board'), { onMove: mv => this.userMove(mv), onSound: type => Sound.play(type), premove: true });
    $('trainer-base').addEventListener('change', () => this.baseChanged());
    $('trainer-one').addEventListener('change', () => this.toggleOneGame());
    $('trainer-game-pick').onclick = () => this.pickGame();
    $('trainer-start').onclick = () => this.start();
    // Leaving mid-game must drop a queued pre-move, or it outlives the game:
    // the abandoned computerMove() still runs its finally, and a guess that
    // happens to be legal in the NEXT game plays itself as its first move.
    // Play.back does the same.
    $('trainer-back').onclick = () => this.leave();
    $('trainer-analyze').onclick = () => this.toAnalysis();
    $('trainer-first').onclick = () => this.gotoHistory(0);
    $('trainer-prev').onclick = () => this.gotoHistory(this.viewIdx - 1);
    $('trainer-next').onclick = () => this.gotoHistory(this.viewIdx + 1);
    $('trainer-last').onclick = () => this.gotoHistory(this.posHistory.length - 1);
    $('trainer-hint').onclick = () => this.hint();
    $('trainer-resign').onclick = async () => {
      if (this.over) return;
      if (await askConfirm(t('resign') + '?')) this.finishMsg(t('you_resigned'), 'loss');
    };
  },

  // Renders a move and records it in the browsable history, same pattern
  // as the Puzzles nav — lets the player look back through the game
  // (including past a point where they left book, or into any variation
  // the engine free-plays) without that browsing ever being mistaken for
  // an undo.
  place(fen, lastMove, inBook, color) {
    this.board.setPosition(fen, lastMove, color);
    this.posHistory.push({ fen, lastMove, inBook });
    this.viewIdx = this.posHistory.length - 1;
    this.updateBadgeForView();
    this.updateNavButtons();
    this.applyInteractive();
    this.host?.changed();
  },

  // The game's back button. A game from My databases returns to the setup form;
  // a study game from the Library returns to wherever its host says.
  leave() {
    engine.stop();
    this.closeGuard();
    this.board.clearPremove();
    $('trainer-game').classList.add('hidden');
    $('trainer-setup').classList.remove('hidden');
    const host = this.host;
    this.host = null;
    if (host) host.back();
    else $('trainer-views').classList.remove('hidden');
  },

  updateNavButtons() {
    const atStart = this.viewIdx <= 0;
    const atEnd = this.viewIdx >= this.posHistory.length - 1;
    $('trainer-first').disabled = atStart;
    $('trainer-prev').disabled = atStart;
    $('trainer-next').disabled = atEnd;
    $('trainer-last').disabled = atEnd;
  },

  atLive() { return this.viewIdx === this.posHistory.length - 1; },

  // Whose move it is in the position on screen, which is not necessarily the
  // live one once the player has stepped back through the game.
  viewTurn() {
    const snap = this.posHistory[this.viewIdx];
    return snap ? snap.fen.split(' ')[1] : null;
  },

  // The board is playable at the live position (the normal case) and also at
  // any earlier position where it is the player's move — playing there starts
  // a variation, see rewindTo. It stays locked while the computer thinks.
  applyInteractive() {
    const live = this.atLive();
    const mine = this.viewTurn() === this.playerColor;
    this.board.interactive = mine && !(live && this.over) && (live ? this.liveInteractive : !this.thinking);
  },

  gotoHistory(idx) {
    if (!this.posHistory.length) return;
    idx = Math.max(0, Math.min(idx, this.posHistory.length - 1));
    this.viewIdx = idx;
    const snap = this.posHistory[idx];
    this.board.clearPremove();
    this.board.setPosition(snap.fen, snap.lastMove);
    this.applyInteractive();
    this.updateBadgeForView();
    this.updateNavButtons();
  },

  // Drops everything played after position `idx` so a different move can be
  // tried from there. The game object is rebuilt by replaying the moves that
  // led to that position, which keeps the notation, the opening classifier and
  // the book lookups all working off a real move history rather than a bare
  // FEN. The book is consulted again from the new position on the computer's
  // next turn, so the selected database keeps driving the game.
  rewindTo(idx) {
    const hist = this.chess.history();
    const c = new Chess();
    for (let i = 0; i < idx; i++) {
      try { c.move(hist[i]); } catch { break; }
    }
    this.chess = c;
    this.posHistory = this.posHistory.slice(0, idx + 1);
    this.viewIdx = idx;
    this.over = false;
    this.inBook = this.posHistory[idx].inBook;
    this.announcedOpening = null;
    this.renderMoves();
    this.updateNavButtons();
  },

  updateBadgeForView() {
    const snap = this.posHistory[this.viewIdx];
    if (snap) this.updateBadge(snap.inBook);
  },

  // Works at whatever position is on screen, so the player can ask what the
  // book plays before deciding to branch off there.
  hint() {
    if (this.thinking) return;
    if (this.atLive() && this.over) return;
    if (this.viewTurn() !== this.playerColor) return;
    const fen = this.posHistory[this.viewIdx].fen;
    const key = fenKey(fen);
    const entry = this.book?.get(key);
    if (!entry) { toast(t('no_book_hint')); return; }
    const moves = Object.entries(entry);
    const bestSan = moves.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    const c = new Chess(fen);
    let mv;
    try { mv = c.move(bestSan); } catch { mv = null; }
    if (!mv) return;
    const sq = this.board.squares[mv.from];
    if (sq) { sq.classList.add('hintsq'); setTimeout(() => sq.classList.remove('hintsq'), 1500); }
    const comment = this.bookComments?.get(key + '|' + bestSan);
    toast(comment || t('no_book_comment'));
  },

  async refreshBases() {
    const bases = (await db.listBases()).filter(b => b.count > 0);
    const sel = $('trainer-base');
    // The last base / toggle / game, remembered on this device only
    // ('trainerPick' is not a synced key — game ids mean nothing elsewhere).
    const saved = this.restored ? null : await db.kvGet('trainerPick', null);
    this.restored = true;
    const prev = saved ? String(saved.baseId) : sel.value;
    sel.innerHTML = '';
    if (!bases.length) {
      const o = document.createElement('option');
      o.textContent = t('no_book_bases'); o.value = '';
      sel.appendChild(o);
      $('trainer-book-info').textContent = '';
      this.game = null;
      this.renderPick();
      return;
    }
    for (const b of bases) {
      const o = document.createElement('option');
      o.value = b.id; o.textContent = `${b.name} (${b.count} ${tn('games', b.count)})`;
      o.dataset.count = b.count;
      sel.appendChild(o);
    }
    if (prev && [...sel.options].some(o => o.value === prev)) sel.value = prev;
    if (saved && sel.value === String(saved.baseId)) {
      this.oneGame = !!saved.oneGame;
      if (saved.gameId) this.game = { id: saved.gameId };
    }
    await this.syncGame({ fallBack: true });
    this.renderPick();
    this.previewBook();
  },

  // Makes `game` agree with the selected base. The chosen game may have been
  // deleted, or its base removed, since it was picked — then it is dropped. A
  // base holding a single game needs no picking at all.
  async syncGame({ fallBack = false } = {}) {
    const sel = $('trainer-base');
    const baseId = +sel.value;
    if (this.game) {
      const g = await db.getGame(this.game.id);
      this.game = g && g.baseId === baseId ? db.gameSummary(g) : null;
      // Coming back to a game that no longer exists: return to the whole base
      // rather than quietly practising some other game in its place.
      if (!this.game && fallBack) { this.oneGame = false; this.savePick(); }
    }
    if (this.oneGame && !this.game && sel.selectedOptions[0]?.dataset.count === '1') {
      this.game = (await db.listGameSummaries(baseId))[0] ?? null;
    }
  },

  renderPick() {
    const hasBase = !!+$('trainer-base').value;
    const cb = $('trainer-one');
    // No base, nothing to toggle: the whole line goes, as the empty count did.
    $('trainer-one-row').classList.toggle('hidden', !hasBase);
    cb.disabled = !hasBase;
    cb.checked = hasBase && this.oneGame;
    const btn = $('trainer-game-pick');
    btn.classList.toggle('hidden', !cb.checked);
    btn.classList.toggle('empty', !this.game);
    btn.innerHTML = this.game ? gameRowHtml(this.game) : esc(t('trainer_pick_game'));
  },

  savePick() {
    db.kvSet('trainerPick', { baseId: +$('trainer-base').value, oneGame: this.oneGame, gameId: this.game?.id ?? null });
  },

  // A game belongs to one base, so a new base always starts with none chosen.
  async baseChanged() {
    this.game = null;
    await this.syncGame();
    this.renderPick();
    this.savePick();
    this.previewBook();
  },

  async toggleOneGame() {
    this.oneGame = $('trainer-one').checked;
    await this.syncGame();
    this.renderPick();
    this.savePick();
    this.previewBook();
    if (this.oneGame && !this.game) this.pickGame();
  },

  // The Bases tab's game list in a sheet: same rows, same paging, plus a search
  // box. Event and date are searched too — in a repertoire file they are often
  // the only thing that tells one chapter from the next.
  async pickGame() {
    const baseId = +$('trainer-base').value;
    if (!baseId) return;
    const games = (await db.listGameSummaries(baseId)).sort((a, b) => b.updatedAt - a.updatedAt);
    const picked = await modal((box, close) => {
      box.innerHTML = `<h3>${esc(t('trainer_pick_title'))}</h3>`;
      const search = document.createElement('input');
      search.type = 'text'; search.className = 'input'; search.placeholder = t('search');
      search.style.margin = '0';
      const list = document.createElement('div');
      list.className = 'list trainer-pick-list';
      const PAGE = 200;
      let shown = PAGE;
      const draw = () => {
        const q = normalizeSearch(search.value);
        const hits = games.filter(g =>
          !q || normalizeSearch([g.white, g.black, g.event, g.date].filter(Boolean).join(' ')).includes(q));
        list.innerHTML = '';
        if (!hits.length) {
          list.innerHTML = `<p class="hint">${esc(t('trainer_pick_none'))}</p>`;
          return;
        }
        const page = hits.slice(0, shown);
        for (const g of page) {
          const item = document.createElement('button');
          item.className = 'list-item' + (g.id === this.game?.id ? ' on' : '');
          item.innerHTML = gameRowHtml(g);
          item.onclick = () => close(g);
          list.appendChild(item);
        }
        if (hits.length > page.length) {
          const more = document.createElement('button');
          more.className = 'btn';
          more.style.cssText = 'margin-top:8px; width:100%';
          more.textContent = `${t('load_more')} (${t('games_shown')
            .replace('{n}', page.length).replace('{total}', hits.length)})`;
          more.onclick = () => { shown = page.length + PAGE; draw(); };
          list.appendChild(more);
        }
      };
      search.addEventListener('input', debounce(() => { shown = PAGE; draw(); }, 250));
      const cancel = document.createElement('button');
      cancel.className = 'btn'; cancel.textContent = t('cancel');
      cancel.style.width = '100%';
      cancel.onclick = () => close(null);
      box.append(search, list, cancel);
      draw();
    });
    // The base can have been switched while the sheet was open.
    if (!picked || +$('trainer-base').value !== picked.baseId) return;
    this.game = picked;
    this.renderPick();
    this.savePick();
    this.previewBook();
  },

  // gameId = build from that one game; null = the whole base (its first 500).
  // The cache key carries both, so going from the whole base to one game, or
  // from one game to another, can never hand back the previous book.
  // A whole base stops 40 half-moves deep — it is an openings book, and that
  // keeps a 500-game base small. One chosen game is walked to its last move;
  // its limit is only there so a damaged PGN can never run away.
  async buildBook(baseId, gameId = null) {
    const bookKey = `${baseId}|${gameId ?? ''}`;
    if (this.book && this.bookKey === bookKey) return this.book;
    const maxDepth = gameId ? 1000 : 40;
    const games = gameId
      ? [await db.getGame(gameId)].filter(g => g && g.baseId === baseId)
      : await db.listGames(baseId);
    const book = new Map();
    const bookComments = new Map();
    for (const g of games.slice(0, 500)) {
      let tree;
      try { tree = parsePgn(g.pgn); } catch { continue; }
      // walk ALL branches (variations are part of the study!)
      const walk = (node, depth) => {
        if (depth > maxDepth) return;
        for (const child of node.children) {
          const key = fenKey(node.fen);
          let entry = book.get(key);
          if (!entry) { entry = {}; book.set(key, entry); }
          entry[child.san] = (entry[child.san] ?? 0) + 1;
          if (child.comment) {
            const ck = key + '|' + child.san;
            if (!bookComments.has(ck)) bookComments.set(ck, child.comment);
          }
          walk(child, depth + 1);
        }
      };
      walk(tree.root, 0);
    }
    this.book = book;
    this.bookComments = bookComments;
    this.bookKey = bookKey;
    return book;
  },

  async previewBook() {
    const id = +$('trainer-base').value;
    if (!id) return;
    this.book = null;
    // Quick changes overlap; only the newest one may write the count.
    const seq = ++this.previewSeq;
    const info = $('trainer-book-info');
    if (this.oneGame && !this.game) { info.textContent = t('trainer_pick_first'); return; }
    const book = await this.buildBook(id, this.oneGame ? this.game.id : null);
    if (seq === this.previewSeq) info.textContent = `${book.size} ${t('book_moves')}`;
  },

  async start() {
    const id = +$('trainer-base').value;
    if (!id) { toast(t('no_book_bases')); return; }
    if (this.oneGame && !this.game) { toast(t('trainer_pick_first')); this.pickGame(); return; }
    await this.buildBook(id, this.oneGame ? this.game.id : null);
    this.begin({ color: segValue($('trainer-color')), level: +segValue($('trainer-level')) });
  },

  // A game, once its book is in place. My databases comes here from start().
  // The Library (js/opening-lib-ui.js) sets `book`, `bookComments` and `bookKey`
  // itself and enters here as `host`: { back(), changed() }, told when the
  // game's back button is pressed and after every move and at the game's end.
  // `played` ({ sans, inBook }) puts a game left half-way back on the board.
  begin({ color, level, host = null, played = null }) {
    this.host = null;   // told nothing while the board is being set up
    // v284: who hears how the book part went (the opening library's study
    // game sets it after begin); once per game.
    this.onBookResult = null;
    this.bookResultSent = false;
    this.playerColor = color;
    this.level = level;
    this.chess = new Chess();
    this.over = false;
    this.thinking = false;
    this.closeGuard();
    this.inBook = true;
    this.announcedOpening = null;
    this.streakMoves = 0;
    this.posHistory = [];
    this.viewIdx = -1;
    $('trainer-setup').classList.add('hidden');
    $('trainer-views').classList.add('hidden');   // the Library | My databases switch: not during a game
    $('trainer-game').classList.remove('hidden');
    this.board.setOrientation(this.playerColor);
    this.place(this.chess.fen(), null, true);
    for (let i = 0; played && i < played.sans.length; i++) {
      let m;
      try { m = this.chess.move(played.sans[i]); } catch { break; }
      this.inBook = played.inBook?.[i] !== false;
      this.place(this.chess.fen(), { from: m.from, to: m.to }, this.inBook);
    }
    this.host = host;
    this.renderMoves();
    this.setLiveInteractive(true);
    this.setStatus(t('your_turn'));
    if (this.chess.isGameOver()) { this.over = true; this.applyInteractive(); return; }
    if (this.chess.turn() !== this.playerColor) this.computerMove();
  },

  setStatus(msg) { $('trainer-status').textContent = msg; },

  // Sets whether the board should be interactive at the live (most recent)
  // position. Earlier positions have their own rule — see applyInteractive.
  setLiveInteractive(v) {
    this.liveInteractive = v;
    this.applyInteractive();
  },

  updateBadge(usedBook) {
    const el = $('trainer-book-status');
    el.textContent = usedBook ? t('in_book') : t('out_of_book');
    el.className = 'book-badge ' + (usedBook ? 'in' : 'out');
  },

  announceOpeningIfNew() {
    const name = classifyOpening(this.chess.history());
    if (!name || name === this.announcedOpening) return;
    this.announcedOpening = name;
    KaelQuotes.chatter({ text: openingFlavorMsg(name), author: null }, 5500);
  },

  async userMove(mv) {
    // Before a game is started `chess` is null, `over`/`thinking` are false and
    // viewIdx (-1) already equals posHistory.length - 1 (-1) — so every guard
    // below used to pass and the next line dereferenced null, throwing the user
    // into the full-screen crash overlay. Play.userMove was fixed for exactly
    // this; its twin here was missed.
    if (!this.chess || this.thinking) return;
    const live = this.atLive();
    if (live && this.over) return;
    if (this.viewTurn() !== this.playerColor) return;
    // Moving from an earlier position is not an undo — it branches the game
    // into a new variation and the trainer carries on from there.
    if (!live) { this.rewindTo(this.viewIdx); toast(t('variation_started')); }
    let m;
    // On a rejected move put the board back in step with the game state — it
    // has already drawn the attempted move optimistically.
    try { m = this.chess.move(mv); } catch { this.gotoHistory(this.viewIdx); return; }
    this.place(this.chess.fen(), { from: m.from, to: m.to }, this.inBook);
    this.renderMoves();
    this.announceOpeningIfNew();
    noteStreakMove(this);
    if (this.checkEnd()) return;
    this.computerMove();
  },

  pickBookMove() {
    const entry = this.book.get(fenKey(this.chess.fen()));
    if (!entry) return null;
    const moves = Object.entries(entry);
    if (!moves.length) return null;
    const total = moves.reduce((s, [, c]) => s + c, 0);
    let r = Math.random() * total;
    for (const [san, c] of moves) { r -= c; if (r <= 0) return san; }
    return moves[0][0];
  },

  async computerMove() {
    this.thinking = true;
    this.setLiveInteractive(false);
    this.board.armPremove();
    const bookSan = this.pickBookMove();
    try {
      if (bookSan) {
        await sleep(REPLY_MS.trainerBook);
        let m;
        try { m = this.chess.move(bookSan); } catch { m = null; }
        if (m) {
          this.inBook = true;
          this.place(this.chess.fen(), { from: m.from, to: m.to }, true, 'green');
          this.renderMoves();
          this.announceOpeningIfNew();
          if (this.checkEnd()) return;
          this.setStatus(t('your_turn'));
          return;
        }
      }
      // out of book → engine
      const justLeftBook = this.inBook;
      this.inBook = false;
      // v284, spaced review of opening lines: the moment the game leaves the
      // book says how the line went. The position before my move had book
      // moves and mine was not one of them: I forgot the line. My move was a
      // book move and the book simply ends here: I knew it all.
      if (justLeftBook && this.onBookResult && !this.bookResultSent) {
        const prev = this.posHistory[this.posHistory.length - 2];
        const entry = prev && this.book.get(fenKey(prev.fen));
        const mine = this.chess.history().at(-1);
        if (entry && Object.keys(entry).length) {
          this.bookResultSent = true;
          this.onBookResult(Object.prototype.hasOwnProperty.call(entry, mine));
        }
      }
      this.setStatus(t('thinking'));
      const lv = LEVELS[this.level];
      const chess = this.chess;
      const fen = chess.fen();
      const limited = () => engine.bestMove(fen, { movetime: lv.movetime, elo: lv.elo });
      // Not the limiter alone: it gave pieces away at every level but the top
      // one. The same second look as in Play (js/play-book.js, `playMove`).
      let uci = null;
      if (usesGuardAllGame(this.level)) {
        uci = await playMove({
          level: this.level, limited,
          topMoves: count => this.guardSearch(fen, lv.movetime, count),
          scoreAfter: move => this.scoreAfter(fen, move, lv.movetime),
        }).catch(() => null);
      } else this.closeGuard();
      if (this.over || this.chess !== chess) return;
      if (!uci) uci = await limited();
      if (!uci || this.over || this.chess !== chess) return;
      const m = this.chess.move(uciToMove(uci));
      this.place(this.chess.fen(), { from: m.from, to: m.to }, false, justLeftBook ? 'yellow' : 'green');
      this.renderMoves();
      if (this.checkEnd()) return;
      this.setStatus(t('your_turn'));
    } catch (e) {
      this.setStatus('⚠️ ' + (e.message || e));
    } finally {
      this.thinking = false;
      this.setLiveInteractive(true);
      if (!this.over) this.board.firePremove();
    }
  },

  checkEnd() {
    if (this.chess.isCheckmate()) {
      const winner = this.chess.turn() === 'w' ? 'b' : 'w';
      const won = winner === this.playerColor;
      Sound.play(won ? 'game-win' : 'game-lose');
      this.finishMsg(won ? t('checkmate_win') : t('checkmate_loss'), won ? 'win' : 'loss');
      return true;
    }
    if (this.chess.isDraw() || this.chess.isStalemate()) { Sound.play('game-draw'); this.finishMsg(t('draw'), 'draw'); return true; }
    return false;
  },

  // The full-strength search behind `playMove`, on an engine of its own (as
  // Play.openingSearch). It exists only once a game has left its book.
  async guardSearch(fen, movetime, count) {
    this.guardEngine ||= new Engine();
    return (await this.guardEngine.topMoves(fen, { movetime, count })).lines;
  },

  async scoreAfter(fen, uci, movetime) {
    const c = new Chess(fen);
    c.move(uciToMove(uci));
    if (c.isCheckmate()) return 10000;
    if (c.isGameOver()) return 0;
    const lines = await this.guardSearch(c.fen(), movetime, GUARD_LINES);
    return lines.length ? -Math.max(...lines.map(l => l.score)) : null;
  },

  // Stopped first, so a search still running hands its answer back instead of
  // leaving computerMove() waiting for ever; then let go.
  closeGuard() {
    const e = this.guardEngine;
    if (!e) return;
    this.guardEngine = null;
    e.stop().catch(() => {}).then(() => e.terminate());
  },

  finishMsg(msg, result) {
    this.over = true;
    this.closeGuard();
    this.board.clearPremove();
    this.setStatus(msg);
    this.host?.changed();
    if (result) this.recordOpeningResult(result);
  },

  async recordOpeningResult(result) {
    // Track the radar by the opening actually reached on the board, not
    // by however the study base happens to be named — a base can mix
    // openings or be mislabeled, which would otherwise silently corrupt
    // the tracking.
    logActivity('opening', result === 'win' ? { ok: true } : result === 'draw' ? { draw: true } : { miss: true });
    const openingName = classifyOpening(this.chess.history());
    if (!openingName) {
      KaelQuotes.show({ text: t('not_an_opening_msg'), author: null, mood: 'thinking' }, 5500);
      DailyMissions.complete('opening');
      WeekPlan.note('opening');
      return;
    }
    const elo = await db.kvGet('openingElo', {});
    const cur = elo[openingName] ?? 1200;
    const expected = 1 / (1 + Math.pow(10, (NOMINAL_PRACTICE_RATING - cur) / 400));
    const score = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
    elo[openingName] = Math.max(600, cur + 20 * (score - expected));
    await db.kvSet('openingElo', elo);
    const names = Object.keys(elo);
    const avg = names.reduce((s, k) => s + elo[k], 0) / names.length;
    await recordEloHistory('openingEloHistory', avg);
    DailyMissions.complete('opening');
    WeekPlan.note('opening');
    Badges.checkNew();
  },

  renderMoves() {
    renderMoveList($('trainer-moves'), treeFromHistory(START_FEN, this.chess.history()));
    $('trainer-moves').scrollTop = $('trainer-moves').scrollHeight;
  },

  toAnalysis() {
    const tree = treeFromHistory(START_FEN, this.chess.history());
    tree.setHeader('Event', getLang() === 'es' ? 'Entrenamiento de apertura' : 'Opening training');
    engine.stop();
    this.closeGuard();
    Analysis.loadTree(tree, { baseId: null, gameId: null, fromGameReview: true });
  },
};
