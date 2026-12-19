// The scoresheet networks, run in plain JavaScript (no library, nothing leaves
// the phone).
//
// 1. The rule finder (tools/scoresheets/train_lines.py, models/sheet-lines.bin):
//    a small U-Net that takes the whole photo, grey, squeezed to 384x704, and
//    returns two masks: the horizontal rules and the vertical rules of the
//    move tables.
// 2. The move reader (tools/scoresheets/train_cells.py, SHEET_NET=small,
//    packed by export_cells.py into models/sheet-cells.bin): one move box,
//    160x56 grey, in; 40 columns of letter scores (log-probabilities over
//    sheet-decode.js ALPHA, class 0 = blank) out. Its BatchNorms are already
//    folded into the convolutions.
//
// Both weight files are float32 little-endian, in the order the layers are
// used below.

export const OW = 384, OH = 704;      // rule-finder input size
export const BW = 160, BH = 56;       // move box size
const NC = 31;
const LINE_CH = [8, 16, 24, 32];
const CELL_WID = [16, 32, 48, 48, 64, 64];

let lines = null, cells = null;

function reader(buf) {
  const f = new Float32Array(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  let o = 0;
  const take = n => { const a = f.subarray(o, o + n); o += n; return a; };
  const conv = (co, ci, k) => ({ co, ci, k, w: take(co * ci * k), b: take(co) });
  return { f, conv, end: () => o };
}

export function setLineWeights(buf) {
  const r = reader(buf), [a, b, c, d] = LINE_CH;
  const cb = (i, o) => [r.conv(o, i, 9), r.conv(o, o, 9)];
  const net = { e1: cb(1, a), e2: cb(a, b), e3: cb(b, c), e4: cb(c, d), d3: cb(d + c, c), d2: cb(c + b, b), d1: cb(b + a, a), head: r.conv(2, a, 1) };
  if (r.end() !== r.f.length) throw new Error(`sheet-lines: ${r.f.length} weights, expected ${r.end()}`);
  lines = net;
}

export function setCellWeights(buf) {
  const r = reader(buf), [a, b, c, d, e, f] = CELL_WID;
  const net = {
    f: [r.conv(a, 1, 9), r.conv(b, a, 9), r.conv(c, b, 9), r.conv(d, c, 9), r.conv(e, d, 9), r.conv(f, e, 9)],
    s: [r.conv(f, f, 3), r.conv(f, f, 3), r.conv(f, f, 5)],
    o: r.conv(NC, f, 1),
  };
  if (r.end() !== r.f.length) throw new Error(`sheet-cells: ${r.f.length} weights, expected ${r.end()}`);
  cells = net;
}

async function fetchBin(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ': ' + r.status);
  return r.arrayBuffer();
}

export async function loadWeights(base = 'models/') {
  if (!lines) setLineWeights(await fetchBin(base + 'sheet-lines.bin'));
  if (!cells) setCellWeights(await fetchBin(base + 'sheet-cells.bin'));
}

export const ready = () => !!(lines && cells);

// Maps are stored pixel by pixel, channels innermost (index (r*w + c)*ch + k):
// the inner loop then runs over output channels in memory order, which the
// JIT turns into fast straight-line code (about 3x the channel-first loop).
// Weights are reordered once to [tap][in][out] (wT below).

// 3x3 convolution with padding 1 on an h x w map; optional ReLU.
function conv3(x, h, w, L, relu = true) {
  const { co, ci, b } = L, wt = L.wT || (L.wT = transpose(L)), y = new Float32Array(h * w * co);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const yo = (r * w + c) * co;
      for (let o = 0; o < co; o++) y[yo + o] = b[o];
      for (let ky = 0; ky < 3; ky++) {
        const rr = r + ky - 1; if (rr < 0 || rr >= h) continue;
        for (let kx = 0; kx < 3; kx++) {
          const cc = c + kx - 1; if (cc < 0 || cc >= w) continue;
          const xo = (rr * w + cc) * ci, wo = (ky * 3 + kx) * ci * co;
          for (let i = 0; i < ci; i++) {
            const xv = x[xo + i]; if (xv === 0) continue;
            const wi = wo + i * co;
            for (let o = 0; o < co; o++) y[yo + o] += wt[wi + o] * xv;
          }
        }
      }
      if (relu) for (let o = 0; o < co; o++) if (y[yo + o] < 0) y[yo + o] = 0;
    }
  }
  return y;
}

// [out][in][tap] -> [tap][in][out]
function transpose({ co, ci, k, w }) {
  const t = new Float32Array(w.length);
  for (let o = 0; o < co; o++) for (let i = 0; i < ci; i++) for (let j = 0; j < k; j++) t[(j * ci + i) * co + o] = w[(o * ci + i) * k + j];
  return t;
}

// max-pool by (ph, pw) with the same stride.
function pool(x, ch, h, w, ph, pw) {
  const H = Math.floor(h / ph), W = Math.floor(w / pw), y = new Float32Array(H * W * ch).fill(-Infinity);
  for (let r = 0; r < H; r++) for (let q = 0; q < W; q++) {
    const yo = (r * W + q) * ch;
    for (let a = 0; a < ph; a++) for (let b = 0; b < pw; b++) {
      const xo = ((r * ph + a) * w + q * pw + b) * ch;
      for (let k = 0; k < ch; k++) if (x[xo + k] > y[yo + k]) y[yo + k] = x[xo + k];
    }
  }
  return y;
}

