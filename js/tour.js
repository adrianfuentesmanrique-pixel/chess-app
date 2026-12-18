// ═══════════════════════ GUIDED TOUR ═══════════════════════
// v318 (Adrian: "re-do the whole guided tour… group by group as in the menu
// bar, home-train-play-community-goals-profile-settings… each button in the
// bar has its own mini tour"). Kael walks through the app in CHAPTERS, one per
// part of the bottom bar, then Profile and Settings. Each chapter opens with
// an intro card (what it covers, as chips) and can be run on its own: from the
// "Guía" hub (Settings, and the ▶ Guía chip on every panel of the bar), or as
// part of the whole tour offered after onboarding.
//
// Inside a chapter, one feature per step: the background dims, the control
// keeps a gold ring, and nothing else can be tapped until the step is done.
// "Tap" steps make the user really press the button (the bar, a panel tile),
// so the tour teaches the way in, not just the screen.
//
// Deliberately a separate module: app.js is huge, and the tour only needs a
// few things from it, which arrive through the ctx object (tourCtx in app.js).
//
// Two rules the step data must respect, both learned from the real screens:
//   1. The tour never creates data and never leaves the user mid-game.
//   2. A step may only target something a brand-new account actually has. A
//      step whose target is missing still shows, centred, so the text is read.

import { t } from './i18n.js';

const $ = id => document.getElementById(id);

// A step:
//   screen    the screen this step lives on — forced on entry, which is what
//             makes Back safe: every step restores its own context.
//   target    selector, or a list of them for one ring around several controls
//   group     the bar's panel that must be open for this step (its tiles)
//   action    'next' = read and continue, 'tap' = the user must really tap it
//   waitFor   for tap steps: advance once this selector becomes visible
//   enter     puts a screen's sub-views back where the step expects them
//   style     'frame' = a calm dashed frame round a group of controls
//   when      only shown when this returns true (Torneos, once its server is up)
const panelTap = (screen, waitFor, extra = {}) => ({ target: `#tabbar button[data-screen="${screen}"]`, action: 'tap', waitFor, ...extra });
const barTap = group => ({ target: `#navbar button[data-group="${group}"]`, action: 'tap', waitFor: `body.menu-open #tabbar[data-group="${group}"]` });

