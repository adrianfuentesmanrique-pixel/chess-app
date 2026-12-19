// node pairs.mjs <lp_dir>: for each checked game, how well every sheet fits it (share of plies where the move is the reader's top-3)
import fs from 'fs'; import { Chess } from '../../vendor/chess.js'; import { variants, ctcScore } from '../../js/sheet-decode.js';
const dir = process.argv[2];
const sheets = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
for (const f of fs.readdirSync('truth').filter(f => /^sheet-\d+\.txt$/.test(f))) {
  const moves = fs.readFileSync('truth/' + f, 'utf8').replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean).slice(0, 30);
  const res = [];
  for (const s of sheets) {
    const lp = JSON.parse(fs.readFileSync(`${dir}/${s}.json`, 'utf8')); const g = new Chess(); let hit = 0;
    moves.forEach((m, i) => {
      if (m === '-') return;
      if (m.startsWith('~')) { g.move(m.slice(1)); return; }
      const sc = g.moves().map(x => [x, Math.max(...variants(x).map(([t, p]) => ctcScore(lp[i], t) - p))]).sort((a, b) => b[1] - a[1]);
      const san = g.move(m).san; if (sc.slice(0, 3).some(x => x[0] === san)) hit++;
    });
    res.push([s, hit / moves.length]);
  }
  res.sort((a, b) => b[1] - a[1]);
  console.log(f.slice(0, -4), res.slice(0, 4).map(([s, v]) => s + ' ' + v.toFixed(2)).join(' | '));
}
