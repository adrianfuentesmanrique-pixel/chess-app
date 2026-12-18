import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badgeProgress } from '../../js/badge-progress.js';

const s = {
  puzzlesSolved: 137, themeCounts: { fork: 12 }, bestStreak: 40, bestDailyMissionStreak: 3,
  endgameConverted: { rook: true }, openingCount: 2, firstImportDone: true, firstEngineUsed: false,
  rushBest180: 26, rushBest300: 55, engineLevelsBeaten: { 0: true, 2: true },
};

test('counted trophies: how many of how many, never past the goal', () => {
  assert.deepEqual(badgeProgress('puz_200', s, 8), { have: 137, need: 200 });
  assert.deepEqual(badgeProgress('puz_50', s, 8), { have: 50, need: 50 });
  assert.deepEqual(badgeProgress('theme_fork', s, 8), { have: 12, need: 50 });
  assert.deepEqual(badgeProgress('theme_pin', s, 8), { have: 0, need: 50 });
  assert.deepEqual(badgeProgress('streak_90', s, 8), { have: 40, need: 90 });
  assert.deepEqual(badgeProgress('daily_7', s, 8), { have: 3, need: 7 });
  assert.deepEqual(badgeProgress('opening_3', s, 8), { have: 2, need: 3 });
  assert.deepEqual(badgeProgress('rush3_30', s, 8), { have: 26, need: 30 });
  assert.deepEqual(badgeProgress('rush5_50', s, 8), { have: 50, need: 50 });
  assert.deepEqual(badgeProgress('beat_engine_all', s, 8), { have: 2, need: 8 });
});

test('yes/no trophies are 0 or 1 of 1', () => {
  assert.deepEqual(badgeProgress('endgame_rook', s, 8), { have: 1, need: 1 });
  assert.deepEqual(badgeProgress('endgame_queen', s, 8), { have: 0, need: 1 });
  assert.deepEqual(badgeProgress('first_import', s, 8), { have: 1, need: 1 });
  assert.deepEqual(badgeProgress('first_engine', s, 8), { have: 0, need: 1 });
  assert.deepEqual(badgeProgress('beat_engine_2', s, 8), { have: 1, need: 1 });
  assert.deepEqual(badgeProgress('beat_engine_1', s, 8), { have: 0, need: 1 });
  assert.equal(badgeProgress('mystery', s, 8), null);
});

test('v389: Endgame Rush and mini-game trophies', () => {
  const s = { egRushBest180: 18, egRushBest300: 0, mg: { total: 61, games: { hunt: { have: 30, need: 33 } } } };
  assert.deepEqual(badgeProgress('egr3_20', s), { have: 18, need: 20 });
  assert.deepEqual(badgeProgress('egr5_25', s), { have: 0, need: 25 });
  assert.deepEqual(badgeProgress('mg_all_hunt', s), { have: 30, need: 33 });
  assert.deepEqual(badgeProgress('mg_stars_50', s), { have: 50, need: 50 });
});
