// Mini-games (Play tab): the rules, with no screen in them, so the unit tests
// can check every level (tests/unit/minigames.test.js).
//
// A square is its name, 'a1'..'h8'. Inside, a square is an index 0..63:
// file + 8 * rank, a1 = 0, h8 = 63.

export const FILES = 'abcdefgh';
export const idx = s => FILES.indexOf(s[0]) + 8 * (+s[1] - 1);
export const name = i => FILES[i % 8] + (Math.floor(i / 8) + 1);
const fr = i => [i % 8, Math.floor(i / 8)];
const on = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;

const STEPS = {
  n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
  k: [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]],
};
const RAYS = {
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
};
RAYS.q = [...RAYS.r, ...RAYS.b];

// Where a piece on `from` reaches. A line stops at the first square in
// `blocked` (that square included when `includeBlocker`, as an attack does).
// `allowed`, when given, is the only squares there are (a smaller board).
export function reach(type, from, { blocked = new Set(), includeBlocker = true, allowed = null } = {}) {
  const [f0, r0] = fr(from), out = [];
  const ok = (f, r) => on(f, r) && (!allowed || allowed.has(f + 8 * r));
  if (STEPS[type]) {
    for (const [df, dr] of STEPS[type]) if (ok(f0 + df, r0 + dr)) out.push(f0 + df + 8 * (r0 + dr));
    return out;
  }
  for (const [df, dr] of RAYS[type]) {
    for (let f = f0 + df, r = r0 + dr; ok(f, r); f += df, r += dr) {
      const i = f + 8 * r;
      if (blocked.has(i)) { if (includeBlocker) out.push(i); break; }
      out.push(i);
    }
  }
  return out;
}

// ── Placement: "none attacks another", or "together they cover the board" ──

// The pieces (indices) that attack another of the same set.
export function conflicts(type, squares) {
  const set = new Set(squares), bad = new Set();
  for (const s of squares) {
    for (const t of reach(type, s, { blocked: set })) if (set.has(t)) { bad.add(s); bad.add(t); }
  }
  return bad;
}

// Every square a piece stands on or attacks (lines stop at another piece).
export function covered(type, squares) {
  const set = new Set(squares), out = new Set(squares);
  for (const s of squares) for (const t of reach(type, s, { blocked: set })) out.add(t);
  return out;
}

export function placeSolved(level, squares) {
  if (squares.length !== level.count) return false;
  if (level.goal === 'cover') return covered(level.piece, squares).size === 64;
  return conflicts(level.piece, squares).size === 0;
}

// ── Star hunt: one piece collects every star ──
// Black pawns stand in the way: a piece cannot stop on a pawn, nor on a
// square a pawn attacks (a black pawn attacks the two squares diagonally
// below it), and a line piece cannot pass through a pawn.

export function pawnAttacks(pawns) {
  const out = new Set();
  for (const p of pawns) {
    const [f, r] = fr(p);
    for (const df of [-1, 1]) if (on(f + df, r - 1)) out.add(f + df + 8 * (r - 1));
  }
  return out;
}

export function huntMoves(piece, from, pawns) {
  const ps = new Set(pawns), hit = pawnAttacks(pawns);
  return reach(piece, from, { blocked: ps, includeBlocker: false }).filter(t => !ps.has(t) && !hit.has(t));
}

// The fewest moves that collect every star, or -1 when it cannot be done.
export function huntOptimal(level) {
  const pawns = (level.pawns || []).map(idx), stars = level.stars.map(idx);
  const start = idx(level.start), full = (1 << stars.length) - 1;
  const bit = s => { const k = stars.indexOf(s); return k < 0 ? 0 : 1 << k; };
  const key = (s, m) => s * 256 + m;
  const seen = new Set([key(start, bit(start))]);
  let frontier = [[start, bit(start)]];
  for (let d = 0; frontier.length; d++) {
    const next = [];
    for (const [s, m] of frontier) {
      if (m === full) return d;
      for (const t of huntMoves(level.piece, s, pawns)) {
        const m2 = m | bit(t), k = key(t, m2);
        if (!seen.has(k)) { seen.add(k); next.push([t, m2]); }
      }
    }
    frontier = next;
  }
  return -1;
}

// Three stars for the shortest way, two for a little more, one for any.
export function huntStars(moves, optimal) {
  if (moves <= optimal) return 3;
  if (moves <= optimal + Math.max(2, Math.ceil(optimal / 4))) return 2;
  return 1;
}

// ── Knight's tour: visit every square of the board (or of a corner of it,
// size x size from a1) once, never landing on one twice ──

