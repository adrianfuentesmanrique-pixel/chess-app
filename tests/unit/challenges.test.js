import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestWindow, evaluate, owned, bannerToShow, seasonState, activeSeason, daysLeft, CHALLENGES, seasonBanner, BANNERS, ICON_ART } from '../../js/challenge-rules.js';

const base = { log: {}, solved: 0, rush5: 0, endgames: 0, openings1400: 0, blind: 0, planWeeks: 0, bestMissions: 0, analyzed: 0, maxElo: 1200, season: {} };
const day = (d, area = 'puzzle', ok = 1) => ({ [d]: { [area]: { n: ok || 1, ok } } });

test('training days inside 30 days: the best window counts', () => {
  const log = {};
  for (let i = 1; i <= 20; i++) Object.assign(log, day(`2026-11-${String(i).padStart(2, '0')}`));
  assert.equal(bestWindow(log, 30), 20);
  Object.assign(log, day('2026-12-25'));     // far away: its own window
  assert.equal(bestWindow(log, 30), 20);
  assert.equal(bestWindow({ '2026-11-01': {} }, 30), 0);   // nothing played that day
});

test('the seasons open, close and count down (Invierno ends on Reyes)', () => {
  assert.equal(seasonState('invierno', '2026-11-30'), 'soon');
  assert.equal(seasonState('invierno', '2026-12-05'), 'open');
  assert.equal(seasonState('invierno', '2027-01-06'), 'open');
  assert.equal(seasonState('invierno', '2027-01-07'), 'gone');
  assert.equal(activeSeason('2027-02-01'), 'lunar');
  assert.equal(daysLeft('invierno', '2027-01-06'), 1);
});

test('a challenge is won once, and a season one only in its season', () => {
  const log = {};
  for (let i = 1; i <= 7; i++) Object.assign(log, day(`2026-12-0${i}`, 'puzzle', 20));
  const s = { ...base, log, solved: 300 };
  const a = evaluate(s, {}, '2026-12-08');
  assert.deepEqual(a.won.map(c => c.id).sort(), ['inv_20', 'tormenta']);
  // Already won: not again, and still done if the number drops.
  const b = evaluate({ ...base }, { tormenta: 1, inv_20: 1 }, '2026-12-08');
  assert.equal(b.won.length, 0);
  assert.ok(b.rows.find(r => r.c.id === 'tormenta').done);
  // After the season: the days are still there but it can no longer be won.
  const c = evaluate(s, {}, '2027-01-07');
  assert.deepEqual(c.won.map(x => x.id), ['tormenta']);
  assert.equal(c.rows.find(r => r.c.id === 'inv_20').when, 'gone');
  // Days outside the season do not count for it.
  const d = evaluate({ ...base, log: Object.assign({}, ...[1, 2, 3, 4, 5, 6, 7].map(i => day(`2026-11-1${i}`, 'puzzle', 20))) }, {}, '2026-12-08');
  assert.equal(d.rows.find(r => r.c.id === 'inv_20').value, 0);
});

test('progress is capped at the goal, rewards follow what was won', () => {
  const r = evaluate({ ...base, maxElo: 2800 }, {}, '2026-12-08').rows.find(x => x.c.id === 'campeon');
  assert.equal(r.value, 2500); assert.equal(r.pct, 100);
  assert.deepEqual(owned({ campeon: 1, velocista: 1 }), { banners: ['campeon'], icons: ['rayo'] });
  // A banner shows only when held AND drawn.
  assert.equal(bannerToShow('invierno', { inv_20: 1 }), 'invierno');
  assert.equal(bannerToShow('invierno', {}), null);
  assert.equal(bannerToShow('campeon', { campeon: 1 }), 'campeon');
  assert.equal(bannerToShow('nada', { campeon: 1 }), null);
  // v316: the plain colours are free.
  assert.equal(bannerToShow('c_white', {}), 'c_white');
  assert.equal(bannerToShow('c_graphite', {}), 'c_graphite');
  assert.equal(new Set(CHALLENGES.map(c => c.id)).size, CHALLENGES.length);
});

test('v389: the three new banners are won by their feats', async () => {
  const { CHALLENGES, MG_MAX_STARS } = await import('../../js/challenge-rules.js');
  const by = id => CHALLENGES.find(c => c.id === id);
  assert.ok(MG_MAX_STARS > 50);
  assert.equal(by('constelacion').val({ mgStars: MG_MAX_STARS }) >= by('constelacion').target, true);
  assert.equal(by('relampago').val({ rush3: 39 }) >= by('relampago').target, false);
  assert.equal(by('rey_final').val({ egRush3: 30 }) >= by('rey_final').target, true);
});

