// A teacher's own problems (v273, Adrian 2026-12-01). A problem is a game in
// one of the teacher's BASES: its starting position, and its main line as the
// answer — the first move is the student's (unlike the app's puzzles, whose
// first move is the opponent's, played for you). It travels inside a 'list'
// homework packed like any puzzle (js/firebase.js packPuzzle), with an id
// starting `c_`, rating 0 and no themes, so the rules need no new shape.
//
// Such a problem never moves a rating (Puzzles, Blindfold and Sealed Moves
// all ask isCustom()). The teacher also picks how it is played — `mode`:
// normal / blind / sealed — and, for normal and blind, `engine`: 0, or how
// many moves the engine answers when the student finds ANOTHER good move
// (judgeMove), after which the problem counts as solved.
import { Chess } from '../vendor/chess.js';
import { parsePgn } from './tree.js';
import { calcSideOk } from './calc.js';

export const CUSTOM_PREFIX = 'c_';
export const MAX_ENGINE_MOVES = 10;
export const HW_MODES = ['normal', 'blind', 'sealed'];
// The longest answer kept: packPuzzle allows 40 moves.
const MAX_MOVES = 40;

export const isCustom = p => !!p && typeof p.id === 'string' && p.id.startsWith(CUSTOM_PREFIX);

// A short, stable id from the position and the answer: the same problem sent
// twice is the same puzzle (its doneIds and results line up).
function idOf(fen, moves) {
  let h = 5381;
  for (const ch of fen + '|' + moves.join(' ')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return CUSTOM_PREFIX + h.toString(36) + moves.length.toString(36);
}

const uciOf = node => node.from + node.to + ((/=([QRBN])/.exec(node.san || '') || [])[1] || '').toLowerCase();

// A base game's PGN → a puzzle {id, fen, moves, rating: 0, themes: []}, or
// null when it has no move to answer. The FEN keeps all six fields (the
// rules' pattern wants them).
export function gameToPuzzle(pgn) {
  let tree;
  try { tree = parsePgn(pgn); } catch { return null; }
  let fen = tree.startFen;
  if (!fen || fen.split(' ').length !== 6) return null;
  const moves = [];
  for (let n = tree.root.children[0]; n && moves.length < MAX_MOVES; n = n.children[0]) moves.push(uciOf(n));
  if (!moves.length || moves.some(u => !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u))) return null;
  return { id: idOf(fen, moves), fen, moves, rating: 0, themes: [] };
}

// The student played a move that is not the answer's. Is it a good one too?
// The engine scores the position before it (its own best) and after it; the
// rule is Sealed Moves' own (calcSideOk: about as good as the best, or clearly
// winning). → { ok, reply } — `reply` is the engine's answer to the move, in
// engine notation, null at a mate or when there is none. Throws when the
// engine cannot answer, and the caller treats the move as wrong.
export async function judgeMove(engine, fenBefore, fenAfter, ms = 500) {
  const best = await engine.evaluateBest(fenBefore, ms);
  const after = await engine.evaluateBest(fenAfter, ms);
  let over = false;
  try { over = new Chess(fenAfter).isGameOver(); } catch { /* scored by the engine */ }
  if (!best.ok || (!after.ok && !over)) throw new Error('engine gave no answer');
  return { ok: calcSideOk(best.score, after.score, fenBefore.split(' ')[1]), reply: after.best && after.best !== '(none)' ? after.best : null };
}
