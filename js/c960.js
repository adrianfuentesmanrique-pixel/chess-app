// v434: Chess960 (Fischer Random) for any game tree, not only the mini-game.
// chess.js knows no Chess960 castling, so a Chess960 position is kept with the
// castling field '-' (chess.js then never castles by itself) and the rights
// are worked out from the moves: a side may castle on a wing while its king
// and that rook have never moved and the rook was never taken.
//
// Castling: the king to the g- or c-file, the rook beside it on the f- or
// d-file. Every square the two cross must be empty but for themselves, and the
// king may not be in check, pass through check or land in it. Written "O-O" /
// "O-O-O" as in any PGN; a Chess960 PGN says [Variant "Chess960"].
import { Chess } from '../vendor/chess.js';
import { FILES, start960, shredderCastling, placementMap, mapToFen } from './mg-rules.js';

// A fresh shuffled starting position, castling field '-'.
export function random960Fen(rand = Math.random) {
  const rank = start960(rand);
  return `${rank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${rank} w - - 0 1`;
}

export const isVariant960 = v => /960|fischer/i.test(String(v || ''));

// The castling field as chess.js accepts it: Chess960 letters become '-'.
export function plainFen(fen) {
  const p = String(fen).split(' ');
  if (p.length > 2) p[2] = '-';
  return p.join(' ');
}

// Full rights in a starting position: on each home rank the rook left of the
// king (queen side) and the rook right of it (king side). `K` is the king's file.
export function initialRights(fen) {
  const map = placementMap(fen), out = {};
  for (const c of ['w', 'b']) {
    const rank = c === 'w' ? '1' : '8';
    const K = FILES.split('').findIndex(f => map[f + rank] === c + 'K');
    const rooks = FILES.split('').map((f, i) => map[f + rank] === c + 'R' ? i : -1).filter(i => i >= 0);
    const q = K < 0 ? null : rooks.filter(i => i < K).pop() ?? null;
    const k = K < 0 ? null : rooks.find(i => i > K) ?? null;
    out[c] = { K: K < 0 ? null : K, q, k };
  }
  return out;
}

// After one move (its from and to squares), the rights it took away.
export function loseRights(rights, from, to) {
  const r = { w: { ...rights.w }, b: { ...rights.b } };
  for (const c of ['w', 'b']) {
    const rank = c === 'w' ? '1' : '8';
    if (r[c].K != null && from === FILES[r[c].K] + rank) { r[c].k = null; r[c].q = null; }
    for (const w of ['k', 'q']) {
      const f = r[c][w];
      if (f != null && (from === FILES[f] + rank || to === FILES[f] + rank)) r[c][w] = null;
    }
  }
  return r;
}

// The rights at a node of a GameTree: from the start, along the moves to it.
export function rightsAt(tree, node) {
  const path = [];
  for (let n = node; n && n.parent; n = n.parent) path.unshift(n);
  let r = initialRights(tree.startFen);
  for (const n of path) r = loseRights(r, n.from, n.to);
  return r;
}

function plan(fen, rights, c, w) {
  const rf = rights[c]?.[w];
  if (rf == null) return null;
  const rank = c === 'w' ? '1' : '8';
  const map = placementMap(fen);
  const kf = FILES.split('').findIndex(f => map[f + rank] === c + 'K');
  if (kf < 0 || map[FILES[rf] + rank] !== c + 'R') return null;
  return { rank, kf, rf, kt: w === 'k' ? 6 : 2, rt: w === 'k' ? 5 : 3, map };
}

export function canCastle(fen, rights, c, w) {
  if (fen.split(' ')[1] !== c) return false;
  const p = plan(fen, rights, c, w);
  if (!p) return false;
  const lo = Math.min(p.kf, p.rf, p.kt, p.rt), hi = Math.max(p.kf, p.rf, p.kt, p.rt);
  for (let f = lo; f <= hi; f++) {
    if (f === p.kf || f === p.rf) continue;
    if (p.map[FILES[f] + p.rank]) return false;
  }
  const chess = new Chess(plainFen(fen));
  const opp = c === 'w' ? 'b' : 'w';
  const a = Math.min(p.kf, p.kt), b = Math.max(p.kf, p.kt);
  for (let f = a; f <= b; f++) if (chess.isAttacked(FILES[f] + p.rank, opp)) return false;
  return true;
}

// The castle itself: the position after it, the king's from and to squares
// and its SAN ("O-O", "O-O-O", with + or # when it gives check). null if illegal.
export function castle(fen, rights, w) {
  const c = fen.split(' ')[1];
  if (!canCastle(fen, rights, c, w)) return null;
  const p = plan(fen, rights, c, w);
  const map = { ...p.map };
  delete map[FILES[p.kf] + p.rank];
  delete map[FILES[p.rf] + p.rank];
  map[FILES[p.kt] + p.rank] = c + 'K';
  map[FILES[p.rt] + p.rank] = c + 'R';
  const parts = fen.split(' ');
  const next = `${mapToFen(map).split(' ')[0]} ${c === 'w' ? 'b' : 'w'} - - ${+parts[4] + 1} ${+parts[5] + (c === 'b' ? 1 : 0)}`;
  const after = new Chess(next);
  const san = (w === 'k' ? 'O-O' : 'O-O-O') + (after.isCheckmate() ? '#' : after.inCheck() ? '+' : '');
  return { fen: next, from: FILES[p.kf] + p.rank, to: FILES[p.kt] + p.rank, san };
}

// 'k' / 'q' for a castling SAN (either notation, check signs allowed), else null.
export function castleWing(san) {
  const s = String(san || '').replace(/[+#!?]+$/, '');
  if (s === 'O-O' || s === '0-0') return 'k';
  if (s === 'O-O-O' || s === '0-0-0') return 'q';
  return null;
}

// The position as the engine reads it (UCI_Chess960): castling field in
// Shredder letters (the rooks' files).
export function engineFen(fen, rights) {
  const p = fen.split(' ');
  p[2] = shredderCastling(rights);
  return p.join(' ');
}

// The engine castles by moving its king onto its own rook: that wing, or null.
export function engineCastleWing(fen, rights, uci) {
  const map = placementMap(fen), c = fen.split(' ')[1];
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  if (map[from] !== c + 'K' || map[to] !== c + 'R') return null;
  const rank = c === 'w' ? '1' : '8';
  for (const w of ['k', 'q']) if (rights[c][w] != null && FILES[rights[c][w]] + rank === to) return w;
  return null;
}

// Threefold repetition along a line of positions (FENs): the same placement,
// side to move and en-passant square three times. Castling rights are left
// out of the comparison; in Chess960 they live outside the FEN.
export function threefold(fens) {
  const key = f => { const p = f.split(' '); return p[0] + ' ' + p[1] + ' ' + p[3]; };
  const count = new Map();
  for (const f of fens) { const k = key(f); count.set(k, (count.get(k) || 0) + 1); if (count.get(k) >= 3) return true; }
  return false;
}