export const CHAPTERS = [
  {
    id: 'home', icon: 'nav:home', title: 'nav_home', chips: ['tour2_c_hello', 'tour2_c_news', 'tour2_c_today', 'tour2_c_next', 'tour2_c_scan', 'tour2_c_bar'],
    steps: [
      { key: 'hello', screen: 'home', target: '#home-hello' },
      { key: 'news', screen: 'home', target: '#home-new' },
      { key: 'today', screen: 'home', target: '#home-today' },
      { key: 'next', screen: 'home', target: '#home-next' },
      { key: 'streak', screen: 'home', target: '#streak-badge' },
      // v385: the gold camera (Scan)
      { key: 'scan', screen: 'home', target: '#scan-btn' },
      { key: 'bar', screen: 'home', target: '#navbar', style: 'frame' },
    ],
  },
  {
    id: 'train', icon: 'nav:train', title: 'nav_train', chips: ['tab_puzzles', 'tab_endgame', 'tab_read', 'tab_base'],
    steps: [
      { key: 'trainOpen', screen: 'home', ...barTap('train') },
      { key: 'trainPanel', screen: 'home', group: 'train', target: '#tabbar', style: 'frame' },
      { key: 'puzTap', screen: 'home', group: 'train', ...panelTap('pzhub', '#screen-pzhub') },
      { key: 'puzHero', screen: 'pzhub', target: '.pzh-hero' },
      { key: 'puzModes', screen: 'pzhub', target: '#pzh-modes' },
      { key: 'learnTap', screen: 'pzhub', group: 'train', ...panelTap('endgame', '#endgame-sections-view'), enter: resetLearn },
      { key: 'learnPath', screen: 'endgame', target: '#endgame-section-list', enter: resetLearn },
      { key: 'learnPrac', screen: 'endgame', target: '#learn-practise', enter: resetLearn },
      { key: 'readTap', screen: 'endgame', group: 'train', ...panelTap('read', '#read-shelf'), enter: resetRead },
      { key: 'readTools', screen: 'read', target: ['#read-sort', '#read-new-folder', '#read-add'], style: 'frame', enter: resetRead },
      { key: 'baseTap', screen: 'read', group: 'train', ...panelTap('base', '#base-list-view'), enter: resetBase },
      { key: 'baseActs', screen: 'base', target: '.bases-acts', enter: resetBase },
      { key: 'baseList', screen: 'base', target: ['#base-sort', '#base-search'], style: 'frame', enter: resetBase },
    ],
  },
  {
    id: 'play', icon: 'nav:play', title: 'nav_play', chips: ['tab_play', 'tab_analysis', 'tab_trainer', 'tab_minigames'],
    steps: [
      { key: 'playOpen', screen: 'home', ...barTap('play') },
      { key: 'playTap', screen: 'home', group: 'play', ...panelTap('play', '#play-setup') },
      { key: 'playSet', screen: 'play', target: ['#play-color', '#play-level'], style: 'frame' },
      { key: 'playStart', screen: 'play', target: '#play-setup .play-start' },
      { key: 'anaTap', screen: 'play', group: 'play', ...panelTap('analysis', '#ana-board') },
      { key: 'anaBoard', screen: 'analysis', target: '#ana-board' },
      { key: 'anaEngine', screen: 'analysis', target: '#ana-engine-toggle' },
      { key: 'anaTools', screen: 'analysis', target: '#ana-toolbar', style: 'frame' },
      { key: 'openTap', screen: 'analysis', group: 'play', ...panelTap('trainer', '#screen-trainer') },
      { key: 'openViews', screen: 'trainer', target: '#trainer-views' },
    ],
  },
  {
    id: 'community', icon: 'nav:community', title: 'nav_community', chips: ['tab_students', 'tab_torneos', 'tab_friends'],
    steps: [
      { key: 'comOpen', screen: 'home', ...barTap('community') },
      { key: 'clsTap', screen: 'home', group: 'community', ...panelTap('students', '#screen-students') },
      { key: 'cls', screen: 'students', target: ['#cls-seg', '#stu-signedout'] },
      {
        key: 'torneos', screen: 'students', group: 'community', target: '#tabbar button[data-screen="torneos"]',
        when: () => { const b = document.querySelector('#tabbar button[data-screen="torneos"]'); return !!b && !b.classList.contains('hidden'); },
      },
      { key: 'friendsTap', screen: 'students', group: 'community', ...panelTap('friends', '#screen-friends') },
      { key: 'friends', screen: 'friends', target: '#friends-mode' },
    ],
  },
  {
    id: 'goals', icon: 'nav:goals', title: 'nav_goals', chips: ['tab_plan', 'tab_challenges', 'tab_leaderboard', 'tab_wall'],
    steps: [
      { key: 'goalsOpen', screen: 'home', ...barTap('goals') },
      { key: 'planTap', screen: 'home', group: 'goals', ...panelTap('plan', '#screen-plan') },
      { key: 'plan', screen: 'plan', target: ['#plan-body .cs-modes', '#plan-body .pl-strip'] },
      { key: 'chTap', screen: 'plan', group: 'goals', ...panelTap('challenges', '#screen-challenges') },
      { key: 'ch', screen: 'challenges', target: '#ch-body .ch-hero' },
      { key: 'chBanner', screen: 'challenges', target: '#ch-body .ch-pick' },
      { key: 'lbTap', screen: 'challenges', group: 'goals', ...panelTap('leaderboard', '#screen-leaderboard') },
      { key: 'lb', screen: 'leaderboard', target: '#leaderboard-mode' },
      { key: 'wallTap', screen: 'leaderboard', group: 'goals', ...panelTap('wall', '#screen-wall') },
      { key: 'wall', screen: 'wall', target: '#wall-mode' },
    ],
  },
  {
    id: 'profile', icon: 'profile', title: 'tab_profile', chips: ['tour2_c_ratings', 'tour2_c_banner', 'tour2_c_trophies', 'tour2_c_stats'],
    steps: [
      { key: 'profTap', screen: 'home', target: '#btn-profile', action: 'tap', waitFor: '#screen-profile' },
      { key: 'profHero', screen: 'profile', target: '#profile-account', enter: () => profileTab('sum') },
      { key: 'profEdit', screen: 'profile', target: '#profile-edit-btn' },
      { key: 'profTabs', screen: 'profile', target: '#profile-tabs', enter: () => profileTab('sum') },
      { key: 'trophyTap', screen: 'profile', target: '#profile-tabs [data-t="trophy"]', action: 'tap', waitFor: '#trophy-case', enter: () => profileTab('sum') },
      { key: 'trophies', screen: 'profile', target: '#trophy-case', style: 'frame', enter: () => profileTab('trophy') },
    ],
  },
  {
    id: 'settings', icon: 'settings', title: 'settings', chips: ['tour2_c_look', 'tour2_c_remind', 'tour2_c_backup'],
    steps: [
      { key: 'settings', screen: 'profile', target: '#profile-settings-btn', enter: () => profileTab('sum') },
      { key: 'limits', screen: 'profile', target: '#profile-limits-btn' },
    ],
  },
];

