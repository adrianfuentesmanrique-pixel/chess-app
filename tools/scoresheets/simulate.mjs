// node simulate.mjs <lp.json> <truth.txt>: a person fixes the first wrong move, the reader re-reads; count the fixes.
import fs from 'fs'; import { Chess } from '../../vendor/chess.js'; import { decodeGame } from '../../js/sheet-decode.js';
const lp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const toks = fs.readFileSync(process.argv[3], 'utf8').replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean);
if (toks.includes('-') || toks.some(t => t.startsWith('~'))) { console.log('skip (crossed boxes)'); process.exit(0); }
const g = new Chess(); const truth = toks.map(m => g.move(m).san);
const forced = {}; let fixes = 0, inTop3 = 0, hidden = 0; const cache = [];
for (;;) {
  const r = decodeGame(lp.slice(0, truth.length), { forced, beam: 8, cache });
  const i = truth.findIndex((m, k) => r.plies[k]?.san !== m);
  if (i < 0) break;
  if (r.plies[i]?.alts.some(a => a.san === truth[i])) inTop3++;
  if (r.plies[i] && r.plies[i].p >= 0.75) hidden++;
  forced[i] = truth[i]; fixes++;
}
console.log(`${truth.length} plies: ${fixes} fixes (${inTop3} of them one tap on a suggestion; ${hidden} not gold), ${(100 * (1 - fixes / truth.length)).toFixed(0)}% read right`);
