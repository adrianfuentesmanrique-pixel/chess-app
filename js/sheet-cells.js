// Finds the move tables on a scoresheet photo and cuts out every move box.
// A port of tools/scoresheets/cells.py (tables_from_mask + cut): keep the two
// in step.
//
// The rule masks come from sheet-net.js findRules (OW x OH). Each horizontal
// rule is one connected segment; segments are grouped into tables by their
// centre x; per table the left and right borders are fitted through the
// segment ends, the table is flattened to a strip W wide, and its 37 rules
// (36 rows: a header and 35 moves) are completed where some were missed.

import { OW, OH, BW, BH } from './sheet-net.js';

export const W = 360, NRULES = 37;
const RATIO = [0, 0.17, 0.585, 1];   // No | White | Black column rules

// ---- small linear algebra -------------------------------------------------

function solve(A, b) {   // Gaussian elimination with partial pivoting
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// 3x3 homography (row-major, 9 numbers) taking src[k] to dst[k].
export function perspective(src, dst) {
  const A = [], b = [];
  for (let k = 0; k < 4; k++) {
    const [x, y] = src[k], [u, v] = dst[k];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return [...solve(A, b), 1];
}

export function apply(H, x, y) {
  const d = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d];
}

function invert(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(v => v / det);
}

// Least-squares line x = a*y + b through the points marked in `use`.
function lsq(xv, yv, use) {
  let n = 0, sy = 0, sx = 0, syy = 0, sxy = 0;
  for (let k = 0; k < xv.length; k++) if (use[k]) { n++; sy += yv[k]; sx += xv[k]; syy += yv[k] * yv[k]; sxy += xv[k] * yv[k]; }
  const den = n * syy - sy * sy;
  const a = den ? (n * sxy - sy * sx) / den : 0;
  return [a, (sx - a * sy) / n];
}

// RANSAC line fit (grid.robust_fit), with a fixed seed so a photo always
// gives the same answer.
function robustFit(xv, yv, tol) {
  let seed = 12345;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  let best = null, bi = -1;
  for (let it = 0; it < 200; it++) {
    const i = rnd(xv.length); let j = rnd(xv.length - 1); if (j >= i) j++;
    if (Math.abs(yv[i] - yv[j]) < 1) continue;
    const a = (xv[i] - xv[j]) / (yv[i] - yv[j]), b = xv[i] - a * yv[i];
    const inl = xv.map((x, k) => Math.abs(x - (a * yv[k] + b)) < tol);
    const cnt = inl.filter(Boolean).length;
    if (cnt > bi) { bi = cnt; best = inl; }
  }
  return lsq(xv, yv, best || xv.map(() => true));
}

const median = a => { const s = [...a].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const diff = a => a.slice(1).map((v, k) => v - a[k]);

// ---- tables from the rule masks ------------------------------------------

// Horizontal closing with a 7-wide window (cv2.MORPH_CLOSE, (7, 1)).
function closeRows(m, w, h) {
  const d = new Uint8Array(m.length), e = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let on = 0; for (let k = -3; k <= 3 && !on; k++) { const q = x + k; if (q >= 0 && q < w && m[y * w + q]) on = 1; }
    d[y * w + x] = on;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let all = 1; for (let k = -3; k <= 3 && all; k++) { const q = x + k; if (q >= 0 && q < w && !d[y * w + q]) all = 0; }
    e[y * w + x] = all;
  }
  return e;
}

// 8-connected components: label per pixel and bounding boxes.
function components(m, w, h) {
  const lab = new Int32Array(m.length), boxes = [null], stack = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lab[s]) continue;
    const id = boxes.length; let x0 = w, y0 = h, x1 = -1, y1 = -1;
    lab[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X;
        if (m[q] && !lab[q]) { lab[q] = id; stack.push(q); }
      }
    }
    boxes.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  return { lab, boxes };
}