// nearest-neighbour x2 upsampling of `up` (cu channels, h/2 x w/2), joined
// with `skip` (cs channels, h x w) along the channels, `up` first.
function upCat(up, cu, skip, cs, h, w) {
  const C = cu + cs, w2 = w >> 1, y = new Float32Array(h * w * C);
  for (let r = 0; r < h; r++) for (let q = 0; q < w; q++) {
    const yo = (r * w + q) * C, uo = ((r >> 1) * w2 + (q >> 1)) * cu, so = (r * w + q) * cs;
    for (let k = 0; k < cu; k++) y[yo + k] = up[uo + k];
    for (let k = 0; k < cs; k++) y[yo + cu + k] = skip[so + k];
  }
  return y;
}

// The two rule masks for a grey OW x OH picture (Float32Array, 0-255).
// Returns { hor, ver }: Uint8Array OW*OH, 1 where the rule probability > 0.5.
export function findRules(grey) {
  const n = OW * OH;
  let m = 0; for (let k = 0; k < n; k++) m += grey[k]; m /= n;
  let v = 0; for (let k = 0; k < n; k++) v += (grey[k] - m) ** 2;
  const sd = Math.sqrt(v / n) + 1e-3, x = new Float32Array(n);
  for (let k = 0; k < n; k++) x[k] = (grey[k] - m) / sd;
  const [a, b, c, d] = LINE_CH, L = lines;
  const cb = (t, h, w, [p, q]) => conv3(conv3(t, h, w, p), h, w, q);
  const H1 = OH, W1 = OW, H2 = H1 / 2, W2 = W1 / 2, H3 = H2 / 2, W3 = W2 / 2, H4 = H3 / 2, W4 = W3 / 2;
  const e1 = cb(x, H1, W1, L.e1);
  const e2 = cb(pool(e1, a, H1, W1, 2, 2), H2, W2, L.e2);
  const e3 = cb(pool(e2, b, H2, W2, 2, 2), H3, W3, L.e3);
  const e4 = cb(pool(e3, c, H3, W3, 2, 2), H4, W4, L.e4);
  const d3 = cb(upCat(e4, d, e3, c, H3, W3), H3, W3, L.d3);
  const d2 = cb(upCat(d3, c, e2, b, H2, W2), H2, W2, L.d2);
  const d1 = cb(upCat(d2, b, e1, a, H1, W1), H1, W1, L.d1);
  const hor = new Uint8Array(n), ver = new Uint8Array(n), hw = L.head.w, hb = L.head.b;
  for (let k = 0; k < n; k++) {
    let s0 = hb[0], s1 = hb[1];
    for (let i = 0; i < a; i++) { const t = d1[k * a + i]; s0 += hw[i] * t; s1 += hw[a + i] * t; }
    hor[k] = s0 > 0 ? 1 : 0; ver[k] = s1 > 0 ? 1 : 0;   // sigmoid > 0.5
  }
  return { hor, ver };
}

// 1-D convolution over 40 columns, kernel k, padding k>>1.
function conv1(x, L, T) {
  const { co, ci, k, w, b } = L, p = k >> 1, y = new Float32Array(co * T);
  for (let o = 0; o < co; o++) {
    for (let t = 0; t < T; t++) {
      let s = b[o];
      for (let i = 0; i < ci; i++) {
        const wk = (o * ci + i) * k, xi = i * T;
        for (let j = 0; j < k; j++) { const tt = t + j - p; if (tt >= 0 && tt < T) s += w[wk + j] * x[xi + tt]; }
      }
      y[o * T + t] = s;
    }
  }
  return y;
}

// Letter scores for one move box (grey 0-255, BW x BH, row-major).
// Returns 40 rows of NC log-probabilities, as sheet-decode.js expects.
export function readBox(box) {
  const n = BW * BH;
  let m = 0; for (let k = 0; k < n; k++) m += box[k] / 255; m /= n;
  let v = 0; for (let k = 0; k < n; k++) v += (box[k] / 255 - m) ** 2;
  const sd = Math.sqrt(v / (n - 1)) + 0.05, x = new Float32Array(n);   // torch std: unbiased
  for (let k = 0; k < n; k++) x[k] = (m - box[k] / 255) / sd;            // ink positive
  const [a, b, c, d, e] = CELL_WID, F = cells.f;
  let h = pool(conv3(x, BH, BW, F[0]), a, BH, BW, 2, 2);                  // 28 x 80
  h = pool(conv3(h, 28, 80, F[1]), b, 28, 80, 2, 2);                       // 14 x 40
  h = conv3(conv3(h, 14, 40, F[2]), 14, 40, F[3]);
  h = pool(h, d, 14, 40, 2, 1);                                            // 7 x 40
  h = conv3(conv3(h, 7, 40, F[4]), 7, 40, F[5]);
  const f = CELL_WID[5], T = 40;
  let s = new Float32Array(f * T);                                         // max over height
  for (let ch = 0; ch < f; ch++) for (let t = 0; t < T; t++) {
    let mx = -Infinity; for (let r = 0; r < 7; r++) { const q = h[(r * T + t) * f + ch]; if (q > mx) mx = q; }
    s[ch * T + t] = mx;
  }
  for (const L of cells.s) { const u = conv1(s, L, T); for (let k = 0; k < u.length; k++) s[k] += u[k] > 0 ? u[k] : 0; }
  const z = conv1(s, cells.o, T), out = [];
  for (let t = 0; t < T; t++) {
    let mx = -Infinity; for (let c2 = 0; c2 < NC; c2++) if (z[c2 * T + t] > mx) mx = z[c2 * T + t];
    let se = 0; for (let c2 = 0; c2 < NC; c2++) se += Math.exp(z[c2 * T + t] - mx);
    const ls = mx + Math.log(se), row = new Array(NC);
    for (let c2 = 0; c2 < NC; c2++) row[c2] = z[c2 * T + t] - ls;
    out.push(row);
  }
  return out;
}
