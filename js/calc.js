// Sealed Moves ("calc"): the rules of the mode, with no screen in them.
// Imports only js/tree.js and js/elo.js, so it runs under plain Node
// (tests/unit/calc.test.js) as well as in the app. The screen is js/calc-ui.js.
// Spec: docs/superpowers/specs/2026-10-10-calculation-mode-design.md, 3a to 3d.
//
// The rules, in the order a player meets them:
//  - A puzzle's first move is the opponent's. The position after it is what the
//    player sees, and the rest of the puzzle's moves are the MAIN LINE.
//  - The answer is a GameTree that starts at that position. The player writes
//    both sides. One move of their own per position (an answer is one sealed
//    move); any number of opponent replies after it.
//  - The main line is graded against the puzzle, with no engine. A move of the
//    player's is right when it is the puzzle's move, or when it gives mate on
//    the spot. The puzzle's reply is the one that is followed; any other reply
//    starts a side variation, which is never judged here ("unchecked").
//  - Failed: a wrong move of the player's own on the main line.
//    Unfinished: right so far, but the main line stops short.
//    Solved: the whole main line right. Perfect: solved on the first hand-in
//    with no help.
//  - The mode has its own rating (calcPay, at the bottom), private to it.
import { GameTree } from './tree.js';
import { eloAfter, ELO_FLOOR } from './elo.js';

const uciMove = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });

// { fen, turn, lead: {from, to, san}, line: [{san, from, to, fen}] } for a
// puzzle {fen, moves}, or null when its moves do not play. `fen` is the
// position the player answers from; `line` always ends on a move of theirs.
export function calcMainLine(puzzle) {
  let tree;
  try { tree = new GameTree(puzzle.fen); } catch { return null; }
  const nodes = [];
  for (const u of puzzle.moves || []) {
    let node = null;
    try { node = tree.play(uciMove(u)); } catch { }
    if (!node) return null;
    nodes.push(node);
  }
  // A teacher's own problem (v273, `noLead`) starts on the player's move:
  // no opponent's move before it, `lead` is null.
  const [lead, ...rest] = puzzle.noLead ? [null, ...nodes] : nodes;
  if (rest.length % 2 === 0) rest.pop();
  if ((!lead && !puzzle.noLead) || !rest.length) return null;
  const fen = lead ? lead.fen : puzzle.fen;
  return {
    fen,
    turn: fen.split(' ')[1],
    lead: lead ? { from: lead.from, to: lead.to, san: lead.san } : null,
    line: rest.map(n => ({ san: n.san, from: n.from, to: n.to, fen: n.fen })),
  };
}

export function calcNewTree(main) { return new GameTree(main.fen); }

function depthOf(node) {
  let d = 0;
  for (let n = node; n.parent; n = n.parent) d++;
  return d;
}

// A chip is the player's own move when it sits an odd number of moves in.
export function calcIsMine(node) { return depthOf(node) % 2 === 1; }

// Writes `move` ({from, to, promotion} or SAN) after `node`.
// → { node }, { error: 'illegal' } when it cannot be played in the position the
// tree holds there, or { error: 'taken' } when the player already has a
// different move of their own in that position.
export function calcEnter(tree, node, move) {
  tree.goto(node);
  const before = node.children.length;
  const made = tree.play(move);
  if (!made) return { error: 'illegal' };
  if (calcIsMine(made) && node.children.length > 1 && node.children.length > before) {
    tree.deleteNode(made);
    return { error: 'taken' };
  }
  return { node: made };
}

// Grades an answer tree against the puzzle's line.
// → { state: 'failed' | 'unfinished' | 'solved',
//     marks: Map(node id → 'right' | 'wrong' | 'unchecked'),
//     missing: null, or what the main line still owes:
//       { after, reply }: `after` is the last node on the main line; `reply` is
//       the puzzle's reply (SAN) when that is what is not written, and null
//       when the reply is there and the player's own move after it is not,
//     wrong: the node that failed it, or null,
//     side: how many chips are off the main line }
export function calcGrade(tree, line) {
  const marks = new Map();
  let state = 'solved', missing = null, wrong = null;
  let node = tree.root;
  for (let i = 0; i < line.length; i++) {
    const want = line[i].san;
    if (i % 2 === 0) {
      const mine = node.children[0];
      if (!mine) { state = 'unfinished'; missing = { after: node, reply: null }; break; }
      if (mine.san !== want && !mine.san.endsWith('#')) { marks.set(mine.id, 'wrong'); wrong = mine; state = 'failed'; break; }
      marks.set(mine.id, 'right');
      node = mine;
      if (mine.san !== want) break;   // a different mate: nothing is left to answer
    } else {
      const reply = node.children.find(c => c.san === want);
      if (!reply) { state = 'unfinished'; missing = { after: node, reply: want }; break; }
      marks.set(reply.id, 'right');
      node = reply;
    }
  }
  let side = 0;
  const rest = n => {
    for (const c of n.children) {
      if (!marks.has(c.id)) { marks.set(c.id, 'unchecked'); side++; }
      rest(c);
    }
  };
  rest(tree.root);
  return { state, marks, missing, wrong, side };
}

