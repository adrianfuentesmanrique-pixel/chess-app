// The rating arithmetic of a rated puzzle, in one place. Imports nothing, so it
// runs under plain Node (tests/unit/elo.test.js) as well as in the app.
//
// Used by Puzzles (js/app.js recordResult, for the rating and for each theme's)
// and by Sealed Moves (js/calc.js calcPay). Blindfold has its own in
// js/blind-elo.js: its normal K is 32 and it pays by the seconds of the look.
//
//  - The first 10 rated attempts calibrate fast (K 192), so a strong player
//    starting low is not ground slowly through puzzles far below their level;
//    after that K is 24.
//  - The fast start cannot carry anyone past 2400 (2200 from 2026-10-22, when
//    ten lucky wins took new players far too high; 2400 from 2026-12-09, with
//    the start by level below). Above that the rating is only earned at the
//    normal K, against puzzles that get harder as it climbs.
//  - The start depends on the level picked on the welcome screen (Adrian,
//    2026-12-09): a strong player starts higher, so climbs FASTER, but the
//    same ceiling holds for everyone, so not FURTHER.
//  - The rating never goes under 600.

export const ELO_FLOOR = 600;
export const ELO_K = 24;
export const ELO_FAST_K = 192;
export const ELO_FAST_ATTEMPTS = 10;
export const ELO_FAST_CEILING = 2400;
export const ELO_START = 1200;
export const START_ELO = { beginner: 1200, intermediate: 1350, expert: 1500, master: 1600 };

// The rating once the welcome screen's level is applied, or null when it does
// not apply: an unknown level, or the first 10 rated attempts already over.
// A player part-way through them keeps what they won or lost: the level's
// head start is added on top.
export function startElo(level, elo, attemptCount) {
  if (!(level in START_ELO) || attemptCount >= ELO_FAST_ATTEMPTS) return null;
  return Math.max(ELO_FLOOR, Math.min(ELO_FAST_CEILING, elo + START_ELO[level] - ELO_START));
}

// `attemptCount` is how many rated attempts came BEFORE this one.
export const eloK = attemptCount => (attemptCount < ELO_FAST_ATTEMPTS ? ELO_FAST_K : ELO_K);

// The share of the point a player rated `elo` is expected to take from a
// puzzle rated `rating`.
export const eloExpected = (elo, rating) => 1 / (1 + Math.pow(10, (rating - elo) / 400));

// The rating after one attempt. `factor` scales what the attempt moves (Sealed
// Moves: 1.25 for a perfect solve, 0.5 for a solve with a hint); 1 is Puzzles.
// During the fast start the result is held at the ceiling; a rating already
// above it (from the cloud, say) is never pulled down by a win.
export function eloAfter({ elo, rating, win, attemptCount, factor = 1 }) {
  let next = Math.max(ELO_FLOOR, elo + eloK(attemptCount) * factor * ((win ? 1 : 0) - eloExpected(elo, rating)));
  if (attemptCount < ELO_FAST_ATTEMPTS) next = Math.min(next, Math.max(elo, ELO_FAST_CEILING));
  return next;
}
