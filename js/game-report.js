// "Informe de tus partidas" (v287, Adrian's premium list item 2, after
// aimchess): what a set of MY games says — results, openings, the slips I keep
// making, and what to train. The games come from Play's history (against the
// engine) or from a base (a tournament of my own); for a base the player says
// which name is theirs. Pure: no screen, no engine (the deep analysis with the
// engine is js/report-ui.js; its arithmetic is here: moveLoss, accuracy).
import { Chess } from '../vendor/chess.js';
import { parsePgn } from './tree.js';
import { classifyOpening } from './openings-eco.js';
import { explainMove } from './move-explain.js';

// Names compared without case, accents or punctuation: "Fuentes, Adrián" = "fuentes adrian".
export const normName = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

// The players of a set of games, most games first (for "Who are you?").
export function playerNames(games) {
  const count = new Map();
  for (const g of games) for (const n of [g.white, g.black]) {
    const k = normName(n);
    if (!k || k === '?' || k === 'unknown') continue;
    const e = count.get(k) || { name: String(n).trim(), n: 0 };
    e.n++; count.set(k, e);
  }
  return [...count.values()].sort((a, b) => b.n - a.n);
}

// Which side I played, from my names; null when I am not in the game.
export function colorOf(g, names) {
  const mine = new Set(names.map(normName));
  if (mine.has(normName(g.white))) return 'w';
  if (mine.has(normName(g.black))) return 'b';
  return null;
}

export function outcomeOf(result, color) {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return color === 'w' ? 'win' : 'loss';
  if (result === '0-1') return color === 'b' ? 'win' : 'loss';
  return null;
}

// The main line of a PGN: its start and its moves (SAN).
export function mainLine(pgn) {
  const tree = parsePgn(pgn);
  const sans = [];
  for (let n = tree.root.children[0]; n; n = n.children[0]) sans.push(n.san);
  return { startFen: tree.startFen, sans };
}

const PIECE_VALUE = { q: 9, r: 5, b: 3, n: 3 };
// Opening up to move 12; the endgame once little is left besides pawns
// (both sides' pieces together worth 20 or less); the middlegame between.
export function phaseOf(chess, moveNo) {
  if (moveNo <= 12) return 'opening';
  let m = 0;
  for (const row of chess.board()) for (const p of row) if (p) m += PIECE_VALUE[p.type] || 0;
  return m <= 20 ? 'end' : 'middle';
}

// One game, from my side: {outcome, opening, hangs:{opening,middle,end},
// mates, slipped, timeout, moves}. `g`: {pgn, color, result?, outcome?, endReason?}.
export function analyzeGame(g) {
  const { startFen, sans } = mainLine(g.pgn);
  const chess = new Chess(startFen);
  const hangs = { opening: 0, middle: 0, end: 0 };
  let mates = 0;
  for (const san of sans) {
    const mine = chess.turn() === g.color;
    if (mine) {
      const fen = chess.fen();
      const facts = explainMove(fen, san);
      const phase = phaseOf(chess, +fen.split(' ')[5]);
      if (facts.some(f => f.k === 'hangs')) hangs[phase]++;
      if (facts.some(f => f.k === 'allows_mate')) mates++;
    }
    try { chess.move(san); } catch { break; }
  }
  const outcome = g.outcome && g.outcome !== 'unfinished' ? g.outcome : outcomeOf(g.result, g.color);
  const opening = g.opening || classifyOpening(sans) || '';
  return { outcome, opening, hangs, mates, slipped: hangs.opening + hangs.middle + hangs.end + mates > 0,
    timeout: g.endReason === 'timeout' && outcome === 'loss', color: g.color, moves: Math.ceil(sans.length / 2) };
}

const score = (w, d, n) => (n ? (w + d / 2) / n : 0);

// The report of analysed games. `weakTheme` (the player's weakest puzzle
// theme) fills "train this" when the games show no clear slip.
export function buildReport(list, { weakTheme = null } = {}) {
  const done = list.filter(a => a.outcome);
  const tally = arr => {
    const w = arr.filter(a => a.outcome === 'win').length, d = arr.filter(a => a.outcome === 'draw').length;
    return { n: arr.length, w, d, l: arr.length - w - d, pct: score(w, d, arr.length) };
  };
  const all = tally(done);
  const byColor = { w: tally(done.filter(a => a.color === 'w')), b: tally(done.filter(a => a.color === 'b')) };
  const op = new Map();
  for (const a of done) if (a.opening) { const e = op.get(a.opening) || []; e.push(a); op.set(a.opening, e); }
  const openings = [...op.entries()].map(([name, arr]) => ({ name, ...tally(arr) })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const hangs = { opening: 0, middle: 0, end: 0 };
  for (const a of list) for (const k of Object.keys(hangs)) hangs[k] += a.hangs[k];
  const hangsTotal = hangs.opening + hangs.middle + hangs.end;
  const hangGames = list.filter(a => a.hangs.opening + a.hangs.middle + a.hangs.end > 0).length;
  const mates = list.reduce((n, a) => n + a.mates, 0);
  const timeouts = list.filter(a => a.timeout).length;
  const recs = [];
  if (hangsTotal >= 2) recs.push({ k: 'theme', theme: 'hangingPiece', why: 'hangs' });
  if (mates >= 1) recs.push({ k: 'theme', theme: 'mateIn1', why: 'mates' });
  const worst = openings.filter(o => o.n >= 3 && o.pct < 0.4).sort((a, b) => a.pct - b.pct)[0];
  if (worst) recs.push({ k: 'opening', name: worst.name, n: worst.n, l: worst.l });
  if (timeouts >= 2) recs.push({ k: 'clock', n: timeouts });
  if (!recs.length && weakTheme) recs.push({ k: 'theme', theme: weakTheme, why: 'weak' });
  return { ...all, byColor, openings: openings.slice(0, 4), hangs, hangsTotal, hangGames, mates, timeouts, recs: recs.slice(0, 3) };
}

// ── the deep analysis: arithmetic ──
// A score from White's side → from `color`'s, mates folded to ±1000.
export const forSide = (s, color) => Math.max(-1000, Math.min(1000, color === 'w' ? s : -s));
// What a move cost: the score before it minus the score after it, both from
// the mover's side, never below 0.
export const moveLoss = (before, after, color) => Math.max(0, forSide(before, color) - forSide(after, color));
export const classify = loss => (loss >= 300 ? 'blunder' : loss >= 100 ? 'mistake' : loss >= 50 ? 'inaccuracy' : 'ok');
// The app's accuracy (the same formula as the Game Review, from average loss).
export const accuracy = avg => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * avg) - 3.1668));
