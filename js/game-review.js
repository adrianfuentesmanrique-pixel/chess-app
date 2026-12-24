// Game Review: Kael's move-by-move review after a game (accuracy, chart, table).
// Moved verbatim out of js/app.js (v420+ split, 2026-12-22). Imports from
// js/app.js (cycle): used inside functions only.
import { $, Analysis, engine, esc, modal, pickKael, todayStr, treeFromHistory } from './app.js';
import { Chess } from '../vendor/chess.js';
import { t } from './i18n.js';
import { KAEL_GAME_REVIEW } from './quotes-data.js';

// ═════════════════════ GAME REVIEW ═════════════════════

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const GR_CATEGORY_COLOR = { brilliant: '#1fb6a6', best: 'var(--success)', good: 'var(--accent)', mistake: 'var(--warning)', blunder: 'var(--danger)' };
// v363: the move-quality marks are coloured chess signs, not emoji.
const GR_MARK = { brilliant: ['!!', '#1fa774'], best: ['!', '#2e9d5a'], good: ['✓', '#8a9a5b'], mistake: ['?', '#e08a2a'], blunder: ['??', '#e04848'] };
const GR_CATEGORY_ICON = Object.fromEntries(Object.entries(GR_MARK).map(([k, [m, c]]) => [k, `<span class="gr-mark" style="background:${c}">${m}</span>`]));
const GR_CATEGORIES = ['brilliant', 'best', 'good', 'mistake', 'blunder'];

function grClassify(cpLoss, isSac) {
  if (cpLoss <= 10) return isSac ? 'brilliant' : 'best';
  if (cpLoss <= 50) return 'good';
  if (cpLoss <= 200) return 'mistake';
  return 'blunder';
}

// A capture-or-hang move that the opponent could immediately recapture at a
// material loss for the mover, yet the engine still rates it near-best —
// a simple proxy for "brilliant" sacrifices. Excludes forced moves (the
// only legal move is never a "choice") and moves made from an already
// clearly-lost position (delaying an inevitable loss isn't brilliant).
function grIsSacrifice(move, legalMoveCount, evalBeforeMover) {
  if (legalMoveCount <= 1) return false;
  if (evalBeforeMover < -300) return false;
  const movedVal = PIECE_VALUE[move.piece] || 0;
  const gainedVal = move.captured ? (PIECE_VALUE[move.captured] || 0) : 0;
  if (movedVal - gainedVal < 2) return false;
  const chessAfter = new Chess(move.afterFen);
  return chessAfter.moves({ verbose: true }).some(m => m.to === move.to && m.captured);
}

function grAccuracy(avgCpLoss) {
  const acc = 103.1668 * Math.exp(-0.04354 * avgCpLoss) - 3.1668;
  return Math.max(0, Math.min(100, acc));
}

function grBuildMoves(startFen, sanHistory, chess960 = false) {
  // v434: a Chess960 game is replayed through its tree, which knows its castling.
  if (chess960) {
    const tree = treeFromHistory(startFen, sanHistory, { chess960 });
    const moves = [];
    for (let n = tree.root; n.children[0];) {
      const parent = n; n = n.children[0];
      const chess = new Chess(parent.fen);
      const legalMoveCount = chess.moves().length;
      let mv = null;
      try { mv = chess.move(n.san); } catch { mv = null; }
      moves.push({ san: n.san, color: parent.fen.split(' ')[1], piece: mv ? mv.piece : 'k', captured: mv?.captured, to: n.to, afterFen: n.fen, legalMoveCount });
    }
    return moves;
  }
  const chess = new Chess(startFen);
  const moves = [];
  for (const san of sanHistory) {
    const legalMoveCount = chess.moves().length;
    const mv = chess.move(san);
    moves.push({ san: mv.san, color: mv.color, piece: mv.piece, captured: mv.captured, to: mv.to, afterFen: chess.fen(), legalMoveCount });
  }
  return moves;
}

