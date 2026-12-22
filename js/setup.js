// Position setup: build a position piece by piece, then analyse it or play it.
// Moved verbatim out of js/app.js (v420+ split, 2026-12-22). Imports from
// js/app.js (cycle): used inside functions only.
import { $, Analysis, askConfirm, esc, segInit, segValue, showScreen, toast } from './app.js';
import { Board, parsePlacement, getPieceSet } from './board.js';
import { START_FEN, GameTree } from './tree.js';
import { Students } from './students.js';
import { t } from './i18n.js';
import { validateFen, Chess } from '../vendor/chess.js';
import { Play } from './play.js';

// ═════════════════════ POSITION SETUP ═════════════════════

export const Setup = {
  board: null,
  grid: {},            // sq -> {color,type}
  palettePiece: null,  // {color,type} | 'trash' | null

  init() {
    this.board = new Board($('setup-board'), {
      onEditorTap: sq => this.tap(sq),
    });
    this.board.editorMode = true;
    this.buildPalette();
    segInit($('setup-turn'));
    $('setup-start').onclick = () => { this.scanDoubt = null; this.load(START_FEN); };
    $('setup-flip').onclick = () => this.flip();
    $('setup-clear').onclick = () => { this.scanDoubt = null; this.grid = {}; this.sync(); };
    $('setup-cancel').onclick = () => {
      if (this.forHw) Students.hwPositionBack(this.forHw, null);
      else showScreen('analysis');
    };
    $('setup-analyze').onclick = () => this.done('analyze');
    $('setup-play').onclick = () => this.done('play');
    $('setup-homework').onclick = () => this.done('homework');
  },

  buildPalette() {
    const pal = $('setup-palette');
    pal.innerHTML = '';
    for (const color of ['w', 'b']) {
      for (const type of ['k', 'q', 'r', 'b', 'n', 'p']) {
        const b = document.createElement('button');
        b.className = 'pal-btn';
        b.dataset.piece = color + type;
        b.innerHTML = `<img src="${getPieceSet()}/${color}${type.toUpperCase()}.svg" alt="">`;
        b.onclick = () => this.pick(b, { color, type });
        pal.appendChild(b);
      }
    }
  },

  pick(btn, piece) {
    const was = btn.classList.contains('on');
    document.querySelectorAll('.pal-btn').forEach(b => b.classList.remove('on'));
    if (was) { this.palettePiece = null; return; }
    btn.classList.add('on');
    this.palettePiece = piece;
  },

  // `forHw` is the student (uid) a teacher is setting a 'position' homework up
  // for (js/students.js): the editor then has one exit, back to that sheet.
  forHw: null,
  // v383/v385: opts.scan = { photo, w, h, outline: [[x,y] x4], marks: {e4: [x,y]},
  // doubt: ['e4', …] } — opened from a Scan (js/scan-ui.js): the original
  // photo above the board with the board outlined on it, and the squares the
  // reader is unsure of ringed in gold on the board AND on the photo until
  // touched.
  open(fen = START_FEN, forHw = null, opts = {}) {
    this.scanDoubt = new Set(opts.scan?.doubt || []);
    this.scan = opts.scan || null;
    $('setup-scan').classList.toggle('hidden', !opts.scan);
    $('screen-setup').classList.toggle('scanning', !!opts.scan);
    if (opts.scan) {
      $('setup-scan-img').src = opts.scan.photo;
      $('scan-full-img').src = opts.scan.photo;
      $('setup-scan-title').textContent = t('scan_review_title');
      $('setup-scan-pic').onclick = () => this.openScanPhoto();
      $('scan-full-close').onclick = () => $('scan-full').classList.add('hidden');
    }
    this.forHw = forHw;
    $('setup-homework').classList.toggle('hidden', !forHw);
    $('setup-analyze').classList.toggle('hidden', !!forHw);
    $('setup-play').classList.toggle('hidden', !!forHw);
    this.load(fen);
    showScreen('setup');
  },

  load(fen) {
    this.grid = parsePlacement(fen.split(' ')[0]);
    const parts = fen.split(' ');
    const turn = parts[1] ?? 'w';
    $('setup-turn').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === turn));
    const cast = parts[2] ?? 'KQkq';
    for (const c of ['K', 'Q', 'k', 'q']) $('cast-' + c).checked = cast.includes(c);
    this.sync();
  },

  tap(sq) {
    this.scanDoubt?.delete(sq);
    // Two gestures already delete a piece: tap an occupied square with nothing
    // selected in the palette, or tap a square holding the piece you have
    // selected. A dedicated trash button was a third route to the same thing.
    if (!this.palettePiece) {
      delete this.grid[sq];
    } else {
      const p = this.palettePiece;
      const same = this.grid[sq] && this.grid[sq].color === p.color && this.grid[sq].type === p.type;
      if (same) delete this.grid[sq];
      else {
        if (p.type === 'k') { // only one king per side
          for (const [s, gp] of Object.entries(this.grid)) if (gp.type === 'k' && gp.color === p.color) delete this.grid[s];
        }
        this.grid[sq] = { color: p.color, type: p.type };
      }
    }
    this.sync();
  },

  // Rotate the placement 180° (mirror files and ranks). A diagram read from a
  // book printed with Black at the bottom lands here upside-down; one tap turns
  // it the right way up instead of re-placing every piece by hand. Castling
  // rights and side-to-move are unaffected, so they are left as they are.
  flip() {
    const FILES = 'abcdefgh';
    const next = {};
    for (const [sq, p] of Object.entries(this.grid)) {
      const f = FILES.indexOf(sq[0]), r = +sq.slice(1);
      next[FILES[7 - f] + (9 - r)] = p;
    }
    this.grid = next;
    // after a Scan the gold doubts turn with the board, and so do the names
    // of the photo's marks (the marks stay where they are on the photo)
    const turn = sq => FILES[7 - FILES.indexOf(sq[0])] + (9 - +sq.slice(1));
    if (this.scanDoubt) this.scanDoubt = new Set([...this.scanDoubt].map(turn));
    if (this.scan) this.scan.marks = Object.fromEntries(Object.entries(this.scan.marks).map(([sq, p]) => [turn(sq), p]));
    this.sync();
  },

  sync() {
    this.board.setPosition(this.buildFen());
    const doubt = this.scanDoubt || new Set();
    for (const [name, el] of Object.entries(this.board.squares)) el.classList.toggle('scan-doubt', doubt.has(name));
    if (this.scan) this.paintScanMarks();
  },

  // v385: the board's outline and the doubtful squares, drawn on the photo
  // in the photo's own pixels (the svg's viewBox), so they follow any size.
  paintScanMarks() {
    const sc = this.scan, doubt = this.scanDoubt || new Set();
    const svg = `<polygon points="${sc.outline.map(p => p.join(',')).join(' ')}" class="out"/>` +
      Object.entries(sc.marks).filter(([sq]) => doubt.has(sq)).map(([sq, [x, y]]) =>
        `<circle cx="${x}" cy="${y}" r="${sc.r}" class="dot"/><text x="${x}" y="${y - sc.r * 1.35}" class="lbl" font-size="${sc.r * 1.1}">${sq}</text>`).join('');
    for (const id of ['setup-scan-marks', 'scan-full-marks']) {
      const el = $(id); el.setAttribute('viewBox', `0 0 ${sc.w} ${sc.h}`); el.innerHTML = svg;
    }
    const n = doubt.size;
    $('setup-scan-line').textContent = n ? t(n === 1 ? 'scan_review_doubt1' : 'scan_review_doubt').replace('{n}', n) : t('scan_review_ok');
  },

  // The photo full screen: a tap zooms in 2.5x where it lands (or back out),
  // and the zoomed photo scrolls with a finger.
  openScanPhoto() {
    const box = $('scan-full'), pane = $('scan-full-pane'), frame = $('scan-full-frame');
    box.classList.remove('hidden'); frame.classList.remove('zoom');
    pane.onclick = e => {
      const r = frame.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      const on = frame.classList.toggle('zoom');
      if (on) requestAnimationFrame(() => {
        pane.scrollLeft = fx * frame.offsetWidth - pane.clientWidth / 2;
        pane.scrollTop = fy * frame.offsetHeight - pane.clientHeight / 2;
      });
    };
  },

  buildFen() {
    const FILES = 'abcdefgh';
    let rows = [];
    for (let r = 8; r >= 1; r--) {
      let row = '', empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.grid[FILES[f] + r];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    const turn = segValue($('setup-turn')) ?? 'w';
    let cast = '';
    for (const c of ['K', 'Q', 'k', 'q']) if ($('cast-' + c).checked) cast += c;
    return `${rows.join('/')} ${turn} ${cast || '-'} - 0 1`;
  },

  async done(mode) {
    const fen = this.buildFen();
    const pieces = Object.values(this.grid);
    const bothKings = pieces.some(p => p.type === 'k' && p.color === 'w')
                   && pieces.some(p => p.type === 'k' && p.color === 'b');
    const v = validateFen(fen);

    // Without two kings there is no position at all — nothing downstream can
    // work, so this stays a hard stop.
    if (!bothKings) { toast(t('invalid_position') + '♔+♚'); return; }

    // Everything else (a side already in check on the move, too many pawns,
    // impossible castling rights) is unusual but analysable. Studies and
    // composed positions land here routinely, so ask instead of refusing.
    if (!v.ok) {
      // askConfirm renders its argument as HTML, so escape the validator's
      // message rather than passing it through raw.
      const why = v.error ? `<br><span class="hint">${esc(v.error)}</span>` : '';
      const go = await askConfirm(esc(t('illegal_position_confirm')) + why);
      if (!go) return;
    }

    if (mode === 'homework') {
      // A game has to be possible from it: not already mate or a dead draw.
      let over = true;
      try { over = new Chess(fen).isGameOver(); } catch (e) { /* not a position chess.js takes */ }
      if (over) { toast(t('hw_pos_over')); return; }
      Students.hwPositionBack(this.forHw, fen);
    } else if (mode === 'analyze') Analysis.loadTree(new GameTree(fen));
    else Play.startFromFen(fen);
  },
};
