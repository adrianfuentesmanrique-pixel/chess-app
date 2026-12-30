// Challenges (v299, Adrian 2026-12-05): the Desafíos screen, the season card
// on Home, the Profile banner and the congratulations when one is won.
// The rules are js/challenge-rules.js. Storage, all synced with the account:
//   kv chDone       { challengeId: ms }   what was won, kept for ever
//   kv bannerId     the chosen banner, also on the public profile
//   kv chSeasonBest { season: { rush3, pawnWins } } the season's best 3-minute
//                   Rush; v449: the pawn endgames won in it (study ids, once each);
//                   v456: daily (days the puzzle of the day was solved), th_<theme>
//                   (puzzle ids of a theme a season challenge asks for), survival
//                   is read from the activity log, coordFind (best Find the square),
//                   path (Your path levels passed, stage:level), engine (the
//                   highest engine level beaten in Play)
//   kv chPlanWeeks  [monday]              weeks of the Planner done to 100%
//   kv chAnalyzed   [gameKey]             own games looked at with the engine
// Imports from js/app.js (cycle): used inside functions only.
import { t, getLang } from './i18n.js';
import * as db from './db.js';
import { $, esc, showScreen, toast, openPuzzleMode } from './app.js';
import { BadgeCard } from './badge-card.js';
import { showTip } from './tip.js';
import { ENDGAME_CATEGORIES } from './endgames-data.js';
import { setAfterLog, LOG_KEY, dayStr } from './activity-log.js';
import { weekEntry } from './week-plan.js';
import { CHALLENGES, BANNERS, PLAIN_BANNERS, SEASONS, evaluate, owned, bannerToShow, activeSeason, daysLeft, ICON_ART, seasonBanner } from './challenge-rules.js';

