// "Informe de tus partidas" (v287): who I am in a base, what my games say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normName, playerNames, colorOf, outcomeOf, analyzeGame, buildReport, moveLoss, classify, accuracy } from '../../js/game-report.js';

test('names match without case, accents or commas', () => {
  assert.equal(normName('Fuentes, Adrián'), normName('fuentes adrian'));
  const games = [{ white: 'Fuentes, Adrián', black: 'López, Ana' }, { white: 'Pérez', black: 'fuentes adrian' }, { white: '?', black: 'Fuentes, Adrián' }];
  assert.equal(playerNames(games)[0].n, 3);
  assert.equal(colorOf(games[1], ['Fuentes, Adrián']), 'b');
  assert.equal(colorOf({ white: 'A', black: 'B' }, ['Fuentes']), null);
});

test('the result from my side', () => {
  assert.equal(outcomeOf('1-0', 'w'), 'win');
  assert.equal(outcomeOf('1-0', 'b'), 'loss');
  assert.equal(outcomeOf('1/2-1/2', 'b'), 'draw');
  assert.equal(outcomeOf('*', 'w'), null);
});

test('a game where I fall for the Scholar\'s mate: an allowed mate, the opening named', () => {
  const a = analyzeGame({ pgn: '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0', color: 'b', result: '1-0' });
  assert.equal(a.outcome, 'loss');
  assert.equal(a.mates, 1);
  assert.ok(a.slipped);
  assert.ok(a.opening.length > 0);
});

test('the report: score, colours, the opening that goes worst, and what to train', () => {
  const mk = (o, color, opening, extra = {}) => ({ outcome: o, color, opening, hangs: { opening: 0, middle: 0, end: 0 }, mates: 0, timeout: false, ...extra });
  const list = [
    mk('loss', 'b', 'Sicilian Defense', { hangs: { opening: 0, middle: 2, end: 0 } }),
    mk('loss', 'b', 'Sicilian Defense', { mates: 1 }),
    mk('loss', 'b', 'Sicilian Defense'),
    mk('win', 'w', 'Italian Game'), mk('win', 'w', 'Italian Game'), mk('draw', 'w', 'Italian Game'),
  ];
  const r = buildReport(list);
  assert.equal(r.n, 6);
  assert.equal(r.w, 2); assert.equal(r.d, 1); assert.equal(r.l, 3);
  assert.equal(Math.round(r.pct * 100), 42);
  assert.equal(r.byColor.w.n, 3);
  assert.equal(r.hangs.middle, 2);
  assert.deepEqual(r.recs.map(x => x.k + ':' + (x.theme || x.name || '')), ['theme:hangingPiece', 'theme:mateIn1', 'opening:Sicilian Defense']);
});

test('with no clear slip, the weakest puzzle theme is what to train', () => {
  const r = buildReport([{ outcome: 'win', color: 'w', opening: 'x', hangs: { opening: 0, middle: 0, end: 0 }, mates: 0, timeout: false }], { weakTheme: 'fork' });
  assert.deepEqual(r.recs, [{ k: 'theme', theme: 'fork', why: 'weak' }]);
});

test('the cost of a move, its class, and the accuracy', () => {
  assert.equal(moveLoss(50, -300, 'w'), 350);
  assert.equal(moveLoss(-50, 300, 'b'), 350);
  assert.equal(moveLoss(9999, 9999, 'w'), 0);
  assert.equal(classify(350), 'blunder');
  assert.equal(classify(120), 'mistake');
  assert.equal(classify(60), 'inaccuracy');
  assert.equal(Math.round(accuracy(0)), 100);
  assert.ok(accuracy(50) < accuracy(20));
});
