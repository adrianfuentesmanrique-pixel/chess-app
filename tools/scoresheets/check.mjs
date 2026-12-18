// node check.mjs <game.txt>  - plays the moves (English SAN, "1. e4 c6" lines),
// stops at the first illegal one and lists the legal moves there.
import fs from 'fs';
import { Chess } from '../../vendor/chess.js';
const txt = fs.readFileSync(process.argv[2], 'utf8').replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean);
const g = new Chess();
for (let i = 0; i < txt.length; i++) {
  const m = txt[i];
  if (m === '-') continue;
  if (m.startsWith('~')) { g.move(m.slice(1)); continue; }   // played, but its box is not to be trusted   // a crossed-out or empty box the player skipped
  if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(m)) break;
  let ok = null;
  try { ok = g.move(m); } catch { ok = null; }
  if (!ok) {
    console.log(`ILLEGAL at ply ${i + 1} (move ${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'}) "${m}"`);
    console.log('legal:', g.moves().join(' '));
    console.log('fen:', g.fen());
    process.exit(1);
  }
}
console.log('OK', txt.filter(m => m !== '-' && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(m)).length, 'plies');
