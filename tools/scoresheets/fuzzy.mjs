// node fuzzy.mjs <reading.txt> [out.txt]
// The reading is in the sheet's own (Spanish) notation, one ply per token,
// '?' = an unreadable character, '*' = anything. Each token is matched
// against the legal moves; exactly one match is played. Stops and lists the
// candidates when zero or several match. Writes the English SAN game.
import fs from 'fs'; import { Chess } from '../../vendor/chess.js';
import { variants, ctcScore } from '../../js/sheet-decode.js';
// LP=<lp json from dump_lp.py>: candidates are tried in the reader's order, so
// '*' means "the reader's best move that keeps the game legal".
const LP = process.env.LP ? JSON.parse(fs.readFileSync(process.env.LP, 'utf8')) : null;
const mscore = (i, san) => { if (!LP || !LP[i]) return 0; let b = -1e9; for (const [t, pen] of variants(san)) b = Math.max(b, ctcScore(LP[i], t) - pen); return b; };
const ES = { C: 'N', A: 'B', T: 'R', D: 'Q', R: 'K' };
const toks = fs.readFileSync(process.argv[2], 'utf8').replace(/\d+\./g, ' ').split(/\s+/).filter(Boolean);
const norm = s => s.replace(/[+#!?]+$/, '').replace(/0/g, 'O');
function cands(g, tok) {
  if (/^(1-0|0-1|1\/2)/.test(tok)) return null;
  const t = tok.startsWith('~') ? tok.slice(1) : tok.replace(/^[CATDR]/, c => ES[c]).replace(/0/g, 'O').replace(/[+#]/g, '');
  const legal = g.moves();
  const re = new RegExp('^' + t.replace(/\?/g, '.').replace(/\*/g, '.*') + '$');
  let m = legal.filter(x => re.test(norm(x)));
  if (!m.length) {
    const re2 = new RegExp('^' + t.replace(/x/g, '').replace(/\?/g, '.').replace(/\*/g, '.*') + '$');
    m = legal.filter(x => re2.test(norm(x).replace(/x/g, '')));
  }
  if (!m.length && /^[NBRQK]/.test(t)) {   // writer left out which piece: Cf3 for Ngf3
    const re4 = new RegExp('^' + t[0] + '[a-h1-8]?' + t.slice(1).replace(/x/g, '').replace(/\?/g, '.').replace(/\*/g, '.*') + '$');
    m = legal.filter(x => re4.test(norm(x).replace(/x/g, '')));
  }
  if (!m.length) {   // extra square letters the writer added: Cbd2 for Nd2
    const t3 = t.replace(/^([NBRQK])[a-h1-8](x?[a-h?][1-8?])$/, '$1$2');
    if (t3 !== t) m = cands(g, '~' + t3);
  }
  if (!m.length && /^[NBRQK]x[CATDRP]$/.test(t)) {   // AxA: bishop takes a bishop
    const want = ({ C: 'n', A: 'b', T: 'r', D: 'q', R: 'k', P: 'p' })[t[2]];
    m = g.moves({ verbose: true }).filter(v => v.piece === t[0].toLowerCase() && v.captured === want).map(v => v.san);
  }
  if (!m.length && /^[a-h]x[CATDP]$/.test(t)) {   // pawn takes a piece
    m = g.moves({ verbose: true }).filter(v => v.piece === 'p' && v.from[0] === t[0] && v.captured === ({ C: 'n', A: 'b', T: 'r', D: 'q', P: 'p' })[t[2]]).map(v => v.san);
  }
  return m;
}
// depth-first: the branch that reads furthest wins
let best = { n: -1, line: [], why: '' };
let nodes = 0;
function go(g, i, line) {
  if (++nodes > 200000) return true;
  if (line.length > best.n) best = { n: line.length, line: [...line], why: '' };
  if (i >= toks.length) return true;
  let m = cands(g, toks[i]);
  if (m && LP && m.length > 1) m = m.map(x => [x, mscore(i, x)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  if (m === null) return true;
  if (!m.length && line.length === best.n) best.why = `ply ${i + 1} "${toks[i]}": no match; legal: ${g.moves().join(' ')}`;
  for (const x of m) {
    g.move(x); line.push(x);
    const done = go(g, i + 1, line);
    g.undo(); line.pop();
    if (done) return true;
  }
  return false;
}
go(new Chess(), 0, []);
const san = best.line;
if (best.why) console.log('STOP', best.why);
if (LP) {   // where the reader disagrees with the line: worth a second look
  const g2 = new Chess(); const notes = [];
  san.forEach((m, i) => {
    const sc = g2.moves().map(x => [x, mscore(i, x)]).sort((a, b) => b[1] - a[1]);
    if (sc[0][0] !== m) notes.push(`${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'}${m}(reader:${sc.slice(0, 2).map(x => x[0]).join('/')})`);
    g2.move(m);
  });
  console.log('reader disagrees at', notes.length, ':', notes.join(' '));
}
const out = san.map((m, i) => (i % 2 ? '' : (i / 2 + 1) + '. ') + m).join(' ');
console.log(san.length, 'plies:', out);
if (process.argv[3]) fs.writeFileSync(process.argv[3], out + '\n');
