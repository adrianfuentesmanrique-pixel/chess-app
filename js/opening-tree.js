// "Mi árbol" (v288, Adrian's premium list item 4): my openings as a tree —
// in each position, the moves I play and the moves played against me, how
// often, and how I score. Adrian, 2026-12-02: the most frequent move is MY
// move (the main one); a move the engine finds wrong gets its sign (?? ? ?!),
// and a better one shows with "!". Practice: the opponent plays what I meet
// most (by frequency), I must play my usual move.
// Pure: games in, numbers out. The screen is js/opening-tree-ui.js.
import { Chess } from '../vendor/chess.js';
import { mainLine } from './game-report.js';

export const MAX_PLY = 24;   // twelve moves each: the opening
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// A position without the move counters: transpositions meet in one node.
export const keyOf = fen => fen.split(' ').slice(0, 4).join(' ');

// games: [{pgn, color, outcome}] → Map(key → Map(san → {san, uci, n, w, d, l})).
// Only my games with `color`, from the normal start, the first MAX_PLY plies.
export function buildTree(games, color, maxPly = MAX_PLY) {
  const tree = new Map();
  for (const g of games) {
    if (g.color !== color || !['win', 'draw', 'loss'].includes(g.outcome)) continue;
    let line;
    try { line = mainLine(g.pgn); } catch { continue; }
    if (line.startFen && keyOf(line.startFen) !== keyOf(START)) continue;
    const c = new Chess();
    for (let i = 0; i < Math.min(maxPly, line.sans.length); i++) {
      const k = keyOf(c.fen());
      let m;
      try { m = c.move(line.sans[i]); } catch { break; }
      const node = tree.get(k) || new Map();
      tree.set(k, node);
      const e = node.get(m.san) || { san: m.san, uci: m.from + m.to + (m.promotion || ''), n: 0, w: 0, d: 0, l: 0 };
      e.n++;
      e[g.outcome === 'win' ? 'w' : g.outcome === 'draw' ? 'd' : 'l']++;
      node.set(m.san, e);
    }
  }
  return tree;
}

// The moves played in `fen`, most played first, with my score (0–1).
export function movesAt(tree, fen) {
  const node = tree.get(keyOf(fen));
  if (!node) return [];
  return [...node.values()].map(e => ({ ...e, pct: (e.w + e.d / 2) / e.n }))
    .sort((a, b) => b.n - a.n || b.pct - a.pct || a.san.localeCompare(b.san));
}

// A reply I meet often and score badly against: at least 3 games, under 40 %.
export const isWeak = r => r.n >= 3 && r.pct < 0.4;

// Games in the tree (the moves from the start position).
export const gamesIn = tree => movesAt(tree, START).reduce((n, r) => n + r.n, 0);

// A line to practise: my most frequent move on my turns, the opponent's by
// how often I met each (rnd picks). Ends on my move. → [{fen, san, uci, mine}].
export function practiceLine(tree, color, rnd = Math.random, maxPly = MAX_PLY) {
  const c = new Chess();
  const out = [];
  while (out.length < maxPly) {
    const rows = movesAt(tree, c.fen());
    if (!rows.length) break;
    const mine = c.turn() === color;
    let pick = rows[0];
    if (!mine) {
      let x = rnd() * rows.reduce((s, r) => s + r.n, 0);
      pick = rows.find(r => (x -= r.n) < 0) || rows[0];
    }
    out.push({ fen: c.fen(), san: pick.san, uci: pick.uci, mine });
    c.move(pick.san);
  }
  while (out.length && !out[out.length - 1].mine) out.pop();
  return out;
}

// The sign of a move from what it cost (centipawns, the mover's side).
export const signOf = loss => (loss >= 300 ? '??' : loss >= 100 ? '?' : loss >= 50 ? '?!' : '');
