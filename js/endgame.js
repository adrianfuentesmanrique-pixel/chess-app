// Learn: the Learn page, the endgame studies (study, walk through, practise against the engine) and their per-category rating.
// Moved verbatim out of js/app.js (2026-12-08 split). Imports from
// js/app.js (cycle): used inside functions only.
import { Badges } from './badges.js';
import { Board } from './board.js';
import { Chess } from '../vendor/chess.js';
import { CoordUI } from './coord-ui.js';
import { ENDGAMES, ENDGAME_CATEGORIES } from './endgames-data.js';
import { NOTES } from './endgame-notes.js';
import { ENDGAME_GROUPS, orderedIds } from './endgame-groups.js';
import { LEARNING_CATEGORIES } from './learning-data.js';
import { REPLY_MS, THINK_MS } from './move-feel.js';
import * as Read from './read.js';
import { Sound } from './sound.js';
import { StagesUI } from './stages-ui.js';
import { Students } from './students.js';
import { WeekPlan } from './week-plan-ui.js';
import * as db from './db.js';
import { freshState } from './endgame-fresh.js';
import { Fav, starHtml, onStarClick } from './favorites.js';
import { getLang, t, tn } from './i18n.js';
import { logActivity } from './activity-log.js';
import { Challenges } from './challenges.js';
import { numbered } from './opening-lib.js';
import { pvWithNumbers, uciToMove } from './engine.js';
import { EgHistory, recordEndgames } from './eg-history-ui.js';
import { $, confirmCost, Analysis, Rush, NOMINAL_PRACTICE_RATING, StagesL, Streak, VIEWS, askConfirm, createWalker, engine, esc, modal, popMenu, practiceColor, recordEloHistory, shareStatCard, sleep, todayStr } from './app.js';

