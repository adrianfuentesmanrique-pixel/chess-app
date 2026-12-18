// node eval_game.mjs <lp_dir> : decode every sheet with a truth file, count matching plies
import fs from 'fs'; import { decodeGame, greedy } from '../../js/sheet-decode.js';
import { Chess } from '../../vendor/chess.js';
const dir = process.argv[2]; let ok = 0, all = 0;
for (const f of fs.readdirSync('truth').filter(f => /^sheet-\d+\.txt$/.test(f))) {
  const nm = f.slice(0, -4), p = `${dir}/${nm}.json`;
  if (!fs.existsSync(p)) continue;
  const lp = JSON.parse(fs.readFileSync(p, 'utf8'));
  const truth = []; const g = new Chess();
  for (const m of fs.readFileSync('truth/' + f, 'utf8').replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean)) truth.push(g.move(m).san);
  const t0 = Date.now(); const r = decodeGame(lp);
  let k = 0, first = -1;
  truth.forEach((m, i) => { if (r.plies[i]?.san === m) k++; else if (first < 0) first = i; });
  ok += k; all += truth.length;
  const unsure = r.plies.filter(x => x.p < 0.6).length;
  console.log(`${nm}: ${k}/${truth.length} right, first wrong ply ${first + 1 || '-'}, read ${r.plies.length} plies, ${unsure} doubtful, ${Date.now() - t0}ms`);
  if (process.argv[3]) console.log(' ', r.plies.slice(0, 40).map(x => x.san + (x.p < 0.6 ? '?' : '')).join(' '), '\n  greedy:', lp.slice(0, 20).map(greedy).join(' '));
}
console.log(`TOTAL ${ok}/${all}`);
