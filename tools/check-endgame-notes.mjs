// Checks js/endgame-notes.js against the tablebase lines in js/endgames-data.js:
// every study id exists, every ply is inside its line, every move a note names
// (Kf6, b8=Q, Kxh3, ...) was really played in that line, and the Spanish and
// English notes of one ply name the same moves. Run: node tools/check-endgame-notes.mjs
import { ENDGAMES } from '../js/endgames-data.js';
import { NOTES } from '../js/endgame-notes.js';
import { Chess } from '../vendor/chess.js';
const ES = { R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N' };
const tok = (s, map) => [...s.matchAll(/(?<![A-Za-z0-9])(?:\.\.\.)?([KQRBNDTAC]?)(x?)([a-h][1-8])(?:=([QRBNDTAC]))?/g)]
  .filter(m => m[1] || m[2] || m[4]).map(m => (map[m[1]] ?? m[1]) + m[2] + m[3] + (m[4] ? '=' + (map[m[4]] ?? m[4]) : ''));
// Moves a note may name although the line does not play them: the move right
// after the line ends, a king's starting square, a threat that is parried.
const ALLOW = {
  'p7:12': ['Kc6'], 'p10:12': ['b8=Q'], 'p23:0': ['Kd1'], 'p38:2': ['Kf3'], 'p39:12': ['a8=Q'],
  'n1:2': ['Nxd1'], 'b20:7': ['Bxa8'], 'r50:10': ['Rc4'],
};
let bad = 0, n = 0;
for (const [id, plies] of Object.entries(NOTES)) {
  const e = ENDGAMES.find(x => x.id === id);
  if (!e) { console.log(`${id}: no such study`); bad++; continue; }
  const c = new Chess(e.fen), sans = e.moves.map(u => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san.replace(/[+#]/g, ''));
  for (const [ply, [es, en]] of Object.entries(plies)) {
    n++;
    if (+ply >= e.moves.length) { console.log(`${id}[${ply}]: past the end of the line`); bad++; }
    if (!es || !en) { console.log(`${id}[${ply}]: missing a language`); bad++; }
    const te = tok(en, {}), ts = tok(es, ES);
    for (const t of te) if (!sans.includes(t) && !ALLOW[`${id}:${ply}`]?.includes(t)) { console.log(`${id}[${ply}]: "${t}" is not in the line`); bad++; }
    if (te.slice().sort().join() !== ts.slice().sort().join()) { console.log(`${id}[${ply}]: es names ${ts} but en names ${te}`); bad++; }
  }
}
console.log(`${n} notes checked, ${bad} problems`); process.exit(bad ? 1 : 0);