// v345 (Adrian, 2026-12-10): practice never leaves the player unguided, and it
// ends where the win is plain to see. See HANDOVER "Endgames rework".
const HOLD_MOVES = 10;        // a draw study is held after this many moves past the book
const WIN_KEEP = 250;         // the player's score (cp) that counts as "still winning"…
const WIN_LOST = 120;         // …and the score under which a win has slipped to a draw
const LOSS_AT = -250;         // in a draw study, a score this bad means the move loses
const FINISH_SURE = 400;      // a finish line counts once the engine agrees it is decisive
const QR_STUDY = 'q16';       // "A Solitary Rook": how to win queen against a lone rook
const KAEL = f => `icons/kael/kael-${f}.png`;
const fenKey = fen => fen.split(' ').slice(0, 4).join(' ');
// A move in the reader's letters: Spanish names the pieces R D T A C.
const M = san => (getLang() === 'es' ? san.replace(/[KQRBN]/g, c => ({ K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' })[c]) : san);
const L = o => (!o ? '' : Array.isArray(o) ? (getLang() === 'es' ? o[0] : o[1]) : o[getLang()] ?? o.en);
const plural = (key, n) => t(key + (n === 1 ? '_1' : '_n')).replace('{n}', n);

// Each side's pieces, kings left out.
function material(chess) {
  const m = { w: [], b: [] };
  chess.board().forEach((row, r) => row.forEach((p, f) => { if (p && p.type !== 'k') m[p.color].push({ ...p, sq: 'abcdefgh'[f] + (8 - r), shade: (r + f) % 2 }); }));
  return m;
}

// v376 (Adrian, p13 "A Passed Bishop's Pawn on the Same Wing"): a queen or a
// rook against pawns that are stuck — each blocked by one of our pawns, none
// able to move or take — is already won; the practice ended only once that
// pawn was gone. With a queen, pawns not yet past their fifth rank are just
// as harmless. The caller still asks the engine before believing it.
function pawnsHarmless(chess, pawns, side, queen) {
  const parts = chess.fen().split(' ');
  parts[1] = side; parts[3] = '-';
  const x = new Chess();
  try { x.load(parts.join(' '), { skipValidation: true }); } catch { return false; }
  const stuck = !x.moves({ verbose: true }).some(m => m.piece === 'p') && pawns.every(p => {
    const ahead = chess.get(p.sq[0] + (+p.sq[1] + (side === 'w' ? 1 : -1)));
    return ahead && ahead.type === 'p' && ahead.color !== side;
  });
  if (stuck) return true;
  return queen && pawns.every(p => (side === 'w' ? +p.sq[1] : 9 - +p.sq[1]) <= 5);
}

// Has the winning side reached a position where the rest is plain? Elementary
// mates (a lone king against K+Q, K+R, K+B+B or K+B+N), or queen against a lone
// rook, which has its own study (QR_STUDY). Material only; the caller asks the
// engine before believing it.
export function finishKind(chess, me) {
  const m = material(chess), mine = m[me], theirs = m[me === 'w' ? 'b' : 'w'];
  const has = ty => mine.some(p => p.type === ty);
  if (!theirs.length) {
    if (has('q') || has('r')) return 'basic';
    const bishops = mine.filter(p => p.type === 'b');
    if (has('n') && bishops.length) return 'basic';
    if (new Set(bishops.map(p => p.shade)).size === 2) return 'basic';
    return null;
  }
  if (theirs.length === 1 && theirs[0].type === 'r' && has('q')) return 'qr';
  if ((has('q') || has('r')) && theirs.every(p => p.type === 'p')
    && pawnsHarmless(chess, theirs, me === 'w' ? 'b' : 'w', has('q'))) return 'pawns';
  return null;
}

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
    this.board = new Board($('endgame-board'), { turnDot: true, onMove: mv => this.userMove(mv), onSound: type => Sound.play(type), premove: true });
    $('endgame-back-sections').onclick = () => this.showSections();
    $('eg-rush-entry').onclick = () => Rush.openIntro('endgames');   // v375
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
        $('endgame-prog').classList.remove('hidden');
      },
      onStep: idx => this.walkNote(idx),
      onFinish: () => {
        $('endgame-study-actions').classList.remove('hidden');
        $('endgame-status').classList.add('hidden');
        $('endgame-prog').querySelector('i').style.width = '100%';
        this.chips('study');
        this.say('ok', t('eg_walk_done_k'), t('eg_walk_done'), 'happy');
      },
    });
    $('endgame-walk-btn').onclick = () => this.walker.start();
    $('endgame-walk-back').onclick = () => this.walker.back();
    $('endgame-walk-show').onclick = () => this.walker.showMe();
    $('endgame-walk-restart').onclick = () => this.openPosition(this.current);
    $('endgame-undo').onclick = () => this.undo();
    $('endgame-hint').onclick = () => this.hint();
    $('endgame-to-walk').onclick = () => { this.openPosition(this.current); this.walker.start(); };
    $('endgame-restart').onclick = () => this.openPosition(this.current);
    $('endgame-resign').onclick = async () => {
      if (this.over) return;
      if (await askConfirm(t('resign') + '?')) this.finishPractice(false);
    };
    $('endgame-more').onclick = e => popMenu(e.currentTarget, [
      { label: '🔄 ' + t('flip_board'), action: () => this.board.flip() },
      { label: '🖥️ ' + t('eg_engine'), action: () => this.toggleEngine() },
      { label: '🏳️ ' + t('resign'), danger: true, action: () => $('endgame-resign').click() },
    ]);
    $('endgame-share').onclick = () => shareStatCard({
      emoji: '🏁',
      title: t('card_endgame_title'),
      subtitle: t('cat_' + this.current.category),
    }, 'final-convertido.png');
    this.Lessons.init();
    this.showSections();
  },

  // ── Kael's bubble and the chips above the board ──
  // kind '' | 'ok' | 'bad'; face is one of icons/kael/kael-*.png.
  say(kind, kicker, text, face = 'bust') {
    const bub = $('endgame-bub');
    bub.classList.remove('ok', 'bad');
    if (kind) bub.classList.add(kind);
    $('endgame-bub-k').textContent = kicker || '';
    $('endgame-comment').textContent = text || '';
    $('endgame-kael').src = KAEL(face);
  },
  chips(mode, extra = '') {
    const pos = this.current, me = practiceColor(pos), draw = pos.result === 'draw';
    const c = (txt, gold) => `<span class="eg-chip${gold ? ' g' : ''}">${esc(txt)}</span>`;
    let h;
    if (mode === 'walk') h = c(t('eg_walk_chip'), true) + c(extra);
    else if (mode === 'practice') h = c(t('eg_play_chip'), true) + c(`${plural('eg_err', this.mistakes)} · ${plural('eg_hint', this.hints)}`) + (extra ? c(extra) : '');
    else h = c(t(draw ? 'eg_goal_draw' : 'eg_goal_win'), true) + c(t(me === 'w' ? 'eg_side_w' : 'eg_side_b')) + c(t(draw ? 'eg_finish_draw' : 'eg_finish_win'));
    $('endgame-chips').innerHTML = h;
  },
  // The walkthrough's note for the move it is about to show: the study's own
  // per-move note when it has one (NOTES[id][ply] in endgame-notes.js), else the study's explanation, which stays up as the plan.
  walkNote(idx) {
    const pos = this.current, line = pos.moves, w = this.walker;
    const mine = line.map((_, i) => w.isMine(i));
    let p = idx; while (p < line.length && !mine[p]) p++;
    if (p >= line.length) return;
    const total = mine.filter(Boolean).length;
    const k = mine.slice(0, p).filter(Boolean).length + 1;
    const c = new Chess(pos.fen);
    for (let i = 0; i < p; i++) c.move(uciToMove(line[i]));
    const san = c.move(uciToMove(line[p]))?.san || '';
    this.chips('walk', t('eg_walk_n').replace('{i}', k).replace('{n}', total));
    this.say('', t('eg_walk_k').replace('{i}', k).replace('{m}', M(san)), L(NOTES[pos.id]?.[p]) || L(pos.comment), 'bust');
    $('endgame-prog').querySelector('i').style.width = `${Math.round(((k - 1) / total) * 100)}%`;
  },

  async ensureLoaded() {
    const e = await db.kvGet('endgameElo', {});
    this.elo = e && typeof e === 'object' && !Array.isArray(e) ? e : {};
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
    coord.innerHTML = `<span class="lp-ic lp-glyph" aria-hidden="true">🔠</span>`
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
    $('eg-history-entry').onclick = () => EgHistory.open();   // v390
    EgHistory.paintEntry();
    const el = $('endgame-cat-list');
    el.innerHTML = '';
    const today = todayStr();
    // v361: my starred endgames, from every category, first.
    const nFav = Fav.count('endgame');
    const fav = document.createElement('button');
    fav.className = 'list-item fav-cat';
    fav.dataset.cat = 'fav';
    fav.innerHTML = `<b><span class="fav-star on" aria-hidden="true">★</span> ${esc(t('fav_title'))}</b><span class="sub">${esc(nFav ? `${nFav} ${tn('games', nFav)}` : t('fav_none_eg'))}</span>`;
    fav.onclick = () => this.openCategory('fav');
    el.appendChild(fav);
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
    $('endgame-cat-title').textContent = cat === 'fav' ? '★ ' + t('fav_title') : t('cat_' + cat);
    const el = $('endgame-pos-list');
    el.innerHTML = '';
    // The line that explains the four colours, with the same dots as the rows.
    const legend = $('endgame-legend');
    const key = (state, words) => `<span class="eg-key eg-${state}"><span class="eg-mark" aria-hidden="true"></span>${esc(words)}</span>`;
    legend.innerHTML = `<span>${esc(t('eg_legend'))}</span>` + key('green', t('eg_k_green')) + key('orange', t('eg_k_orange'))
      + key('red', t('eg_k_red')) + key('never', t('eg_k_never'));
    const today = todayStr();
    const row = pos => {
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
        + `<span class="eg-age">${esc(age)}</span>` + starHtml('endgame', pos.id);
      item.onclick = e => {
        // Unstarred in the Favourites list: it leaves the list at once.
        if (onStarClick(e, on => { if (!on && cat === 'fav') item.remove(); })) return;
        this.openPosition(pos);
      };
      return item;
    };
    if (cat === 'fav') {
      const mine = ENDGAMES.filter(e => Fav.has('endgame', e.id));
      if (!mine.length) el.innerHTML = `<p class="hint">${esc(t('fav_none_eg_long'))}</p>`;
      for (const pos of mine) el.appendChild(row(pos));
      return;
    }
    const groups = ENDGAME_GROUPS[cat];
    if (!groups) {
      for (const pos of ENDGAMES.filter(e => e.category === cat)) el.appendChild(row(pos));
      return;
    }
    // v350: the long categories in named groups that open in place. The one
    // holding the endgame last opened starts open; the others show a summary.
    const byId = new Map(ENDGAMES.map(e => [e.id, e]));
    this.openGroups ??= {};
    if (!(cat in this.openGroups)) {
      const g = this.current && groups.find(x => x.ids.includes(this.current.id));
      this.openGroups[cat] = g ? g.id : null;
    }
    for (const g of groups) {
      const list = g.ids.map(id => byId.get(id));
      const green = list.filter(p => freshState(this.solvedAt[p.id], today).state === 'green').length;
      const box = document.createElement('section');
      box.className = 'eg-group';
      box.dataset.group = g.id;
      const open = this.openGroups[cat] === g.id;
      box.classList.toggle('open', open);
      const head = document.createElement('button');
      head.className = 'eg-group-head';
      head.setAttribute('aria-expanded', String(open));
      const pct = Math.round((green / list.length) * 100);
      head.innerHTML = `<span class="eg-group-t"><b>${esc(g.title[getLang()])}</b>`
        + `<span class="sub">${list.length} ${tn('games', list.length)} · <span class="eg-key eg-green"><span class="eg-mark" aria-hidden="true"></span>${green} ${t('eg_green_n')}</span></span>`
        + `<span class="eg-group-bar" aria-hidden="true"><i style="width:${pct}%"></i></span></span>`
        + `<span class="eg-group-chev" aria-hidden="true">›</span>`;
      const rows = document.createElement('div');
      rows.className = 'eg-group-rows';
      if (open) list.forEach(p => rows.appendChild(row(p)));
      head.onclick = () => {
        const now = !box.classList.contains('open');
        // One group open at a time, so the list never grows past a screen or two.
        el.querySelectorAll('.eg-group.open').forEach(b => {
          b.classList.remove('open');
          b.querySelector('.eg-group-head').setAttribute('aria-expanded', 'false');
          b.querySelector('.eg-group-rows').innerHTML = '';
        });
        this.openGroups[cat] = now ? g.id : null;
        if (!now) return;
        box.classList.add('open');
        head.setAttribute('aria-expanded', 'true');
        list.forEach(p => rows.appendChild(row(p)));
        box.scrollIntoView({ block: 'start', behavior: 'smooth' });
      };
      box.append(head, rows);
      el.appendChild(box);
    }
  },

  openPosition(pos) {
    // Back in the list, the group holding this endgame is the open one (v350).
    const grp = ENDGAME_GROUPS[pos.category]?.find(x => x.ids.includes(pos.id));
    if (grp) (this.openGroups ??= {})[pos.category] = grp.id;
    this.current = pos;
    this.mode = 'study';
    this.over = false;
    this.thinking = false;
    this.engineOn = false;
    engine.stop();
    this.walker.stop();
    this.showView('endgame-viewer-view');
    $('endgame-pos-title').innerHTML = `<span class="ttl">${esc(L(pos.name))}</span>`
      + (pos.subtitle ? `<span class="sub">${esc(L(pos.subtitle))}</span>` : '');
    // Only studies with a line to follow can be walked through. Every entry in
    // ENDGAMES has one today; the guard keeps a future one without a line from
    // offering a button that would do nothing.
    $('endgame-walk-btn').classList.toggle('hidden', !(pos.moves && pos.moves.length));
    $('endgame-study-actions').classList.remove('hidden');
    $('endgame-practice-actions').style.display = 'none';
    $('endgame-status').classList.add('hidden');
    $('endgame-prog').classList.add('hidden');
    $('endgame-engine').classList.add('hidden');
    $('endgame-engine-toggle').classList.remove('on');
    for (const id of ['endgame-flip', 'endgame-engine-toggle']) $(id).classList.remove('hidden');
    $('endgame-more').classList.add('hidden');
    this.chips('study');
    this.say('', t('eg_kael'), L(pos.comment), 'bust');
    this.board.interactive = false;
    this.board.clearPremove();
    this.board.setShapes({ squares: [], arrows: [] });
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
    this.hints = 0;
    this.freeMoves = 0;        // the player's moves since the book ended
    this.stall = 0; this.lastMate = null; this.nudgedAt = -1;
    this.seen = new Map([[fenKey(this.chess.fen()), 1]]);   // position → times reached
    Students.hwEndgameTry(this.current.id);   // an endgame homework counts its tries
    this.playerColor = practiceColor(this.current);
    $('endgame-study-actions').classList.add('hidden');
    $('endgame-prog').classList.add('hidden');
    $('endgame-status').classList.remove('hidden', 'good', 'bad');
    $('endgame-practice-actions').style.display = 'flex';
    for (const id of ['endgame-flip', 'endgame-engine-toggle']) $(id).classList.add('hidden');
    $('endgame-more').classList.remove('hidden');
    this.chips('practice');
    this.say('', t('eg_kael'), L(this.current.comment), 'bust');
    this.board.setShapes({ squares: [], arrows: [] });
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
    this.yourTurn();
  },

  yourTurn() { this.setStatus(`${t('practice_you_are')} ${t(this.playerColor === 'w' ? 'white' : 'black')}`); },
  sign() { return this.playerColor === 'w' ? 1 : -1; },
  isDrawStudy() { return this.current.result === 'draw'; },
  note(ply) { return L(NOTES[this.current.id]?.[ply]); },
  remember() { const k = fenKey(this.chess.fen()); this.seen.set(k, (this.seen.get(k) || 0) + 1); },
  holdLeft() { return t('eg_hold_left').replace('{n}', Math.max(0, HOLD_MOVES - this.freeMoves)); },
  practiceChips() { this.chips('practice', this.isDrawStudy() && !this.bookMode ? this.holdLeft() : ''); },

  // Plays the losing side's first move so the player starts from the position
  // where the winning procedure actually has to be found.
  playOpeningBookMove() {
    if (this.mode !== 'practice' || this.over) return;
    let mv = null;
    try { mv = this.chess.move(uciToMove(this.current.moves[0])); } catch { mv = null; }
    if (mv) {
      this.moveIdx = 1;
      this.remember();
      this.board.setPosition(this.chess.fen(), { from: mv.from, to: mv.to });
      this.refreshEngine();
    }
    this.board.interactive = true;
    this.yourTurn();
  },

  setStatus(msg) { const el = $('endgame-status'); el.classList.remove('good', 'bad'); el.textContent = msg; },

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
    this.board.setShapes({ squares: [], arrows: [] });

    if (!this.bookMode) { await this.gradeFree(preFen, m); return; }

    const bookUci = this.current.moves[this.moveIdx];
    if (tryUci === bookUci) {
      this.moveIdx++;
      this.remember();
      this.board.setPosition(afterFen, { from: m.from, to: m.to });
      this.refreshEngine();
      Sound.play('puzzle-correct');
      this.say('ok', t('eg_ok_exact').replace('{m}', M(m.san)), this.note(this.moveIdx - 1) || t(this.isDrawStudy() ? 'eg_ok_hold_t' : 'eg_ok_good_t'), 'happy');
      if (this.moveIdx >= this.current.moves.length) { this.afterBook(); return; }
      // v376: a line that goes on past the point where the win is plain
      // ends there (r60, r116, r121).
      if (!this.isDrawStudy() && finishKind(this.chess, this.playerColor)) {
        this.board.interactive = false;
        if (await this.reachedFinish()) return;
        if (this.over || this.mode !== 'practice') return;
      }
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
    if (this.over || this.mode !== 'practice') return;
    const cpLoss = Math.max(0, this.sign() * (evalBook - evalMine));
    if (cpLoss <= 50) {
      // Off the book now: from here every move is judged by the engine.
      this.bookMode = false;
      this.remember();
      this.freeMoves = 1;
      Sound.play('puzzle-correct');
      const draw = this.isDrawStudy();
      this.say('ok', t(draw ? 'eg_ok_hold' : 'eg_ok_also').replace('{m}', M(m.san)), t(draw ? 'eg_ok_hold_t' : 'eg_ok_also_t'), 'happy');
      await this.continueFree();
    } else {
      this.takeBack(this.isDrawStudy() ? 'loss' : 'win', m.san);
    }
  },

  // Take back the player's move that was just played, and say why.
  takeBack(why, san) {
    this.mistakes++;
    this.chess.undo();
    this.board.setPosition(this.chess.fen());
    Sound.play('puzzle-wrong');
    const K = { win: ['eg_bad_win', 'eg_bad_win_t'], loss: ['eg_bad_draw', 'eg_bad_draw_t'], rep: ['eg_bad_rep', 'eg_bad_rep_t'], drawn: ['eg_bad_drawn', 'eg_bad_drawn_t'] }[why];
    this.say('bad', t(K[0]).replace('{m}', M(san)), t(K[1]), 'thinking');
    this.practiceChips();
    this.yourTurn();
    $('endgame-board').classList.add('shake');
    setTimeout(() => $('endgame-board').classList.remove('shake'), 500);
    this.thinking = false;
    this.board.interactive = true;
    this.refreshEngine();
  },

  // A move past (or off) the book line: judged by the engine, never left alone.
  async gradeFree(preFen, m) {
    const afterFen = this.chess.fen(), draw = this.isDrawStudy(), key = fenKey(afterFen);
    const times = (this.seen.get(key) || 0) + 1;
    this.board.setPosition(afterFen, { from: m.from, to: m.to });
    if (this.chess.isCheckmate()) { this.remember(); this.finishPractice(true); return; }
    if (draw && this.chess.isDraw()) { this.remember(); this.finishPractice(true); return; }
    // In a study to win, a move that makes it a draw is taken back at once.
    if (!draw && (this.chess.isStalemate() || this.chess.isInsufficientMaterial() || times >= 3 || this.chess.isDraw())) {
      this.takeBack(times >= 3 ? 'rep' : 'drawn', m.san); return;
    }
    this.thinking = true;
    this.board.interactive = false;
    this.setStatus(t('checking_move'));
    const before = await engine.evaluateBest(preFen, 400);
    const after = await engine.evaluate(afterFen, 400);
    this.thinking = false;
    if (this.over || this.mode !== 'practice') return;
    const pre = this.sign() * before.score, now = this.sign() * after;
    const lost = draw ? (now <= LOSS_AT && pre > LOSS_AT) : (pre >= WIN_KEEP && now < WIN_LOST);
    if (lost) { this.takeBack(draw ? 'loss' : 'win', m.san); return; }
    this.remember();
    this.freeMoves++;
    const exact = !!before.best && before.best.slice(0, 4) === m.from + m.to;
    // The most useful word first: a repetition, then no progress, then praise.
    if (!draw && times === 2) this.say('', t('eg_warn_rep'), t('eg_warn_rep_t'), 'thinking');
    else if (!draw && this.noProgress(now)) this.say('', t('eg_nudge'), t('eg_nudge_t'), 'thinking');
    else if (draw) this.say('ok', t('eg_ok_hold').replace('{m}', M(m.san)), this.holdLeft(), 'happy');
    else this.say('ok', t(exact ? 'eg_ok_exact' : 'eg_ok_also').replace('{m}', M(m.san)), t(exact ? 'eg_ok_good_t' : 'eg_ok_also_t'), 'happy');
    await this.continueFree();
  },

  // "No progress": the mate is not getting closer over three moves, or ten
  // moves have gone by with no capture and no pawn move. Said once per
  // stretch, not on every move.
  noProgress(now) {
    if (now >= 9000) {
      const plies = 10000 - now;
      this.stall = this.lastMate !== null && plies >= this.lastMate ? this.stall + 1 : 0;
      this.lastMate = plies;
    } else { this.lastMate = null; this.stall = 0; }
    const quiet = +this.chess.fen().split(' ')[4];
    const say = this.stall >= 3 || (quiet >= 20 && quiet - this.nudgedAt >= 10);
    if (say) { this.stall = 0; this.nudgedAt = quiet; }
    return say;
  },

  // After the player's move off the book: finished? If not, the engine answers.
  async continueFree() {
    this.practiceChips();
    if (this.isDrawStudy()) {
      if (this.freeMoves >= HOLD_MOVES) { this.finishPractice(true); return; }
    } else if (await this.reachedFinish()) return;
    if (!this.over) this.engineReply();
  },

  // A finish line in a study to win (finishKind), once the engine agrees the
  // position is decisive. Ends the practice and returns true.
  async reachedFinish() {
    if (this.isDrawStudy() || this.over) return false;
    const kind = finishKind(this.chess, this.playerColor);
    if (!kind) return false;
    this.thinking = true;
    const sc = this.sign() * await engine.evaluate(this.chess.fen(), 300);
    this.thinking = false;
    if (this.over || sc < FINISH_SURE) return false;
    this.finishPractice(true, kind);
    return true;
  },

  // The book line has been played to its end. Done if the win is plain (or the
  // draw is in); otherwise the practice goes on, now judged by the engine.
  async afterBook() {
    this.bookMode = false;
    this.board.interactive = false;
    if (this.chess.isCheckmate()) { this.finishPractice(true); return; }
    const draw = this.isDrawStudy();
    if (draw && this.chess.isDraw()) { this.finishPractice(true); return; }
    if (!draw && await this.reachedFinish()) return;
    if (this.over || this.mode !== 'practice') return;
    this.freeMoves = 0;
    this.say('ok', t(draw ? 'eg_book_done_k_draw' : 'eg_book_done_k'), draw ? t('eg_book_done_draw').replace('{n}', HOLD_MOVES) : t('eg_book_done_win'), 'happy');
    this.practiceChips();
    if (this.chess.turn() !== this.playerColor) { this.engineReply(); return; }
    this.board.interactive = true;
    this.yourTurn();
  },

  async playBookReply() {
    this.board.interactive = false;
    this.board.armPremove();
    this.setStatus(t('correct'));
    await sleep(REPLY_MS.endgameBook);
    if (this.over || this.mode !== 'practice') return;
    const bookUci = this.current.moves[this.moveIdx];
    let mv;
    try { mv = this.chess.move(uciToMove(bookUci)); } catch { mv = null; }
    if (!mv) { this.afterBook(); return; }
    this.moveIdx++;
    this.remember();
    this.board.setPosition(this.chess.fen(), { from: mv.from, to: mv.to });
    this.refreshEngine();
    if (this.moveIdx >= this.current.moves.length) { this.afterBook(); return; }
    if (this.checkEnd()) return;
    this.board.interactive = true;
    this.yourTurn();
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
      if (!uci || this.over || this.mode !== 'practice') return;
      const m = this.chess.move(uciToMove(uci));
      this.remember();
      this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      if (this.checkEnd()) return;
      this.thinking = false;
      if (await this.reachedFinish()) return;
      this.yourTurn();
    } finally {
      this.thinking = false;
      if (!this.over && this.mode === 'practice') { this.board.interactive = true; this.refreshEngine(); this.board.firePremove(); }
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
      const held = this.isDrawStudy();
      if (!held) this.drawnInstead = true;
      this.finishPractice(held);
      return true;
    }
    return false;
  },

  // 💡 The move to play: the book's while on it, else the engine's best.
  // Counts as half a mistake in the rating.
  async hint() {
    if (this.mode !== 'practice' || this.over || this.thinking) return;
    if (this.chess.turn() !== this.playerColor) return;
    if (!await confirmCost('eg_hint')) return;
    if (this.mode !== 'practice' || this.over || this.thinking || this.chess.turn() !== this.playerColor) return;
    let uci = this.bookMode ? this.current.moves[this.moveIdx] : null;
    if (!uci) {
      this.thinking = true;
      this.board.interactive = false;
      this.setStatus(t('thinking'));
      try { uci = (await engine.evaluateBest(this.chess.fen(), 700)).best; } finally { this.thinking = false; }
      if (this.over || this.mode !== 'practice') return;
      this.board.interactive = true;
      this.yourTurn();
    }
    if (!uci) return;
    this.hints++;
    this.practiceChips();
    this.board.setShapes({ squares: [], arrows: [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'green' }] });
    this.say('', t('eg_hint_k'), t('eg_hint_t'), 'idea');
  },

  undo() {
    if (this.thinking || this.bookMode || this.over) return;
    if (this.chess.turn() !== this.playerColor) return;
    if (this.chess.history().length < 2) return;
    for (let i = 0; i < 2; i++) {
      const k = fenKey(this.chess.fen());
      this.seen.set(k, Math.max(0, (this.seen.get(k) || 1) - 1));
      this.chess.undo();
    }
    this.freeMoves = Math.max(0, this.freeMoves - 1);
    this.board.clearPremove();
    this.board.setShapes({ squares: [], arrows: [] });
    this.board.interactive = true;
    this.board.setPosition(this.chess.fen());
    this.practiceChips();
    this.refreshEngine();
    this.yourTurn();
  },

  // success: true (reached the finish line: mate, an elementary mate, queen
  // against a lone rook, or the draw held) or false (resigned, or lost / drew
  // a won study after leaving the book line). how: 'basic' | 'qr' | undefined.
  finishPractice(success, how) {
    if (this.over) return;
    this.over = true;
    this.thinking = false;
    this.board.interactive = false;
    this.board.clearPremove();
    Sound.play(success ? 'game-win' : 'game-lose');
    const el = $('endgame-status');
    el.textContent = success ? t(this.isDrawStudy() ? 'practice_held' : 'practice_win')
      : t(this.drawnInstead ? 'practice_fail_draw' : 'practice_fail');
    el.classList.add(success ? 'good' : 'bad');
    this.say(success ? 'ok' : 'bad', t(success ? (this.isDrawStudy() ? 'eg_res_draw' : 'eg_res_win') : 'eg_res_fail'), '', success ? 'proud' : 'encouraging');
    this.drawnInstead = false;
    logActivity('endgame', success ? { ok: true } : { miss: true });
    if (success && this.current?.category === 'pawn') Challenges.notePawnWin(this.current.id);
    if (!this.elo || typeof this.elo !== 'object' || Array.isArray(this.elo)) this.elo = {};
    const cat = this.current.category;
    const cur = this.elo[cat] ?? 1200;
    const expScore = 1 / (1 + Math.pow(10, (NOMINAL_PRACTICE_RATING - cur) / 400));
    // A perfect run scores a full point; each mistake chips away at the
    // credit, a hint half as much, down to zero (same as an outright fail).
    const score = success ? Math.max(0, 1 - (this.mistakes + this.hints * 0.5) * 0.34) : 0;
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
    recordEndgames([{ id: this.current.id, ok: !!success, at: Date.now(), src: 'learn' }]);   // v390
    Badges.checkNew();
    this.showResult(success, how, cur, this.elo[cat]);
  },

  // The result card: Kael, the stars (done · no hints · no mistakes), the
  // rating, and the way on. Queen against a lone rook points to the study
  // that teaches it (Adrian: "do you know how to convert this endgame?").
  showResult(success, how, before, after) {
    const pos = this.current, draw = this.isDrawStudy();
    // The next one in the order the list shows them (group by group, v350).
    const ids = orderedIds(pos.category, ENDGAMES);
    const next = ENDGAMES.find(e => e.id === ids[(ids.indexOf(pos.id) + 1) % ids.length]);
    const stars = success ? 1 + (this.hints === 0) + (this.mistakes === 0) : 0;
    const d = Math.round(after) - Math.round(before);
    const qr = how === 'qr' && pos.id !== QR_STUDY ? ENDGAMES.find(e => e.id === QR_STUDY) : null;
    modal((box, close) => {
      box.classList.add('eg-res');
      box.innerHTML = `<img class="eg-res-k" src="${KAEL(success ? 'proud' : 'encouraging')}" alt="">`
        + `<h3>${esc(t(success ? (draw ? 'eg_res_draw' : 'eg_res_win') : 'eg_res_fail'))}</h3>`
        + `<div class="eg-stars" role="img" aria-label="${stars}/3">${'★'.repeat(stars)}<i>${'★'.repeat(3 - stars)}</i></div>`
        + `<p>${success ? '' : esc(t('eg_res_fail_t')) + '<br>'}<b>${esc(plural('eg_hint', this.hints))} · ${esc(plural('eg_err', this.mistakes))}</b><br>`
        + `${esc(t('eg_res_rating').replace('{cat}', t('cat_' + pos.category)).replace('{r}', Math.round(after)))} `
        + `<span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : '−'}${Math.abs(d)}</span></p>`
        + (qr ? `<div class="eg-qr"><b>♛ ${esc(t('eg_qr_q'))}</b>${esc(t('eg_qr_t'))}<button class="btn small" id="eg-res-qr" style="margin-top:6px">${esc(L(qr.name))} →</button></div>` : '')
        + `<button class="eg-way gold" id="eg-res-next"><b>${esc(t('eg_next'))}</b></button>`
        + `<div class="eg-res-row"><button class="btn" id="eg-res-again">${esc(t('eg_again'))}</button>`
        + (success ? `<button class="btn" id="eg-res-share">${esc(t('eg_share'))}</button>` : `<button class="btn" id="eg-res-walk">👣 ${esc(t('eg_cta_walk'))}</button>`) + '</div>';
      box.querySelector('#eg-res-next').onclick = () => { close(); this.openPosition(next); };
      box.querySelector('#eg-res-again').onclick = () => { close(); this.openPosition(pos); this.startPractice(); };
      const sh = box.querySelector('#eg-res-share'); if (sh) sh.onclick = () => $('endgame-share').click();
      const wk = box.querySelector('#eg-res-walk'); if (wk) wk.onclick = () => { close(); this.openPosition(pos); this.walker.start(); };
      const q = box.querySelector('#eg-res-qr'); if (q) q.onclick = () => { close(); this.category = qr.category; this.openPosition(qr); };
    });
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
