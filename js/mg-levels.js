// Mini-games (Play tab): the levels. Each one is checked solvable by
// tests/unit/minigames.test.js — change a level, run `npm.cmd run test:tree`.

// "In peace" (Placement): put `count` pieces so that none attacks another,
// or (goal 'cover') so that together they reach every square.
// `fixed`: pieces already standing, part of the answer. `times`: seconds for
// three stars, and for two.
export const PLACE_LEVELS = [
  { piece: 'r', count: 8, times: [40, 90] },
  { piece: 'b', count: 8, times: [45, 100] },
  { piece: 'k', count: 16, times: [90, 180] },
  { piece: 'q', count: 8, times: [150, 360] },
  { piece: 'q', count: 8, fixed: ['c4'], times: [150, 360] },
  { piece: 'b', count: 14, times: [150, 300] },
  { piece: 'n', count: 32, times: [120, 240] },
  { piece: 'q', count: 8, fixed: ['a5', 'h4'], times: [150, 360] },
  { piece: 'q', count: 5, goal: 'cover', times: [180, 420] },
  { piece: 'n', count: 12, goal: 'cover', times: [240, 480] },
];

// "Star hunt": one piece collects every star. The last three are knight's
// tours (Adrian): every square of a 5x5 corner, a 6x6 one, then the whole
// board, never landing on a square twice.
export const HUNT_LEVELS = [
  { piece: 'n', start: 'b1', stars: ['c3', 'e4'] },
  { piece: 'n', start: 'g1', stars: ['f3', 'd4', 'c6'] },
  { piece: 'b', start: 'c1', stars: ['f4', 'h6', 'a7', 'b2'] },
  { piece: 'r', start: 'a1', stars: ['a8', 'h8', 'h1', 'd4'], pawns: ['e4'] },
  { piece: 'q', start: 'd1', stars: ['h5', 'a4', 'd8', 'g7', 'b6'], pawns: ['d5', 'f5'] },
  { piece: 'n', start: 'b1', stars: ['h8', 'a8'], pawns: ['d6', 'e5'] },
  { piece: 'k', start: 'e1', stars: ['e8', 'a5', 'h4'], pawns: ['e4', 'd6', 'f6'] },
  { piece: 'b', start: 'f1', stars: ['a6', 'h3', 'c8', 'g8'], pawns: ['d5', 'f5'] },
  { piece: 'n', start: 'd4', stars: ['a1', 'h1', 'a8', 'h8'], pawns: ['c6', 'f3'] },
  { piece: 'r', start: 'a1', stars: ['h8', 'b7', 'g2', 'd5'], pawns: ['c3', 'e7', 'f2'] },
  { piece: 'q', start: 'a1', stars: ['c7', 'h2', 'e5', 'b3', 'g8', 'd2'], pawns: ['d4', 'f4', 'c5'] },
  { piece: 'n', start: 'a1', stars: ['c2', 'e1', 'g2', 'h4', 'f5', 'd6', 'b7', 'a5'], pawns: ['d4', 'e4'] },
  { piece: 'n', start: 'a1', tour: 5 },
  { piece: 'n', start: 'a1', tour: 6 },
  { piece: 'n', start: 'a1', tour: 8 },
];

// "Photo memory": a position is shown for 10 seconds (fixed: Adrian), then
// rebuilt from memory. Each level is a number of pieces; the position is
// drawn at random from our endgame studies with that many.
export const MEMORY_SECONDS = 10;
export const MEMORY_LEVELS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(pieces => ({ pieces }));

// "Square flash": 3 minutes. A square lights on a board with no letters or
// numbers, then the board goes; which square was it? `show` ms the square
// stays lit; `side` the board's side ('r' random); `seq` squares asked in
// order. `goals`: the score for one, two and three stars.
export const FLASH_SECONDS = 180;
export const FLASH_LEVELS = [
  { side: 'w', show: 2000, seq: 1, goals: [8, 15, 22] },
  { side: 'b', show: 2000, seq: 1, goals: [8, 15, 22] },
  { side: 'r', show: 1000, seq: 1, goals: [8, 15, 22] },
  { side: 'w', show: 1500, seq: 2, goals: [5, 9, 13] },
];

// "Unequal armies": you have White against the engine, from a position with
// different forces. goal 'promote': the first to make a queen wins (the pawn
// war). goal 'win': checkmate, take every piece but the king, or reach a
// position the engine itself calls decisive (js/mg-engine-games.js). Each
// start was measured with the engine: better for White, never already won.
// `elo`: the engine's strength. `moves`: your moves for three stars, for two.
export const ARMY_LEVELS = [
  { id: 'pawnwar', fen: '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 1', goal: 'promote', elo: 1350, moves: [15, 25] },
  { id: 'rv4', fen: '4k3/pppp4/8/8/8/8/8/R3K3 w - - 0 1', goal: 'win', elo: 1400, moves: [25, 40] },
  { id: 'rrv8', fen: '4k3/pppppppp/8/8/8/8/8/R3K2R w - - 0 1', goal: 'win', elo: 1500, moves: [30, 45] },
  { id: 'minors', fen: '4k3/1pppppp1/8/8/8/8/8/1NB1KB2 w - - 0 1', goal: 'win', elo: 1500, moves: [35, 55] },
  { id: 'qv8', fen: '4k3/pppppppp/8/8/8/8/8/3QK3 w - - 0 1', goal: 'win', elo: 1600, moves: [30, 45] },
  { id: 'rbv8', fen: '4k3/pppppppp/8/8/8/8/8/2B1K2R w - - 0 1', goal: 'win', elo: 1700, moves: [40, 60] },
  { id: 'qvrn', fen: '1n2k2r/8/8/8/8/8/8/3QK3 w - - 0 1', goal: 'win', elo: 1800, moves: [35, 55] },
];

// "Chess960": a game from a shuffled back rank (Fischer Random), White
// against the engine, stronger each level. A win in `fast` moves or fewer is
// three stars, a longer win two, a draw one.
// v434 (Adrian): a sixth level, 2300, on top.
export const C960_LEVELS = [1350, 1550, 1750, 1950, 2150, 2300].map(elo => ({ elo, fast: 40 }));
