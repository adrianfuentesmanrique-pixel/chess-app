// v316 (Adrian: "when we click an achievement, add how much is our progress, or
// how much is missing"). How far the player is toward one trophy, from the
// state Badges.gatherState() builds. Pure, so it is tested
// (tests/unit/badge-progress.test.js). { have, need }: have never passes need;
// need 1 means a yes/no trophy (shown as "not yet", not as 0/1). null = unknown.
export function badgeProgress(id, s, levelCount) {
  const n = +String(id).split('_').pop();
  const m = (have, need) => ({ have: Math.max(0, Math.min(+have || 0, need)), need });
  const yes = v => m(v ? 1 : 0, 1);
  if (/^puz_\d+$/.test(id)) return m(s.puzzlesSolved, n);
  if (id.startsWith('theme_')) return m(s.themeCounts?.[id.slice(6)] ?? 0, 50);
  if (/^streak_\d+$/.test(id)) return m(s.bestStreak, n);
  if (/^daily_\d+$/.test(id)) return m(s.bestDailyMissionStreak, n);
  if (id.startsWith('endgame_')) return yes(s.endgameConverted?.[id.slice(8)]);
  if (/^opening_\d+$/.test(id)) return m(s.openingCount, n);
  if (id === 'first_import') return yes(s.firstImportDone);
  if (id === 'first_engine') return yes(s.firstEngineUsed);
  if (id === 'beat_engine_all') {
    const beaten = Array.from({ length: levelCount }, (_, i) => !!s.engineLevelsBeaten?.[i]).filter(Boolean).length;
    return m(beaten, levelCount);
  }
  if (/^beat_engine_\d+$/.test(id)) return yes(s.engineLevelsBeaten?.[n]);
  const rush = String(id).match(/^rush(\d)_(\d+)$/);
  if (rush) return m(s[rush[1] === '3' ? 'rushBest180' : 'rushBest300'], +rush[2]);
  const egr = String(id).match(/^egr(\d)_(\d+)$/);
  if (egr) return m(s[egr[1] === '3' ? 'egRushBest180' : 'egRushBest300'], +egr[2]);
  if (String(id).startsWith('mg_all_')) { const g = s.mg?.games?.[id.slice(7)]; return g ? m(g.have, g.need) : null; }
  if (id === 'mg_stars_50') return m(s.mg?.total, 50);
  return null;
}
