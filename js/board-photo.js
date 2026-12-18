// Scan, step 2: a photo of a REAL board. Pure image work, no DOM (the screens
// are js/scan-ui.js). Mirrors the dev pipeline in tools/board-camera:
//
//   squareCrops(img, corners)    -> per square the upright box a piece on it
//                                    fills in the photo (crops.py), 48x96 RGB
//   readBoard(img, corners)      -> { grid, sure, doubt } like js/scan.js
//
// The corners come from the user's dots, read as they are: pulling them onto
// the grid lines by edges (refine.py) was tried on the 60 round-1/2 photos
// and made them worse about half the time (pieces' edges, board frames), so
// the corner screen has a magnifier instead.
//
// corners are [a1, h1, h8, a8] in picture pixels: the near-left corner of
// the board first, then clockwise as seen from above (near-right, far-right,
// far-left). Which side White sat on is decided afterwards (looksFlipped).
//
// The network is MobileNetV3-small (models/board-net.json + .bin, made by
// tools/board-camera/export_mnv3.py). Smaller plain CNNs were tried
// (small_net.py): 80-83% of squares against its 85%, 8-13 squares wrong per
// good photo against about 3 — not worth the speed.

import { applySense, flipReading, looksFlipped, SURE } from './scan.js';
import { CLASSES } from './diagram-net.js';

export const CW = 48, CH = 96, TALL = 1.9;
// Focal length as a share of the picture's long side: one phone lens, and the
// board alone pins it badly (crops.py camera()).
const FOCAL = 0.4;

