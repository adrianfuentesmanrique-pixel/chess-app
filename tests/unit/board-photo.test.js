// Scan, real board (js/board-photo.js): the board geometry and the network reading one of Adrian's photos the way the
// trained Python network does (fixtures: tests/fixtures/scan/board-*).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homography, camera, squareCrops, setBoardNet, classifyCrops, readBoard, CW, CH } from '../../js/board-photo.js';
import { gridToFen } from '../../js/scan.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(here, '..', 'fixtures', 'scan');

const apply = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
const near = (a, b, tol) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;

// a board seen from the player's side: far edge narrower
const TRUE = [[60, 520], [540, 520], [450, 180], [150, 180]];

test('the homography sends the board corners to the picture corners', () => {
  const H = homography(TRUE);
  [[0, 0], [8, 0], [8, 8], [0, 8]].forEach(([x, y], k) => assert.ok(near(apply(H, x, y), TRUE[k], 1e-6)));
});

test('the camera agrees with the homography on the board plane, and pieces stand up', () => {
  const H = homography(TRUE), proj = camera(H, 600, 700);
  for (const [x, y] of [[0, 0], [3.5, 2], [8, 8], [1, 7]]) assert.ok(near(proj(x, y, 0), apply(H, x, y), 1e-6));
  // a point above a square is higher on the picture (smaller y)
  assert.ok(proj(4, 4, 1)[1] < proj(4, 4, 0)[1]);
});

// a flat checkerboard drawn through TRUE
function drawBoard() {
  const W = 600, Hh = 700, data = new Uint8ClampedArray(W * Hh * 4);
  const H = homography(TRUE);
  // inverse by solving per pixel: use the homography of the reverse mapping
  const inv = homography([[0, 0], [8, 0], [8, 8], [0, 8]].map(([x, y]) => [x, y]));
  void inv;
  // invert H (3x3)
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const w = A[6] * x + A[7] * y + A[8], u = (A[0] * x + A[1] * y + A[2]) / w, v = (A[3] * x + A[4] * y + A[5]) / w;
    let val = 90;   // the table
    if (u >= 0 && u < 8 && v >= 0 && v < 8) val = (Math.floor(u) + Math.floor(v)) % 2 === 0 ? 70 : 225;   // a1 dark
    const o = (y * W + x) * 4; data[o] = data[o + 1] = data[o + 2] = val; data[o + 3] = 255;
  }
  return { width: W, height: Hh, data };
}

test('one square crop per square, 48x96 RGB', () => {
  const crops = squareCrops(drawBoard(), TRUE);
  assert.equal(crops.length, 64 * 3 * CH * CW);
});

const exp = path.join(FX, 'board-expected.json');
const E = JSON.parse(fs.readFileSync(exp, 'utf8'));
const ROOT = path.join(here, '..', '..');
setBoardNet(JSON.parse(fs.readFileSync(path.join(ROOT, 'models', 'board-net.json'), 'utf8')), fs.readFileSync(path.join(ROOT, 'models', 'board-net.bin')));
function photo() {
  const rgb = fs.readFileSync(path.join(FX, 'board.rgb')), data = new Uint8ClampedArray(E.w * E.h * 4);
  for (let i = 0; i < E.w * E.h; i++) { data[4 * i] = rgb[3 * i]; data[4 * i + 1] = rgb[3 * i + 1]; data[4 * i + 2] = rgb[3 * i + 2]; data[4 * i + 3] = 255; }
  return { width: E.w, height: E.h, data };
}

test('the JS network gives the trained network\'s probabilities (Python crops)', () => {
  const u8 = fs.readFileSync(path.join(FX, 'board.crops'));   // n x 96 x 48 x 3, RGB
  const n = E.pick.length, crops = new Float32Array(n * 3 * CH * CW);
  for (let s = 0; s < n; s++) for (let r = 0; r < CH; r++) for (let q = 0; q < CW; q++) for (let c = 0; c < 3; c++)
    crops[s * 3 * CH * CW + c * CH * CW + r * CW + q] = u8[((s * CH + r) * CW + q) * 3 + c] / 255;
  const probs = classifyCrops(crops);
  let worst = 0;
  probs.forEach((p, s) => p.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - E.probs[s][k])); }));
  assert.ok(worst < 0.02, `largest probability difference ${worst}`);   // float16 weights
});

test('JS cuts the same squares out of the photo as OpenCV', () => {
  const u8 = fs.readFileSync(path.join(FX, 'board.crops'));
  const jc = squareCrops(photo(), E.corners);
  let diff = 0, cnt = 0;
  E.pick.forEach(([i, j], s) => {
    for (let r = 0; r < CH; r++) for (let q = 0; q < CW; q++) for (let c = 0; c < 3; c++) {
      diff += Math.abs(jc[(i * 8 + j) * 3 * CH * CW + c * CH * CW + r * CW + q] - u8[((s * CH + r) * CW + q) * 3 + c] / 255); cnt++;
    }
  });
  assert.ok(diff / cnt < 0.03, `mean crop difference ${diff / cnt}`);
});

test('a real photo is read start to end', () => {
  const r = readBoard(photo(), E.corners);
  const got = gridToFen(r.grid).split(' ')[0];
  const a = got.replace(/\d/g, n => '.'.repeat(+n)), b = E.fen.replace(/\d/g, n => '.'.repeat(+n));
  let wrong = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) wrong++;
  assert.ok(wrong <= E.wrong, `${wrong} squares differ: ${got} vs ${E.fen}`);
});