const bannerUrl = id => `banners/${id}.webp`;
// For a CSS variable: a relative url() there would be read against
// css/style.css, where the variable is used, so it is made absolute.
const bannerVar = id => `url("${new URL(bannerUrl(id), location.href).href}")`;
const avg = m => { const v = Object.values(m || {}).filter(x => typeof x === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
const nf = n => n.toLocaleString(getLang() === 'en' ? 'en-US' : 'es-ES');

let chain = Promise.resolve();
const queued = new Set();   // cards waiting in BadgeCard's queue, this session

export const Challenges = {
  async gather() {
    const g = (k, d) => db.kvGet(k, d);
    const [log, solved, rush5, conv, openingElo, endgameElo, blind, plan, missions, analyzed, puzzleElo, blindElo, season] = await Promise.all([
      g(LOG_KEY, {}), g('puzzlesSolved', {}), g('rushBest300', 0), g('endgameConverted', {}), g('openingElo', {}), g('endgameElo', {}),
      g('blindfoldSolved', {}), g('chPlanWeeks', []), g('bestDailyMissionStreak', 0), g('chAnalyzed', []), g('puzzleElo', 1200), g('blindfoldElo', 1200), g('chSeasonBest', {})]);
    const [rush3, egRush3, mgStars] = await Promise.all([g('rushBest180', 0), g('egRushBest180', 0), g('mgStars', {})]);
    const eg = {}; for (const c of ENDGAME_CATEGORIES) if (endgameElo?.[c] != null) eg[c] = endgameElo[c];
    return {
      log, solved: Object.keys(solved || {}).length, rush5: +rush5 || 0,
      endgames: ENDGAME_CATEGORIES.filter(c => conv?.[c]).length,
      openings1400: Object.values(openingElo || {}).filter(v => v >= 1400).length,
      blind: Object.keys(blind || {}).length,
      planWeeks: Array.isArray(plan) ? plan.length : 0,
      bestMissions: +missions || 0,
      analyzed: Array.isArray(analyzed) ? analyzed.length : 0,
      maxElo: Math.max(+puzzleElo || 0, +blindElo || 0, avg(openingElo), avg(eg)),
      season: season || {},
      rush3: +rush3 || 0, egRush3: +egRush3 || 0,
      mgStars: Object.values(mgStars || {}).reduce((a, v) => a + Math.min(3, +v || 0), 0),
    };
  },

  // Looks for newly won challenges; congratulates each one once.
  check() {
    chain = chain.then(async () => {
      const done = await db.kvGet('chDone', {});
      const { won } = evaluate(await this.gather(), done, dayStr());
      if (won.length) {
        const now = Date.now();
        await db.kvSet('chDone', { ...done, ...Object.fromEntries(won.map(c => [c.id, now])) });
        if (!$('screen-challenges').classList.contains('hidden')) this.render();
        this.paintHome();
      }
      await this.celebrateOwed();
    }).catch(e => console.error('[challenges]', e));
    return chain;
  },

  // v301 (Adrian): every reward held gets its card once per account (kv
  // chCelebrated, synced): the ones just won, the ones won before the cards
  // were promised, and the ones another phone won, on the first opening
  // after. Each is marked when its card is on screen, like the icons.
  async celebrateOwed() {
    if ($('modal-root')?.children.length || document.getElementById('tour-root')) { setTimeout(() => this.check(), 5000); return; }
    const done = await db.kvGet('chDone', {}), seen = await db.kvGet('chCelebrated', []);
    const list = Array.isArray(seen) ? seen : [];
    const owed = CHALLENGES.filter(c => done[c.id] && !list.includes(c.id) && !queued.has(c.id));
    if (!owed.length) return;
    owed.forEach(c => queued.add(c.id));
    BadgeCard.enqueue(owed.map(c => ({
      id: 'ch_' + c.id, icon: c.emoji,
      img: c.reward[0] === 'banner' ? bannerUrl(c.reward[1]) : ICON_ART.has(c.reward[1]) ? `avatars/${c.reward[1]}.png` : 'icons/logo-mark.png',
      kicker: () => t('ch_won_kicker'),
      label: () => t('ch_won').replace('{c}', t(`ch_${c.id}`)).replace('{r}', t('rw_' + c.reward[1])),
      onShow: () => { chain = chain.then(async () => {
        const l = await db.kvGet('chCelebrated', []), ids = Array.isArray(l) ? l : [];
        if (!ids.includes(c.id)) await db.kvSet('chCelebrated', [...ids, c.id]);
      }).catch(e => console.error('[challenges]', e)); },
      onTap: () => showScreen('challenges'),
    })), 900);
  },

  // v456: the season's numbers in kv chSeasonBest, changed one after another
  // (through `chain`) so two notes at once never overwrite each other.
  // `edit(cur)` gets the active season's entry and returns the changes, or null.
  noteSeason(edit) {
    const id = activeSeason(dayStr()); if (!id) return chain;
    chain = chain.then(async () => {
      const s = await db.kvGet('chSeasonBest', {});
      const cur = s[id] || {}, add = edit(cur, id);
      if (add) await db.kvSet('chSeasonBest', { ...s, [id]: { ...cur, ...add } });
      return !!add;
    }).then(changed => { if (changed) this.check(); }).catch(e => console.error('[challenges]', e));
    return chain;
  },
  noteBest(key, v) { return this.noteSeason(cur => (v > (cur[key] ?? -1) ? { [key]: v } : null)); },
  noteOnce(key, item) {
    return this.noteSeason(cur => {
      const list = Array.isArray(cur[key]) ? cur[key] : [];
      return item == null || list.includes(item) ? null : { [key]: [...list, item].slice(-300) };
    });
  },
  noteRush3(score) { return this.noteBest('rush3', score); },
  // v449: a pawn endgame won in practice, during a season (each study once).
  notePawnWin(studyId) { return this.noteOnce('pawnWins', studyId); },
  // v456: a puzzle solved: the puzzle of the day (one a day) and the themes
  // this season's challenges count (each puzzle once).
  notePuzzle({ daily, themes, id }) {
    const sid = activeSeason(dayStr()); if (!sid) return;
    const want = CHALLENGES.filter(c => c.season === sid && c.theme && (themes || []).includes(c.theme)).map(c => 'th_' + c.theme);
    if (!daily && !want.length) return;
    return this.noteSeason(cur => {
      const add = {};
      const push = (k, x) => { const l = Array.isArray(cur[k]) ? cur[k] : []; if (x != null && !l.includes(x)) add[k] = [...l, x].slice(-300); };
      if (daily) push('daily', dayStr());
      for (const k of want) push(k, id);
      return Object.keys(add).length ? add : null;
    });
  },
  // The Planner's week, each time it is saved: a week done to 100% counts once.
  async notePlan(plan) {
    if (!plan?.week) return;
    const e = weekEntry(plan);
    if (!e.total || e.done < e.total) return;
    const list = await db.kvGet('chPlanWeeks', []);
    if (list.includes(plan.week)) return;
    await db.kvSet('chPlanWeeks', [...list, plan.week].slice(-20));
    this.check();
  },
  // The engine switched on in Analysis over one of my own games (a saved one
  // or one I played).
  async noteAnalyzed(ctx) {
    const key = ctx?.gameId != null ? 'g' + ctx.gameId : ctx?.historyId != null ? 'h' + ctx.historyId : null;
    if (!key) return;
    const list = await db.kvGet('chAnalyzed', []);
    if (list.includes(key)) return;
    await db.kvSet('chAnalyzed', [...list, key].slice(-30));
    this.check();
  },

  // ── The banner, on my Profile card and on a visited profile ──
  async applyBanner(el) {
    if (!el) return;
    const id = bannerToShow(await db.kvGet('bannerId', null), await db.kvGet('chDone', {}));
    this.paintBanner(el, id);
  },
  paintBanner(el, id) {
    const on = !!(id && BANNERS[id]?.art);
    el.classList.toggle('has-banner', on);
    // v316: a plain colour is painted by CSS from data-plain (+ data-tone for the ink).
    if (PLAIN_BANNERS[id]) { el.dataset.plain = id; el.dataset.tone = PLAIN_BANNERS[id]; }
    else { delete el.dataset.plain; delete el.dataset.tone; }
    if (on) el.style.setProperty('--banner', bannerVar(id)); else el.style.removeProperty('--banner');
  },

  // ── Home: the season card, while a season runs ──
  async paintHome() {
    const btn = $('home-season'); if (!btn) return;
    const today = dayStr(), id = activeSeason(today);
    if (!id) { btn.classList.add('hidden'); return; }
    const done = await db.kvGet('chDone', {});
    const list = CHALLENGES.filter(c => c.season === id), n = list.filter(c => done[c.id]).length;
    const left = daysLeft(id, today);
    btn.innerHTML = `<span class="rp-ic">${SEASONS[id].icon}</span><span><b>${esc(t('season_' + id))}</b>`
      + `<small>${esc(t('ch_home_sub').replace('{n}', n).replace('{t}', list.length).replace('{d}', left))}</small></span>`
      + `<span class="hs-art" style="background-image:url('${bannerUrl(seasonBanner(id))}')" aria-hidden="true"></span>`;
    btn.classList.remove('hidden');
  },

  init() {
    this.paintHome();
    setTimeout(() => this.check(), 4000);
  },

  onEnter() { this.render(); this.check(); },

  async render() {
    const body = $('ch-body'); if (!body) return;
    const today = dayStr();
    const [state, done, chosen] = await Promise.all([this.gather(), db.kvGet('chDone', {}), db.kvGet('bannerId', null)]);
    const { rows } = evaluate(state, done, today);
    const own = owned(done);
    const allBanners = Object.keys(BANNERS), allIcons = CHALLENGES.filter(c => c.reward[0] === 'icon').length;
    const hero = `<div class="ch-hero"><div class="ch-hero-t"><b>${esc(t('ch_title'))}</b><small>${esc(t('ch_hero_sub'))}</small></div>`
      + `<div class="ch-stats"><div><b>${rows.filter(r => r.done).length}</b><span>${esc(t('ch_stat_done'))}</span></div>`
      + `<div><b>${own.banners.length}<i>/${allBanners.length}</i></b><span>${esc(t('ch_stat_banners'))}</span></div>`
      + `<div><b>${own.icons.length}<i>/${allIcons}</i></b><span>${esc(t('ch_stat_icons'))}</span></div></div></div>`;
    const sid = activeSeason(today);
    const season = sid ? `<div class="ch-season" style='--banner:${bannerVar(seasonBanner(sid))}'><div class="ch-season-top"><span>${SEASONS[sid].icon} ${esc(t('ch_season'))}</span>`
      + `<b>${esc(t('season_' + sid))}</b><small>${esc(t('ch_ends').replace('{d}', daysLeft(sid, today)))}</small></div>`
      + rows.filter(r => r.c.season === sid).map(r => this.row(r)).join('') + `</div>` : '';
    const gone = rows.filter(r => r.c.season && r.when === 'gone' && r.done);
    const perm = `<h3 class="ch-sec">${esc(t('ch_permanent'))}</h3>` + rows.filter(r => !r.c.season).map(r => this.row(r)).join('');
    const past = gone.length ? `<h3 class="ch-sec">${esc(t('ch_past'))}</h3>` + gone.map(r => this.row(r)).join('') : '';
    body.innerHTML = hero + this.picker(own, bannerToShow(chosen, done)) + season + perm + past;
    body.querySelectorAll('.ch-row').forEach(row => { row.onclick = () => this.tip(row, row.dataset.c, done); });
    body.querySelector('.ch-pick')?.addEventListener('click', async e => {
      const b = e.target.closest('[data-b]'); if (!b) return;
      if (b.getAttribute('aria-disabled')) {
        const c = CHALLENGES.find(x => x.reward[0] === 'banner' && x.reward[1] === b.dataset.b);
        if (c) this.tip(b, c.id, done);
        return;
      }
      const id = b.dataset.b || null;
      await db.kvSet('bannerId', id);
      toast(t(id ? 'ch_banner_set' : 'ch_banner_off'), 2200);
      this.render();
    });
  },

  // "Tu banner": none, plus every banner; the held and drawn ones can be chosen.
  picker(own, current) {
    const cell = (id, label, html, can, sub) => `<button type="button" class="ch-bn${current === id || (!id && !current) ? ' on' : ''}" data-b="${id || ''}" ${can ? '' : 'aria-disabled="true"'} aria-pressed="${current === id}">`
      + `${html}<span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
    const cells = [cell(null, t('ch_banner_none'), '<i class="ch-bn-art none"></i>', true)];
    for (const [id, b] of Object.entries(BANNERS)) {
      const has = own.banners.includes(id);
      const art = b.art ? `<i class="ch-bn-art" style="background-image:url('${bannerUrl(id)}')"></i>` : `<i class="ch-bn-art soon"></i>`;
      cells.push(cell(id, t('rw_' + id), art + (has ? '' : '<em class="ch-lock" aria-hidden="true">🔒</em>'), has && b.art,
        !has ? '' : b.art ? '' : t('ch_soon')));
    }
    return `<h3 class="ch-sec">${esc(t('ch_your_banner'))}</h3><p class="ch-hint">${esc(t('ch_banner_hint'))}</p><div class="ch-pick">${cells.join('')}</div>`;
  },

  // The bubble: what to do, what it gives, and how it stands.
  tip(anchor, id, done) {
    const c = CHALLENGES.find(x => x.id === id); if (!c) return;
    const [kind, rid] = c.reward, today = dayStr(), when = c.season ? (today > SEASONS[c.season].to ? 'gone' : 'open') : 'open';
    const goal = t(`ch_${c.id}_goal`).replace('{n}', nf(c.target));
    const rw = t(kind === 'banner' ? 'ch_rw_banner' : 'ch_rw_icon') + ': ' + t('rw_' + rid);
    const state = done?.[c.id] ? t('ch_tip_won') : when === 'gone' ? t('ch_gone') : c.season ? t('ch_tip_until').replace('{d}', daysLeft(c.season, today)) : t('ch_tip_always');
    showTip(anchor, {
      kicker: t(done?.[c.id] ? 'how_got' : 'how_locked'), title: t(`ch_${c.id}`),
      text: `${goal}. ${rw}. ${state}`,
      img: kind === 'banner' ? bannerUrl(rid) : ICON_ART.has(rid) ? `avatars/${rid}.png` : null,
      // v357 (Adrian): a shortcut to where it is trained, while it can still be won.
      action: c.go && !done?.[c.id] && when !== 'gone' ? { label: t('ch_go_' + c.go), run: () => this.go(c.go) } : null,
    });
  },

  // Opens the tab / sub-tab where a challenge is trained (CHALLENGES[].go).
  async go(where) {
    if (where === 'rush3' || where === 'rush5' || where === 'egrush3') {
      // v389: say which Rush, or the last one played (puzzles or endgames) opens
      const { Rush } = await import('./rush.js');
      await Rush.openIntro(where === 'egrush3' ? 'endgames' : 'puzzles');
      document.querySelector(`#rush-duration button[data-v="${where === 'rush5' ? 300 : 180}"]`)?.click();
    } else if (where === 'puzzles' || where === 'blind' || where === 'survival') openPuzzleMode(where);
    // v456: the puzzle of the day, a theme's puzzles, Find the square, Your path.
    else if (where === 'daily') {
      const { DailyMissions } = await import('./daily-missions.js');
      DailyMissions.goPuzzle();
    } else if (where.startsWith('th_')) {
      const { Puzzles } = await import('./app.js');
      const was = Puzzles.loaded;
      Puzzles.themeFilter = new Set([where.slice(3)]);
      if (Puzzles.review) { Puzzles.review = false; Puzzles.paintReview(); }
      openPuzzleMode('puzzles');   // a first load serves the theme by itself
      if (was) Puzzles.nextPuzzle();
    } else if (where === 'coords') {
      const { CoordUI } = await import('./coord-ui.js');
      CoordUI.prefs.mode = 'find';
      CoordUI.openFrom('minigames');
    } else if (where === 'path') {
      showScreen('endgame');
      document.querySelector('.lp-head')?.scrollIntoView({ block: 'start' });
    } else if (where === 'endings') {
      showScreen('endgame');
      const { Endgame } = await import('./endgame.js');
      Endgame.showCategories();
    } else if (where === 'trainer') {
      showScreen('trainer');
      const { OpeningLib } = await import('./opening-lib-ui.js');
      OpeningLib.setView('library');
    } else showScreen(where);
  },

  async tipFor(anchor, id) { this.tip(anchor, id, await db.kvGet('chDone', {})); },

  row(r) {
    const { c } = r, [kind, rid] = c.reward;
    const goal = t(`ch_${c.id}_goal`).replace('{n}', nf(c.target));
    const state = r.done ? `<span class="ch-ok">✓ ${esc(t('ch_done'))}</span>` : r.when === 'gone' ? `<span class="ch-gone">${esc(t('ch_gone'))}</span>`
      : `<span class="ch-num">${nf(r.value)} / ${nf(c.target)}</span>`;
    const thumb = kind === 'banner'
      ? (BANNERS[rid].art ? `<i class="ch-rw-art" style="background-image:url('${bannerUrl(rid)}')"></i>` : '<i class="ch-rw-art soon"></i>')
      : ICON_ART.has(rid) ? `<img class="ch-rw-av" src="avatars/${rid}.png" alt="" width="34" height="34">` : '<i class="ch-rw-ic" aria-hidden="true">🖼️</i>';
    const rw = `<div class="ch-rw">${thumb}<span>${esc(t(kind === 'banner' ? 'ch_rw_banner' : 'ch_rw_icon'))}: <b>${esc(t('rw_' + rid))}</b>`
      + `${(kind === 'icon' ? !ICON_ART.has(rid) : !BANNERS[rid].art) ? ` · ${esc(t('ch_soon'))}` : ''}</span>${r.done ? '' : '<em aria-hidden="true">🔒</em>'}</div>`;
    return `<div class="ch-row${r.done ? ' done' : ''}" data-c="${c.id}" role="button" tabindex="0"><div class="ch-row-top"><span class="ch-emo" aria-hidden="true">${c.emoji}</span>`
      + `<div class="ch-txt"><b>${esc(t(`ch_${c.id}`))}</b><small>${esc(goal)}</small></div>${state}</div>`
      + `<div class="ch-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${r.pct}"><i style="width:${r.done ? 100 : r.pct}%"></i></div>${rw}</div>`;
  },
};

setAfterLog(() => Challenges.check());
