// Learn tab stages — the screens: a section's list of stages, the level board,
// and Kael's start and finish sheets. Rules and stars: js/stages.js; levels:
// js/stages-data.js; plan: docs/plans/2026-10-15-learn-stages.md.
//
// Progress is kept on this phone only (db 'learnProgress', NOT a synced key)
// and is never rated: nothing here may touch endgameElo or the radar.
import { t, tn, getLang } from './i18n.js';
import { Board } from './board.js';
import * as db from './db.js';
import { Sound } from './sound.js';
import { Challenges } from './challenges.js';
import { Chess } from '../vendor/chess.js';
import { STAGE_SECTIONS } from './stages-data.js';
import { STAGE_NOTES } from './stage-notes.js';
import { levelVerdict, punishMove, linePunish, lineDone, levelStars, recordLevel, stageStars, sectionSummary, nextStageIdx, firstOpenLevel, cleanProgress } from './stages.js';
import { $, modal, esc, Endgame, Streak } from './app.js';

const PROGRESS_KEY = 'learnProgress';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const L = o => o[getLang()] || o.es;
// v351: Kael's note for a move ([es, en], js/stage-notes.js) and a move in the
// player's own letters (Spanish R D T A C).
const N = n => (n ? (getLang() === 'es' ? n[0] : n[1]) : '');
const M = san => (getLang() === 'es' ? san.replace(/[KQRBN]/g, c => ({ K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' })[c]) : san);
const starRow = (n, of = 3) => `${'★'.repeat(n)}<span class="off">${'★'.repeat(of - n)}</span>`;
const kaelImg = mood => `icons/kael/kael-${mood}.png`;

// The badge each course shows on the Learn path (v275).
const SECTION_ART = { fundamentals: 'icons/badges/puz_10.png', tactics: 'icons/badges/puz_50.png', openings: 'icons/badges/opening_1.png' };

export const StagesUI = {
  board: null,
  progress: {},
  section: null,
  stage: null,
  levelIdx: 0,
  mistakes: 0,
  hinted: false,
  ply: 0,               // a 'line' level: index of White's next move in `line`
  busy: false,          // a wrong move is on the board, or the level is solved
  timer: null,          // the pending undo / next level / finish sheet

  init() {
    this.board = new Board($('stage-board'), {
      turnDot: true,
      interactive: false,
      onMove: mv => this.move(mv),
      onSound: type => Sound.play(type),
    });
    $('stage-back-list').onclick = () => Endgame.showSections();
    $('stage-back').onclick = () => this.openSection(this.section);
    $('stage-hint').onclick = () => this.hint();
    $('stage-next').onclick = () => this.next();
    $('stage-retry').onclick = () => this.retry();
    $('stage-retry-hint').onclick = () => { this.retry(); this.hint(); };
    $('stage-dots').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) this.playLevel(+b.dataset.i);
    });
    this.load();
  },

  async load() {
    this.progress = cleanProgress(await db.kvGet(PROGRESS_KEY, {}));
    // The sections list may already be on screen with empty rings.
    if (!$('endgame-sections-view').classList.contains('hidden')) Endgame.renderSections();
  },

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    this.busy = false;
    if (this.board) this.board.interactive = false;
  },

  // ── the row on the Learn tab (Endgame.renderSections puts it in) ──
  // v275 (design audit "A"): a card on the path — its badge, title, line,
  // stars and a bar. Its place on the path (the dot) is drawn by renderSections.
  sectionItems() {
    return STAGE_SECTIONS.map(section => {
      const s = sectionSummary(this.progress, section);
      const pct = s.max ? s.got / s.max : 0;
      const item = document.createElement('button');
      item.className = 'list-item lp-card stage-row';
      item.dataset.section = section.id;
      item.dataset.state = pct >= 1 ? 'done' : s.got ? 'now' : 'todo';
      item.innerHTML = `<img class="lp-ic" src="${SECTION_ART[section.id] || SECTION_ART.fundamentals}" alt="" aria-hidden="true">`
        + `<span class="stage-txt"><b>${esc(L(section.title))}${s.got ? '' : `<span class="stage-new">${esc(t('stage_new'))}</span>`}</b>`
        + `<span class="sub">${esc(L(section.blurb))} · ★ ${s.got}/${s.max}</span>`
        + `<i class="lp-bar${pct >= 1 ? ' full' : ''}"><b style="width:${Math.round(pct * 100)}%"></b></i></span>`;
      item.onclick = () => this.openSection(section);
      return item;
    });
  },

  // Where "Continue where you left off" goes: the first section not finished,
  // and its next stage. → { section, stage, pct } or null when all are done.
  nextUp() {
    for (const section of STAGE_SECTIONS) {
      const i = nextStageIdx(this.progress, section);
      if (i < 0) continue;
      const s = sectionSummary(this.progress, section);
      return { section, stage: section.stages[i], pct: s.max ? s.got / s.max : 0, started: s.got > 0 };
    }
    return null;
  },
  continueNext() {
    const n = this.nextUp();
    if (!n) return;
    this.openSection(n.section);
    this.openStage(n.stage);
  },

  // ── a section: its stages, done / next / to come ──
  openSection(section) {
    this.stop();
    this.section = section;
    Endgame.showView('stage-list-view');
    $('stage-section-title').textContent = L(section.title);
    const sum = sectionSummary(this.progress, section);
    $('stage-section-sum').textContent = t('stage_section_sum')
      .replace('{got}', sum.got).replace('{max}', sum.max).replace('{d}', sum.stagesDone).replace('{n}', sum.stages);
    const next = nextStageIdx(this.progress, section);
    const el = $('stage-list');
    el.innerHTML = '';
    section.stages.forEach((stage, i) => {
      const s = stageStars(this.progress, stage);
      const kind = s.complete ? 'done' : i === next ? 'next' : 'todo';
      const mark = kind === 'done' ? '✓' : kind === 'next' ? '▶' : String(i + 1);
      let sub = tn('stage_levels', stage.levels.length);
      if (!s.complete && s.done) sub += ` · ${t('stage_levels_done').replace('{n}', s.done)}`;
      // A finished stage shows its stars as the rounded average of its levels.
      const stars = s.complete ? `<span class="stage-st">${starRow(Math.round(s.got / stage.levels.length))}</span>` : '';
      const item = document.createElement('button');
      item.className = 'list-item stage-row' + (kind === 'next' ? ' next' : '');
      item.dataset.stage = stage.id;
      item.innerHTML = `<span class="stage-mark ${kind}" aria-hidden="true">${mark}</span>`
        + `<span class="stage-txt"><b>${esc(L(stage.title))}</b><span class="sub">${esc(sub)}</span></span>${stars}`;
      item.onclick = () => this.openStage(stage);
      el.appendChild(item);
    });
  },

  // ── a stage: Kael introduces it the first time, then its levels ──
  openStage(stage) {
    this.stage = stage;
    const s = stageStars(this.progress, stage);
    this.playLevel(firstOpenLevel(this.progress, stage));
    if (s.done === 0) this.introSheet();
  },

  introSheet() {
    const stage = this.stage;
    this.board.interactive = false;
    modal((box, close) => {
      box.innerHTML = `<div class="kael-modal-head"><img src="${kaelImg('idea')}" class="kael-portrait" alt="Kael"></div>`
        + `<h3 class="stage-sheet-title">${esc(L(stage.title))}</h3><p class="stage-sheet-text">${esc(L(stage.intro))}</p>`
        + `<p class="hint stage-sheet-hint">${esc(t('stage_intro_levels').replace('{n}', stage.levels.length))}</p>`;
      const go = document.createElement('button');
      go.className = 'btn big stage-gold';
      go.textContent = t('stage_go');
      go.onclick = () => close(true);
      box.appendChild(go);
    }).then(() => {
      if (this.stage === stage && !this.busy) this.board.interactive = true;
    });
  },

  playLevel(idx) {
    const stage = this.stage;
    if (!stage || idx < 0 || idx >= stage.levels.length) return;
    this.stop();
    Endgame.showView('stage-view');
    this.levelIdx = idx;
    this.mistakes = 0;
    this.hinted = false;
    this.ply = 0;
    const lv = stage.levels[idx];
    $('stage-title').textContent = L(stage.title);
    this.paintGoal('', t('stage_level').replace('{n}', idx + 1).replace('{m}', stage.levels.length), L(stage.goalText));
    $('stage-stars').innerHTML = starRow(0);
    this.paintDots();
    this.say('encouraging', t('stage_kael_level'));
    $('stage-hint').classList.add('hidden');
    $('stage-next').classList.add('hidden');
    this.showRetry(false);
    this.board.setOrientation('w');
    this.board.setShapes({ squares: [], arrows: [] });
    this.board.setPosition(lv.fen);
    this.board.interactive = true;
  },

  paintGoal(state, level, what) {
    const g = $('stage-goal');
    g.classList.remove('good', 'bad');
    if (state) g.classList.add(state);
    $('stage-level').textContent = level;
    $('stage-what').textContent = what;
  },

  paintDots() {
    const row = this.progress[this.stage.id] || [];
    $('stage-dots').innerHTML = this.stage.levels.map((_, i) => {
      const n = row[i] || 0;
      const label = t('stage_level').replace('{n}', i + 1).replace('{m}', this.stage.levels.length);
      return `<button data-i="${i}" class="${i === this.levelIdx ? 'cur' : ''}" aria-label="${esc(label)}">${n ? '★'.repeat(n) : i === this.levelIdx ? '●' : ''}</button>`;
    }).join('');
  },

  // kicker: the line above the words, naming the move ("✓ Cc7+ · ¡Exacto!").
  say(mood, text, kicker = '') {
    const img = $('stage-kael-img');
    if (img.getAttribute('src') !== kaelImg(mood)) img.src = kaelImg(mood);
    const bub = $('stage-say');
    bub.replaceChildren();
    if (kicker) {
      const k = document.createElement('b');
      k.className = 'stage-say-k';
      k.textContent = kicker;
      bub.appendChild(k);
    }
    bub.append(text);
  },
  note(ply) { return STAGE_NOTES[this.stage.id]?.[this.levelIdx]?.[ply]; },

  move(mv) {
    if (this.busy || !this.stage) return;
    const lv = this.stage.levels[this.levelIdx];
    const chess = new Chess(this.board.fen);
    let result;
    try { result = chess.move(mv); } catch { return; }
    const verdict = levelVerdict(lv, result, chess, this.ply);
    this.busy = true;
    this.board.interactive = false;
    this.board.setPosition(chess.fen(), { from: result.from, to: result.to });
    if (verdict.ok && lv.goal === 'line' && !lineDone(lv, this.ply)) this.reply(result, chess);
    else if (verdict.ok) this.solved(result);
    else if (verdict.why === 'line_also') this.also(result);
    else this.wrong(result, verdict.why, chess);
  },

  // A right move in a 'line' level that is not the last: Black's scripted
  // reply plays itself, then it is the player's turn again.
  reply(result, chess) {
    const lv = this.stage.levels[this.levelIdx];
    this.board.setShapes({ squares: [{ sq: result.to, color: 'green' }], arrows: [] });
    // Kael says what the move does, and gives time to read it before Black answers.
    const mine = this.note(this.ply), theirs = this.note(this.ply + 1);
    this.say('happy', mine ? N(mine) : t('stage_line_good'), t('eg_ok_exact').replace('{m}', M(result.san)));
    this.timer = setTimeout(() => {
      const uci = lv.line[this.ply + 1];
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      this.board.setPosition(chess.fen(), { from: m.from, to: m.to });
      this.board.setShapes({ squares: [], arrows: [] });
      this.ply += 2;
      this.paintGoal('', t('stage_level').replace('{n}', this.levelIdx + 1).replace('{m}', this.stage.levels.length), t('stage_line_next'));
      this.say('encouraging', theirs ? N(theirs) : t('stage_line_your_turn'), t('stage_black_k').replace('{m}', M(m.san)));
      this.busy = false;
      this.board.interactive = true;
    }, mine ? 2600 : 700);
  },

  // A first move that wins just as much with the same tactic (the level's
  // `also`): not a mistake, the player is asked to find the scripted one.
  also(result) {
    this.board.setShapes({ squares: [{ sq: result.to, color: 'green' }], arrows: [] });
    this.paintGoal('', t('stage_also_title'), t('stage_why_line_also'));
    this.say('idea', t('stage_also_kael'));
    this.timer = setTimeout(() => this.retry(), 2600);
  },

  async solved(result) {
    const stage = this.stage, idx = this.levelIdx;
    const lv = stage.levels[idx];
    const stars = levelStars(this.mistakes, this.hinted);
    this.board.setShapes({ squares: [{ sq: result.to, color: 'green' }], arrows: [] });
    Sound.play('puzzle-correct');
    const head = this.mistakes || this.hinted ? t('stage_ok_after') : t('stage_ok_first');
    this.paintGoal('good', t('stage_ok_title'), head);
    // The level's stars fill in one after another (no movement under reduce motion: CSS).
    $('stage-stars').innerHTML = Array.from({ length: 3 }, (_, i) =>
      i < stars ? `<span class="pop" style="animation-delay:${i * 150}ms">★</span>` : '<span class="off">★</span>').join('');
    // The level's own words, else Kael's note when the move is the level's own
    // solution (another check or escape may have been played), else a cheer.
    const uci = result.from + result.to + (result.promotion || '');
    const note = lv.goal !== 'line' && uci === lv.solution ? this.note(0) : null;
    const words = lv.say ? L(lv.say) : note ? N(note) : '';
    this.say('happy', words || t('stage_good_' + (1 + Math.floor(Math.random() * 3))), t('eg_ok_exact').replace('{m}', M(result.san)));
    $('stage-hint').classList.add('hidden');
    const before = stageStars(this.progress, stage).complete;
    this.progress = recordLevel(this.progress, stage.id, idx, stars, stage.levels.length);
    Challenges.noteOnce('path', `${stage.id}:${idx}`);   // v456: levels passed in a season
    this.paintDots();
    db.kvSet(PROGRESS_KEY, this.progress);
    Streak.recordActivity();
    const nowDone = stageStars(this.progress, stage).complete;
    const last = idx === stage.levels.length - 1;
    if (last || (nowDone && !before)) {
      this.timer = setTimeout(() => this.finishSheet(), 1100);
      return;
    }
    $('stage-next').classList.remove('hidden');
    // A level that says something gives time to read it.
    this.timer = setTimeout(() => this.next(), words ? 3200 : 1600);
  },

  wrong(result, why, after) {
    const lv = this.stage.levels[this.levelIdx];
    this.mistakes++;
    this.board.setShapes({ squares: [{ sq: result.to, color: 'red' }], arrows: [] });
    Sound.play('puzzle-wrong');
    // A piece left hanging: the opponent shows why by taking it (mockup c-wrong).
    const punish = lv.goal === 'save' ? punishMove(lv, result, after)
      : lv.goal === 'line' ? linePunish(after) : null;
    if (punish) {
      this.timer = setTimeout(() => this.punish(punish, after), 650);
      return;
    }
    $('stage-hint').classList.remove('hidden');
    this.shake();
    if (lv.goal === 'choose') {
      // Openings: Kael gives the reason (the level's own for a tempting move,
      // else the stage's general line) and it stays long enough to read.
      const uci = result.from + result.to + (result.promotion || '');
      this.paintGoal('bad', t('stage_wrong_title'), why === 'choose_bad' ? t('stage_why_choose_bad') : L(this.stage.wrongText));
      this.say(why === 'choose_bad' ? 'idea' : 'encouraging', why === 'choose_bad' ? L(lv.bad[uci]) : t('stage_wrong_kael'));
      this.timer = setTimeout(() => this.retry(), 2600);
      return;
    }
    this.paintGoal('bad', t('stage_wrong_title'), t('stage_why_' + why) || t('learn_try_again'));
    this.say('encouraging', t('stage_wrong_kael'));
    // The wrong move stays a moment so it can be seen, then the level resets.
    this.timer = setTimeout(() => this.retry(), 1200);
  },

  shake() {
    if (reduceMotion.matches) return;
    $('stage-board').classList.add('shake');
    setTimeout(() => $('stage-board').classList.remove('shake'), 500);
  },

  // The opponent's capture stays on the board, with a red arrow, until the
  // player taps Reintentar (or Pista).
  punish(uci, after) {
    const m = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    this.board.setPosition(after.fen(), { from: m.from, to: m.to });
    this.board.setShapes({ squares: [{ sq: m.to, color: 'red' }], arrows: [{ from: m.from, to: m.to, color: 'red' }] });
    const what = this.stage.levels[this.levelIdx].goal === 'line' ? 'stage_punish_line_what' : 'stage_punish_what';
    this.paintGoal('bad', t('stage_punish_title').replace('{a}', t('stage_pc_by_' + m.piece)).replace('{b}', t('stage_pc_' + m.captured)), t(what));
    this.say('encouraging', t('stage_punish_kael'));
    this.showRetry(true);
    this.shake();
  },

  showRetry(on) {
    $('stage-retry-row').classList.toggle('hidden', !on);
    $('stage-dots').classList.toggle('hidden', on);
  },

  // Back to the level's start position, same level, mistakes kept.
  retry() {
    clearTimeout(this.timer);
    const lv = this.stage.levels[this.levelIdx];
    this.busy = false;
    this.ply = 0;
    this.showRetry(false);
    this.board.setShapes({ squares: [], arrows: [] });
    this.board.setPosition(lv.fen);
    this.paintGoal('', t('stage_level').replace('{n}', this.levelIdx + 1).replace('{m}', this.stage.levels.length), L(this.stage.goalText));
    $('stage-hint').classList.remove('hidden');
    this.board.interactive = true;
  },

  hint() {
    if (this.busy) return;
    const lv = this.stage.levels[this.levelIdx];
    this.hinted = true;
    const uci = lv.goal === 'line' ? lv.line[this.ply] : lv.solution;
    this.board.setShapes({ squares: [], arrows: [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'green' }] });
    this.say('idea', t('stage_hint_kael'));
  },

  next() {
    clearTimeout(this.timer);
    const idx = this.levelIdx + 1;
    if (idx < this.stage.levels.length) this.playLevel(idx);
    else this.finishSheet();
  },

  finishSheet() {
    clearTimeout(this.timer);
    const stage = this.stage, section = this.section;
    const s = stageStars(this.progress, stage);
    const i = section.stages.indexOf(stage);
    const nextStage = section.stages[i + 1] || null;
    Sound.play('game-win');
    modal((box, close) => {
      box.innerHTML = `<div class="kael-modal-head"><img src="${kaelImg('proud')}" class="kael-portrait" alt="Kael"></div>`
        + `<h3 class="stage-sheet-title">${esc(t('stage_done_title'))}</h3>`
        + `<div class="stage-big-stars">${starRow(Math.round(s.got / stage.levels.length))}</div>`
        + `<p class="stage-sheet-text">${esc(t('stage_done_sum').replace('{t}', L(stage.title)).replace('{got}', s.got).replace('{max}', s.max))}</p>`;
      const go = document.createElement('button');
      go.className = 'btn big stage-gold';
      go.textContent = nextStage ? t('stage_next_stage').replace('{t}', L(nextStage.title)) : t('back');
      go.onclick = () => close('next');
      const again = document.createElement('button');
      again.className = 'btn big stage-again';
      again.textContent = t('stage_repeat');
      again.onclick = () => close('again');
      box.append(go, again);
    }).then(choice => {
      if (this.stage !== stage) return;
      if (choice === 'again') this.playLevel(0);
      else if (choice === 'next' && nextStage) this.openStage(nextStage);
      else this.openSection(section);
    });
  },
};