function grChartSvg(evals, cats) {
  const W = 600, H = 110, CLAMP = 500;
  const N = evals.length;
  const clamp = v => Math.max(-CLAMP, Math.min(CLAMP, v));
  const xFor = i => (i / (N - 1)) * W;
  const yFor = v => H / 2 - (clamp(v) / CLAMP) * (H / 2 - 6);
  let line = `M 0 ${yFor(evals[0]).toFixed(1)}`;
  for (let i = 1; i < N; i++) line += ` L ${xFor(i).toFixed(1)} ${yFor(evals[i]).toFixed(1)}`;
  const area = `${line} L ${W} ${H} L 0 ${H} Z`;
  const dots = cats.map((cat, idx) => {
    if (cat !== 'brilliant' && cat !== 'mistake' && cat !== 'blunder') return '';
    const i = idx + 1;
    return `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(evals[i]).toFixed(1)}" r="4.5" fill="${GR_CATEGORY_COLOR[cat]}" stroke="var(--panel)" stroke-width="1.5"/>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="gr-chart" preserveAspectRatio="none">
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="var(--muted)" stroke-opacity=".35" stroke-width="1"/>
    <path d="${area}" fill="var(--text)" fill-opacity=".12"/>
    <path d="${line}" fill="none" stroke="var(--text)" stroke-width="2"/>
    ${dots}
  </svg>`;
}

export const GameReview = {
  async open({ startFen, sanHistory, whiteName, blackName, outcome, chess960 = false }) {
    const moves = grBuildMoves(startFen, sanHistory, chess960);
    const fens = [startFen, ...moves.map(m => m.afterFen)];

    await modal(async (box, close) => {
      box.innerHTML = `
        <div class="kael-modal-head"><img src="icons/kael/kael-bust.png" class="kael-portrait" alt="Kael"></div>
        <div class="kael-bubble"><b>${esc(t('game_review_title'))}</b><p>${esc(t('game_review_analyzing'))}</p></div>
        <div class="gr-spinner"></div>
        <div class="gr-progress" id="gr-progress">0 / ${fens.length}</div>`;

      // Reviewing a game means one engine evaluation per position, so a long
      // game keeps this loop running for many seconds. Dismissing the modal in
      // the middle of that (a tap on the backdrop) detaches `box`, and every
      // $('gr-…') lookup below it then returns null. Bail out the moment the
      // modal is gone: without this the loop ran on and wrote its results into
      // the detached box, and the resulting TypeError — thrown inside an async
      // builder nobody awaits — reached the page as an unhandled rejection and
      // put the full-screen crash overlay over a perfectly healthy app.
      const evals = [];
      for (let i = 0; i < fens.length; i++) {
        evals.push(await engine.evaluate(fens[i], 220));
        if (!box.isConnected) { engine.stop(); return; }
        const p = $('gr-progress');
        if (p) p.textContent = `${i + 1} / ${fens.length}`;
      }

      const cats = moves.map((mv, i) => {
        const before = evals[i], after = evals[i + 1];
        const cpLoss = Math.max(0, mv.color === 'w' ? before - after : after - before);
        const evalBeforeMover = mv.color === 'w' ? before : -before;
        const isSac = cpLoss <= 10 && grIsSacrifice(mv, mv.legalMoveCount, evalBeforeMover);
        return grClassify(cpLoss, isSac);
      });
      const cpLosses = moves.map((mv, i) => {
        const before = evals[i], after = evals[i + 1];
        return Math.max(0, mv.color === 'w' ? before - after : after - before);
      });

      const counts = { w: {}, b: {} };
      for (const c of GR_CATEGORIES) { counts.w[c] = 0; counts.b[c] = 0; }
      let cplW = 0, cplB = 0, nW = 0, nB = 0;
      moves.forEach((mv, i) => {
        const side = mv.color === 'w' ? 'w' : 'b';
        counts[side][cats[i]]++;
        if (side === 'w') { cplW += cpLosses[i]; nW++; } else { cplB += cpLosses[i]; nB++; }
      });
      const accW = grAccuracy(nW ? cplW / nW : 0);
      const accB = grAccuracy(nB ? cplB / nB : 0);

      const kaelMsg = pickKael(KAEL_GAME_REVIEW[outcome] || KAEL_GAME_REVIEW.draw);
      const tableRows = GR_CATEGORIES.map(c => `
        <tr>
          <td>${GR_CATEGORY_ICON[c]} ${esc(t('cat_' + c))}</td>
          <td style="color:${GR_CATEGORY_COLOR[c]}">${counts.w[c]}</td>
          <td style="color:${GR_CATEGORY_COLOR[c]}">${counts.b[c]}</td>
        </tr>`).join('');

      box.innerHTML = `
        <div class="kael-modal-head"><img src="icons/kael/kael-bust.png" class="kael-portrait" alt="Kael"></div>
        <div class="kael-bubble"><b>${esc(t('game_review_title'))}</b><p>${esc(kaelMsg.text)}</p></div>
        ${grChartSvg(evals, cats)}
        <div class="gr-players">
          <div class="gr-player"><b>${esc(whiteName)}</b><span class="gr-accuracy">${accW.toFixed(1)}</span></div>
          <div class="gr-player"><b>${esc(blackName)}</b><span class="gr-accuracy">${accB.toFixed(1)}</span></div>
        </div>
        <table class="gr-table">${tableRows}</table>
        <div class="gr-cpl"><span>${esc(t('game_review_cpl'))}: ${Math.round(cplW)}</span><span>${Math.round(cplB)}</span></div>
        <div class="gr-actions">
          <button class="btn" id="gr-analyze">${esc(t('analyze_game'))}</button>
          <button class="btn primary" id="gr-close">${esc(t('close'))}</button>
        </div>`;
      $('gr-close').onclick = () => close(null);
      $('gr-analyze').onclick = () => {
        close(null);
        const tree = treeFromHistory(startFen, moves.map(m => m.san), { chess960 });
        const NAG_FOR = { brilliant: 3, mistake: 2, blunder: 4 };
        let node = tree.root;
        moves.forEach((mv, i) => {
          node = node.children[0];
          const nag = NAG_FOR[cats[i]];
          if (nag) node.nags.push(nag);
        });
        tree.setHeader('White', whiteName);
        tree.setHeader('Black', blackName);
        tree.setHeader('Date', todayStr().replace(/-/g, '.'));
        const finalChess = new Chess(fens[fens.length - 1]);
        if (finalChess.isCheckmate()) tree.setHeader('Result', finalChess.turn() === 'w' ? '0-1' : '1-0');
        else if (finalChess.isDraw()) tree.setHeader('Result', '1/2-1/2');
        engine.stop();
        Analysis.loadTree(tree, { baseId: null, gameId: null, fromGameReview: true });
      };
    });
  },
};
