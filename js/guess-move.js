// "Adivina la jugada" (v290, Adrian's premium list item 6): play a famous
// game from the winner's side and guess each of their moves. The master's
// move: 3 points (1 after a hint). Another move the engine finds as good:
// 1 point (0 after a hint). Anything else: 0, and the master's move is shown.
// Pure; the screen is js/guess-move-ui.js, the games js/classic-games.js.
import { Chess } from '../vendor/chess.js';

export const POINTS = { exact: 3, exactHint: 1, good: 1, goodHint: 0, miss: 0 };

// A game's plies: [{fen (before), san, uci, color, guess}] — `guess` for the
// moves of `side` from ply `from` on.
export function plies(game) {
  const c = new Chess();
  const out = [];
  const sans = game.moves.replace(/\d+\.(\.\.)?\s*/g, '').trim().split(/\s+/);
  sans.forEach((san, i) => {
    const fen = c.fen(), color = c.turn();
    const m = c.move(san);
    out.push({ fen, san: m.san, uci: m.from + m.to + (m.promotion || ''), color, guess: color === game.side && i >= game.from });
  });
  return out;
}

export const maxScore = list => list.filter(p => p.guess).length * POINTS.exact;

// How a guess scores: 'exact' | 'good' | 'miss', with or without a hint.
export function scoreOf(kind, hinted) {
  if (kind === 'exact') return hinted ? POINTS.exactHint : POINTS.exact;
  if (kind === 'good') return hinted ? POINTS.goodHint : POINTS.good;
  return POINTS.miss;
}

// The verdict for a share of the points (0–1).
export function grade(share) {
  if (share >= 0.85) return 'gm';
  if (share >= 0.65) return 'master';
  if (share >= 0.45) return 'club';
  return 'keep';
}
