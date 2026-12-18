// The general diagram reader's network, run in plain JavaScript (no library,
// nothing leaves the phone). Trained by tools/diagram-reader/train.py on
// practice diagrams drawn in many piece styles (gen.py); its weights are
// models/diagram-net.bin (float32, little-endian, in the order below).
//
// Input: the 64 squares of one board, each 32x32 grey (0-255), row-major from
// the picture's top-left square. Output: per square the 13 class scores
// ('.PNBRQKpnbrqk') turned into probabilities.
//
// Shape (must match train.py's Net): conv3x3 1->16, relu, maxpool2;
// conv 16->32, relu, maxpool2; conv 32->48, relu, maxpool2; conv 48->64,
// relu; average over the 4x4; dense 64->13.

export const CLASSES = '.PNBRQKpnbrqk';
export const CELL = 32;
const LAYERS = [[16, 1], [32, 16], [48, 32], [64, 48]];

let weights = null;

// Weights as one Float32Array, sliced per layer.
export function setWeights(buf) {
  const f = new Float32Array(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  let o = 0;
  const take = n => { const a = f.subarray(o, o + n); o += n; return a; };
  const conv = LAYERS.map(([co, ci]) => ({ co, ci, w: take(co * ci * 9), b: take(co) }));
  const fc = { w: take(13 * 64), b: take(13) };
  if (o !== f.length) throw new Error(`diagram-net: ${f.length} weights, expected ${o}`);
  weights = { conv, fc };
}

export async function loadWeights(url = 'models/diagram-net.bin') {
  if (weights) return;
  const r = await fetch(url);
  if (!r.ok) throw new Error('diagram-net weights: ' + r.status);
  setWeights(await r.arrayBuffer());
}

export const ready = () => !!weights;

// 3x3 convolution, padding 1, then ReLU.
function conv3(x, ci, n, L) {
  const { co, w, b } = L, y = new Float32Array(co * n * n);
  for (let o = 0; o < co; o++) {
    const yo = o * n * n;
    y.fill(b[o], yo, yo + n * n);
    for (let i = 0; i < ci; i++) {
      const xi = i * n * n, wk = (o * ci + i) * 9;
      for (let ky = 0; ky < 3; ky++) {
        for (let kx = 0; kx < 3; kx++) {
          const wv = w[wk + ky * 3 + kx];
          if (wv === 0) continue;
          const dy = ky - 1, dx = kx - 1;
          const y0 = Math.max(0, -dy), y1 = Math.min(n, n - dy), x0 = Math.max(0, -dx), x1 = Math.min(n, n - dx);
          for (let r = y0; r < y1; r++) {
            const yr = yo + r * n, xr = xi + (r + dy) * n + dx;
            for (let c = x0; c < x1; c++) y[yr + c] += wv * x[xr + c];
          }
        }
      }
    }
  }
  for (let k = 0; k < y.length; k++) if (y[k] < 0) y[k] = 0;
  return y;
}

function pool2(x, ch, n) {
  const m = n >> 1, y = new Float32Array(ch * m * m);
  for (let c = 0; c < ch; c++) {
    for (let r = 0; r < m; r++) {
      for (let q = 0; q < m; q++) {
        const i = c * n * n + 2 * r * n + 2 * q;
        y[c * m * m + r * m + q] = Math.max(x[i], x[i + 1], x[i + n], x[i + n + 1]);
      }
    }
  }
  return y;
}

// Scores for one normalised 32x32 square.
function forward(x) {
  const [L1, L2, L3, L4] = weights.conv;
  let h = pool2(conv3(x, 1, 32, L1), 16, 32);
  h = pool2(conv3(h, 16, 16, L2), 32, 16);
  h = pool2(conv3(h, 32, 8, L3), 48, 8);
  h = conv3(h, 48, 4, L4);
  const v = new Float32Array(64);
  for (let c = 0; c < 64; c++) { let s = 0; for (let k = 0; k < 16; k++) s += h[c * 16 + k]; v[c] = s / 16; }
  const { w, b } = weights.fc, out = new Float32Array(13);
  for (let o = 0; o < 13; o++) { let s = b[o]; for (let i = 0; i < 64; i++) s += w[o * 64 + i] * v[i]; out[o] = s; }
  return out;
}

function softmax(z) {
  let mx = -Infinity; for (const v of z) if (v > mx) mx = v;
  let s = 0; const p = new Float32Array(z.length);
  for (let i = 0; i < z.length; i++) { p[i] = Math.exp(z[i] - mx); s += p[i]; }
  for (let i = 0; i < z.length; i++) p[i] /= s;
  return p;
}

// squares: Uint8Array(64 * 32 * 32), grey, the board's 64 squares in reading
// order. The whole board is scaled to mean 0 and spread 1 first (train.py norm).
// Returns [{ piece: '.'|'P'|..., p: probability, probs: Float32Array(13) }] x 64.
export function classifySquares(squares) {
  if (!weights) throw new Error('diagram-net: weights not loaded');
  const N = CELL * CELL;
  let m = 0; for (let i = 0; i < squares.length; i++) m += squares[i];
  m /= squares.length;
  let v = 0; for (let i = 0; i < squares.length; i++) v += (squares[i] - m) ** 2;
  const sd = Math.sqrt(v / squares.length) + 1e-3;
  const res = [];
  for (let s = 0; s < 64; s++) {
    const x = new Float32Array(N);
    for (let i = 0; i < N; i++) x[i] = (squares[s * N + i] - m) / sd;
    const probs = softmax(forward(x));
    let k = 0; for (let i = 1; i < 13; i++) if (probs[i] > probs[k]) k = i;
    res.push({ piece: CLASSES[k], p: probs[k], probs });
  }
  return res;
}
