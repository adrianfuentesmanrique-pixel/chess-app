// "Plan de entrenamiento semanal" (v289): the screen `plan`, the Home card,
// and note() — called where each mode records a success, so tasks tick
// themselves. kv weekPlan {settings: {goal, days, minutes}, plan}, this phone.
// Rules: js/week-plan.js. Imports from js/app.js (cycle): inside functions.
import { t, tn, getLang } from './i18n.js';
import * as db from './db.js';
import { $, esc, toast, showScreen, setMenuArea, Puzzles, openPuzzleMode } from './app.js';
import { OpeningLib } from './opening-lib-ui.js';
import { Report, loadPlayGames } from './report-ui.js';
import { buildTree, movesAt, isWeak, START } from './opening-tree.js';
import { Chess } from '../vendor/chess.js';
import { blindSanLocal } from './blind-list.js';
import { dueItems, dayStr } from './review-schedule.js';
import { GOALS, MINUTES, buildPlan, note, progress, isDone, weekStart, dayIndex, buildCustomPlan, scheduleFromPlan, addMinutes, hours, nowOrNext, fmtDur } from './week-plan.js';
import { Schedule, currentKind, topicName, detailOf } from './week-schedule-ui.js';

const KEY = 'weekPlan';
const avg = o => { const v = Object.values(o || {}).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined; };