// 'failed' | 'unfinished' | 'solved' | 'perfect'. `handIns` counts this one.
// `helped` is Kael having written a reply in (or, later, a hint); `sideWrong`
// is how many side-variation moves the engine found wrong (conversation 2).
export function calcVerdict(grade, { handIns = 1, helped = false, sideWrong = 0 } = {}) {
  if (grade.state !== 'solved') return grade.state;
  return handIns <= 1 && !helped && !sideWrong ? 'perfect' : 'solved';
}

// Kael writes the puzzle's reply in where it is owed. → the new node, marked
// `kael`, or null when it is the player's own move that is owed.
export function calcAddReply(tree, missing) {
  if (!missing || !missing.reply) return null;
  tree.goto(missing.after);
  const node = tree.play(missing.reply);
  if (node) node.kael = true;
  return node;
}

// The tree as rows for the screen, top to bottom:
//   { depth, reply, own, at }
// The first row is the player's first move alone (reply null). Every other row
// is one opponent reply with the player's answer beside it. `own` is null where
// that answer is not written yet: an empty slot. `at` is the node the slot's
// move would be written after. Replies to a row's `own` follow it, one step in.
export function calcRows(tree) {
  const rows = [];
  const under = (own, depth) => {
    if (!own) return;
    for (const reply of own.children) {
      const next = reply.children[0] || null;
      rows.push({ depth, reply, own: next, at: reply });
      under(next, depth + 1);
    }
  };
  const first = tree.root.children[0] || null;
  rows.push({ depth: 0, reply: null, own: first, at: tree.root });
  under(first, 1);
  return rows;
}

// ── side variations (spec 3b): checked by the engine, only at hand-in ──

export const CALC_SIDE_SLACK = 100;   // one pawn worse than the engine's best is still right
export const CALC_SIDE_WON = 300;     // so is anything that leaves the player three pawns up
export const CALC_SIDE_CAP = 8;       // moves judged in one hand-in

// Is a move of the player's inside a side variation right? `best` is the
// engine's score for the position the move was played in, `after` its score
// once the move is on the board; both in centipawns from White's side with a
// mate folded into about 10000, which is what Engine gives. `turn` is who moved.
// A mate passes as "clearly winning".
export function calcSideOk(best, after, turn) {
  const sign = turn === 'w' ? 1 : -1;
  const mine = sign * after;
  return mine >= sign * best - CALC_SIDE_SLACK || mine >= CALC_SIDE_WON;
}

// Which chips the engine is asked about: the player's own moves off the main
// line, top to bottom as the screen draws them. `marks` is calcGrade's. What
// follows a wrong move of the player's on the main line is not a variation and
// is left out. → { judge: the first `cap`, over: the ones beyond it }
export function calcToJudge(tree, marks, cap = CALC_SIDE_CAP) {
  const all = [];
  const walk = n => {
    for (const c of n.children) {
      if (marks.get(c.id) === 'wrong') continue;
      if (marks.get(c.id) === 'unchecked' && calcIsMine(c)) all.push(c);
      walk(c);
    }
  };
  walk(tree.root);
  return { judge: all.slice(0, cap), over: all.slice(cap) };
}

// ── its own rating (spec 3d) ──

export const CALC_START_BELOW = 200;    // the first rating: the puzzle rating minus this
export const CALC_PERFECT_FACTOR = 1.25;
export const CALC_HINT_FACTOR = 0.5;

// The rating a player starts the mode with, from their puzzle rating.
export function calcStartElo(puzzleElo) {
  return Math.max(ELO_FLOOR, (+puzzleElo || 1200) - CALC_START_BELOW);
}

// The rating after one puzzle. `verdict` is calcVerdict's 'failed' | 'solved' |
// 'perfect'; `attemptCount` is how many puzzles were rated before this one.
// Failed loses what a failed puzzle loses in Puzzles. Solved gains the same as
// there; perfect 1.25 times that; a solve with a hint half of it, and no
// perfect bonus. Side variations are not in here at all: they never move the
// rating (they can only cost the verdict its "perfect").
export function calcPay({ elo, rating, attemptCount, verdict, hinted = false }) {
  const win = verdict !== 'failed';
  const factor = !win ? 1 : hinted ? CALC_HINT_FACTOR : verdict === 'perfect' ? CALC_PERFECT_FACTOR : 1;
  return eloAfter({ elo, rating, win, attemptCount, factor });
}

// Which of `list` the next puzzle is drawn from: the ones not solved yet, and
// all of them again only when every one is solved. `solved` is {id: 1 | 2}.
export function calcFresh(list, solved) {
  const fresh = list.filter(p => !solved[p.id]);
  return fresh.length ? fresh : list;
}

// ── to Analysis ──

// The puzzle as a game for the Analysis screen: the puzzle's own line is the
// main line and everything the player wrote that differs from it hangs off it
// as variations. Left standing on the position the player answered from.
export function calcAnalysisTree(puzzle, answer) {
  const tree = new GameTree(puzzle.fen);
  const nodes = [];
  for (const u of puzzle.moves) {
    const n = tree.play(uciMove(u));
    if (!n) break;
    nodes.push(n);
  }
  const start = nodes[0] || tree.root;
  const copy = (from, to) => {
    for (const c of from.children) {
      tree.goto(to);
      const made = tree.play(c.san);
      if (made) copy(c, made);
    }
  };
  if (answer) copy(answer.root, start);
  tree.goto(start);
  return tree;
}