test('v449: Invierno nórdico runs 7-31 January 2027 with its four missions', () => {
  assert.equal(activeSeason('2027-01-06'), 'invierno');
  assert.equal(activeSeason('2027-01-07'), 'nordico');
  assert.equal(activeSeason('2027-01-31'), 'nordico');
  assert.equal(activeSeason('2027-02-01'), 'lunar');
  assert.equal(daysLeft('nordico', '2027-01-07'), 25);
  const log = {};
  for (let i = 1; i <= 20; i++) Object.assign(log, day(`2027-01-${String(i + 7).padStart(2, '0')}`, 'blind', i <= 4 ? 2 : 0));
  Object.assign(log, day('2027-01-05', 'blind', 9));   // Invierno's days do not count
  const s = { ...base, log, season: { nordico: { rush3: 22, pawnWins: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] } } };
  const r = evaluate(s, {}, '2027-01-28');
  assert.deepEqual(r.won.filter(c => c.season).map(c => c.id).sort(), ['nor_aurora', 'nor_cuervo', 'nor_lobo', 'nor_rey']);
  assert.equal(r.rows.find(x => x.c.id === 'nor_cuervo').value, 8);
  assert.deepEqual(owned({ nor_aurora: 1, nor_rey: 1 }), { banners: ['aurora'], icons: ['rey_vikingo'] });
  assert.equal(bannerToShow('aurora', { nor_aurora: 1 }), 'aurora');
  // Not before it opens.
  assert.equal(evaluate(s, {}, '2027-01-06').won.filter(c => c.season === 'nordico').length, 0);
});

test('v456: Año Nuevo Lunar (February) and Primavera en Japón (March) with their missions', () => {
  assert.equal(activeSeason('2027-01-31'), 'nordico');
  assert.equal(activeSeason('2027-02-28'), 'lunar');
  assert.equal(activeSeason('2027-03-01'), 'japon');
  assert.equal(activeSeason('2027-03-31'), 'japon');
  assert.equal(activeSeason('2027-04-01'), null);
  // The season card wears the season's banner (nordico has no picture of its own).
  assert.equal(seasonBanner('nordico'), 'aurora');
  assert.equal(seasonBanner('invierno'), 'invierno');
  for (const id of ['lunar', 'japon', 'nordico', 'invierno']) assert.ok(BANNERS[seasonBanner(id)]?.art, id);
  // Every season reward is drawn.
  for (const c of CHALLENGES.filter(x => x.season)) assert.ok(c.reward[0] === 'banner' ? BANNERS[c.reward[1]]?.art : ICON_ART.has(c.reward[1]), c.id);
  // February: daily puzzle days, fork puzzles, Survival best, 200 puzzles.
  const log = {};
  for (let i = 1; i <= 20; i++) Object.assign(log, day(`2027-02-${String(i).padStart(2, '0')}`, 'puzzle', 10));
  Object.assign(log, day('2027-01-30', 'puzzle', 50));          // January does not count
  log['2027-02-10'].survival = { n: 1, best: 25 };
  const lny = { ...base, log, season: { lunar: { daily: ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05'], th_fork: Array.from({ length: 30 }, (_, i) => 'f' + i) } } };
  const r = evaluate(lny, {}, '2027-02-20');
  assert.deepEqual(r.won.filter(c => c.season).map(c => c.id).sort(), ['lny_cabra', 'lny_dragon', 'lny_farolillos', 'lny_gato']);
  log['2027-02-10'].survival.best = 24;
  log['2027-02-20'].puzzle.ok = 9;
  const r2 = evaluate({ ...lny, log, season: { lunar: { daily: ['a'], th_fork: ['f'] } } }, {}, '2027-02-20');
  assert.equal(r2.won.filter(c => c.season).length, 0);
  assert.equal(r2.rows.find(x => x.c.id === 'lny_farolillos').value, 199);
  // March: Find the square 20, 6 path levels, 40 skewers, Strong club (level 4) beaten.
  const jap = { ...base, season: { japon: { coordFind: 20, path: ['a:0', 'a:1', 'a:2', 'b:0', 'b:1', 'b:2'], th_skewer: Array.from({ length: 40 }, (_, i) => 's' + i), engine: 4 } } };
  assert.deepEqual(evaluate(jap, {}, '2027-03-15').won.filter(c => c.season).map(c => c.id).sort(), ['jap_cerezos', 'jap_grulla', 'jap_koi', 'jap_samurai']);
  const weak = { ...base, season: { japon: { coordFind: 19, engine: 3 } } };
  assert.equal(evaluate(weak, {}, '2027-03-15').won.filter(c => c.season).length, 0);
  // Before February nothing of it can be won.
  assert.equal(evaluate(lny, {}, '2027-01-31').won.filter(c => c.season === 'lunar').length, 0);
  assert.deepEqual(owned({ lny_dragon: 1, jap_cerezos: 1 }), { banners: ['cerezos'], icons: ['dragon_dorado'] });
});
