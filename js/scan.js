// Scan, step 1: a picture of a FLAT diagram (screenshot, book, magazine, a
// chess website) becomes a position. Pure image work, no DOM: the screens
// (js/scan-ui.js) hand in an ImageData and get back a reading to review.
//
//   findDiagram(img)        -> corners of the 8x8 grid (or null)
//   squaresOf(img, corners) -> the 64 squares, grey 32x32 each
//   readSquares(squares)    -> { grid, sure, doubt } after chess common sense
//
// The board is found with the PDF reader's own finder (js/diagram.js
// detectBoard), which needs a finger on the board; here it is tried from a
// grid of points and the biggest board wins. The squares are read by the
// general network (js/diagram-net.js) — no per-book teaching.

import { detectBoard, gridToFen } from './diagram.js';
import { classifySquares, loadWeights, CLASSES, CELL } from './diagram-net.js';

export { loadWeights, gridToFen };

// A square below this probability is shown in gold for the user to check.
// Set on the two real books (tools/diagram-reader/real.py): every wrong
// square there scored under it; most right ones above.
export const SURE = 0.62;

// Big photos are read at this size at most (the finder is tuned on pages of
// about 1000-1400 px, and the network only needs 32 px per square).
export const MAX_SIDE = 1400;

// ── finding the board ───────────────────────────────────────────────────────
// Corners clockwise from the picture's top-left: [[x,y] x4].
export function findDiagram(img) {
  const { width: W, height: H } = img;
  const seen = [];
  // centre first (most screenshots), then a 5x5 grid of presses
  const pts = [[W / 2, H / 2]];
  for (const fy of [.2, .35, .5, .65, .8]) for (const fx of [.2, .35, .5, .65, .8]) pts.push([W * fx, H * fy]);
  for (const [x, y] of pts) {
    // a press inside a board already found finds the same board: skip it
    if (seen.some(b => x > b.x0 && x < b.x0 + 8 * b.cw && y > b.y0 && y < b.y0 + 8 * b.ch)) continue;
    let b = null;
    try { b = detectBoard(img, x, y); } catch { b = null; }
    if (b) seen.push(b);
  }
  if (!seen.length) return null;
  const best = seen.reduce((a, b) => (b.cw * b.ch > a.cw * a.ch ? b : a));
  return boardCorners(best);
}

export function boardCorners(b) {
  const x1 = b.x0 + 8 * b.cw, y1 = b.y0 + 8 * b.ch;
  return [[b.x0, b.y0], [x1, b.y0], [x1, y1], [b.x0, y1]];
}

// ── cutting the squares ─────────────────────────────────────────────────────
// Homography taking the unit square's corners (0,0) (1,0) (1,1) (0,1) to q.
function unitToQuad(q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

// Grey squares, Uint8Array(64 * 32 * 32), reading order (top-left first).
// Each output pixel averages an n x n spread of source samples, n growing with
// the board's size (up to 4), so a big board is shrunk without aliasing —
// the way the practice boards were (OpenCV's area resize).
export function squaresOf(img, corners) {
  const { width: W, height: H, data } = img;
  const [a, b, c, d, e, f, g, h] = unitToQuad(corners);
  const B = 8 * CELL, out = new Uint8Array(64 * CELL * CELL);
  const lum = (x, y) => {
    x = Math.min(W - 1, Math.max(0, x)); y = Math.min(H - 1, Math.max(0, y));
    const x0 = x | 0, y0 = y | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = x - x0, fy = y - y0;
    const L = i => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const p00 = L((y0 * W + x0) * 4), p10 = L((y0 * W + x1) * 4), p01 = L((y1 * W + x0) * 4), p11 = L((y1 * W + x1) * 4);
    return (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
  };
  const at = (u, v) => { const w = g * u + h * v + 1; return [(a * u + b * v + c) / w, (d * u + e * v + f) / w]; };
  const side = Math.max(...corners.map((p, i) => Math.hypot(p[0] - corners[(i + 1) % 4][0], p[1] - corners[(i + 1) % 4][1])));
  const n = Math.max(1, Math.min(4, Math.ceil(side / B)));
  for (let py = 0; py < B; py++) {
    for (let px = 0; px < B; px++) {
      let s = 0;
      for (let oy = 0; oy < n; oy++) for (let ox = 0; ox < n; ox++) {
        const [x, y] = at((px + (ox + .5) / n) / B, (py + (oy + .5) / n) / B);
        s += lum(x, y);
      }
      const r = (py / CELL) | 0, q = (px / CELL) | 0;
      out[(r * 8 + q) * CELL * CELL + (py % CELL) * CELL + (px % CELL)] = Math.round(s / (n * n));
    }
  }
  return out;
}

// The board straightened out of the picture, in colour (ImageData, size x
// size), for the review card. turn = rotate 180 degrees (Black was at the
// bottom of the picture, and the reading was turned to match the board).
export function flatBoard(img, corners, size = 320, turn = false) {
  const { width: W, height: H, data } = img;
  const [a, b, c, d, e, f, g, h] = unitToQuad(corners);
  const out = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = (px + .5) / size, v = (py + .5) / size, w = g * u + h * v + 1;
      const x = Math.min(W - 1, Math.max(0, Math.round((a * u + b * v + c) / w)));
      const y = Math.min(H - 1, Math.max(0, Math.round((d * u + e * v + f) / w)));
      const o = turn ? ((size - 1 - py) * size + (size - 1 - px)) * 4 : (py * size + px) * 4, i = (y * W + x) * 4;
      out[o] = data[i]; out[o + 1] = data[i + 1]; out[o + 2] = data[i + 2]; out[o + 3] = 255;
    }
  }
  return { width: size, height: size, data: out };
}

