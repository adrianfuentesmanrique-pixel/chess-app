// Challenges (v299, Adrian 2026-12-05): the rules, with no DOM, no storage and
// no i18n, so they run under node --test. js/challenges.js gathers the state,
// stores what was won and draws the screen.
//
// A challenge is done once: its id goes into kv 'chDone' and stays there, so
// a number going back down never takes a reward away. A season's challenges
// can only be won between its two dates; after that they show as gone.
// The day counts come from kv 'activityLog' (js/activity-rules.js), which
// keeps the last 60 days: enough for a 30-day window and for one season.
import { dayNum } from './streak-rules.js';
import { PLACE_LEVELS, HUNT_LEVELS, MEMORY_LEVELS, FLASH_LEVELS, ARMY_LEVELS, C960_LEVELS } from './mg-levels.js';

// Every star the mini-games give: 3 a level.
export const MG_MAX_STARS = [PLACE_LEVELS, HUNT_LEVELS, MEMORY_LEVELS, FLASH_LEVELS, ARMY_LEVELS, C960_LEVELS].reduce((a, l) => a + l.length * 3, 0);

// Inclusive dates, in the player's own calendar. Invierno ends on Reyes.
// v449: Invierno nórdico (Adrian's seasons calendar, January 2027: 7-31).
// v456: Año Nuevo Lunar (February) and Primavera en Japón (March).
// `banner` is the picture the season card wears (default: the season's id).
export const SEASONS = {
  invierno: { from: '2026-12-01', to: '2027-01-06', icon: '❄️' },
  nordico: { from: '2027-01-07', to: '2027-01-31', icon: '🪓', banner: 'aurora' },
  lunar: { from: '2027-02-01', to: '2027-02-28', icon: '🏮', banner: 'farolillos' },
  japon: { from: '2027-03-01', to: '2027-03-31', icon: '🌸', banner: 'cerezos' },
};
export const seasonBanner = id => SEASONS[id]?.banner || id;

// The Profile banners. `art` = the picture is in banners/ (the rest are won
// but wait for their drawing, shown as "coming soon").
export const BANNERS = {
  gala: { art: true },
  tormenta: { art: true },
  biblioteca: { art: true },
  campeon: { art: true },
  invierno: { art: true, season: 'invierno' },
  // v389 (Adrian): the hardest feats. Pictures added in v391.
  constelacion: { art: true },
  relampago: { art: true },
  rey_final: { art: true },
  aurora: { art: true, season: 'nordico' },
  farolillos: { art: true, season: 'lunar' },
  cerezos: { art: true, season: 'japon' },
};
// v316: plain colours, free for everyone (Adrian: "white, for the light
// theme"). The default navy-blue card is "no banner" (null). The value says
// whether the card's text turns navy ('light') or stays white ('dark').
export const PLAIN_BANNERS = { c_white: 'light', c_gold: 'light', c_graphite: 'dark' };
// The icons won here: drawn ones are in AVATAR_OPTIONS (js/avatars.js),
// unlocked by their challenge. The rest show as "coming soon".
export const ICONS = ['rayo', 'torre_marfil', 'ojo_vendado', 'reloj_arena', 'estrella_polar', 'lupa', 'caballo_reno', 'peon_nieve', 'rey_mago', 'cuervo', 'lobo', 'rey_vikingo', 'cabra', 'gato_suerte', 'dragon_dorado', 'koi', 'grulla', 'samurai'];
export const ICON_ART = new Set(['rayo', 'torre_marfil', 'ojo_vendado', 'reloj_arena', 'estrella_polar', 'lupa', 'caballo_reno', 'peon_nieve', 'rey_mago', 'cuervo', 'lobo', 'rey_vikingo', 'cabra', 'gato_suerte', 'dragon_dorado', 'koi', 'grulla', 'samurai']);

const trained = d => Object.values(d || {}).some(a => a && a.n > 0);
const inSeason = (day, id) => day >= SEASONS[id].from && day <= SEASONS[id].to;
const daysWhere = (log, id, f) => Object.entries(log || {}).filter(([day, d]) => inSeason(day, id) && f(d || {})).length;
// v449: a number added up over the season's days (e.g. blindfold puzzles solved).
const sumWhere = (log, id, f) => Object.entries(log || {}).reduce((a, [day, d]) => a + (inSeason(day, id) ? (+f(d || {}) || 0) : 0), 0);
// v456: the best of one day's number over the season (e.g. a Survival score).
const maxWhere = (log, id, f) => Object.entries(log || {}).reduce((a, [day, d]) => Math.max(a, inSeason(day, id) ? (+f(d || {}) || 0) : 0), 0);
// v456: a season's list in kv chSeasonBest (unique items), counted.
const listLen = (s, id, key) => (Array.isArray(s.season?.[id]?.[key]) ? s.season[id][key].length : 0);

