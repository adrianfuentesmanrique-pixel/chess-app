// Scan, flat diagrams (js/scan.js, js/diagram-net.js): the JavaScript network
// gives the same answers as the Python one it was trained as, and two real
// book diagrams (Hellsten's wood board, Dvoretsky's hatched one) are found and
// read whole. Fixtures: tests/fixtures/scan (made by tools/diagram-reader).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setWeights, classifySquares, CLASSES } from '../../js/diagram-net.js';
import { solidity, readStrict, READ_SURE, findDiagram, squaresOf, readSquares, applySense, scanDiagram, gridToFen, flipReading, looksFlipped, diagramFlipped } from '../../js/scan.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(here, '..', 'fixtures', 'scan');
const expected = JSON.parse(fs.readFileSync(path.join(FX, 'expected.json'), 'utf8'));
setWeights(fs.readFileSync(path.join(here, '..', '..', 'models', 'diagram-net.bin')));

function imageOf(name) {
  const { w, h } = expected[name];
  const g = fs.readFileSync(path.join(FX, name + '.gray'));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = g[i]; data[4 * i + 3] = 255; }
  return { width: w, height: h, data };
}

test('the JS network matches the trained one square by square', () => {
  const sq = new Uint8Array(fs.readFileSync(path.join(FX, 'he.squares')));
  const res = classifySquares(sq);
  let worst = 0;
  res.forEach((r, i) => { for (let k = 0; k < 13; k++) worst = Math.max(worst, Math.abs(r.probs[k] - expected.he.probs[i][k])); });
  assert.ok(worst < 2e-3, `largest probability difference ${worst}`);
});

for (const name of ['he', 'dv']) {
  test(`a real book diagram is found and read exactly (${name})`, () => {
    const r = scanDiagram(imageOf(name));
    assert.equal(r.found, true);
    assert.equal(gridToFen(r.grid).split(' ')[0], expected[name].fen);
    assert.equal(r.flipped, false);
  });
}

test('chess common sense: one king a side, no pawns on the edge ranks', () => {
  const probs = Array.from({ length: 64 }, () => { const a = new Float32Array(13); a[0] = 1; return a; });
  const K = CLASSES.indexOf('K'), Q = CLASSES.indexOf('Q'), k = CLASSES.indexOf('k'), P = CLASSES.indexOf('P'), R = CLASSES.indexOf('R');
  // two white "kings": the less sure becomes its second answer (a queen)
  probs[10] = Float32Array.from({ length: 13 }, (_, i) => (i === K ? .9 : 0)); probs[20] = Float32Array.from({ length: 13 }, (_, i) => (i === K ? .5 : i === Q ? .4 : 0));
  // no black king read anywhere, but one square half thinks so
  probs[40] = Float32Array.from({ length: 13 }, (_, i) => (i === 0 ? .7 : i === k ? .3 : 0));
  // a "pawn" on rank 8 becomes its next answer
  probs[3] = Float32Array.from({ length: 13 }, (_, i) => (i === P ? .6 : i === R ? .3 : 0));
  const pick = applySense(probs);
  assert.equal(pick[10], K); assert.equal(pick[20], Q); assert.equal(pick[40], k); assert.equal(pick[3], R);
});

test('a board with Black at the bottom is noticed and turned', () => {
  const grid = [['', '', '', '', '', '', 'K', ''], ['P', 'P', '', '', '', '', '', ''], ...Array.from({ length: 4 }, () => Array(8).fill('')),
    ['p', 'p', 'p', '', '', '', '', ''], ['', 'k', '', '', '', '', '', '']];
  assert.equal(looksFlipped(grid), true);
  assert.equal(diagramFlipped(grid), true);
  const f = flipReading({ grid, sure: Array(64).fill(1), doubt: [0] });
  assert.equal(f.grid[7][1], 'K'); assert.deepEqual(f.doubt, [63]);
});

test('an endgame diagram with the kings walked up is NOT turned (book diagrams)', () => {
  // White Kc7 with pawns b7 c7-side about to queen, Black's king down on e3
  const grid = Array.from({ length: 8 }, () => Array(8).fill(''));
  grid[1][2] = 'K'; grid[1][1] = 'P'; grid[1][0] = 'P'; grid[5][4] = 'k'; grid[3][6] = 'p';
  assert.equal(looksFlipped(grid), true);
  assert.equal(diagramFlipped(grid), false);
});

test('no board in a picture of text', () => {
  const w = 300, h = 200, data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 20; y < 180; y += 12) for (let x = 20; x < 280; x++) if ((x * 7 + y) % 9 < 5) { const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = 30; }
  assert.equal(findDiagram({ width: w, height: h, data }), null);
});

test('squaresOf returns 64 grey 32x32 squares', () => {
  const img = imageOf('he');
  const sq = squaresOf(img, [[0, 0], [248, 0], [248, 248], [0, 248]]);
  assert.equal(sq.length, 64 * 32 * 32);
  const rd = readSquares(sq);
  assert.equal(rd.grid.length, 8);
});

// v442: the Read tab shows a piece only when it is sure AND the ink agrees.
test('solidity: a filled shape is solid, an outline and hatching are not', () => {
  const C = 32, sq = new Uint8Array(64 * C * C).fill(240);
  const put = (q, f) => { for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) if (f(x, y)) sq[q * C * C + y * C + x] = 20; };
  put(0, (x, y) => x >= 8 && x < 24 && y >= 6 && y < 26);                               // a black body
  put(1, (x, y) => (x === 8 || x === 23 || y === 6 || y === 25) && x >= 8 && x < 24 && y >= 6 && y < 26);  // an outline
  put(2, (x, y) => (x + y) % 4 === 0);                                                  // hatching
  const s = solidity(sq);
  assert.ok(s[0] > 0.3, 'body ' + s[0]);
  assert.ok(s[1] < 0.02 && s[2] < 0.02, 'outline ' + s[1] + ', hatch ' + s[2]);
});

test('readStrict leaves the real diagrams whole and only empties, never adds', () => {
  for (const name of ['he', 'dv']) {
    const sq = squaresOf(imageOf(name), findDiagram(imageOf(name)));
    const loose = readSquares(sq), strict = readStrict(sq);
    assert.ok(READ_SURE >= 0.9);
    for (let i = 0; i < 64; i++) {
      const a = loose.grid[i >> 3][i & 7], b = strict.grid[i >> 3][i & 7];
      assert.ok(b === a || (b === '' && strict.doubt.includes(i)), name + ' square ' + i);
    }
    assert.equal(gridToFen(strict.grid).split(' ')[0], expected[name].fen, name);
  }
});