// ── chess common sense (mirror of tools/diagram-reader/sense.py) ────────────
// One king each; no pawns on the first or last rank. When the network's best
// answers break that, the cheapest change in probability wins.
export function applySense(probs) {
  const p = probs.map(a => Float64Array.from(a));
  const best = a => { let k = 0; for (let i = 1; i < 13; i++) if (a[i] > a[k]) k = i; return k; };
  const pick = p.map(best);
  const P = CLASSES.indexOf('P'), pp = CLASSES.indexOf('p');
  for (let i = 0; i < 64; i++) {
    if (i >= 8 && i < 56) continue;
    p[i][P] = 0; p[i][pp] = 0; pick[i] = best(p[i]);
  }
  for (const K of [CLASSES.indexOf('K'), CLASSES.indexOf('k')]) {
    const kings = [];
    for (let i = 0; i < 64; i++) if (pick[i] === K) kings.push(i);
    if (kings.length > 1) {
      const keep = kings.reduce((x, y) => (p[y][K] > p[x][K] ? y : x));
      for (const i of kings) if (i !== keep) { const q = Float64Array.from(p[i]); q[K] = 0; pick[i] = best(q); }
    } else if (!kings.length) {
      let i = 0; for (let j = 1; j < 64; j++) if (p[j][K] > p[i][K]) i = j;
      if (p[i][K] > 0.02) pick[i] = K;
    }
  }
  return pick;
}

// grid: 8x8 of '' | 'P' | ... (diagram.js's format, row 0 = picture's top);
// sure: per square the probability of what is shown; doubt: indexes 0..63
// (reading order) the user should look at.
export function readSquares(squares) {
  const res = classifySquares(squares);
  const pick = applySense(res.map(r => r.probs));
  const grid = [], sure = [], doubt = [];
  for (let r = 0; r < 8; r++) {
    const row = [];
    for (let c = 0; c < 8; c++) {
      const i = r * 8 + c, ch = CLASSES[pick[i]];
      row.push(ch === '.' ? '' : ch);
      const pr = res[i].probs[pick[i]];
      sure.push(pr);
      if (pr < SURE) doubt.push(i);
    }
    grid.push(row);
  }
  return { grid, sure, doubt };
}

// Turn a picture of Black's side up: the grid and the doubts both.
export function flipReading(rd) {
  const grid = rd.grid.map(row => row.slice().reverse()).reverse();
  return { grid, sure: rd.sure.slice().reverse(), doubt: rd.doubt.map(i => 63 - i) };
}

// Black at the bottom? A guess for screenshots of a game played as Black:
// the white king and most white pawns in the top half. The user can always
// flip it on the review board.
export function looksFlipped(grid) {
  let score = 0;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const ch = grid[r][c], top = r < 4 ? 1 : -1;
    if (ch === 'K') score += 3 * top; else if (ch === 'k') score -= 3 * top;
    else if (ch === 'P') score += top; else if (ch === 'p') score -= top;
  }
  return score >= 4;
}

// The whole step: ImageData in, reading out (or { found: false }).
export function scanDiagram(img) {
  const corners = findDiagram(img);
  if (!corners) return { found: false };
  const rd = readSquares(squaresOf(img, corners));
  const flipped = looksFlipped(rd.grid);
  return { found: true, corners, flipped, ...(flipped ? flipReading(rd) : rd) };
}
