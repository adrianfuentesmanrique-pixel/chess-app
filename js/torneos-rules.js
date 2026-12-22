// Torneos (v303): the rules, with no DOM and no storage, so they run under
// node --test. js/torneos.js fetches and draws. The data comes from our own
// Worker (tools/torneos/worker.js), which reads Lichess's broadcasts.
import { Chess } from '../vendor/chess.js';

// A round's PGN text → one PGN per game.
export function splitPgn(text) {
  return String(text || '').replace(/\r/g, '').split(/\n\s*\n(?=\[Event )/).map(s => s.trim()).filter(s => s.startsWith('['));
}

export function headers(pgn) {
  const h = {};
  String(pgn).replace(/^\[(\w+) "((?:[^"\\]|\\.)*)"\]$/gm, (_, k, v) => { h[k] = v.replace(/\\"/g, '"'); });
  return h;
}

// "Carlsen, Magnus" → "Carlsen"; "Nihal Sarin" stays.
export const surname = n => (String(n || '?').includes(', ') ? String(n).split(', ')[0] : String(n || '?'));

// One game: players, result, the moves, and per move the clock and the
// engine's evaluation when the broadcast carries them ([%clk], [%eval]).
export function parseGame(pgn) {
  const h = headers(pgn);
  const body = String(pgn).replace(/^\[.*\]$/gm, '');
  // Each move's comment, in order: the clock and evaluation after that move.
  const notes = [];
  const moveText = body.replace(/\{([^}]*)\}/g, (_, c) => {
    const clk = c.match(/\[%clk ([0-9:.]+)\]/), ev = c.match(/\[%eval ([-+]?[0-9.]+|#-?\d+)/);
    notes.push({ at: null, clk: clk ? clk[1] : null, ev: ev ? ev[1] : null });
    return ` __N${notes.length - 1}__ `;
  });
  const chess = new Chess();
  const plies = [];   // { san, from, to, fen, clk, ev }
  for (const tok of moveText.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/)) {
    if (!tok || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok) || tok === '(' || tok === ')') continue;
    const n = tok.match(/^__N(\d+)__$/);
    if (n) { const p = plies[plies.length - 1]; if (p) { const x = notes[+n[1]]; p.clk = x.clk ?? p.clk; p.ev = x.ev ?? p.ev; } continue; }
    let m = null;
    try { m = chess.move(tok, { strict: false }); } catch { m = null; }
    if (!m) break;           // a variation or something unreadable: stop at the main line read so far
    plies.push({ san: m.san, from: m.from, to: m.to, fen: chess.fen(), clk: null, ev: null });
  }
  return {
    pgn, h, plies,
    white: h.White || '?', black: h.Black || '?',
    whiteTitle: h.WhiteTitle || '', blackTitle: h.BlackTitle || '',
    whiteElo: h.WhiteElo || '', blackElo: h.BlackElo || '',
    result: h.Result || '*',
    live: (h.Result || '*') === '*',
  };
}

// The clocks after ply `i` (0-based; -1 = before any move): each side's last.
export function clocksAt(g, i) {
  let w = null, b = null;
  for (let k = 0; k <= i && k < g.plies.length; k++) { if (k % 2 === 0) w = g.plies[k].clk ?? w; else b = g.plies[k].clk ?? b; }
  return { w, b };
}
// The evaluation after ply i, in pawns from White's side (mate = ±10), or null.
export function evalAt(g, i) {
  for (let k = Math.min(i, g.plies.length - 1); k >= 0; k--) {
    const e = g.plies[k].ev;
    if (e == null) continue;
    if (e.startsWith('#')) return e.includes('-') ? -10 : 10;
    return Math.max(-10, Math.min(10, parseFloat(e)));
  }
  return null;
}
// White's share of the evaluation bar, 5–95 %.
export const evalPct = e => (e == null ? 50 : Math.max(5, Math.min(95, 50 + e * 9)));

// "1/2-1/2" → ['½', '½'].
export function resultMarks(r) {
  return r === '1-0' ? ['1', '0'] : r === '0-1' ? ['0', '1'] : r === '1/2-1/2' ? ['½', '½'] : ['', ''];
}
// 4.5 → "4½".
export const halfScore = s => (s == null ? '' : `${Math.floor(s) || (s % 1 ? '' : '0')}${s % 1 ? '½' : ''}`);

// The round to open: the live one, else the last finished, else the first.
export function pickRound(rounds) {
  const list = rounds || [];
  return list.find(r => r.ongoing) || [...list].reverse().find(r => r.finished) || list[0] || null;
}

// "Round 5" / "Game 10" → "R5" / "P10" for the round buttons.
export function roundShort(name, game = 'P') {
  const n = String(name || '').match(/(\d+)/);
  if (!n) return String(name || '').slice(0, 6);
  return (/game|partida/i.test(name) ? game : 'R') + n[1];
}

// A match between two players (the World Championship): the event's info says "Match".
export const isMatch = tour => /match/i.test(tour?.info?.format || '');

// Home's "live now" strip (v305): the first top event whose round is being played.
export const liveOne = d => (d?.active || []).find(b => b.round?.ongoing && b.tour?.id) || null;

// v427 (Adrian, 2026-12-22): an event in several parts (the World Rapid &
// Blitz: Rapid Open, Rapid Women, Blitz…) is ONE card with a button per part.
// The Worker names each item's event in `group`; items without one stand alone.
export function groupItems(list) {
  const out = [], at = new Map();
  for (const b of list || []) {
    const key = b.group || 'id:' + b.tour?.id;
    if (!at.has(key)) { at.set(key, out.length); out.push({ group: b.group || null, items: [] }); }
    out[at.get(key)].items.push(b);
  }
  return out;
}
// "FIDE World … 2026 Blitz | Stage 1 | Open | Boards 1-30" in its event → "Blitz · Stage 1 · Open".
export function partLabel(name, group) {
  let s = String(name || '');
  if (group && s.startsWith(group)) s = s.slice(group.length);
  s = s.replace(/\|\s*boards\s*1\s*-\s*\d+\s*/i, '').replace(/^[\s|:–-]+/, '').replace(/[\s|]+$/, '');
  return s.split(/\s*\|\s*/).filter(Boolean).join(' · ');
}