// The most training days inside any `span` consecutive days.
export function bestWindow(log, span = 30) {
  const days = Object.entries(log || {}).filter(([, d]) => trained(d)).map(([day]) => dayNum(day)).sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; i < days.length; i++) {
    while (days[i] - days[j] >= span) j++;
    best = Math.max(best, i - j + 1);
  }
  return best;
}

// `emoji` is what the row wears; `reward` is [kind, id].
// `go` (v357) is where it is trained: the bubble's shortcut (Challenges.go).
export const CHALLENGES = [
  { id: 'constancia', go: 'pzhub', emoji: '📅', target: 20, reward: ['banner', 'gala'], val: s => bestWindow(s.log, 30) },
  { id: 'tormenta', go: 'puzzles', emoji: '🧩', target: 300, reward: ['banner', 'tormenta'], val: s => s.solved },
  { id: 'velocista', go: 'rush5', emoji: '⚡', target: 35, reward: ['icon', 'rayo'], val: s => s.rush5 },
  { id: 'finales', go: 'endings', emoji: '🏁', target: 6, reward: ['icon', 'torre_marfil'], val: s => s.endgames },
  { id: 'repertorio', go: 'trainer', emoji: '📖', target: 5, reward: ['banner', 'biblioteca'], val: s => s.openings1400 },
  { id: 'ciegas', go: 'blind', emoji: '🙈', target: 25, reward: ['icon', 'ojo_vendado'], val: s => s.blind },
  { id: 'plan', go: 'plan', emoji: '🗒️', target: 4, reward: ['icon', 'reloj_arena'], val: s => s.planWeeks },
  { id: 'misiones', go: 'home', emoji: '🎯', target: 14, reward: ['icon', 'estrella_polar'], val: s => s.bestMissions },
  { id: 'analista', go: 'play', emoji: '🔍', target: 10, reward: ['icon', 'lupa'], val: s => s.analyzed },
  { id: 'campeon', go: 'pzhub', emoji: '👑', target: 2500, reward: ['banner', 'campeon'], val: s => s.maxElo },
  // v389: every star of every mini-game; 40 in a 3-minute Puzzle Rush; 30 in a
  // 3-minute Endgame Rush.
  { id: 'constelacion', go: 'minigames', emoji: '🌌', target: MG_MAX_STARS, reward: ['banner', 'constelacion'], val: s => s.mgStars || 0 },
  { id: 'relampago', go: 'rush3', emoji: '⚡', target: 40, reward: ['banner', 'relampago'], val: s => s.rush3 || 0 },
  { id: 'rey_final', go: 'egrush3', emoji: '🏁', target: 30, reward: ['banner', 'rey_final'], val: s => s.egRush3 || 0 },
  // Invierno
  { id: 'inv_20', go: 'puzzles', season: 'invierno', emoji: '❄️', target: 7, reward: ['banner', 'invierno'], val: s => daysWhere(s.log, 'invierno', d => (d.puzzle?.ok || 0) >= 20) },
  { id: 'inv_12', go: 'pzhub', season: 'invierno', emoji: '🦌', target: 12, reward: ['icon', 'caballo_reno'], val: s => daysWhere(s.log, 'invierno', trained) },
  { id: 'inv_nieve', go: 'rush3', season: 'invierno', emoji: '⛄', target: 25, reward: ['icon', 'peon_nieve'], val: s => s.season?.invierno?.rush3 || 0 },
  { id: 'inv_reyes', go: 'endings', season: 'invierno', emoji: '👑', target: 5, reward: ['icon', 'rey_mago'], val: s => daysWhere(s.log, 'invierno', d => (d.endgame?.ok || 0) >= 1) },
  // Invierno nórdico (v449): easy, medium, hard (the special-edition king), legendary (the banner).
  { id: 'nor_cuervo', go: 'blind', season: 'nordico', emoji: '🪶', target: 8, reward: ['icon', 'cuervo'], val: s => sumWhere(s.log, 'nordico', d => d.blind?.ok) },
  { id: 'nor_lobo', go: 'endings', season: 'nordico', emoji: '🐺', target: 6, reward: ['icon', 'lobo'], val: s => (s.season?.nordico?.pawnWins || []).length },
  { id: 'nor_rey', go: 'rush3', season: 'nordico', emoji: '🛡️', target: 22, reward: ['icon', 'rey_vikingo'], val: s => s.season?.nordico?.rush3 || 0 },
  { id: 'nor_aurora', go: 'pzhub', season: 'nordico', emoji: '🌌', target: 20, reward: ['banner', 'aurora'], val: s => daysWhere(s.log, 'nordico', trained) },
  // Año Nuevo Lunar (v456). `theme`: the puzzle theme Challenges.notePuzzle counts for it.
  { id: 'lny_cabra', go: 'daily', season: 'lunar', emoji: '🐐', target: 5, reward: ['icon', 'cabra'], val: s => listLen(s, 'lunar', 'daily') },
  { id: 'lny_gato', go: 'th_fork', season: 'lunar', theme: 'fork', emoji: '🐱', target: 30, reward: ['icon', 'gato_suerte'], val: s => listLen(s, 'lunar', 'th_fork') },
  { id: 'lny_dragon', go: 'survival', season: 'lunar', emoji: '🐉', target: 25, reward: ['icon', 'dragon_dorado'], val: s => maxWhere(s.log, 'lunar', d => d.survival?.best) },
  { id: 'lny_farolillos', go: 'puzzles', season: 'lunar', emoji: '🏮', target: 200, reward: ['banner', 'farolillos'], val: s => sumWhere(s.log, 'lunar', d => d.puzzle?.ok) },
  // Primavera en Japón (v456). Strong club = engine level 4 (js/engine.js LEVELS).
  { id: 'jap_koi', go: 'coords', season: 'japon', emoji: '🎏', target: 20, reward: ['icon', 'koi'], val: s => s.season?.japon?.coordFind || 0 },
  { id: 'jap_grulla', go: 'path', season: 'japon', emoji: '🕊️', target: 6, reward: ['icon', 'grulla'], val: s => listLen(s, 'japon', 'path') },
  { id: 'jap_samurai', go: 'th_skewer', season: 'japon', theme: 'skewer', emoji: '⚔️', target: 40, reward: ['icon', 'samurai'], val: s => listLen(s, 'japon', 'th_skewer') },
  { id: 'jap_cerezos', go: 'play', season: 'japon', emoji: '🌸', target: 1, reward: ['banner', 'cerezos'], val: s => ((s.season?.japon?.engine ?? -1) >= 4 ? 1 : 0) },
];