// The move tables (at most two, left to right). Each: { M: mask -> strip
// homography, chain: the 37 rule positions on the strip }.
export function tablesFromMasks(hor0, ver) {
  const w = OW, h = OH, hor = closeRows(hor0, w, h);
  const { lab, boxes } = components(hor, w, h);
  // end heights of each long segment: mean y of its first / last k columns
  const acc = boxes.map(() => [0, 0, 0, 0]);
  for (let p = 0; p < lab.length; p++) {
    const id = lab[p]; if (!id) continue;
    const b = boxes[id], x = p % w, y = (p - x) / w, k = Math.max(2, Math.floor(b.w / 12)), lx = x - b.x;
    if (lx < k) { acc[id][0] += y; acc[id][1]++; }
    if (lx >= b.w - k) { acc[id][2] += y; acc[id][3]++; }
  }
  const S = [];
  for (let id = 1; id < boxes.length; id++) {
    const b = boxes[id];
    if (b.w < w * 0.1 || b.w > w * 0.6) continue;
    S.push([b.x, acc[id][0] / acc[id][1], b.x + b.w - 1, acc[id][2] / acc[id][3]]);
  }
  if (S.length < 20) return [];
  const cx = S.map(s => (s[0] + s[2]) / 2);
  const order = cx.map((_, k) => k).sort((p, q) => cx[p] - cx[q]);
  const groups = []; let cur = [order[0]];
  for (const i of order.slice(1)) {
    if (cx[i] - cx[cur[cur.length - 1]] > w * 0.06) { groups.push(cur); cur = [i]; } else cur.push(i);
  }
  groups.push(cur);
  const out = [];
  for (const gi of groups) {
    if (gi.length < 20) continue;
    let G = gi.map(k => S[k]);
    const ym = G.map(g => (g[1] + g[3]) / 2);
    const [aL, bL] = robustFit(G.map(g => g[0]), ym, w * 0.012);
    const [aR, bR] = robustFit(G.map(g => g[2]), ym, w * 0.012);
    G = G.filter((g, k) => Math.abs(g[0] - (aL * ym[k] + bL)) < w * 0.02 && Math.abs(g[2] - (aR * ym[k] + bR)) < w * 0.02);
    if (G.length < 20) continue;
    const y0 = 0, y1 = h - 1;
    const q = [[aL * y0 + bL, y0], [aR * y0 + bR, y0], [aR * y1 + bR, y1], [aL * y1 + bL, y1]];
    const width = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
    const Hs = Math.round(W * h / Math.max(width, 1));
    const M = perspective(q, [[0, 0], [W, 0], [W, Hs], [0, Hs]]);
    const ys = G.map(g => apply(M, (g[0] + g[2]) / 2, (g[1] + g[3]) / 2)[1]).sort((p, r) => p - r);
    // merge rules closer than 0.4 of the usual gap
    const gap0 = median(diff(ys)), chain = [ys[0]];
    for (const v of ys.slice(1)) {
      if (v - chain[chain.length - 1] < gap0 * 0.4) chain[chain.length - 1] = (chain[chain.length - 1] + v) / 2;
      else chain.push(v);
    }
    // fill single missing rules
    const gap = median(diff(chain)), full = [chain[0]];
    for (const v of chain.slice(1)) {
      const k = Math.round((v - full[full.length - 1]) / gap);
      for (let m = 1; m < k; m++) full.push(full[full.length - 1] + (v - full[full.length - 1]) / (k - m + 1));
      full.push(v);
    }
    // complete to 37 rules on the side where the vertical rules go on
    const Mi = invert(M); let vtop = -1, vbot = -1;
    for (let y = 0; y < Hs; y++) {
      let cov = 0;
      for (let x = 10; x < W - 10 && cov < 2; x++) {
        const [u, v] = apply(Mi, x, y), X = Math.round(u), Y = Math.round(v);
        if (X >= 0 && Y >= 0 && X < w && Y < h && ver[Y * w + X]) cov++;
      }
      if (cov >= 2) { if (vtop < 0) vtop = y; vbot = y; }
    }
    if (vtop < 0) { vtop = full[0]; vbot = full[full.length - 1]; }
    while (full.length < NRULES) {
      const top = full[0], bot = full[full.length - 1];
      if (top - vtop > gap * 0.6 || (vbot - bot <= gap * 0.6 && top - vtop > vbot - bot)) full.unshift(top - gap);
      else full.push(bot + gap);
    }
    while (full.length > NRULES) {
      if (vtop - full[0] > full[full.length - 1] - vbot) full.shift(); else full.pop();
    }
    out.push({ M, chain: full, n: full.length, x: G.reduce((s, g) => s + g[0], 0) / G.length });
  }
  out.sort((p, r) => p.x - r.x);
  return out.length <= 2 ? out : [...out].sort((p, r) => r.n - p.n).slice(0, 2).sort((p, r) => p.x - r.x);
}

