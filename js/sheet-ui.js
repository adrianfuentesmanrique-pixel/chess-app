// Scan, scoresheet: read a photo of a handwritten scoresheet into a game.
// Design B (Adrian, 2026-12): the board on top, the sheet as the reader saw
// it (each move with its crop of the photo), the doubtful moves in gold, four
// arrows under the sheet that step through the game on the board and on the
// sheet at once, and a bottom panel to settle a doubtful move against a
// zoomable strip of the photo.
//
// The reading: js/sheet-worker.js finds the move table and cuts the boxes,
// then reads them in several workers side by side (js/sheet-net.js); the
// legal-move decoder (js/sheet-decode.js) turns the letter scores into the
// most likely legal game. Each move the user confirms is fixed, and the rest
// of the game is re-read around it.

import { t, getLang } from './i18n.js';
import { $, toast, Analysis, esc, askConfirm } from './app.js';
import { miniBoardHtml } from './board.js';
import { Chess } from '../vendor/chess.js';
import { decodeGame, variants, ctcScore, greedy } from './sheet-decode.js';
import { blindSanLocal } from './blind-list.js';
import { parsePgn } from './tree.js';

const DOUBT_P = 0.75;       // a move read with less than this is "to check"
const ZOOMS = [1, 1.6, 2.4, 3.2];
const tx = (key, o = {}) => Object.entries(o).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), t(key));

const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const NAV = {
  first: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM19 5v14l-9-7z" fill="currentColor"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5v14L6 12z" fill="currentColor"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l10-7z" fill="currentColor"/></svg>',
  last: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM5 5v14l9-7z" fill="currentColor"/></svg>',
};

// ── reading the photo ──────────────────────────────────────────────────────

function runWorker(msg, onStep) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./sheet-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = e => {
      if (e.data.step) { onStep?.(); return; }
      w.terminate();
      e.data.error ? reject(new Error(e.data.error)) : resolve(e.data);
    };
    w.onerror = e => { w.terminate(); reject(new Error(e.message || 'worker failed')); };
    w.postMessage(msg);
  });
}

// pic: { canvas, img } from scan-ui decode(). label(text): the busy line.
// Returns { quads, lps } (one per move box, in ply order) or null when no
// move table was found.
export async function readSheet(pic, label) {
  label(t('scan_sheet_rules'));
  const { width, height, data } = pic.img;
  const cut = await runWorker({ cmd: 'cut', img: { width, height, data } });
  if (!cut.boxes.length) return null;
  const n = cut.boxes.length;
  const K = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  let done = 0;
  const step = () => { done++; if (done % 4 === 0 || done === n) label(tx('scan_sheet_reading', { n: done, total: n })); };
  label(tx('scan_sheet_reading', { n: 0, total: n }));
  const parts = Array.from({ length: K }, (_, j) => cut.boxes.map((_, i) => i).filter(i => i % K === j)).filter(p => p.length);
  const res = await Promise.all(parts.map(ids => runWorker({ cmd: 'read', ids, boxes: ids.map(i => cut.boxes[i].box) }, step)));
  const lps = [];
  for (const r of res) r.ids.forEach((id, k) => { lps[id] = r.lps[k]; });
  return { quads: cut.boxes.map(b => b.quad), lps };
}

// The sheet's notation: Spanish piece letters (C A T D) against English ones
// (N B Q K) among the letters read; R is both (rey / rook). A tie goes to
// the app's language. The chip in the header switches it by hand.
export function sheetLang(lps) {
  let es = 0, en = 0;
  for (const lp of lps) for (const ch of greedy(lp)) { if ('CATD'.includes(ch)) es++; else if ('NBQK'.includes(ch)) en++; }
  return es > en ? 'es' : en > es ? 'en' : getLang() === 'en' ? 'en' : 'es';
}

// ── the review screen ──────────────────────────────────────────────────────