// The tour as a flat list: each chapter's intro card, its steps, and (for the
// whole tour or a single chapter alike) one closing card.
function buildSteps(ids) {
  const out = [];
  for (const ch of CHAPTERS) {
    if (!ids.includes(ch.id)) continue;
    out.push({ kind: 'intro', ch: ch.id, screen: ch.steps[0].screen });   // its intro shows where it starts
    for (const s of ch.steps) if (!s.when || s.when()) out.push({ ...s, ch: ch.id, t: `tour2_${s.key}_t`, b: `tour2_${s.key}_b` });
  }
  out.push({ kind: 'done', ch: ids.length === 1 ? ids[0] : null, screen: null });
  return out;
}
const chapterOf = id => CHAPTERS.find(c => c.id === id);

// The chapter's drawing: the bar's own icon for its five groups.
const PROFILE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-4 3.8-6.5 7.5-6.5s6.7 2.5 7.5 6.5"/></svg>';
function chapterIcon(ch) {
  if (ch.icon.startsWith('nav:')) {
    const svg = document.querySelector(`#navbar button[data-group="${ch.icon.slice(4)}"] .nb-ic svg`);
    if (svg) return svg.outerHTML;
  }
  if (ch.icon === 'settings') {
    const svg = document.querySelector('#profile-settings-btn .pq-ic svg');
    if (svg) return svg.outerHTML;
  }
  return PROFILE_SVG;
}

// ── sub-view helpers ────────────────────────────────────────────────────
// Screens are one <section>, but Learn, Bases and Read swap inner views.
// Walking Back has to undo those too, and the cheapest way to do it without
// reaching into app.js internals is to press the app's own back buttons.
function clickIfVisible(id) {
  const el = $(id);
  if (el && isVisible(el)) el.click();
}
function resetLearn() {
  clickIfVisible('learn-back-lessons');
  clickIfVisible('learn-back-cat');
  clickIfVisible('endgame-back-pos');
  clickIfVisible('endgame-back-cat');
  clickIfVisible('endgame-back-sections');
  clickIfVisible('coord-back');
}
function resetBase() {
  clickIfVisible('base-back');
}
// Read reopens the last book on entering; the tour needs the shelf. onEnter()
// is async, so the reopen can land just after this ran — hence the second,
// deferred press, which needs the internal flag or the blocker swallows it.
function resetRead() {
  clickIfVisible('read-back');
  setTimeout(() => {
    if (!Tour.running) return;
    Tour.internal = true;
    try { clickIfVisible('read-back'); } finally { Tour.internal = false; }
  }, 500);
}
function profileTab(tab) {
  const b = document.querySelector(`#profile-tabs [data-t="${tab}"]`);
  if (b && !b.classList.contains('on')) b.click();
}

