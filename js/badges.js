// Achievements / trophy case.
// Extracted verbatim from js/app.js.
//
// BADGE_DEFS is built at module top level from PUZZLE_THEMES,
// ENDGAME_CATEGORIES and LEVELS, so all three must come from modules that do
// NOT import app.js back. LEVELS was moved into js/engine.js for exactly this
// reason. The app.js bindings below ($, esc, activeScreen) are only
// read inside methods, which is what keeps the cycle safe.
import { t, getLang } from './i18n.js';
import * as db from './db.js';
import { PUZZLES, PUZZLE_THEMES } from './puzzles.js';
import { ENDGAME_CATEGORIES } from './endgames-data.js';
import { LEVELS } from './engine.js';
import { BadgeCard } from './badge-card.js';
import { showTip } from './tip.js';
import { badgeProgress } from './badge-progress.js';
import { PLACE_LEVELS, HUNT_LEVELS, MEMORY_LEVELS, FLASH_LEVELS, ARMY_LEVELS, C960_LEVELS } from './mg-levels.js';
import { $, esc, activeScreen } from './app.js';

// ═════════════════════ ACHIEVEMENTS / BADGES ═════════════════════

// The daily-activity streak and the daily-mission streak run the same ladder,
// so it is written once. Both are consecutive-day counters that reset to zero
// on a missed day, which is what makes the upper rungs so steep: 3650 means a
// decade without a single gap.
const STREAK_TIERS = [
  { days: 7,    es: '1 semana',  en: '1 Week' },
  { days: 30,   es: '1 mes',     en: '1 Month' },
  { days: 90,   es: '3 meses',   en: '3 Months' },
  { days: 180,  es: '6 meses',   en: '6 Months' },
  { days: 270,  es: '9 meses',   en: '9 Months' },
  { days: 365,  es: '1 año',     en: '1 Year' },
  { days: 730,  es: '2 años',    en: '2 Years' },
  { days: 1825, es: '5 años',    en: '5 Years' },
  { days: 3650, es: '10 años',   en: '10 Years' },
];

// Puzzle Rush is scored per duration -- a 3-minute run and a 5-minute run are
// different tests, so they get their own badges off their own stored bests
// rather than sharing one overall high score.
const RUSH_TIERS = [
  { mins: 3, key: 'rushBest180', scores: [20, 30, 40] },
  { mins: 5, key: 'rushBest300', scores: [30, 40, 50] },
];
// v389 (Adrian): Endgame Rush, also per duration (kv egRushBest180/300).
const EGR_TIERS = [
  { mins: 3, key: 'egRushBest180', scores: [15, 20, 30] },
  { mins: 5, key: 'egRushBest300', scores: [25, 30, 40] },
];
// v389: the mini-games: every level of one with 3 stars, and 50 stars in all.
export const MG_GAMES = { hunt: HUNT_LEVELS, place: PLACE_LEVELS, memory: MEMORY_LEVELS, flash: FLASH_LEVELS, army: ARMY_LEVELS, c960: C960_LEVELS };
export function mgStarState(stars) {
  const games = {}; let total = 0, max = 0;
  for (const [id, levels] of Object.entries(MG_GAMES)) {
    let have = 0;
    levels.forEach((_, i) => { have += Math.min(3, +stars?.[`${id}-${i}`] || 0); });
    games[id] = { have, need: levels.length * 3 };
    total += have; max += levels.length * 3;
  }
  return { games, total, max };
}

