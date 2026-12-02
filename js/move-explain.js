// "Kael explica" (v286, Adrian's premium list item 3, after decodechess): what a
// move does, in plain chess words, read off the board with simple rules — no
// engine here, so it works offline. The Analysis screen asks the engine for the
// best move and hands it in; this file only says what a move does.
//
// Facts, each {k, ...}: mate, check, capture, promote, castle_k, castle_q,
// fork, attack, pin, threat_mate, defends, escapes, develop, center, hangs,
// allows_mate. explainMove() returns them most telling first; dangers() lists
// what the side to move must watch. Words for them: factText() (es / en, with
// the Spanish articles and the chess terms of each language).
import { Chess } from '../vendor/chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const SLIDES = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
SLIDES.q = [...SLIDES.b, ...SLIDES.r];
const FILES = 'abcdefgh';
const sqOf = (f, r) => FILES[f] + (r + 1);
const fr = sq => [FILES.indexOf(sq[0]), +sq[1] - 1];
const other = c => (c === 'w' ? 'b' : 'w');

function allPieces(chess, color) {
  const out = [];
  chess.board().forEach(row => row.forEach(p => { if (p && (!color || p.color === color)) out.push(p); }));
  return out;
}

// A piece is in danger when the other side attacks it and either nothing
// defends it, or the cheapest attacker is worth less than it.
function inDanger(chess, sq) {
  const p = chess.get(sq);
  if (!p || p.type === 'k') return false;
  const att = chess.attackers(sq, other(p.color));
  if (!att.length) return false;
  if (!chess.attackers(sq, p.color).length) return true;
  return Math.min(...att.map(a => VALUE[chess.get(a).type])) < VALUE[p.type];
}

// With `color` to move again (a null move for the other side), can it mate at once?
function mateInOneFor(fen, color) {
  const parts = fen.split(' ');
  parts[1] = color; parts[3] = '-';
  let c;
  try { c = new Chess(parts.join(' ')); } catch { return null; }
  if (c.inCheck() && c.turn() !== color) return null;
  for (const m of c.moves({ verbose: true })) {
    c.move(m);
    const mate = c.isCheckmate();
    c.undo();
    if (mate) return m.san;
  }
  return null;
}

// What the move `san` does in the position `fen` (the side to move plays it).
export function explainMove(fen, san) {
  const chess = new Chess(fen);
  const me = chess.turn(), them = other(me);
  const before = new Chess(fen);
  let m;
  try { m = chess.move(san); } catch { return []; }
  const facts = [];
  if (chess.isCheckmate()) return [{ k: 'mate' }];
  if (m.captured) facts.push({ k: 'capture', p: m.captured, sq: m.to });
  if (m.promotion) facts.push({ k: 'promote', p: m.promotion });
  if (m.san.startsWith('O-O-O')) facts.push({ k: 'castle_q' });
  else if (m.san.startsWith('O-O')) facts.push({ k: 'castle_k' });
  // What the moved piece now hits: a double attack, or one target worth it.
  const targets = [];
  for (const sq of FILES.split('').flatMap((f, i) => [1, 2, 3, 4, 5, 6, 7, 8].map(r => f + r))) {
    const p = chess.get(sq);
    if (!p || p.color !== them) continue;
    if (!chess.attackers(sq, me).includes(m.to)) continue;
    const worth = p.type === 'k' || !chess.attackers(sq, them).length || VALUE[p.type] > VALUE[m.promotion || m.piece];
    if (worth) targets.push({ p: p.type, sq });
  }
  targets.sort((a, b) => VALUE[b.p] - VALUE[a.p]);
  if (targets.length >= 2) facts.push({ k: 'fork', p1: targets[0].p, sq1: targets[0].sq, p2: targets[1].p, sq2: targets[1].sq });
  else if (chess.inCheck()) facts.push({ k: 'check' });
  else if (targets.length) facts.push({ k: 'attack', p: targets[0].p, sq: targets[0].sq });
  // A pin: a line piece, then an enemy piece, then a more valuable one behind it.
  const dirs = SLIDES[m.promotion || m.piece];
  if (dirs) {
    const [f0, r0] = fr(m.to);
    for (const [df, dr] of dirs) {
      let f = f0 + df, r = r0 + dr, first = null;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const p = chess.get(sqOf(f, r));
        if (p) {
          if (p.color !== them) break;
          if (!first) first = { p: p.type, sq: sqOf(f, r) };
          else { if (VALUE[p.type] > VALUE[first.p] && first.p !== 'k') facts.push({ k: 'pin', p1: first.p, sq1: first.sq, p2: p.type }); break; }
        }
        f += df; r += dr;
      }
    }
  }
  if (!chess.inCheck() && mateInOneFor(chess.fen(), me)) facts.push({ k: 'threat_mate' });
  // Out of danger, and covering a piece that was in danger.
  if (inDanger(before, m.from) && !inDanger(chess, m.to)) facts.push({ k: 'escapes', p: m.piece });
  for (const p of allPieces(before, me)) {
    if (p.square === m.from || p.type === 'k') continue;
    if (inDanger(before, p.square) && chess.get(p.square) && !inDanger(chess, p.square)) { facts.push({ k: 'defends', p: p.type, sq: p.square }); break; }
  }
  const moveNo = +fen.split(' ')[5] || 1;
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === (me === 'w' ? '1' : '8') && moveNo <= 12) facts.push({ k: 'develop', p: m.piece });
  if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(m.to)) facts.push({ k: 'center' });
  // What it gives away.
  if (inDanger(chess, m.to) && !(m.captured && VALUE[m.captured] >= VALUE[m.piece])) facts.push({ k: 'hangs', p: m.piece, sq: m.to });
  if (mateInOneFor(chess.fen(), them)) facts.push({ k: 'allows_mate' });
  // What it gives away is said first: it matters more than what it attacks.
  const slip = f => f.k === 'allows_mate' || f.k === 'hangs';
  return [...facts.filter(slip).sort((a, b) => (a.k === 'allows_mate' ? -1 : 0) - (b.k === 'allows_mate' ? -1 : 0)), ...facts.filter(f => !slip(f))];
}

