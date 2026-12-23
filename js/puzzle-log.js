// Puzzle log: the strip of solved/missed dots under a puzzle board, and reopening any of them.
// Moved verbatim out of js/app.js (v420+ split, 2026-12-22). Imports from
// js/app.js (cycle): used inside functions only.
import { $, esc, modal, Puzzles } from './app.js';
import { t } from './i18n.js';
import { Chess } from '../vendor/chess.js';
import { uciToMove } from './engine.js';
import { Board } from './board.js';
import { Students } from './students.js';

// ═════════════════════ PUZZLE SESSION LOG ═════════════════════
// A per-mode record of the puzzles attempted since the app opened, drawn as a
// strip of dots under the board: green solved, red missed. It exists so that
// "next puzzle" is no longer a one-way door — any earlier puzzle can be
// reopened and stepped through. Review happens on its own modal board so the
// puzzle currently in play keeps its state untouched.

// "+10" / "-10" — the ELO an attempt moved, for the badge and the strip.
export const eloDeltaText = d => (d > 0 ? '+' : '') + d;

export const PuzzleLog = {
  logs: { puzzles: [], blind: [], rush: [], calc: [], survival: [] },
  // Sealed Moves has no row to spare under its board: its strip is drawn in the
  // sheet its rating opens (js/calc-ui.js openProgress), while that is open.
  containers: { puzzles: 'puzzle-log', blind: 'blind-log', rush: 'rush-log', calc: 'calc-log', survival: 'survival-log' },

  // `delta` is the ELO that attempt moved. Null where a puzzle has no rating
  // of its own (a Rush run is scored as one run), and those dots keep showing
  // their position in the strip instead.
  // `note` ({ icon, text }) marks a dot as special — a Blindfold puzzle played
  // in list mode — with the icon on the dot and the text in its label.
  // `text` replaces what the dot shows (Survival: "1532 (45 s)").
  add(mode, puzzle, solved, delta = null, note = null, text = null) {
    if (!puzzle) return;
    const entry = { puzzle, solved, delta, note, text };
    this.logs[mode].push(entry);
    this.render(mode);
    return entry;
  },

  reset(mode) { this.logs[mode] = []; this.render(mode); },

  render(mode) {
    const el = $(this.containers[mode]);
    if (!el) return;
    el.innerHTML = '';
    // v355 (audit): a card with "This session" and the two totals on top, and
    // each attempt as a soft green or red chip with a tick or a cross.
    const list = this.logs[mode], ok = list.filter(e => e.solved).length;
    el.classList.toggle('has', list.length > 0);
    if (list.length) {
      const head = document.createElement('div');
      head.className = 'plog-head';
      head.innerHTML = `<span>${esc(t('plog_session'))}</span><span><b class="ok">✓ ${ok}</b><b class="miss">✗ ${list.length - ok}</b></span>`;
      el.appendChild(head);
    }
    list.forEach((entry, i) => {
      const b = document.createElement('button');
      b.className = 'plog-dot ' + (entry.solved ? 'ok' : 'miss');
      b.innerHTML = `<i class="plog-i" aria-hidden="true">${entry.solved ? '✓' : '✗'}</i>` + esc((entry.note ? entry.note.icon : '') +
        (entry.text ?? (entry.delta == null ? String(i + 1) : eloDeltaText(entry.delta))));
      const label = `${t('log_review_title').replace('{n}', i + 1)} — ${t(entry.solved ? 'log_solved' : 'log_missed')}` +
        (entry.text ? ` — ${entry.text}` : '') +
        (entry.delta == null ? '' : ` — ${t(mode === 'calc' ? 'calc_elo' : 'puzzle_elo')} ${eloDeltaText(entry.delta)}`) +
        (entry.note ? ` — ${entry.note.text}` : '');
      b.title = label;
      b.setAttribute('aria-label', label);
      // v432 (Adrian): a Rush or Survival miss opens on the Puzzles tab, to be
      // solved again (half the ELO), not shown with its answer.
      b.onclick = !entry.solved && (mode === 'rush' || mode === 'survival') && !entry.puzzle.eg
        ? () => Puzzles.openFromRun(mode, entry.puzzle) : () => this.review(mode, i);
      el.appendChild(b);
    });
  },

  // Read-only replay: the position the player faced, then the solution one
  // move at a time.
  review(mode, i) {
    const entry = this.logs[mode]?.[i];
    if (!entry) return;
    this.show(entry.puzzle, t('log_review_title').replace('{n}', i + 1),
      `${t(entry.solved ? 'log_solved' : 'log_missed')} · ${t('log_rating').replace('{n}', entry.puzzle.rating)}`,
      { give: true });
  },

  // The replay itself, for any puzzle object — also a student's homework
  // result on the teacher's phone (js/students.js, stage 6), where `give` is
  // off: that puzzle is already homework.
  show(p, title, metaText, { give: canGive = false } = {}) {
    const chess = new Chess(p.fen);
    const frames = [{ fen: chess.fen(), last: null }];
    for (const u of p.moves) {
      let m = null;
      try { m = chess.move(uciToMove(u)); } catch { break; }
      frames.push({ fen: chess.fen(), last: { from: m.from, to: m.to } });
    }
    // The side to move in a puzzle FEN is the opponent — their move is the
    // first in the list — so the player has the other colour.
    const playerColor = new Chess(p.fen).turn() === 'w' ? 'b' : 'w';

    modal((box, close) => {
      box.innerHTML = `<h3>${esc(title)}</h3>`;
      const meta = document.createElement('p');
      meta.className = 'hint';
      meta.textContent = metaText;
      box.appendChild(meta);

      const holder = document.createElement('div');
      holder.className = 'board-wrap';
      box.appendChild(holder);
      const board = new Board(holder, { interactive: false });
      board.setOrientation(playerColor);

      const nav = document.createElement('div');
      nav.className = 'toolbar';
      const mk = label => {
        const b = document.createElement('button');
        b.className = 'tool-btn'; b.textContent = label;
        nav.appendChild(b); return b;
      };
      const bFirst = mk('⏮'), bPrev = mk('◀'), bNext = mk('▶'), bLast = mk('⏭');
      box.appendChild(nav);

      // Opens on the position the player actually saw — after the opponent's
      // move — rather than the raw FEN, which is one ply earlier.
      let idx = Math.min(1, frames.length - 1);
      const draw = () => {
        const f = frames[idx];
        board.setPosition(f.fen, f.last);
        bFirst.disabled = bPrev.disabled = idx <= 0;
        bNext.disabled = bLast.disabled = idx >= frames.length - 1;
      };
      bFirst.onclick = () => { idx = 0; draw(); };
      bPrev.onclick = () => { idx = Math.max(0, idx - 1); draw(); };
      bNext.onclick = () => { idx = Math.min(frames.length - 1, idx + 1); draw(); };
      bLast.onclick = () => { idx = frames.length - 1; draw(); };
      draw();

      // Students stage 5: a teacher collects puzzles for one student's list
      // (sent later, as ONE homework, from that student's page). Only shown
      // with at least one student who has accepted me.
      if (canGive && Students.hasStudents()) {
        const give = document.createElement('button');
        give.className = 'btn btn-wide';
        give.style.marginTop = '8px';
        give.textContent = '🎯 ' + t('hw_assign_puzzle');
        give.onclick = () => Students.addToDraft(p);
        box.appendChild(give);
      }

      const closeBtn = document.createElement('button');
      closeBtn.className = 'btn primary big';
      closeBtn.style.marginTop = '8px';
      closeBtn.textContent = t('close');
      closeBtn.onclick = () => close(null);
      box.appendChild(closeBtn);
    });
  },
};