export const BADGE_DEFS = [
  // puzzle count milestones
  { id: 'puz_10', icon: '🧩', name: { es: 'Novato de la táctica', en: 'Puzzle Novice' }, check: s => s.puzzlesSolved >= 10 },
  { id: 'puz_50', icon: '🧩', name: { es: 'Aficionado', en: 'Puzzle Enthusiast' }, check: s => s.puzzlesSolved >= 50 },
  { id: 'puz_200', icon: '🧩', name: { es: 'Táctico', en: 'Tactician' }, check: s => s.puzzlesSolved >= 200 },
  { id: 'puz_1000', icon: '🧩', name: { es: 'Veterano', en: 'Puzzle Veteran' }, check: s => s.puzzlesSolved >= 1000 },
  { id: 'puz_5000', icon: '👑', name: { es: 'Maestro Táctico', en: 'Tactics Master' }, check: s => s.puzzlesSolved >= 5000 },
  // per-theme mastery
  ...PUZZLE_THEMES.map(th => ({
    id: 'theme_' + th, icon: '🎯',
    label: lang => `${lang === 'en' ? 'Master' : 'Maestro'}: ${t('theme_' + th)}`,
    check: s => (s.themeCounts[th] ?? 0) >= 50,
  })),
  // streak
  ...STREAK_TIERS.map(tier => ({
    id: 'streak_' + tier.days, icon: '🔥',
    name: { es: 'Racha: ' + tier.es, en: tier.en + ' Streak' },
    check: s => s.bestStreak >= tier.days,
  })),
  // endgame conversions
  ...ENDGAME_CATEGORIES.map(cat => ({
    id: 'endgame_' + cat, icon: '🏁',
    label: lang => `${lang === 'en' ? 'Converted' : 'Convirtió'}: ${t('cat_' + cat)}`,
    check: s => !!s.endgameConverted[cat],
  })),
  // opening trainer
  { id: 'opening_1', icon: '📖', name: { es: 'Primera apertura entrenada', en: 'First Opening Trained' }, check: s => s.openingCount >= 1 },
  { id: 'opening_3', icon: '📖', name: { es: 'Tres aperturas entrenadas', en: 'Three Openings Trained' }, check: s => s.openingCount >= 3 },
  // study / onboarding
  { id: 'first_import', icon: '📥', name: { es: 'Primera partida importada', en: 'First Game Imported' }, check: s => !!s.firstImportDone },
  { id: 'first_engine', icon: '💡', name: { es: 'Primer análisis con motor', en: 'First Engine Analysis' }, check: s => !!s.firstEngineUsed },
  // puzzle rush, per duration
  ...RUSH_TIERS.flatMap(({ mins, key, scores }) => scores.map(n => ({
    id: `rush${mins}_${n}`, icon: '⚡',
    name: { es: `Puzzle Rush ${mins} min: ${n}`, en: `Puzzle Rush ${mins} min: ${n}` },
    check: s => (s[key] ?? 0) >= n,
  }))),
  // v389: Endgame Rush, per duration
  ...EGR_TIERS.flatMap(({ mins, key, scores }) => scores.map(n => ({
    id: `egr${mins}_${n}`, icon: '🏁',
    name: { es: `Rush de finales ${mins} min: ${n}`, en: `Endgame Rush ${mins} min: ${n}` },
    check: s => (s[key] ?? 0) >= n,
  }))),
  // v389: mini-games
  ...Object.keys(MG_GAMES).map(g => ({
    id: 'mg_all_' + g, icon: '⭐',
    label: lang => (lang === 'en' ? 'Master of ' : 'Maestro de ') + t('mg_' + g),
    check: s => s.mg.games[g].have >= s.mg.games[g].need,
  })),
  { id: 'mg_stars_50', icon: '🌟', name: { es: 'Coleccionista de estrellas', en: 'Star Collector' }, check: s => s.mg.total >= 50 },
  // beating the engine, per difficulty level + one for sweeping all of them
  ...LEVELS.map((lv, i) => ({
    id: 'beat_engine_' + i, icon: '🤖',
    label: lang => `${lang === 'en' ? 'Beat' : 'Venció a'} ${t('level_names')[i]}`,
    check: s => !!s.engineLevelsBeaten[i],
  })),
  { id: 'beat_engine_all', icon: '👑', name: { es: 'Venció a todos los niveles del motor', en: 'Beat Every Engine Level' }, check: s => LEVELS.every((lv, i) => !!s.engineLevelsBeaten[i]) },
  // daily missions streak -- same ladder as the activity streak, but every day
  // has to be a full sweep of all three missions
  ...STREAK_TIERS.map(tier => ({
    id: 'daily_' + tier.days, icon: '🎯',
    name: { es: 'Misiones diarias: ' + tier.es, en: 'Daily Missions: ' + tier.en },
    check: s => s.bestDailyMissionStreak >= tier.days,
  })),
];

export function badgeLabel(def) {
  return def.label ? def.label(getLang()) : def.name[getLang()];
}

// How a trophy is won, in a sentence (v301: the bubble on a tap).
export function badgeHow(def) {
  const id = def.id, lang = getLang(), n = s => +s.split('_').pop();
  const tier = d => { const x = STREAK_TIERS.find(s => s.days === d); return x ? (lang === 'en' ? x.en.toLowerCase() : x.es) : d; };
  if (/^puz_\d+$/.test(id)) return t('how_puz').replace('{n}', n(id).toLocaleString(lang === 'en' ? 'en-US' : 'es-ES'));
  if (id.startsWith('theme_')) return t('how_theme').replace('{t}', t(id));
  if (id.startsWith('streak_')) return t('how_streak').replace('{d}', tier(n(id)));
  if (id.startsWith('daily_')) return t('how_daily').replace('{d}', tier(n(id)));
  if (id.startsWith('endgame_')) return t('how_endgame').replace('{c}', t('cat_' + id.slice(8)));
  if (id === 'opening_1') return t('how_opening_1');
  if (id === 'opening_3') return t('how_opening_3');
  if (id === 'first_import') return t('how_import');
  if (id === 'first_engine') return t('how_engine');
  if (id === 'beat_engine_all') return t('how_beat_all');
  if (id.startsWith('beat_engine_')) return t('how_beat').replace('{l}', t('level_names')[n(id)]);
  const rush = id.match(/^rush(\d)_(\d+)$/);
  if (rush) return t('how_rush').replace('{n}', rush[2]).replace('{m}', rush[1]);
  const egr = id.match(/^egr(\d)_(\d+)$/);
  if (egr) return t('how_egr').replace('{n}', egr[2]).replace('{m}', egr[1]);
  if (id.startsWith('mg_all_')) return t('how_mg_all').replace('{g}', t('mg_' + id.slice(7)));
  if (id === 'mg_stars_50') return t('how_mg_stars');
  return '';
}