const bounds = q => {
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

export const SheetReview = {
  S: null,

  open(pic, read) {
    const S = this.S = {
      pic, quads: read.quads, lps: read.lps,
      lang: sheetLang(read.lps),
      forced: {}, cache: [], plies: [], fens: [], moves: [],
      view: -1, sel: null, zoom: 1, choice: null, others: false,
    };
    S.thumbs = S.quads.map(q => this.crop(q));
    if (!this.decode()) { toast(t('scan_sheet_empty'), 3600); return false; }
    if (!S.plies.length) { toast(t('scan_sheet_empty'), 3600); return false; }
    const root = $('scan-sheet');
    root.classList.remove('hidden');
    document.body.classList.add('ss-lock');
    this.paint();
    return true;
  },

  close() {
    $('scan-sheet').classList.add('hidden');
    $('scan-sheet').innerHTML = '';
    document.body.classList.remove('ss-lock');
    this.S = null;
  },

  async back() {
    const S = this.S;
    if (S && Object.keys(S.forced).length && !(await askConfirm(t('scan_sheet_leave')))) return;
    this.close();
  },

  // A small crop of the photo around one move box, for the sheet's list.
  crop(q) {
    const { x0, y0, x1, y1 } = bounds(q), w = x1 - x0, h = y1 - y0;
    const c = document.createElement('canvas'), H = 44, W = Math.round(H * w / Math.max(h, 1));
    c.width = W; c.height = H;
    c.getContext('2d').drawImage(this.S.pic.canvas, x0, y0, w, h, 0, 0, W, H);
    return c.toDataURL('image/jpeg', 0.72);
  },

  // The most likely legal game given the confirmed moves. When a confirmed
  // move fits no reading the beam kept, a wider beam; then the confirmations
  // after the newest one are dropped (they were made on another line).
  decode(changed = null) {
    const S = this.S;
    const run = beam => decodeGame(S.lps, { forced: S.forced, lang: S.lang, beam, cache: S.cache });
    let r = run(8) || run(24);
    if (!r && changed != null) {
      for (const k of Object.keys(S.forced)) if (+k > changed) delete S.forced[k];
      r = run(24);
    }
    if (!r) return false;
    S.plies = r.plies;
    const g = new Chess();
    S.fens = [g.fen()]; S.moves = [];
    for (const p of S.plies) { const m = g.move(p.san); S.moves.push({ from: m.from, to: m.to }); S.fens.push(g.fen()); }
    if (S.view >= S.plies.length) S.view = S.plies.length - 1;
    return true;
  },

  isDoubt(i) { const S = this.S; return !(i in S.forced) && S.plies[i].p < DOUBT_P; },
  doubts() { return this.S.plies.map((_, i) => i).filter(i => this.isDoubt(i)); },
  san(san) { return blindSanLocal(san, this.S.lang); },
  plyName(i) { return `${(i >> 1) + 1}${i % 2 ? '…' : '.'} ${this.san(this.S.plies[i].san)}`; },

  // Every legal move at ply i, best reading first.
  ranked(i) {
    const S = this.S, g = new Chess(S.fens[i]);
    return g.moves().map(san => {
      let s = -Infinity;
      for (const [txt, pen] of variants(san, S.lang)) s = Math.max(s, ctcScore(S.lps[i], txt) - pen);
      return { san, s };
    }).sort((a, b) => b.s - a.s);
  },

  paint() {
    const S = this.S, root = $('scan-sheet'), n = S.plies.length;
    const dl = this.doubts(), fixed = Object.keys(S.forced).length, sure = n - dl.length;
    const R = 26, C = 2 * Math.PI * R;
    const place = S.fens[S.view + 1].split(' ')[0], last = S.view >= 0 ? S.moves[S.view] : null;
    const rows = [];
    for (let r = 0; r * 2 < n; r++) {
      const cell = i => {
        if (i >= n) return '<span class="ss-c ss-none"></span>';
        const cls = ['ss-c'];
        if (this.isDoubt(i)) cls.push('u');
        if (i in S.forced) cls.push('f');
        if (i === S.view) cls.push('cur');
        if (i === S.sel) cls.push('sel');
        const mark = i === S.sel ? '<em class="ed">✎</em>' : this.isDoubt(i) ? '<em>?</em>' : i in S.forced ? `<em class="ok">${CHECK_SVG}</em>` : '';
        return `<button type="button" class="${cls.join(' ')}" data-i="${i}" aria-label="${esc(this.plyName(i))}"><img src="${S.thumbs[i]}" alt=""><b>${esc(this.san(S.plies[i].san))}</b>${mark}</button>`;
      };
      rows.push(`<div class="ss-r"><span class="ss-n">${r + 1}</span>${cell(2 * r)}${cell(2 * r + 1)}</div>`);
    }
    const viewTxt = S.view < 0 ? t('scan_sheet_start') : this.plyName(S.view);
    root.innerHTML =
      `<header class="ss-head"><button type="button" class="ss-back" aria-label="${esc(t('back'))}">‹</button><h2>${esc(t('scan_sheet_title'))}</h2>` +
      `<button type="button" class="ss-lang" aria-label="${esc(t('scan_sheet_lang'))}">${S.lang === 'es' ? 'Español' : 'English'} ▾</button></header>` +
      `<section class="ss-hero"><div class="mini-board ss-board">${miniBoardHtml(place, { last })}</div>` +
      `<div class="ss-sum"><b>${esc(tx('scan_sheet_read_n', { n }))}</b>` +
      `<span>${dl.length ? `<i class="g">${esc(tx('scan_sheet_doubts', { n: dl.length }))}</i>` : esc(t('scan_sheet_all_ok'))}${fixed ? ' · ' + esc(tx('scan_sheet_fixed', { n: fixed })) : ''}</span>` +
      (dl.length ? `<small>${esc(t('scan_sheet_tap_hint'))}</small>` : '') + '</div>' +
      `<svg class="ss-ring" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="${R}"/><circle class="on" cx="32" cy="32" r="${R}" stroke-dasharray="${(C * sure / Math.max(n, 1)).toFixed(1)} ${C.toFixed(1)}"/><text x="32" y="37">${sure}</text></svg></section>` +
      `<div class="ss-list"><div class="ss-th"><span>#</span><span>${esc(t('scan_sheet_white'))}</span><span>${esc(t('scan_sheet_black'))}</span></div>${rows.join('')}</div>` +
      `<nav class="ss-nav"><button type="button" data-go="first" aria-label="${esc(t('scan_sheet_first'))}">${NAV.first}</button><button type="button" data-go="prev" aria-label="${esc(t('scan_sheet_prev'))}">${NAV.prev}</button>` +
      `<span class="ss-now">${esc(t('scan_sheet_move'))} <b>${esc(viewTxt)}</b></span>` +
      `<button type="button" data-go="next" aria-label="${esc(t('scan_sheet_next'))}">${NAV.next}</button><button type="button" data-go="last" aria-label="${esc(t('scan_sheet_last'))}">${NAV.last}</button></nav>` +
      `<div class="ss-legend"><span><i class="k-cur"></i>${esc(t('scan_sheet_on_board'))}</span><span><i class="k-u"></i>${esc(t('scan_sheet_to_check'))}</span><span><i class="k-sel"></i>${esc(t('scan_sheet_checking'))}</span></div>` +
      `<footer class="ss-foot">${dl.length ? `<p>${esc(t('scan_sheet_open_note'))}</p>` : ''}<button type="button" class="ss-open"><b>${esc(t('scan_sheet_open'))}</b><small>${esc(tx(dl.length ? 'scan_sheet_open_sub' : 'scan_sheet_open_sub0', { n, d: dl.length }))}</small></button></footer>` +
      (S.sel != null ? this.panelHtml() : '');
    root.querySelector('.ss-back').onclick = () => this.back();
    root.querySelector('.ss-lang').onclick = () => { S.lang = S.lang === 'es' ? 'en' : 'es'; S.cache = []; this.decode(); this.paint(); };
    root.querySelectorAll('.ss-c[data-i]').forEach(b => b.onclick = () => this.tapCell(+b.dataset.i));
    root.querySelectorAll('.ss-nav [data-go]').forEach(b => b.onclick = () => this.go(b.dataset.go));
    root.querySelector('.ss-open').onclick = () => this.openGame();
    if (S.sel != null) this.wirePanel();
    const cur = root.querySelector('.ss-c.sel') || root.querySelector('.ss-c.cur');
    cur?.scrollIntoView({ block: 'nearest' });
  },

  // Tapping a move shows it on the board; a doubtful move (or the move already
  // on the board, to fix a confident but wrong reading) opens the panel.
  tapCell(i) {
    const S = this.S, again = S.view === i;
    S.view = i;
    if (this.isDoubt(i) || again) this.openPanel(i); else this.paint();
  },

  go(where) {
    const S = this.S, n = S.plies.length;
    S.view = where === 'first' ? -1 : where === 'last' ? n - 1 : Math.max(-1, Math.min(n - 1, S.view + (where === 'next' ? 1 : -1)));
    this.paint();
  },

  // ── the bottom panel ──
  openPanel(i) {
    const S = this.S;
    // Picked first: what this box itself most likely says. The whole-game
    // reading can differ (one misread piece earlier bends the moves after
    // it); it stays among the candidates.
    S.sel = i; S.view = i; S.choice = this.ranked(i)[0]?.san || S.plies[i].san; S.others = false;
    if (S.zoom === 1) S.zoom = ZOOMS[1];
    this.paint();
  },

  closePanel() { this.S.sel = null; this.paint(); },

  panelHtml() {
    const S = this.S, i = S.sel, dl = this.doubts(), k = dl.indexOf(i);
    const rk = this.ranked(i), top = rk.slice(0, 3);
    for (const san of [S.plies[i].san, S.choice]) if (!top.some(c => c.san === san)) top[2] = { san };
    const title = tx(i % 2 ? 'scan_sheet_ply_b' : 'scan_sheet_ply_w', { n: (i >> 1) + 1 });
    return `<div class="ss-dim"></div><div class="ss-panel" role="dialog" aria-label="${esc(title)}"><span class="ss-grip"></span>` +
      `<div class="ss-ph"><b>${esc(title)}</b>${k >= 0 ? `<span>${esc(tx('scan_sheet_doubt_of', { i: k + 1, n: dl.length }))}</span>` : ''}</div>` +
      `<div class="ss-strip-wrap"><div class="ss-strip"><canvas></canvas></div>` +
      `<div class="ss-zoom"><button type="button" data-z="-1" aria-label="${esc(t('scan_sheet_zoom_out'))}">−</button><button type="button" data-z="1" aria-label="${esc(t('scan_sheet_zoom_in'))}">+</button></div>` +
      (dl.length > (k >= 0 ? 1 : 0) ? `<button type="button" class="ss-dn p" aria-label="${esc(t('scan_sheet_prev_doubt'))}">‹</button><button type="button" class="ss-dn n" aria-label="${esc(t('scan_sheet_next_doubt'))}">›</button>` : '') +
      `</div><p class="ss-hint">${esc(t('scan_sheet_swipe'))}</p>` +
      `<div class="ss-cands">${top.map((c, j) => `<button type="button" class="${c.san === S.choice ? 'on' : ''}" data-san="${esc(c.san)}"><b>${esc(this.san(c.san))}</b><small>${esc(t(j === 0 ? 'scan_sheet_likely' : 'scan_sheet_possible'))}</small></button>`).join('')}</div>` +
      (S.others ? `<div class="ss-all">${rk.map(c => `<button type="button" class="${c.san === S.choice ? 'on' : ''}" data-san="${esc(c.san)}">${esc(this.san(c.san))}</button>`).join('')}</div>` : '') +
      `<div class="ss-acts"><button type="button" class="ss-other">${esc(t(S.others ? 'scan_sheet_fewer' : 'scan_sheet_other'))}</button>` +
      `<button type="button" class="ss-ok">${esc(tx('scan_sheet_confirm', { m: this.san(S.choice) }))} ›</button></div></div>`;
  },

  wirePanel() {
    const S = this.S, root = $('scan-sheet');
    root.querySelector('.ss-dim').onclick = () => this.closePanel();
    root.querySelectorAll('.ss-cands [data-san], .ss-all [data-san]').forEach(b => b.onclick = () => { S.choice = b.dataset.san; this.paint(); });
    root.querySelector('.ss-other').onclick = () => { S.others = !S.others; this.paint(); };
    root.querySelector('.ss-ok').onclick = () => this.confirm();
    root.querySelectorAll('.ss-zoom [data-z]').forEach(b => b.onclick = () => {
      const z = ZOOMS.indexOf(S.zoom) + +b.dataset.z;
      if (z >= 0 && z < ZOOMS.length) { S.zoom = ZOOMS[z]; this.drawStrip(); }
    });
    root.querySelectorAll('.ss-dn').forEach(b => b.onclick = () => this.stepDoubt(b.classList.contains('n') ? 1 : -1));
    this.drawStrip();
  },

  // The row of the photo around the move: both players' boxes and the move
  // number, the chosen box framed in gold. Wider than the screen once zoomed;
  // it scrolls sideways and opens centred on the box.
  drawStrip() {
    const S = this.S, i = S.sel, root = $('scan-sheet');
    const wrap = root.querySelector('.ss-strip'), cv = wrap.querySelector('canvas');
    const w0 = i - (i % 2), qa = S.quads[w0], qb = S.quads[Math.min(w0 + 1, S.quads.length - 1)];
    const a = bounds([...qa, ...qb]), bw = bounds(qa);
    const cellW = bw.x1 - bw.x0, rowH = a.y1 - a.y0;
    const pw = S.pic.canvas.width, ph = S.pic.canvas.height;
    const x0 = Math.max(0, a.x0 - cellW * 0.45), x1 = Math.min(pw, a.x1 + cellW * 0.12);
    const y0 = Math.max(0, a.y0 - rowH * 0.25), y1 = Math.min(ph, a.y1 + rowH * 0.25);
    const cssW = wrap.clientWidth * S.zoom, k = cssW / (x1 - x0), cssH = (y1 - y0) * k, d = devicePixelRatio || 1;
    cv.width = Math.round(cssW * d); cv.height = Math.round(cssH * d);
    cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px';
    const ctx = cv.getContext('2d');
    ctx.setTransform(k * d, 0, 0, k * d, -x0 * k * d, -y0 * k * d);
    ctx.drawImage(S.pic.canvas, 0, 0);
    const q = S.quads[i];
    ctx.lineJoin = 'round';
    for (const [lw, col] of [[7, 'rgba(244, 193, 93, .35)'], [3, '#f4c15d']]) {
      ctx.lineWidth = lw / k; ctx.strokeStyle = col;
      ctx.beginPath(); q.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
    }
    const c = bounds(q);
    wrap.scrollLeft = ((c.x0 + c.x1) / 2 - x0) * k - wrap.clientWidth / 2;
    wrap.scrollTop = ((c.y0 + c.y1) / 2 - y0) * k - wrap.clientHeight / 2;
  },

  stepDoubt(dir) {
    const S = this.S, dl = this.doubts().filter(j => j !== S.sel);
    if (!dl.length) return;
    const next = dir > 0 ? (dl.find(j => j > S.sel) ?? dl[0]) : ([...dl].reverse().find(j => j < S.sel) ?? dl[dl.length - 1]);
    this.openPanel(next);
  },

  // Fix the chosen move, read the game again around it, go on to the next
  // doubtful move (or close the panel when none is left).
  confirm() {
    const S = this.S, i = S.sel;
    const before = { ...S.forced };
    S.forced[i] = S.choice;
    if (!this.decode(i)) { S.forced = before; this.decode(); toast(t('scan_sheet_no_fit'), 3200); this.paint(); return; }
    const next = this.doubts().find(j => j > i) ?? this.doubts()[0];
    if (next != null) this.openPanel(next); else { S.sel = null; S.view = i; this.paint(); }
  },

  // Into Analysis, doubtful moves still unchecked carry a comment.
  openGame() {
    const S = this.S, note = t('scan_sheet_doubt_note').replace(/[{}]/g, '');
    let pgn = '[Event "?"]\n[White "?"]\n[Black "?"]\n[Result "*"]\n\n';
    S.plies.forEach((p, i) => {
      if (i % 2 === 0) pgn += `${(i >> 1) + 1}. `;
      pgn += p.san + ' ';
      if (this.isDoubt(i)) pgn += `{${note}} `;
    });
    pgn += '*';
    const tree = parsePgn(pgn);
    this.close();
    Analysis.loadTree(tree);
    Analysis.tree.toStart(); Analysis.refresh();
  },
};
