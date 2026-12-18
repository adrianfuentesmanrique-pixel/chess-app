// node linescore.mjs <lp.json> "<line A>" "<line B>": the reader's score of each ply where the lines differ
import fs from 'fs'; import { Chess } from '../../vendor/chess.js'; import { variants, ctcScore } from '../../js/sheet-decode.js';
const lp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const lines = process.argv.slice(3).map(l => l.split(/\s+/).filter(Boolean));
const sc = (i, san) => Math.max(...variants(san).map(([t, p]) => ctcScore(lp[i], t) - p));
lines.forEach((L, k) => { const g = new Chess(); let tot = 0; const d = [];
  L.forEach((m, i) => { const s = g.move(m).san; const v = sc(i, s); tot += v; if (lines.some(o => o[i] !== m)) d.push(`${s}:${v.toFixed(1)}`); });
  console.log('line', k, 'total', tot.toFixed(1), d.join(' ')); });