// ── geometry ────────────────────────────────────────────────────────────────
// 3x3 homography (row-major) from board units (x = file 0..8, y = rank 0..8)
// to picture pixels, through the 4 corners.
export function homography(corners) {
  const src = [[0, 0], [8, 0], [8, 8], [0, 8]];
  const A = [], b = [];
  for (let k = 0; k < 4; k++) {
    const [x, y] = src[k], [u, v] = corners[k];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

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

// Camera pose from the board homography for a guessed focal length
// (crops.py camera()). Returns a projector of board points (x, y, height).
export function camera(H, w, h) {
  const f = FOCAL * Math.max(w, h), cx = w / 2, cy = h / 2;
  // M = K^-1 H
  const col = j => [(H[j] - cx * H[6 + j]) / f, (H[3 + j] - cy * H[6 + j]) / f, H[6 + j]];
  let r1 = col(0), r2 = col(1), t = col(2);
  const lam = 1 / Math.hypot(...r1);
  r1 = r1.map(v => v * lam); r2 = r2.map(v => v * lam); t = t.map(v => v * lam);
  if (t[2] < 0) { r1 = r1.map(v => -v); r2 = r2.map(v => -v); t = t.map(v => -v); }
  let r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  // the camera must be on the +z side of the board: C = -R^T t
  const Cz = -(r1[2] * t[0] + r2[2] * t[1] + r3[2] * t[2]);
  if (Cz < 0) r3 = r3.map(v => -v);
  return (x, y, z) => {
    const X = r1[0] * x + r2[0] * y + r3[0] * z + t[0];
    const Y = r1[1] * x + r2[1] * y + r3[1] * z + t[1];
    const Z = r1[2] * x + r2[2] * y + r3[2] * z + t[2];
    return [f * X / Z + cx, f * Y / Z + cy];
  };
}

// The 64 upright boxes, RGB float 0..1, [file][rank] order (a1, a2, …, h8):
// Float32Array(64 * 3 * CH * CW), channel-first per square.
export function squareCrops(img, corners) {
  const { width: W, height: Hh, data } = img;
  const proj = camera(homography(corners), W, Hh);
  const out = new Float32Array(64 * 3 * CH * CW), m = 0.08;
  const px = (x, y, c) => data[(Math.min(Hh - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4 + c];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const a of [m, 1 - m]) for (const b of [m, 1 - m]) for (const z of [0, TALL]) {
      const [u, v] = proj(i + a, j + b, z);
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    const sx = (x1 - x0) / CW, sy = (y1 - y0) / CH, base = (i * 8 + j) * 3 * CH * CW;
    for (let r = 0; r < CH; r++) {
      const fy = y0 + r * sy, yi = Math.floor(fy), ty = fy - yi;
      for (let q = 0; q < CW; q++) {
        const fx = x0 + q * sx, xi = Math.floor(fx), tx = fx - xi;
        for (let c = 0; c < 3; c++) {
          const v = (px(xi, yi, c) * (1 - tx) + px(xi + 1, yi, c) * tx) * (1 - ty) + (px(xi, yi + 1, c) * (1 - tx) + px(xi + 1, yi + 1, c) * tx) * ty;
          out[base + c * CH * CW + r * CW + q] = v / 255;
        }
      }
    }
  }
  return out;
}

// ── the network ─────────────────────────────────────────────────────────────
// MobileNetV3-small as a list of layers (models/board-net.json) with its
// weights in float16 (models/board-net.bin), written by
// tools/board-camera/export_mnv3.py with batch-norm folded into the convs.
let net = null;

function halfToFloat(u16) {
  const out = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) {
    const h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
    out[i] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15);
  }
  return out;
}

export function setBoardNet(spec, buf) {
  const u = buf instanceof ArrayBuffer ? new Uint16Array(buf) : new Uint16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const W = halfToFloat(u);
  const at = ([o, n]) => { if (o + n > W.length) throw new Error('board-net: weights too short'); return W.subarray(o, o + n); };
  const ops = spec.ops.map(op => {
    const o = { ...op };
    for (const k of ['w', 'b', 'w1', 'b1', 'w2', 'b2']) if (op[k]) o[k] = at(op[k]);
    return o;
  });
  net = { ops, ih: spec.input[0], iw: spec.input[1], mean: spec.mean, std: spec.std };
}

export async function loadBoardWeights(base = 'models/board-net') {
  if (net) return;
  const [a, b] = await Promise.all([fetch(base + '.json'), fetch(base + '.bin')]);
  if (!a.ok || !b.ok) throw new Error('board-net: ' + a.status + '/' + b.status);
  setBoardNet(await a.json(), await b.arrayBuffer());
}

const hswish = v => v <= -3 ? 0 : v >= 3 ? v : v * (v + 3) / 6;
const hsig = v => v <= -3 ? 0 : v >= 3 ? 1 : (v + 3) / 6;
function activate(y, act) {
  if (act === 'relu') { for (let i = 0; i < y.length; i++) if (y[i] < 0) y[i] = 0; }
  else if (act === 'hs') { for (let i = 0; i < y.length; i++) y[i] = hswish(y[i]); }
}

// x: channels x h x w. Three shapes occur: the dense first conv, depthwise
// k x k convs, and 1x1 convs (most of the work).
function conv(x, h, w, op) {
  const { ci, co, k, s, p, g, w: K, b } = op;
  const oh = Math.floor((h + 2 * p - k) / s) + 1, ow = Math.floor((w + 2 * p - k) / s) + 1, on = oh * ow, n = h * w;
  const y = new Float32Array(co * on);
  if (k === 1 && g === 1 && s === 1) {
    for (let o = 0; o < co; o++) {
      const yo = o * on; y.fill(b[o], yo, yo + on);
      for (let i = 0; i < ci; i++) {
        const wv = K[o * ci + i]; if (wv === 0) continue;
        const xi = i * n;
        for (let q = 0; q < on; q++) y[yo + q] += wv * x[xi + q];
      }
    }
  } else {
    const cpg = ci / g, opg = co / g;   // channels per group in and out
    for (let o = 0; o < co; o++) {
      const grp = Math.floor(o / opg), yo = o * on;
      for (let r = 0; r < oh; r++) for (let c = 0; c < ow; c++) {
        let acc = b[o];
        const iy0 = r * s - p, ix0 = c * s - p;
        for (let ii = 0; ii < cpg; ii++) {
          const xi = (grp * cpg + ii) * n, wk = (o * cpg + ii) * k * k;
          for (let ky = 0; ky < k; ky++) {
            const iy = iy0 + ky; if (iy < 0 || iy >= h) continue;
            for (let kx = 0; kx < k; kx++) {
              const ix = ix0 + kx; if (ix < 0 || ix >= w) continue;
              acc += K[wk + ky * k + kx] * x[xi + iy * w + ix];
            }
          }
        }
        y[yo + r * ow + c] = acc;
      }
    }
  }
  activate(y, op.act);
  return { y, h: oh, w: ow };
}

function squeeze(x, n, op) {   // squeeze-and-excitation: rescale each channel
  const { c, r, w1, b1, w2, b2 } = op, m = new Float32Array(c), z = new Float32Array(r);
  for (let i = 0; i < c; i++) { let t = 0; for (let q = 0; q < n; q++) t += x[i * n + q]; m[i] = t / n; }
  for (let j = 0; j < r; j++) { let t = b1[j]; for (let i = 0; i < c; i++) t += w1[j * c + i] * m[i]; z[j] = t > 0 ? t : 0; }
  for (let i = 0; i < c; i++) {
    let t = b2[i]; for (let j = 0; j < r; j++) t += w2[i * r + j] * z[j];
    const k = hsig(t);
    for (let q = 0; q < n; q++) x[i * n + q] *= k;
  }
}

function forward(x) {
  let h = net.ih, w = net.iw, c = 3;
  const saved = [];
  for (const op of net.ops) {
    if (op.t === 'conv') { const r = conv(x, h, w, op); x = r.y; h = r.h; w = r.w; c = op.co; }
    else if (op.t === 'se') squeeze(x, h * w, op);
    else if (op.t === 'save') saved.push(x);
    else if (op.t === 'add') { const a = saved.pop(); for (let i = 0; i < x.length; i++) x[i] += a[i]; }
    else if (op.t === 'gap') { const n = h * w, v = new Float32Array(c); for (let i = 0; i < c; i++) { let t = 0; for (let q = 0; q < n; q++) t += x[i * n + q]; v[i] = t / n; } x = v; }
    else if (op.t === 'fc') {
      const v = new Float32Array(op.o);
      for (let o = 0; o < op.o; o++) { let t = op.b[o]; const wo = o * op.i; for (let i = 0; i < op.i; i++) t += op.w[wo + i] * x[i]; v[o] = t; }
      activate(v, op.act); x = v;
    }
  }
  return x;
}

function softmax(z) {
  let mx = -Infinity; for (const v of z) if (v > mx) mx = v;
  let s = 0; const p = new Float32Array(z.length);
  for (let i = 0; i < z.length; i++) { p[i] = Math.exp(z[i] - mx); s += p[i]; }
  for (let i = 0; i < z.length; i++) p[i] /= s;
  return p;
}

// One crop (3 x CH x CW, 0..1) to the net's input size, as torch's
// F.interpolate(bilinear, align_corners=False) does, then normalised.
function toInput(crops, s) {
  const N = 3 * CH * CW, ih = net.ih, iw = net.iw, out = new Float32Array(3 * ih * iw);
  const sy = CH / ih, sx = CW / iw;
  for (let r = 0; r < ih; r++) {
    const fy = Math.max(0, (r + .5) * sy - .5), y0 = Math.min(CH - 1, Math.floor(fy)), y1 = Math.min(CH - 1, y0 + 1), ty = fy - y0;
    for (let q = 0; q < iw; q++) {
      const fx = Math.max(0, (q + .5) * sx - .5), x0 = Math.min(CW - 1, Math.floor(fx)), x1 = Math.min(CW - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const base = s * N + c * CH * CW;
        const v = (crops[base + y0 * CW + x0] * (1 - tx) + crops[base + y0 * CW + x1] * tx) * (1 - ty)
                + (crops[base + y1 * CW + x0] * (1 - tx) + crops[base + y1 * CW + x1] * tx) * ty;
        out[c * ih * iw + r * iw + q] = (v - net.mean[c]) / net.std[c];
      }
    }
  }
  return out;
}

// Probabilities for crops ([file][rank] order when 64), each read once.
export function classifyCrops(crops) {
  if (!net) throw new Error('board-net: weights not loaded');
  const res = [], count = crops.length / (3 * CH * CW);
  for (let s = 0; s < count; s++) res.push(softmax(forward(toInput(crops, s))));
  return res;
}

// Corners [a1, h1, h8, a8] -> a reading in js/scan.js's shape (grid row 0 =
// rank 8), with White's side guessed from the pieces.
export function readBoard(img, corners) {
  const probs = classifyCrops(squareCrops(img, corners));   // [file][rank]
  // to reading order: index r*8+c = rank 8-r, file c
  const ro = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) ro.push(probs[c * 8 + (7 - r)]);
  const pick = applySense(ro);
  const grid = [], sure = [], doubt = [];
  for (let r = 0; r < 8; r++) {
    const row = [];
    for (let c = 0; c < 8; c++) {
      const i = r * 8 + c, ch = CLASSES[pick[i]];
      row.push(ch === '.' ? '' : ch);
      sure.push(ro[i][pick[i]]);
      if (ro[i][pick[i]] < SURE) doubt.push(i);
    }
    grid.push(row);
  }
  const rd = { grid, sure, doubt };
  const flipped = looksFlipped(grid);
  return { ...(flipped ? flipReading(rd) : rd), flipped };
}