// ---- cutting the boxes ----------------------------------------------------

// Bilinear sample of a grey photo (white outside).
function sample(img, iw, ih, x, y) {
  if (x < 0 || y < 0 || x > iw - 1 || y > ih - 1) return 255;
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, iw - 1), y1 = Math.min(y0 + 1, ih - 1);
  const fx = x - x0, fy = y - y0;
  const a = img[y0 * iw + x0], b = img[y0 * iw + x1], c = img[y1 * iw + x0], d = img[y1 * iw + x1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// Every move box of the photo, in ply order (white 1, black 1, white 2 ...),
// table 1 then table 2. Each: { box: Float32Array BW*BH grey, quad: the four
// photo corners of the box (for showing the crop) }.
export function cutBoxes(grey, iw, ih, tables) {
  const sx = iw / OW, sy = ih / OH, out = [];
  for (const t of tables) {
    const Mi = invert(t.M), toPhoto = (x, y) => { const [u, v] = apply(Mi, x, y); return [u * sx, v * sy]; };
    for (let k = 1; k < NRULES - 1; k++) {
      const y0 = t.chain[k], y1 = t.chain[k + 1], hh = y1 - y0;
      for (const [c0, c1] of [[RATIO[1], RATIO[2]], [RATIO[2], RATIO[3]]]) {
        const x0 = c0 * W, x1 = c1 * W, ya = y0 - hh * 0.35, yb = y1 + hh * 0.35;
        const quad = [toPhoto(x0, ya), toPhoto(x1, ya), toPhoto(x1, yb), toPhoto(x0, yb)];
        const Hb = perspective([[0, 0], [BW, 0], [BW, BH], [0, BH]], quad);
        const box = new Float32Array(BW * BH);
        for (let v = 0; v < BH; v++) for (let u = 0; u < BW; u++) {
          const [px, py] = apply(Hb, u, v);
          box[v * BW + u] = sample(grey, iw, ih, px, py);
        }
        out.push({ box, quad });
      }
    }
  }
  return out;
}

// Grey (0.299 R + 0.587 G + 0.114 B) of RGBA pixels.
export function toGrey(rgba, n) {
  const g = new Float32Array(n);
  for (let k = 0; k < n; k++) g[k] = 0.299 * rgba[4 * k] + 0.587 * rgba[4 * k + 1] + 0.114 * rgba[4 * k + 2];
  return g;
}

// Area-average shrink of a grey picture to OW x OH (cv2.INTER_AREA).
export function shrink(grey, iw, ih) {
  const out = new Float32Array(OW * OH), fx = iw / OW, fy = ih / OH;
  for (let y = 0; y < OH; y++) {
    const ya = y * fy, yb = ya + fy;
    for (let x = 0; x < OW; x++) {
      const xa = x * fx, xb = xa + fx;
      let s = 0, n = 0;
      for (let Y = Math.floor(ya); Y < Math.min(ih, Math.ceil(yb)); Y++) {
        const wy = Math.min(Y + 1, yb) - Math.max(Y, ya);
        for (let X = Math.floor(xa); X < Math.min(iw, Math.ceil(xb)); X++) {
          const wgt = wy * (Math.min(X + 1, xb) - Math.max(X, xa));
          s += wgt * grey[Y * iw + X]; n += wgt;
        }
      }
      out[y * OW + x] = s / n;
    }
  }
  return out;
}