export const WeekPlan = {
  state: null,           // {settings, plan}
  draft: null,           // the setup form

  init() {
    $('home-week').onclick = () => this.open();
    this.paintHome();
    // "Mi horario" counts the time studied: every 30 s on a study screen, in sight.
    setInterval(() => this.countTime(0.5), 30000);
  },

  // v295: half a minute more on the kind of study on view, into today's blocks.
  async countTime(min) {
    if (document.hidden) return;
    const kind = currentKind();
    if (!kind) return;
    const s = await this.ensureWeek();
    if (s.plan?.mode !== 'custom') return;
    const finished = addMinutes(s.plan, dayIndex(dayStr()), kind, min);
    await this.save();
    if (finished) toast(`✓ ${t('sch_block_done')}: ${topicName(finished.kind)}`, 3000);
    if (finished || !$('screen-plan').classList.contains('hidden')) { this.paintHome(); if (!$('screen-plan').classList.contains('hidden') && !this.editing) this.render(); }
  },

  // The circle of a block: done by hand, or not done after all.
  async tick(d, id) {
    const x = this.state.plan.tasks[d]?.find(y => y.id === id);
    if (!x) return;
    if (isDone(x)) { x.done = x.auto || 0; x.manual = false; } else { x.auto = x.done; x.done = x.n; x.manual = true; }
    await this.save();
    this.paintHome(); this.render();
  },

  async load() {
    if (!this.state) this.state = (await db.kvGet(KEY, null)) || { settings: null, plan: null };
    return this.state;
  },
  save() { return db.kvSet(KEY, this.state); },

  // A new week: a new plan, from how the last one went.
  async ensureWeek() {
    const s = await this.load();
    if (!s.settings) return s;
    const today = dayStr(), monday = weekStart(today);
    if (s.plan?.week === monday) return s;
    if (s.settings.mode === 'custom') { s.plan = buildCustomPlan(s.settings.schedule, monday); await this.save(); return s; }
    const last = s.plan ? progress(s.plan) : null;
    s.plan = buildPlan(s.settings, await this.facts(last && last.total ? last.done / last.total : null), monday);
    await this.save();
    return s;
  },

  // The weak points the plan is made of.
  async facts(lastRatio = null) {
    const [puzzle, opening, endgame, blindfold, themeElo, pm, orv] = await Promise.all([
      db.kvGet('puzzleElo', 1200), db.kvGet('openingElo', {}), db.kvGet('endgameElo', {}), db.kvGet('blindfoldElo', 1200),
      db.kvGet('puzzleThemeElo', {}), db.kvGet('puzzleMistakes', []), db.kvGet('openingReview', [])]);
    const elos = { puzzle: +puzzle, opening: avg(opening), endgame: avg(endgame), blindfold: +blindfold };
    const themes = Object.entries(themeElo || {}).filter(([, v]) => Number.isFinite(v)).sort((a, b) => a[1] - b[1]);
    const weakTheme = themes.length && themes[0][1] < +puzzle ? themes[0][0] : null;
    const today = dayStr();
    const reviewDue = dueItems(pm || [], today).length + dueItems(orv || [], today).length;
    let treeWeak = null;
    try {
      const games = await loadPlayGames(200);
      for (const color of ['w', 'b']) {
        const tree = buildTree(games, color);
        // The weak spot met most often, anywhere in the tree.
        const walk = (c, depth) => {
          if (depth > 12) return;
          for (const r of movesAt(tree, c.fen())) {
            if (c.turn() !== color && isWeak(r) && (!treeWeak || r.n > treeWeak.n)) {
              const [, turn, , , , no] = c.fen().split(' ');
              treeWeak = { m: `${no}${turn === 'w' ? '.' : '…'}${r.san}`, l: r.l, n: r.n };
            }
            c.move(r.san); walk(c, depth + 1); c.undo();
          }
        };
        walk(new Chess(START), 0);
      }
    } catch { treeWeak = null; }
    return { elos, weakTheme, reviewDue, treeWeak, lastRatio };
  },

  // ── ticking ──
  async note(kind, info = {}) {
    const s = await this.ensureWeek();
    if (!s.plan) return;
    const finished = note(s.plan, dayIndex(dayStr()), kind, info);
    await this.save();
    if (finished) toast(`✓ ${t('plan_task_done')}: ${this.title(finished)}`, 3000);
    this.paintHome();
    if (!$('screen-plan').classList.contains('hidden')) this.render();
  },

  // ── words ──
  title(x) {
    if (x.kind === 'puzzles') return x.theme ? t('plan_t_puzzles_theme').replace('{n}', x.n).replace('{t}', t('theme_' + x.theme)) : t('plan_t_puzzles').replace('{n}', x.n);
    return t('plan_t_' + x.kind).replace('{n}', x.n);
  },
  why(w) {
    if (!w) return '';
    if (w.k === 'lowest') return t('plan_w_lowest').replace('{d}', t('plan_dom_' + w.domain)).replace('{e}', w.elo);
    if (w.k === 'tree_weak') return t('plan_w_tree').replace('{l}', w.l).replace('{n}', w.n).replace('{m}', blindSanLocal(w.m.replace(/^\d+[.…]/, ''), getLang())).replace('{no}', w.m.match(/^\d+[.…]/)?.[0] || '');
    if (w.k === 'goal') return t('plan_w_goal').replace('{g}', t('plan_goal_' + w.goal));
    return t('plan_w_' + w.k);
  },

  // ── Home ──
  async paintHome() {
    const btn = $('home-week');
    if (!btn) return;
    const s = await this.ensureWeek();
    const title = $('home-week-title'), sub = $('home-week-sub'), ring = $('home-week-ring');
    if (!s.plan) {
      title.textContent = t('plan_home_new'); sub.textContent = t('plan_home_new_sub'); ring.innerHTML = '';
      return;
    }
    const d = dayIndex(dayStr()), today = s.plan.tasks[d];
    const p = progress(s.plan);
    title.textContent = t('plan_home_title');
    if (s.plan.mode === 'custom') {
      // The block on now, or the next one today.
      const n = new Date(), on = today && nowOrNext(today, `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`);
      const b = on?.block;
      sub.textContent = !today ? t('plan_home_rest').replace('{d}', p.done).replace('{n}', p.total)
        : !b ? t('sch_home_done')
        : t(on.now ? 'sch_home_now' : 'sch_home_next').replace('{x}', [b.start, topicName(b.kind), detailOf(b)].filter(Boolean).join(' · '));
      const h = hours(s.plan), share = h.totalMin ? Math.round(h.doneMin / h.totalMin * 100) : 0;
      ring.innerHTML = `<i style="--p:${share}%"><b>${share}%</b></i>`;
      return;
    }
    sub.textContent = today
      ? t('plan_home_today').replace('{d}', today.filter(isDone).length).replace('{n}', today.length)
      : t('plan_home_rest').replace('{d}', p.done).replace('{n}', p.total);
    const share = p.total ? Math.round(p.done / p.total * 100) : 0;
    ring.innerHTML = `<i style="--p:${share}%"><b>${p.done}/${p.total}</b></i>`;
  },

  // ── the screen ──
  // v295: a tab of its own (the Planner, in the menu); Home's card opens it too.
  open() { showScreen('plan'); },
  async onEnter() {
    window.scrollTo(0, 0);
    this.editing = false;
    const s = await this.ensureWeek();
    if (!s.settings) this.setup(); else this.render();
  },

  setup(mode = null) {
    const st = this.state.settings;
    this.editing = true;
    this.draft = {
      goal: st?.goal || 'elo', days: [...(st?.days || [0, 1, 3, 5, 6])], minutes: st?.minutes || 20,
      mode: mode || st?.mode || 'kael',
      schedule: JSON.parse(JSON.stringify(st?.schedule || {})),
      sel: dayIndex(dayStr()),
    };
    this.paintSetup();
  },
  // "Personalizar": Kael's plan of this week, as a schedule to change.
  async customise() {
    // Kael's whole week (all its days, not only those left of this one).
    const st = this.state.settings;
    const whole = buildPlan(st, this.factsCache || await this.facts(), weekStart(dayStr()));
    this.setup('custom');
    this.draft.schedule = scheduleFromPlan(whole);
    this.paintSetup();
  },

  async paintSetup() {
    const d = this.draft;
    const modes = `<h3 class="rp-h">${esc(t('plan_make'))}</h3><div class="cs-modes" id="cs-modes">`
      + ['kael', 'custom'].map(m => `<button type="button" class="cs-mode${d.mode === m ? ' on' : ''}" data-m="${m}" aria-pressed="${d.mode === m}"><i aria-hidden="true">${m === 'kael' ? '🤖' : '🗓️'}</i><b>${esc(t('sch_mode_' + m))}</b><small>${esc(t('sch_mode_' + m + '_sub'))}</small></button>`).join('') + `</div>`;
    const wire = () => { $('cs-modes').onclick = e => { const b = e.target.closest('[data-m]'); if (b && b.dataset.m !== d.mode) { d.mode = b.dataset.m; this.paintSetup(); } }; };
    if (d.mode === 'custom') {
      const any = Object.values(d.schedule).some(l => l?.length);
      $('plan-body').innerHTML = modes + `<div id="cs-editor"></div>`
        + `<div class="row pl-btns">${this.state.settings ? `<button class="btn" id="pl-cancel">${esc(t('cancel'))}</button>` : ''}<button class="btn primary big" id="pl-make" ${any ? '' : 'disabled'}>${esc(t('sch_save'))}</button></div>`;
      Schedule.paintEditor($('cs-editor'), this);
      wire();
      $('pl-cancel')?.addEventListener('click', () => { this.editing = false; this.render(); });
      $('pl-make').onclick = () => this.make();
      return;
    }
    const chip = (v, on, label) => `<button class="pl-chip${on ? ' on' : ''}" data-v="${v}">${esc(label)}</button>`;
    const facts = this.factsCache || (this.factsCache = await this.facts());
    // Counted as make() will build it: this week, from today on.
    const preview = buildPlan({ ...d, days: d.days.filter(i => i >= dayIndex(dayStr())) }, facts, weekStart(dayStr()));
    const n = progress(preview).total;
    $('plan-body').innerHTML = modes
      + `<div class="pl-lbl">${esc(t('plan_goal'))}</div><div class="pl-chips" id="pl-goal">${GOALS.map(g => chip(g, d.goal === g, t('plan_goal_' + g))).join('')}</div>`
      + `<div class="pl-lbl">${esc(t('plan_days'))}</div><div class="pl-days" id="pl-days">${[0, 1, 2, 3, 4, 5, 6].map(i => chip(i, d.days.includes(i), t('plan_d_' + i))).join('')}</div>`
      + `<div class="pl-lbl">${esc(t('plan_minutes'))}</div><div class="pl-chips" id="pl-min">${MINUTES.map(m => chip(m, d.minutes === m, String(m))).join('')}</div>`
      + `<div class="tree-tip"><img src="icons/kael/kael-idea.png" alt=""><span><b>Kael:</b> ${esc(d.days.length ? t('plan_preview').replace('{d}', d.days.length).replace('{m}', d.minutes).replace('{n}', n) : t('plan_no_days'))}</span></div>`
      + `<div class="row pl-btns">${this.state.settings ? `<button class="btn" id="pl-cancel">${esc(t('cancel'))}</button>` : ''}<button class="btn primary big" id="pl-make" ${d.days.length ? '' : 'disabled'}>${esc(t(this.state.settings ? 'plan_save' : 'plan_create'))}</button></div>`;
    wire();
    $('pl-goal').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { d.goal = b.dataset.v; this.paintSetup(); } };
    $('pl-min').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { d.minutes = +b.dataset.v; this.paintSetup(); } };
    $('pl-days').onclick = e => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      const i = +b.dataset.v;
      d.days = d.days.includes(i) ? d.days.filter(x => x !== i) : [...d.days, i].sort();
      this.paintSetup();
    };
    $('pl-cancel')?.addEventListener('click', () => { this.editing = false; this.render(); });
    $('pl-make').onclick = () => this.make();
  },

  // Made (or changed) mid-week: from today on; the days gone stay as they were.
  async make() {
    const s = this.state, d = this.draft;
    const today = dayStr(), monday = weekStart(today), now = dayIndex(today);
    this.editing = false;
    if (d.mode === 'custom') {
      // From today on; the days gone stay as they were, and today keeps the
      // time already studied on a block that is still there.
      const fresh = buildCustomPlan(d.schedule, monday);
      const old = s.plan?.week === monday ? s.plan : null;
      const tasks = {};
      if (old) for (const [i, list] of Object.entries(old.tasks)) if (+i < now) tasks[i] = list;
      for (const [i, list] of Object.entries(fresh.tasks)) if (+i >= now) tasks[i] = list;
      for (const x of tasks[now] || []) { const was = old?.tasks[now]?.find(y => y.block === x.block && y.kind === x.kind); if (was) { x.done = Math.min(was.done, x.n); x.manual = was.manual; } }
      s.settings = { mode: 'custom', schedule: d.schedule, goal: d.goal, days: d.days, minutes: d.minutes };
      s.plan = { ...fresh, days: Object.keys(tasks).map(Number), tasks };
      await this.save();
      this.paintHome(); this.render();
      return;
    }
    const fresh = buildPlan({ ...d, days: d.days.filter(i => i >= now) }, this.factsCache || await this.facts(), monday);
    const kept = {};
    if (s.plan?.week === monday) for (const [i, list] of Object.entries(s.plan.tasks)) if (+i < now) kept[i] = list;
    s.settings = { mode: 'kael', goal: d.goal, days: [...d.days], minutes: d.minutes, schedule: d.schedule };
    s.plan = { ...fresh, days: [...d.days], tasks: { ...kept, ...fresh.tasks } };
    this.factsCache = null;
    await this.save();
    this.paintHome();
    this.render();
  },

  async render() {
    const s = await this.ensureWeek();
    if (!s.plan) { this.setup(); return; }
    this.editing = false;
    if (s.plan.mode === 'custom') { Schedule.renderWeek(this, s.plan, dayIndex(dayStr())); return; }
    const plan = s.plan, today = dayStr(), now = dayIndex(today);
    // Nothing to review today: the review task of today is done by itself.
    const due = dueItems(Puzzles.loaded ? Puzzles.mistakes : await db.kvGet('puzzleMistakes', []), today).length
      + dueItems((await db.kvGet('openingReview', [])) || [], today).length;
    const rv = plan.tasks[now]?.find(x => x.kind === 'review' && !isDone(x));
    if (rv && !due) { rv.done = rv.n; rv.none = true; await this.save(); this.paintHome(); }
    const p = progress(plan);
    const share = p.total ? Math.round(p.done / p.total * 100) : 0;
    const doneDays = Object.entries(plan.tasks).filter(([, l]) => l.length && l.every(isDone)).length;
    const [, m, dd] = plan.week.split('-');
    let h = `<div class="rp-hero"><div class="rp-src"><span>${esc(t('plan_week_of').replace('{d}', `${+dd}/${+m}`))} · ${esc(t('plan_goal_' + plan.goal))}</span><button class="rp-link" id="pl-edit">${esc(t('plan_change'))}</button></div>`
      + `<div class="rp-top"><div class="rp-ring pl-ring" style="--w:${share}%;--d:${share}%"><div><b>${p.done}/${p.total}</b><small>${esc(t('plan_tasks'))}</small></div></div>`
      + `<div class="rp-tops"><b class="pl-msg">${esc(tn('plan_days_done', doneDays))}</b>`
      + `<small>${esc(plan.tasks[now] ? t('plan_today_sum').replace('{n}', plan.tasks[now].length).replace('{m}', plan.tasks[now].reduce((a, x) => a + x.min, 0)) : t('plan_rest_today'))}</small></div></div>`
      + `<div class="pl-strip">${[0, 1, 2, 3, 4, 5, 6].map(i => {
        const l = plan.tasks[i];
        const cls = !l ? 'rest' : l.every(isDone) ? 'ok' : i === now ? 'today' : i < now ? 'missed' : '';
        const mark = !l ? '·' : l.every(isDone) ? '✓' : String(l.filter(x => !isDone(x)).length);
        return `<div class="${cls}${i === now ? ' now' : ''}">${esc(t('plan_d_' + i))}<i>${mark}</i></div>`;
      }).join('')}</div></div>`;
    const taskHtml = (x, live) => `<div class="pl-task${isDone(x) ? ' done' : ''}"><span class="pl-ck">${isDone(x) ? '✓' : ''}</span>`
      + `<div><b>${esc(this.title(x))}</b><span class="pl-sub">${x.min} min${x.n > 1 && !isDone(x) ? ` · ${x.done}/${x.n}` : ''}${x.none ? ` · ${esc(t('plan_review_none'))}` : ''}</span>`
      + (x.why && !isDone(x) ? `<span class="pl-why">${esc(this.why(x.why))}</span>` : '') + `</div>`
      + (live && !isDone(x) ? `<button class="btn primary" data-go="${x.id}">${esc(t('report_go'))}</button>` : '') + `</div>`;
    if (plan.tasks[now]) {
      h += `<h3 class="rp-h">${esc(t('plan_today').replace('{d}', t('plan_day_' + now)))}</h3>` + plan.tasks[now].map(x => taskHtml(x, true)).join('');
    } else {
      h += `<div class="rp-card pl-rest"><b>${esc(t('plan_rest_today'))}</b><span>${esc(t('plan_rest_sub'))}</span></div>`;
    }
    // Kael: the next tree task with its weak spot, or what comes tomorrow.
    const next = [1, 2, 3, 4, 5, 6].map(k => now + k).filter(i => i < 7 && plan.tasks[i]);
    const treeDay = next.find(i => plan.tasks[i].some(x => x.kind === 'tree' && x.why?.k === 'tree_weak'));
    let tip = '';
    if (treeDay != null) tip = t('plan_tip_tree').replace('{d}', t('plan_day_' + treeDay)).replace('{w}', this.why(plan.tasks[treeDay].find(x => x.kind === 'tree').why));
    else if (plan.tasks[now]?.every(isDone)) tip = next.length ? t('plan_tip_done').replace('{d}', t('plan_day_' + next[0])).replace('{x}', this.title(plan.tasks[next[0]][0])) : t('plan_tip_week');
    else if (plan.tasks[now]) tip = t('plan_tip_start').replace('{m}', plan.tasks[now].filter(x => !isDone(x)).reduce((a, x) => a + x.min, 0));
    if (tip) h += `<div class="tree-tip"><img src="icons/kael/kael-idea.png" alt=""><span><b>Kael:</b> ${esc(tip)}</span></div>`;
    if (next.length) {
      h += `<h3 class="rp-h">${esc(t('plan_rest_week'))}</h3>` + next.map(i => `<div class="rp-card pl-day"><b>${esc(t('plan_day_' + i))}</b>`
        + `<span>${plan.tasks[i].map(x => esc(this.title(x))).join(' · ')}</span></div>`).join('');
    }
    // v295: Kael's plan, made one's own.
    h += `<button type="button" class="rp-entry cs-custom" id="pl-custom"><span class="rp-ic">✏️</span><span><b>${esc(t('sch_customise'))}</b><small>${esc(t('sch_customise_sub'))}</small></span><span class="rp-arrow">›</span></button>`;
    const body = $('plan-body');
    body.innerHTML = h;
    $('pl-edit').onclick = () => this.setup();
    $('pl-custom').onclick = () => this.customise();
    body.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => this.go(plan.tasks[now].find(x => x.id === b.dataset.go)); });
  },

  async go(x) {
    if (!x) return;
    if (x.custom && (await Schedule.go(x)) !== 'default') return;
    if (x.kind === 'review') {
      if (!Puzzles.loaded) await Puzzles.ensureLoaded();
      if (Puzzles.dueMistakes().length) { Puzzles.startReview(); return; }
      showScreen('trainer'); OpeningLib.setView('library'); OpeningLib.startReview(); return;
    }
    if (x.kind === 'puzzles') {
      if (x.theme) { Report.go({ k: 'theme', theme: x.theme }); return; }
      if (!Puzzles.loaded) await Puzzles.ensureLoaded();
      if (Puzzles.review) Puzzles.exitReview();
      Puzzles.themeFilter = 'random';
      showScreen('puzzles'); Puzzles.nextPuzzle(); return;
    }
    if (x.kind === 'blind') { openPuzzleMode('blind'); return; }
    if (x.kind === 'endgame') { showScreen('endgame'); return; }
    if (x.kind === 'opening' || x.kind === 'tree') {
      // The tab restores the last view as it opens: make that view the one wanted.
      const v = x.kind === 'tree' ? 'tree' : 'library';
      await db.kvSet('trainerView', v);
      showScreen('trainer'); OpeningLib.setView(v); return;
    }
    showScreen('play');
  },
};
