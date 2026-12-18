// Endgame Rush (js/rush.js): when a move other than the line's counts as solved.
// v385: is a move other than the line's good enough to count as solved?
// a: the player's move, b: the line's move — engine scores for the player
// (centipawns; a mate in n is 10000 - n). A draw study: whatever still holds.
// A win: a mate at most 10 moves slower than the line's, or a clear win
// (300+) not much below the line's; against a line that mates, a big win.
export function egrAccept(result, a, b) {
  if (result === 'draw') return a >= -100;
  if (a >= 9000) return b - a <= 10;   // both mates: count the moves
  if (b - a <= 50) return true;
  if (b >= 9000) return a >= 600;
  return a >= 300 && b - a <= 300;
}