function isVisible(el) {
  return !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
}

function q(sel) {
  try { return document.querySelector(sel); } catch { return null; }
}

// A step's targets, as live elements. Missing or hidden ones drop out, so a
// layout change later degrades to "no ring" instead of a broken tour.
function targetsOf(step) {
  if (!step.target) return [];
  const list = Array.isArray(step.target) ? step.target : [step.target];
  return list.map(q).filter(isVisible);
}

function unionRect(els) {
  let l = Infinity, t0 = Infinity, r = -Infinity, b = -Infinity;
  for (const el of els) {
    const c = el.getBoundingClientRect();
    l = Math.min(l, c.left); t0 = Math.min(t0, c.top);
    r = Math.max(r, c.right); b = Math.max(b, c.bottom);
  }
  return { left: l, top: t0, width: r - l, height: b - t0, bottom: b };
}

const Tour = {
  ctx: null,
  steps: [],
  chapters: [],
  idx: 0,
  running: false,
  root: null,
  raf: 0,
  lastBox: '',
  scrolledFor: -1,
  scrollAt: 0,
  scrollPhase: 0,
  advancing: false,
  internal: false,

  // The opt-in prompt, straight after the level picker: the whole tour, one
  // chapter from the hub, or not now. "Not now" is remembered — the tour never
  // nags again on its own.
  async offer(ctx) {
    const pick = await ctx.modal((box, close) => {
      box.classList.add('tour-offer');
      box.innerHTML = `
        <div class="kael-modal-head"><img src="icons/kael/kael-welcome.png" class="kael-portrait" alt="Kael"></div>
        <div class="kael-bubble"><b>${t('tour_prompt_title')}</b><p>${t('tour2_prompt_body')}</p></div>`;
      const go = document.createElement('button');
      go.className = 'btn primary big'; go.textContent = t('tour2_all');
      go.onclick = () => close('all');
      const parts = document.createElement('button');
      parts.className = 'btn'; parts.style.width = '100%'; parts.style.marginTop = '8px';
      parts.textContent = t('tour2_pick');
      parts.onclick = () => close('hub');
      const no = document.createElement('button');
      no.className = 'btn quiet'; no.style.width = '100%'; no.style.marginTop = '6px';
      no.textContent = t('tour_no');
      no.onclick = () => close(null);
      box.append(go, parts, no);
    });
    if (pick === 'all') this.start(ctx);
    else if (pick === 'hub') { await ctx.db.kvSet('tourDone', 'skipped'); this.hub(ctx); }
    else await this.finish(ctx, 'skipped', false);
    return !!pick;
  },

  // "Guía de la app": every chapter as a card (✓ once seen), and the whole tour.
  async hub(ctx) {
    const seen = (await ctx.db.kvGet('tourChapters', {})) || {};
    const pick = await ctx.modal((box, close) => {
      box.classList.add('tour-hub');
      box.innerHTML = `<div class="th-head"><img src="icons/kael/kael-bust.png" alt=""><span><b>${t('tour2_hub_t')}</b><small>${t('tour2_hub_b')}</small></span></div>`
        + `<div class="th-list">${CHAPTERS.map((ch, i) => {
          const n = ch.steps.filter(s => !s.when || s.when()).length;
          return `<button type="button" class="th-ch${seen[ch.id] ? ' seen' : ''}" data-ch="${ch.id}" style="--i:${i}">`
            + `<span class="th-ic">${chapterIcon(ch)}</span>`
            + `<span class="th-txt"><b>${t(ch.title)}</b><small>${ch.chips.map(c => t(c)).join(' · ')}</small></span>`
            + `<span class="th-n">${seen[ch.id] ? '✓' : t('tour2_steps').replace('{n}', n)}</span></button>`;
        }).join('')}</div>`;
      const all = document.createElement('button');
      all.className = 'btn primary big'; all.textContent = t('tour2_all');
      all.onclick = () => close('all');
      const done = document.createElement('button');
      done.className = 'btn quiet'; done.style.width = '100%'; done.style.marginTop = '6px';
      done.textContent = t('close');
      done.onclick = () => close(null);
      box.append(all, done);
      box.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => close(b.dataset.ch));
    });
    if (!pick) return;
    setTimeout(() => this.start(ctx, pick === 'all' ? null : [pick]), 120);
  },

  async finish(ctx, status, congratulate) {
    if (this.chapters.length > 1 || status === 'skipped' && this.chapters.length === 0) await ctx.db.kvSet('tourDone', status);
    if (this.chapters.length !== 1) ctx.showScreen('home');
    if (!congratulate && status === 'skipped') ctx.toast(t('tour_skipped_toast'), 3200);
  },

  // ids: the chapters to run (null = the whole tour, in the bar's order).
  start(ctx, ids = null) {
    if (this.running) return;
    this.ctx = ctx;
    this.chapters = ids || CHAPTERS.map(c => c.id);
    this.steps = buildSteps(this.chapters);
    this.running = true;
    this.idx = 0;
    document.body.classList.add('tour-on');
    this.build();
    document.addEventListener('pointerdown', this.onCapture, true);
    document.addEventListener('click', this.onCapture, true);
    window.addEventListener('keydown', this.onKey, true);
    // The rAF loop keeps the ring glued to its target during animations; the
    // scroll and resize listeners cover the case where rAF is paused.
    document.addEventListener('scroll', this.onReflow, true);
    window.addEventListener('resize', this.onReflow);
    this.go(0);
    this.raf = requestAnimationFrame(this.frame);
  },

  stop(status) {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('pointerdown', this.onCapture, true);
    document.removeEventListener('click', this.onCapture, true);
    window.removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('scroll', this.onReflow, true);
    window.removeEventListener('resize', this.onReflow);
    document.body.classList.remove('tour-on');
    this.ctx.closeMenu?.();
    this.root?.remove();
    this.root = null;
    this.finish(this.ctx, status, status === 'completed');
  },

  build() {
    const el = document.createElement('div');
    el.id = 'tour-root';
    el.innerHTML = `
      <div class="tour-ring" hidden></div>
      <div class="tour-dim" hidden></div>
      <div class="tour-hand" hidden aria-hidden="true"><span>👆</span></div>
      <div class="tour-scroll" hidden><span class="tour-arrow">⌄</span><span class="tour-scroll-text"></span></div>
      <div class="tour-card" role="dialog" aria-live="polite" aria-modal="true">
        <div class="tour-segs"></div>
        <div class="tour-inner">
          <div class="tour-chap"><span class="tour-chap-ic"></span><b class="tour-chap-name"></b><span class="tour-count"></span></div>
          <div class="tour-hero" hidden>
            <span class="tour-hero-ic"></span>
            <span class="tour-hero-k"></span>
            <b class="tour-hero-t"></b>
            <div class="tour-chips"></div>
          </div>
          <div class="tour-burst" hidden aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><img src="icons/kael/kael-happy.png" alt=""></div>
          <div class="tour-head">
            <img src="icons/kael/kael-bust.png" class="tour-kael" alt="Kael">
            <b class="tour-title"></b>
          </div>
          <p class="tour-body"></p>
          <div class="tour-tap" hidden></div>
        </div>
        <div class="tour-btns">
          <button class="btn tour-back"></button>
          <button class="btn primary tour-next"></button>
        </div>
        <div class="tour-foot">
          <button class="tour-skipch" type="button"></button>
          <button class="tour-skipbtn" type="button"></button>
        </div>
      </div>`;
    document.body.appendChild(el);
    this.root = el;
    el.querySelector('.tour-back').onclick = () => this.go(this.idx - 1, -1);
    el.querySelector('.tour-next').onclick = () => this.next();
    el.querySelector('.tour-skipbtn').onclick = () => this.stop('skipped');
    el.querySelector('.tour-skipch').onclick = () => this.skipChapter();
  },

  step() { return this.steps[this.idx]; },

  // dir: +1 forward, -1 back (a "tap" step is passed over going back, since
  // its target already did its job; the step before it is the useful one).
  go(i, dir = 1) {
    if (i < 0 || i >= this.steps.length) return;
    this.idx = i;
    this.advancing = false;
    this.scrolledFor = -1;
    this.scrollPhase = 0;
    const step = this.step();
    if (step.screen && this.ctx.activeScreen() !== step.screen) this.ctx.showScreen(step.screen);
    // enter() presses the app's own back buttons to rewind a sub-view; those
    // clicks must bypass the tap blocker below.
    this.internal = true;
    try { step.enter?.(); } finally { this.internal = false; }
    // The bar's panel: open on the step's group (never touching history:
    // ctx passes push:false), closed otherwise.
    if (step.group) this.ctx.openMenu?.(step.group);
    else this.ctx.closeMenu?.();
    this.render(dir);
  },

  next() {
    const step = this.step();
    // Finishing a chapter's last step marks the chapter as seen.
    const nxt = this.steps[this.idx + 1];
    if (step.ch && (!nxt || nxt.ch !== step.ch || nxt.kind === 'done')) this.markSeen(step.ch);
    if (this.idx >= this.steps.length - 1) this.stop('completed');
    else this.go(this.idx + 1);
  },

  skipChapter() {
    const ch = this.step().ch;
    let j = this.idx + 1;
    while (j < this.steps.length - 1 && this.steps[j].ch === ch && this.steps[j].kind !== 'intro') j++;
    this.go(j);
  },

  async markSeen(id) {
    const seen = (await this.ctx.db.kvGet('tourChapters', {})) || {};
    if (!seen[id]) { seen[id] = Date.now(); await this.ctx.db.kvSet('tourChapters', seen); }
  },

  render(dir = 1) {
    const step = this.step();
    const r = this.root;
    const card = r.querySelector('.tour-card');
    const isTap = step.action === 'tap';
    const intro = step.kind === 'intro', done = step.kind === 'done';
    const ch = step.ch ? chapterOf(step.ch) : null;
    const chIdx = ch ? this.chapters.indexOf(ch.id) : this.chapters.length;
    const multi = this.chapters.length > 1;

    // One segment per chapter: the ones behind are full, the current one fills
    // as its steps go by.
    const inCh = this.steps.filter(s => s.ch === step.ch && s.kind !== 'intro' && s.kind !== 'done');
    const pos = inCh.indexOf(step);
    const segs = r.querySelector('.tour-segs');
    if (segs.children.length !== this.chapters.length) segs.innerHTML = this.chapters.map(() => '<span><i></i></span>').join('');
    [...segs.children].forEach((s, k) => {
      const f = done || k < chIdx ? 1 : k > chIdx ? 0 : intro ? 0.04 : (pos + 1) / inCh.length;
      s.firstChild.style.width = `${Math.round(f * 100)}%`;
    });

    // The chapter chip on top of a normal step.
    r.querySelector('.tour-chap').hidden = intro || done || !ch;
    if (ch) {
      r.querySelector('.tour-chap-ic').innerHTML = chapterIcon(ch);
      r.querySelector('.tour-chap-name').textContent = t(ch.title);
      r.querySelector('.tour-count').textContent = pos >= 0 ? t('tour2_step_of').replace('{n}', pos + 1).replace('{m}', inCh.length) : '';
    }

    // The intro card: the chapter's icon, "Chapter 2 of 7", its name and what
    // it covers as chips that come in one by one.
    const hero = r.querySelector('.tour-hero');
    hero.hidden = !intro;
    if (intro) {
      r.querySelector('.tour-hero-ic').innerHTML = chapterIcon(ch);
      r.querySelector('.tour-hero-k').textContent = multi ? t('tour2_chapter').replace('{n}', chIdx + 1).replace('{m}', this.chapters.length) : t('tour2_mini');
      r.querySelector('.tour-hero-t').textContent = t(ch.title);
      r.querySelector('.tour-chips').innerHTML = ch.chips.map((c, i) => `<span style="--i:${i}">${t(c)}</span>`).join('');
    }
    r.querySelector('.tour-burst').hidden = !done;

    r.querySelector('.tour-head').hidden = intro;
    r.querySelector('.tour-title').textContent = intro ? '' : done ? t(multi ? 'tour2_done_t' : 'tour2_chdone_t') : t(step.t);
    r.querySelector('.tour-body').textContent = intro ? t(`tour2_ch_${ch.id}`) : done ? t(multi ? 'tour2_done_b' : 'tour2_chdone_b') : t(step.b);

    const tap = r.querySelector('.tour-tap');
    tap.hidden = !isTap;
    tap.textContent = isTap ? `👆 ${t('tour_tap_here')}` : '';

    // On a tap step the target itself is the way forward, so there is no Next.
    const next = r.querySelector('.tour-next');
    next.hidden = isTap;
    next.textContent = done ? t('tour_finish') : intro ? t('tour2_begin') : t('tour_next');
    const back = r.querySelector('.tour-back');
    back.hidden = this.idx === 0;
    back.textContent = t('tour_back');
    const skipCh = r.querySelector('.tour-skipch');
    skipCh.hidden = !multi || done || !ch || chIdx === this.chapters.length - 1;
    skipCh.textContent = t('tour2_skip_ch');
    const skip = r.querySelector('.tour-skipbtn');
    skip.hidden = done;
    skip.textContent = multi ? t('tour_skip') : t('tour2_close');

    r.querySelector('.tour-scroll-text').textContent = t('tour_scroll_hint');
    card.classList.toggle('is-final', done);
    card.classList.toggle('is-intro', intro);
    // A fresh entrance for every step: the card's insides slide in from the
    // side the user is heading to.
    const inner = r.querySelector('.tour-inner');
    inner.classList.remove('in-l', 'in-r');
    void inner.offsetWidth;
    inner.classList.add(dir < 0 ? 'in-l' : 'in-r');
    this.lastBox = '';
    this.position();
  },

  // Ring, card side, hand and scroll hint, recomputed from live rects. Runs
  // every frame while the tour is open so it survives smooth scrolling, the
  // board resizing, and a screen sliding in.
  position() {
    const step = this.step();
    const ring = this.root.querySelector('.tour-ring');
    const dim = this.root.querySelector('.tour-dim');
    const card = this.root.querySelector('.tour-card');
    const hint = this.root.querySelector('.tour-scroll');
    const hand = this.root.querySelector('.tour-hand');
    const els = targetsOf(step);

    if (!els.length) {
      ring.hidden = true; dim.hidden = false; hint.hidden = true; hand.hidden = true;
      card.classList.remove('at-top', 'side', 'at-left');
      card.classList.add('centred');
      return;
    }
    card.classList.remove('centred');
    dim.hidden = true;

    const pad = 8;
    const u = unionRect(els);
    const box = `${Math.round(u.left - pad)},${Math.round(u.top - pad)},${Math.round(u.width + pad * 2)},${Math.round(u.height + pad * 2)}`;
    if (box !== this.lastBox) {
      this.lastBox = box;
      const [x, y, w, h] = box.split(',');
      // Coming from no ring at all, place it without animating — otherwise it
      // flies in from the top-left corner.
      const fresh = ring.hidden;
      if (fresh) ring.style.transition = 'none';
      ring.style.left = `${x}px`; ring.style.top = `${y}px`;
      ring.style.width = `${w}px`; ring.style.height = `${h}px`;
      if (fresh) setTimeout(() => { ring.style.transition = ''; }, 0);
      // The pointing hand sits under (or over) the thing to tap.
      const handUp = u.top + u.height / 2 > window.innerHeight * 0.62;
      hand.classList.toggle('up', handUp);
      hand.style.left = `${Math.round(u.left + u.width / 2 - 18)}px`;
      hand.style.top = `${Math.round(handUp ? u.top - pad - 46 : u.bottom + pad + 4)}px`;
    }
    ring.hidden = false;
    ring.classList.toggle('frame', step.style === 'frame');
    hand.hidden = step.action !== 'tap';

    // The card takes whichever half of the screen the highlight is not in, so
    // it can never cover the thing being explained. On a short landscape
    // screen it docks to whichever side is free instead.
    const side = window.innerHeight <= 520 && window.innerWidth > window.innerHeight;
    card.classList.toggle('side', side);
    if (side) {
      card.classList.toggle('at-left', u.left + u.width / 2 > window.innerWidth / 2);
      card.classList.remove('at-top');
    } else {
      card.classList.remove('at-left');
      card.classList.toggle('at-top', u.top + u.height / 2 > window.innerHeight / 2);
    }

    this.handleScroll(els[0], u, hint);
  },

  // Off-screen targets, in three escalating stages: a smooth auto-scroll, then
  // an instant one if the smooth scroll never moved, and only then the big
  // arrow. The user is never simply left staring at a dimmed screen.
  handleScroll(el, u, hint) {
    // Fixed things (the bar, its panel, the top bar) cannot scroll: only the
    // real screen edges count for them.
    const fixed = !!el.closest?.('#tabbar, #navbar, #topbar');
    // Above: only when the thing is mostly hidden under the top bar — a target
    // that merely touches it (the first card of a screen) is already in view.
    const botSafe = fixed ? 0 : 96;
    const above = u.bottom < 90;
    const below = u.bottom > window.innerHeight - botSafe;

    if (!(above || below) || fixed) { hint.hidden = true; return; }

    if (this.scrolledFor !== this.idx) {
      this.scrolledFor = this.idx;
      this.scrollPhase = 1;
      this.scrollAt = performance.now();
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const waited = performance.now() - this.scrollAt;
    if (this.scrollPhase === 1) {
      if (waited < 900) return;              // let the smooth scroll land
      this.scrollPhase = 2;
      this.scrollAt = performance.now();
      el.scrollIntoView({ block: 'center' });
      return;
    }
    if (waited < 400) return;
    hint.hidden = false;
    hint.classList.toggle('up', above);
  },

  frame: () => {
    if (!Tour.running) return;
    Tour.position();
    Tour.raf = requestAnimationFrame(Tour.frame);
  },

  onReflow: () => { if (Tour.running) Tour.position(); },

  // Everything outside the highlight is inert. stopPropagation alone does the
  // blocking — preventDefault on pointerdown would also kill touch scrolling.
  onCapture: (e) => {
    if (!Tour.running || Tour.internal) return;
    if (e.target.closest?.('#tour-root')) return;

    const step = Tour.step();
    if (step.action === 'tap') {
      const hit = targetsOf(step).some(el => el === e.target || el.contains(e.target));
      if (hit) {
        if (e.type === 'click') Tour.afterTap(step);
        return; // let the app handle it normally
      }
    }
    e.stopPropagation();
    if (e.type === 'click') {
      e.preventDefault();
      const ring = Tour.root?.querySelector('.tour-ring');
      ring?.classList.remove('nudge');
      void ring?.offsetWidth;
      ring?.classList.add('nudge');
    }
  },

  // The tap has been allowed through; wait for the app to actually arrive
  // where the step said it would before moving on. On a timer, not rAF: rAF is
  // paused whenever the page is not being painted.
  afterTap(step) {
    if (this.advancing) return;
    this.advancing = true;
    const at = this.idx;
    const started = performance.now();
    const check = () => {
      if (!this.running || this.idx !== at) return;
      const ready = !step.waitFor || isVisible(q(step.waitFor));
      if (ready) { this.advancing = false; this.next(); return; }
      if (performance.now() - started > 4000) { this.advancing = false; return; }
      setTimeout(check, 60);
    };
    setTimeout(check, 60);
  },

  onKey: (e) => {
    if (!Tour.running) return;
    if (e.key === 'Escape') { e.preventDefault(); Tour.stop('skipped'); }
  },
};

export default Tour;