export function tourSquares(size) {
  const out = new Set();
  for (let r = 0; r < size; r++) for (let f = 0; f < size; f++) out.add(f + 8 * r);
  return out;
}

export function tourMoves(from, visited, size) {
  return reach('n', from, { allowed: tourSquares(size) }).filter(t => !visited.has(t));
}

// Warnsdorff's rule, the hint: the next square with the fewest ways on.
export function tourHint(from, visited, size) {
  let best = null, bestN = 99;
  for (const t of tourMoves(from, visited, size)) {
    const v = new Set(visited); v.add(t);
    const n = tourMoves(t, v, size).length;
    if (n < bestN) { best = t; bestN = n; }
  }
  return best;
}

// A whole tour, found with the rule above and backtracking (for the tests).
export function solveTour(start, size) {
  const total = size * size, path = [start], visited = new Set([start]);
  const go = () => {
    if (path.length === total) return true;
    const from = path[path.length - 1];
    const opts = tourMoves(from, visited, size).map(t => {
      const v = new Set(visited); v.add(t);
      return [t, tourMoves(t, v, size).length];
    }).sort((a, b) => a[1] - b[1]);
    for (const [t] of opts) {
      path.push(t); visited.add(t);
      if (go()) return true;
      path.pop(); visited.delete(t);
    }
    return false;
  };
  return go() ? path : null;
}

// Help (undo or hint) taken on the way decides a tour's stars.
export function tourStars(helps) { return helps === 0 ? 3 : helps <= 5 ? 2 : 1; }

// Placement: stars by time, and the attacked-squares view costs one.
export function placeStars(seconds, times, usedView) {
  const s = seconds <= times[0] ? 3 : seconds <= times[1] ? 2 : 1;
  return usedView ? Math.min(2, s) : s;
}

// ── Memory: compare what was rebuilt with what was shown ──
// Both are { square: 'wQ' | 'bN' ... }. A square with the wrong piece, or a
// piece where there was none, is wrong; a piece left out is missing.
export function memoryCheck(target, placed) {
  const right = [], wrong = [], missing = [];
  for (const [sq, p] of Object.entries(placed)) (target[sq] === p ? right : wrong).push(sq);
  for (const sq of Object.keys(target)) if (placed[sq] !== target[sq] && !(sq in placed)) missing.push(sq);
  return { right, wrong, missing, errors: wrong.length + missing.length };
}

export function memoryStars(errors) { return errors === 0 ? 3 : errors === 1 ? 2 : errors === 2 ? 1 : 0; }

// A FEN's first field as { square: 'wQ' ... }.
export function placementMap(fen) {
  const out = {};
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      out[FILES[f] + (8 - i)] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
      f++;
    }
  });
  return out;
}

export function mapToFen(map) {
  const rows = [];
  for (let r = 8; r >= 1; r--) {
    let row = '', empty = 0;
    for (const f of FILES) {
      const p = map[f + r];
      if (!p) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += p[0] === 'w' ? p[1] : p[1].toLowerCase();
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/') + ' w - - 0 1';
}

// ── Square flash: stars by the run's score ──
export function flashStars(score, goals) { return score >= goals[2] ? 3 : score >= goals[1] ? 2 : score >= goals[0] ? 1 : 0; }

// ── Chess960: one of the 960 starting back ranks, as 'RNBQKBNR'-style text ──
// Bishops on opposite colours, the king between the rooks. `rand` is
// Math.random or a seeded stand-in (tests).
export function start960(rand = Math.random) {
  const row = Array(8).fill(null);
  const pick = list => list[Math.floor(rand() * list.length)];
  const free = () => row.map((p, i) => p ? -1 : i).filter(i => i >= 0);
  row[pick([0, 2, 4, 6])] = 'B';
  row[pick([1, 3, 5, 7])] = 'B';
  row[pick(free())] = 'Q';
  row[pick(free())] = 'N';
  row[pick(free())] = 'N';
  const [a, k, h] = free();      // the three left: rook, king, rook
  row[a] = 'R'; row[k] = 'K'; row[h] = 'R';
  return row.join('');
}

// The castling field for an engine in Chess960 mode (Shredder-FEN): the
// files of the rooks that can still castle, White's in capitals.
export function shredderCastling(rights) {
  let s = '';
  for (const c of ['w', 'b']) for (const w of ['k', 'q']) {
    const f = rights[c][w];
    if (f != null) s += c === 'w' ? FILES[f].toUpperCase() : FILES[f];
  }
  return s || '-';
}