// 'soon' before its season, 'open' during it (or always), 'gone' after it.
export function seasonState(id, today) {
  if (!id) return 'open';
  const s = SEASONS[id];
  return today < s.from ? 'soon' : today > s.to ? 'gone' : 'open';
}
export const activeSeason = today => Object.keys(SEASONS).find(id => seasonState(id, today) === 'open') || null;
export const daysLeft = (id, today) => dayNum(SEASONS[id].to) - dayNum(today) + 1;

// Every challenge as the screen shows it, plus the ones just won.
// `done` = kv chDone { id: ms }.
export function evaluate(state, done, today) {
  const rows = [], won = [];
  for (const c of CHALLENGES) {
    const when = seasonState(c.season, today);
    const v = Math.max(0, Math.floor(+c.val(state) || 0));
    let ok = !!done?.[c.id];
    if (!ok && when === 'open' && v >= c.target) { ok = true; won.push(c); }
    rows.push({ c, value: Math.min(v, c.target), pct: Math.min(100, Math.round(v / c.target * 100)), done: ok, when });
  }
  return { rows, won };
}

// The rewards a player holds, from kv chDone.
export function owned(done) {
  const banners = [], icons = [];
  for (const c of CHALLENGES) if (done?.[c.id]) (c.reward[0] === 'banner' ? banners : icons).push(c.reward[1]);
  return { banners, icons };
}

// The banner to draw: the chosen one, if it is held and drawn.
export function bannerToShow(bannerId, done) {
  if (PLAIN_BANNERS[bannerId]) return bannerId;
  return bannerId && BANNERS[bannerId]?.art && owned(done).banners.includes(bannerId) ? bannerId : null;
}
