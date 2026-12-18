// node dump_legal.mjs out.json  - for every truth/sheet-NN.txt: legal moves and the played move at each ply
import fs from 'fs'; import { Chess } from '../../vendor/chess.js';
const out = {};
for (const f of fs.readdirSync('truth').filter(f => /^sheet-\d+\.txt$/.test(f))) {
  const toks = fs.readFileSync('truth/' + f, 'utf8').replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean);
  const g = new Chess(); const plies = [];
  for (const m of toks) { if (m === '-') { plies.push({ skip: true }); continue; } if (m.startsWith('~')) { g.move(m.slice(1)); plies.push({ skip: true }); continue; } plies.push({ legal: g.moves(), san: g.move(m).san }); }
  out[f.slice(0, -4)] = plies;
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) => k + ':' + v.length).join(' '));
