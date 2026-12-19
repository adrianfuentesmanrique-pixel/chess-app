// Scoresheet reader, second half: turns what the handwriting network saw in
// each move box into the most likely LEGAL game. Pure logic, no screen code.
//
// The network (sheet-net.js) gives, per box, a T x C table of log
// probabilities over ALPHA plus a "blank" (class 0), CTC style. Here we never
// read the box freely: at every ply only the legal moves are candidates, each
// spelled the ways a player may write it (Spanish C A T D R or English
// letters, with or without x, +, the extra file letter). A beam keeps the best
// few games alive so one doubtful move can be repaired by the moves after it.

import { Chess } from '../vendor/chess.js';

export const ALPHA = 'abcdefgh12345678CATDRNBQKx+=-0';
const IDX = Object.fromEntries([...ALPHA].map((c, i) => [c, i + 1]));
const ES = { N: 'C', B: 'A', R: 'T', Q: 'D', K: 'R' };

// Spellings of one SAN move: [text, penalty]. English piece letters cost a
// little on a Spanish sheet (lang 'es'), Spanish ones on an English sheet.
export function variants(san, lang = 'es') {
  let s = san.replace('#', '+');
  const out = new Map();
  const add = (t, p) => { if ([...t].every(c => IDX[c])) { if (!out.has(t) || out.get(t) > p) out.set(t, p); } };
  if (s.startsWith('O-O')) {
    const b = s.startsWith('O-O-O') ? '0-0-0' : '0-0';
    add(b, 0); add(b + '+', 0);
    return [...out];
  }
  const chk = s.endsWith('+') ? ['', '+'] : [''];
  s = s.replace(/\+$/, '');
  const other = lang === 'es' ? 0.7 : 0;
  const own = lang === 'es' ? 0 : 0.7;
  if ('NBRQK'.includes(s[0])) {
    const p = s[0], rest = s.slice(1);
    const dis = [rest];
    if (rest.replace('x', '').length === 3 && rest[0] !== 'x') dis.push(rest.slice(1));
    for (const [L, pen] of [[ES[p], own], [p, other]])
      for (const r of dis)
        for (const x of new Set([r, r.replace('x', '')]))
          for (const c of chk) add(L + x + c, pen);
  } else {
    let promo = '';
    if (s.includes('=')) [s, promo] = s.split('=');
    const pr = promo ? [['=' + ES[promo], own], [ES[promo], own], ['=' + promo, other], [promo, other]] : [['', 0]];
    const base = s.includes('x') ? [s, s.replace('x', '')] : [s];
    for (const b of base) for (const [q, pen] of pr) for (const c of chk) add(b + q + c, pen);
  }
  return [...out];
}

const lse = (a, b) => (a === -Infinity ? b : b === -Infinity ? a : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b))));

// CTC log-likelihood of `text` for one box. lp: array of T Float32Arrays (C each).
export function ctcScore(lp, text) {
  const T = lp.length;
  const L = [...text].map(c => IDX[c]);
  if (!L.length) { let s = 0; for (let t = 0; t < T; t++) s += lp[t][0]; return s; }
  const S = 2 * L.length + 1;
  const lab = i => (i % 2 ? L[(i - 1) / 2] : 0);
  let a = new Float64Array(S).fill(-Infinity);
  a[0] = lp[0][0]; a[1] = lp[0][L[0]];
  for (let t = 1; t < T; t++) {
    const b = new Float64Array(S).fill(-Infinity);
    for (let i = 0; i < S; i++) {
      let v = a[i];
      if (i > 0) v = lse(v, a[i - 1]);
      if (i > 1 && i % 2 && lab(i) !== lab(i - 2)) v = lse(v, a[i - 2]);
      b[i] = v === -Infinity ? v : v + lp[t][lab(i)];
    }
    a = b;
  }
  return lse(a[S - 1], a[S - 2]);
}

// Best free reading of a box (greedy), used only to tell empty boxes apart.
export function greedy(lp) {
  let s = '', prev = 0;
  for (const row of lp) {
    let k = 0; for (let c = 1; c < row.length; c++) if (row[c] > row[k]) k = c;
    if (k && k !== prev) s += ALPHA[k - 1];
    prev = k;
  }
  return s;
}

// Score of one legal move in one box: the best of its spellings.
function moveScore(cache, lp, san, lang) {
  if (cache.has(san)) return cache.get(san);
  let best = -Infinity;
  for (const [t, pen] of variants(san, lang)) best = Math.max(best, ctcScore(lp, t) - pen);
  cache.set(san, best);
  return best;
}

// boxes: per ply (1. white, 1... black, 2. white ...) the T x C log-probs.
// forced: { plyIndex: san } moves the user confirmed.
// Returns { plies: [{ san, p, alts:[{san,p}] }], fen } for the best game.
// cache: pass the same array again (same boxes, same lang) to reuse the move
// scores of an earlier call; re-reading after a confirmed move is then quick.
export function decodeGame(boxes, { beam = 12, forced = {}, lang = 'es', start, cache } = {}) {
  // The game ends at the first three empty boxes in a row (a stray mark
  // further down is not a move), or after the last written box.
  const empty = boxes.map(b => greedy(b).length < 2);
  const lastForced = Math.max(-1, ...Object.keys(forced).map(Number));
  let n = boxes.length;
  for (let i = lastForced + 1; i + 2 < boxes.length; i++) if (empty[i] && empty[i + 1] && empty[i + 2]) { n = i; break; }
  while (n > 0 && empty[n - 1] && !forced[n - 1]) n--;
  const caches = cache || boxes.map(() => new Map());
  while (caches.length < boxes.length) caches.push(new Map());
  // positions met before: their legal moves and where each move leads
  const pos = caches.pos || (caches.pos = new Map()), g = new Chess();
  const movesOf = fen => {
    let e = pos.get(fen);
    if (!e) { g.load(fen); e = { moves: g.moves(), kids: new Map() }; pos.set(fen, e); }
    return e;
  };
  const child = (fen, e, san) => {
    let f = e.kids.get(san);
    if (!f) { g.load(fen); g.move(san); f = g.fen(); e.kids.set(san, f); }
    return f;
  };
  let states = [{ fen: start || new Chess().fen(), score: 0, line: [] }];
  for (let i = 0; i < n; i++) {
    const next = [];
    for (const st of states) {
      const e = movesOf(st.fen), all = e.moves;
      // A confirmed move keeps only the readings where it is legal.
      const legal = forced[i] ? (all.includes(forced[i]) ? [forced[i]] : []) : all;
      if (!legal.length) { if (!forced[i]) next.push(st); continue; }   // mate or stalemate: the game is over
      const sc = legal.map(m => (forced[i] ? 0 : moveScore(caches[i], boxes[i], m, lang)));
      const mx = Math.max(...sc);
      const z = sc.reduce((s, v) => s + Math.exp(v - mx), 0);
      const ranked = legal.map((m, k) => ({ san: m, s: sc[k], p: Math.exp(sc[k] - mx) / z })).sort((x, y) => y.s - x.s);
      for (const c of ranked.slice(0, beam)) {
        next.push({ fen: child(st.fen, e, c.san), score: st.score + c.s, line: [...st.line, { san: c.san, p: c.p, alts: ranked.slice(0, 3).map(r => ({ san: r.san, p: r.p })) }] });
      }
    }
    next.sort((x, y) => y.score - x.score);
    states = next.slice(0, beam);
  }
  const best = states[0];
  if (!best) return null;   // the confirmed moves do not fit any reading kept
  return { plies: best.line, fen: best.fen };
}