// A move worth a warning: it leaves the piece it moved to be taken, or lets
// the other side mate at once. (The gold 💡 glows after one.)
export const isSlip = facts => facts.some(f => f.k === 'hangs' || f.k === 'allows_mate');

// What the side to move must watch: a mate the other side threatens, and its
// own pieces that can be won.
export function dangers(fen) {
  const chess = new Chess(fen);
  const me = chess.turn(), out = [];
  const mate = mateInOneFor(fen, other(me));
  if (mate) out.push({ k: 'rival_mate', san: mate });
  for (const p of allPieces(chess, me)) if (inDanger(chess, p.square)) out.push({ k: 'hanging', p: p.type, sq: p.square });
  return out.slice(0, 3);
}

// ── words ──
const NAMES = {
  es: { p: ['peón', 'el'], n: ['caballo', 'el'], b: ['alfil', 'el'], r: ['torre', 'la'], q: ['dama', 'la'], k: ['rey', 'el'] },
  en: { p: ['pawn'], n: ['knight'], b: ['bishop'], r: ['rook'], q: ['queen'], k: ['king'] },
};
const the = (lang, p) => (lang === 'es' ? `${NAMES.es[p][1]} ${NAMES.es[p][0]}` : `the ${NAMES.en[p][0]}`);
const name = (lang, p) => NAMES[lang][p][0];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

export function factText(f, lang = 'es', san = x => x) {
  const es = lang === 'es';
  switch (f.k) {
    case 'mate': return es ? 'Jaque mate.' : 'Checkmate.';
    case 'check': return es ? 'Da jaque al rey.' : 'Gives check.';
    case 'capture': return es ? `Captura ${the(lang, f.p)} de ${f.sq}.` : `Captures the ${name(lang, f.p)} on ${f.sq}.`;
    case 'promote': return es ? `Corona: el peón se convierte en ${f.p === 'q' || f.p === 'r' ? 'una' : 'un'} ${name(lang, f.p)}.` : `Promotes the pawn to a ${name(lang, f.p)}.`;
    case 'castle_k': return es ? 'Enroca corto y pone el rey a salvo.' : 'Castles kingside and brings the king to safety.';
    case 'castle_q': return es ? 'Enroca largo y pone el rey a salvo.' : 'Castles queenside and brings the king to safety.';
    case 'fork': return es ? `Ataque doble: ataca ${the(lang, f.p1)} de ${f.sq1} y ${the(lang, f.p2)} de ${f.sq2}.` : `Fork: attacks the ${name(lang, f.p1)} on ${f.sq1} and the ${name(lang, f.p2)} on ${f.sq2}.`;
    case 'attack': return es ? `Ataca ${the(lang, f.p)} de ${f.sq}.` : `Attacks the ${name(lang, f.p)} on ${f.sq}.`;
    case 'pin': return es ? `Clava ${the(lang, f.p1)} de ${f.sq1} contra ${the(lang, f.p2)}.` : `Pins the ${name(lang, f.p1)} on ${f.sq1} to the ${name(lang, f.p2)}.`;
    case 'threat_mate': return es ? 'Amenaza jaque mate.' : 'Threatens checkmate.';
    case 'escapes': return es ? `Saca ${the(lang, f.p)} del ataque.` : `Moves the ${name(lang, f.p)} out of danger.`;
    case 'defends': return es ? `Defiende ${the(lang, f.p)} de ${f.sq}.` : `Defends the ${name(lang, f.p)} on ${f.sq}.`;
    case 'develop': return es ? `Desarrolla ${the(lang, f.p)}.` : `Develops the ${name(lang, f.p)}.`;
    case 'center': return es ? 'Ocupa el centro.' : 'Takes the centre.';
    case 'hangs': return es ? `Cuidado: ${the(lang, f.p)} queda en ${f.sq} sin defensa suficiente.` : `Careful: the ${name(lang, f.p)} on ${f.sq} is left without enough defence.`;
    case 'allows_mate': return es ? 'Permite jaque mate en una jugada.' : 'Allows mate in one.';
    case 'rival_mate': return es ? `Tu rival amenaza mate con ${san(f.san)}.` : `Your opponent threatens mate with ${san(f.san)}.`;
    case 'hanging': return es ? `Cuidado con tu ${name(lang, f.p)} de ${f.sq}: se puede perder.` : `Watch your ${name(lang, f.p)} on ${f.sq}: it can be lost.`;
    case 'quiet': return es ? 'Jugada tranquila que mejora la posición.' : 'A quiet move that improves the position.';
    default: return '';
  }
}

// The facts in words, at most `max`, or the quiet line when there are none.
export function describe(facts, lang, san, max = 3) {
  const list = facts.length ? facts.slice(0, max) : [{ k: 'quiet' }];
  return list.map(f => cap(factText(f, lang, san)));
}
