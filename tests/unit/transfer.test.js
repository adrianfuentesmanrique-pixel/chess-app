import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grow, ahead, mergeKv, newGames, packFile, unpackFile, joinLists, movable, movableLocal, isBackupFile } from '../../js/transfer-rules.js';

const day = ok => ({ puzzle: { n: ok + 2, ok, miss: 2, draw: 0 } });

test('the days of a season come back and today is not lowered (the 2.0.1 update)', () => {
  const chrome = { '2026-12-15': day(20), '2026-12-16': day(24), '2026-12-18': day(21) };
  const app = { '2026-12-18': day(3), '2026-12-19': day(5) };
  const m = mergeKv({ activityLog: app }, { activityLog: chrome }).activityLog;
  assert.deepEqual(Object.keys(m).sort(), ['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-19']);
  assert.equal(m['2026-12-18'].puzzle.ok, 21);
  assert.equal(m['2026-12-19'].puzzle.ok, 5);
});
test('only what is ahead is sent to the account', () => {
  assert.deepEqual(ahead({ a: day(5), b: day(1) }, { a: day(5), b: day(9) }), undefined);
  assert.deepEqual(ahead({ a: { n: 3, ok: 2 } }, { a: { n: 3, ok: 1 } }), { a: { ok: 2 } });
  assert.deepEqual(ahead({ x: [3, 0] }, { x: [1, 2] }), { x: [3, 2] });
  assert.equal(ahead(null, 4), undefined);
  assert.equal(ahead(4, null), 4);
});
test('grow never lowers, either way round', () => {
  const a = { p: { n: 4 }, l: [1, 3] }, b = { p: { n: 9, best: 2 }, l: [2, 0, 1] };
  assert.deepEqual(grow(a, b), { p: { n: 9, best: 2 }, l: [2, 3, 1] });
  assert.deepEqual(grow(b, a), grow(a, b));
});
test('signed in, the account\'s keys are left alone; a setting made here stays', () => {
  const r = mergeKv({ puzzleElo: 1500, baseSort: 'az' }, { puzzleElo: 1300, baseSort: 'old', libStudy: { l: 1 }, pushSubId: 'x' }, { accountKeys: ['puzzleElo'] });
  assert.deepEqual(r, { libStudy: { l: 1 } });
});
test('signed in, a rating played on a later day in the file comes in (RayosyCentellas, 2026-12-22)', () => {
  const acc = { accountKeys: ['puzzleElo', 'puzzleEloHistory', 'puzzleAttemptCount', 'blindfoldElo', 'blindfoldEloHistory', 'streakCount', 'streakLastDate'] };
  const here = { puzzleElo: 2506, puzzleEloHistory: [{ date: '2026-12-09', value: 2395 }, { date: '2026-12-17', value: 2506 }], puzzleAttemptCount: 136,
    blindfoldElo: 2521, blindfoldEloHistory: [{ date: '2026-12-17', value: 2521 }], streakCount: 0, streakLastDate: '2026-12-17', bestStreak: 9 };
  const file = { puzzleElo: 2647, puzzleEloHistory: [{ date: '2026-12-17', value: 2506 }, { date: '2026-12-20', value: 2647 }], puzzleAttemptCount: 120,
    blindfoldElo: 2400, blindfoldEloHistory: [{ date: '2026-12-10', value: 2400 }], streakCount: 3, streakLastDate: '2026-12-20', bestStreak: 9 };
  const r = mergeKv(here, file, acc);
  assert.equal(r.puzzleElo, 2647);
  assert.deepEqual(r.puzzleEloHistory.map(e => e.date), ['2026-12-09', '2026-12-17', '2026-12-20']);
  assert.equal(r.puzzleAttemptCount, undefined);   // the account's 136 is higher: kept
  assert.equal(r.blindfoldElo, undefined);          // the file's blindfold is older: the account's stays
  assert.equal(r.streakCount, 3); assert.equal(r.streakLastDate, '2026-12-20');
  assert.deepEqual(mergeKv({ ...here, ...r }, file, acc), {});   // twice: nothing more
});
test('signed out, the rating comes from whoever played more', () => {
  const file = { puzzleAttemptCount: 900, puzzleElo: 1700, bestStreak: 40, streakCount: 18, streakLastDate: '2026-12-18' };
  const r = mergeKv({ puzzleAttemptCount: 2, puzzleElo: 1200 }, file);
  assert.equal(r.puzzleElo, 1700); assert.equal(r.puzzleAttemptCount, 900);
  assert.equal(r.streakCount, 18); assert.equal(r.bestStreak, 40);
  assert.equal(mergeKv(file, { puzzleAttemptCount: 2, puzzleElo: 1200 }).puzzleElo, undefined);
});
test('a mission run carried on after the update is one run', () => {
  const r = mergeKv({ dailyMissionStreak: 1, dailyMissionLastCompleteDate: '2026-12-19' }, { dailyMissionStreak: 12, dailyMissionLastCompleteDate: '2026-12-18', bestDailyMissionStreak: 12 }, { accountKeys: ['streakCount'] });
  assert.equal(r.dailyMissionStreak, 13);
});
test('merging the same file twice changes nothing the second time', () => {
  const file = { activityLog: { '2026-12-15': day(20) }, puzzleMistakes: [{ id: 'a' }], guessBest: { g1: 80 }, baseSort: 'az' };
  const once = mergeKv({}, file);
  assert.deepEqual(mergeKv(once, file), {});
});
test('games already here are not added again; two equal ones stay two', () => {
  const g = { white: 'A', black: 'B', date: '', result: '*', pgn: '1. e4 e5' };
  assert.equal(newGames([g], [{ ...g, pgn: '1. e4\ne5 ' }]).length, 0);
  assert.equal(newGames([g], [g, g]).length, 1);
  assert.equal(joinLists([{ id: 1 }], [{ id: 1 }, { id: 2 }]).length, 2);
});
test('secrets and one-phone keys stay behind', () => {
  assert.equal(movableLocal('ctc-lichess-token'), false);
  assert.equal(movableLocal('ctc-app-width'), false);
  assert.equal(movableLocal('lang'), true);
  assert.equal(movable('puzzleBand3'), false);
  assert.equal(movable('activityLog'), true);
});
test('the file: everything in, everything out, and a cut one is refused', async () => {
  const pdf = new Blob([new Uint8Array(5000).fill(7)]);
  const f = packFile({ uid: null }, [{ kind: 'kv', data: { ñ: 'á♞' } }, { kind: 'book', meta: { name: 'Silman', type: 'application/pdf' }, blob: pdf }]);
  assert.ok(await isBackupFile(f));
  const { parts } = await unpackFile(f);
  assert.deepEqual(JSON.parse(await parts[0].blob.text()), { ñ: 'á♞' });
  assert.equal(parts[1].blob.size, 5000); assert.equal(parts[1].meta.name, 'Silman');
  await assert.rejects(unpackFile(f.slice(0, f.size - 10)), /incomplete/);
  await assert.rejects(unpackFile(new Blob(['{"bases":[]}'])), /not-backup/);
});