// v316: the bubble's progress line for one trophy.
function progressView(id, state, got) {
  const p = badgeProgress(id, state, LEVELS.length);
  if (!p) return null;
  const loc = getLang() === 'en' ? 'en-US' : 'es-ES', f = n => n.toLocaleString(loc);
  if (got) return { pct: 100, count: p.need > 1 ? `${f(p.need)} / ${f(p.need)}` : '', note: '✓ ' + t('prog_done'), done: true };
  if (p.need === 1) return { pct: 0, count: '', note: t('prog_not_yet') };
  return { pct: p.have / p.need * 100, count: `${f(p.have)} / ${f(p.need)}`, note: t('prog_left').replace('{n}', f(p.need - p.have)) };
}

export const Badges = {
  earned: {},   // id -> timestamp

  async gatherState() {
    const solved = await db.kvGet('puzzlesSolved', {});
    const themeCounts = {};
    for (const [id, rec] of Object.entries(solved)) {
      // Newer records carry their own themes; pre-split records are `true`
      // and still need the lookup, which only works if their band is loaded.
      const themes = Array.isArray(rec) ? rec : PUZZLES.find(pz => pz.id === id)?.themes;
      if (themes) for (const th of themes) themeCounts[th] = (themeCounts[th] ?? 0) + 1;
    }
    const endgameConverted = await db.kvGet('endgameConverted', {});
    const openingElo = await db.kvGet('openingElo', {});
    return {
      puzzlesSolved: Object.keys(solved).length,
      themeCounts,
      bestStreak: await db.kvGet('bestStreak', 0),
      endgameConverted,
      openingCount: Object.keys(openingElo).length,
      firstImportDone: await db.kvGet('firstImportDone', false),
      firstEngineUsed: await db.kvGet('firstEngineUsed', false),
      rushBest180: await db.kvGet('rushBest180', 0),
      rushBest300: await db.kvGet('rushBest300', 0),
      egRushBest180: await db.kvGet('egRushBest180', 0),
      egRushBest300: await db.kvGet('egRushBest300', 0),
      mg: mgStarState(await db.kvGet('mgStars', {})),
      engineLevelsBeaten: await db.kvGet('engineLevelsBeaten', {}),
      bestDailyMissionStreak: await db.kvGet('bestDailyMissionStreak', 0),
    };
  },

  // Newly earned badges go to the congratulation card (js/badge-card.js), which
  // queues them and holds them back during a Rush run or a streak celebration.
  // delayMs is a minimum wait on top of that.
  async checkNew(delayMs = 0) {
    this.earned = await db.kvGet('earnedBadges', {});
    const state = await this.gatherState();
    let changed = false;
    const newlyEarned = [];
    for (const def of BADGE_DEFS) {
      if (!this.earned[def.id] && def.check(state)) {
        this.earned[def.id] = Date.now();
        changed = true;
        newlyEarned.push(def);
      }
    }
    BadgeCard.enqueue(newlyEarned.map(def => ({ id: def.id, icon: def.icon, label: () => badgeLabel(def) })), delayMs);
    if (changed) await db.kvSet('earnedBadges', this.earned);
    if (activeScreen === 'profile') this.renderTrophyCase();
    return changed;
  },

  async renderTrophyCase() {
    this.earned = await db.kvGet('earnedBadges', {});
    const el = $('trophy-case');
    if (!el) return;
    el.innerHTML = '';
    const earnedCount = BADGE_DEFS.filter(d => this.earned[d.id]).length;
    const state = await this.gatherState();
    $('trophy-count').textContent = `${earnedCount}/${BADGE_DEFS.length}`;
    for (const def of BADGE_DEFS) {
      const got = !!this.earned[def.id];
      const label = badgeLabel(def);
      const cell = document.createElement('div');
      cell.className = 'badge-cell' + (got ? ' earned' : '');
      cell.title = label;
      cell.tabIndex = 0;
      cell.setAttribute('role', 'button');
      cell.onclick = () => showTip(cell, { kicker: t(got ? 'how_got' : 'how_locked'), title: label, text: badgeHow(def), img: `icons/badges/${def.id}.png`, progress: progressView(def.id, state, got) });
      cell.innerHTML = `<div class="badge-icon"><img src="icons/badges/${def.id}.png" alt="" loading="lazy"></div><div class="badge-name">${esc(label)}</div>`;
      // v433: set here, not as onerror="" (the security policy forbids those).
      const img = cell.querySelector('img');
      img.onerror = () => img.replaceWith(document.createTextNode(def.icon));
      el.appendChild(cell);
    }
  },
};
