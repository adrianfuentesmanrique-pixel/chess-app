// Scan: the screens around js/scan.js. The gold camera button at the top left
// of every screen (#scan-btn) opens the Scan lobby (#screen-scan); a photo or a
// picture from the gallery is read there and lands on the Setup board to be
// checked, with the squares the reader is unsure of ringed in gold and the
// picture itself above the board to compare.
//
// Step 1 (v383): flat diagrams — books, magazines, screenshots.
// Step 2 (v384): a real board — the user drags 4 dots onto its corners (with
// a magnifier) and js/board-photo.js reads the pieces.
// The scoresheet is shown as coming soon.
//
// A picture is never sent anywhere: it is decoded, read and dropped on the
// phone. Only the positions read are kept, in this device's "recent" list
// (kv scanRecent, not synced: a list of FENs, no pictures).

import { t } from './i18n.js';
import * as db from './db.js';
import { miniBoardHtml } from './board.js';
import { $, toast, showScreen, Setup, esc } from './app.js';
import { homography } from './board-photo.js';
import { readSheet, SheetReview } from './sheet-ui.js';
import { loadWeights, scanDiagram, squaresOf, readSquares, gridToFen, flipReading, diagramFlipped, MAX_SIDE } from './scan.js';

const RECENT_MAX = 12;
const MIN_BUSY_MS = 1100;   // the reading animation plays at least this long, so it never flickers

export const CAM_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/></svg>';
const GAL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 9"/></svg>';
const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

const KIND_SVG = {
  board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l4-9h10l4 9z"/><path d="M5 12.5h14M9 8l-1.5 9M15 8l1.5 9"/></svg>',
  diagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 12h16M12 4v16"/><path d="M4 8h4v4H4zM12 12h4v4h-4zM8 16h4v4H8zM16 4h4v4h-4z" fill="currentColor" stroke="none"/></svg>',
  sheet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M9 10h7M9 14h7M9 18h4"/></svg>',
};
const P = { k: 'bK', q: 'bQ', r: 'bR', b: 'bB', n: 'bN', p: 'bP', K: 'wK', Q: 'wQ', R: 'wR', B: 'wB', N: 'wN', P: 'wP' };
// The cards' pictures, drawn from the app's own pieces (no image files).
function illBoard(fen, cls = '') {
  let h = '';
  fen.split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { for (let k = 0; k < +ch; k++, f++) h += `<i class="${(r + f) % 2 ? 'd' : ''}"></i>`; }
      else { h += `<i class="${(r + f) % 2 ? 'd' : ''}"><img src="pieces/${P[ch]}.svg" alt=""></i>`; f++; }
    }
  });
  return `<div class="scan-mb ${cls}">${h}</div>`;
}
const SHEET_MOVES = [['1', 'e4', 'c5'], ['2', 'Cf3', 'd6'], ['3', 'd4', 'cxd4'], ['4', 'Cxd4', 'Cf6'], ['5', 'Cc3', 'a6'], ['6', 'Ae2', 'e5']];
function ill(kind) {
  if (kind === 'board') return `<div class="scan-ill scan-ill-real">${illBoard('r1bqkb1r/pp2pppp/2np1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R')}</div>`;
  if (kind === 'diagram') return `<div class="scan-ill scan-ill-diag"><div class="page"></div>${illBoard('6k1/5ppp/8/8/8/8/1Q3PPP/6K1', 'print')}</div>`;
  return `<div class="scan-ill scan-ill-sheet"><div class="paper">${SHEET_MOVES.map(([n, w, b], i) => `<span class="n">${n}</span><span class="${i === 2 ? 'hl' : ''}">${w}</span><span>${b}</span>`).join('')}</div></div>`;
}

// ── decoding a picture ─────────────────────────────────────────────────────
async function decode(file, maxSide = MAX_SIDE) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { bmp = await createImageBitmap(file); }
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return { canvas, img: ctx.getImageData(0, 0, w, h) };
}

const nextPaint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));

export const Scan = {
  init() {
    const btn = $('scan-btn');
    if (btn) { btn.innerHTML = CAM_SVG; btn.onclick = () => this.open(); }
    for (const id of ['scan-cam', 'scan-gal']) {
      $(id).onchange = e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) this.fromFile(f, this.pending || 'diagram'); };
    }
    $('scan-corners-cancel').onclick = () => this.closeCorners();
    $('scan-corners-read').onclick = () => this.readCorners();
    this.paintLobby();
  },

  reload() { this.paintLobby(); },

  open() { showScreen('scan'); },
  onEnter() { this.paintLobby(); },

  // ── the lobby: three stacked cards (design 1) ──
  // Design 2 (Adrian's choice): a switch of the three kinds, a viewfinder
  // showing the chosen one, two big buttons, that kind's tips, recent scans.
  kind: 'diagram',
  async paintLobby() {
    const box = $('scan-lobby'); if (!box) return;
    const kinds = [['board', 'scan_board', false], ['diagram', 'scan_diagram', false], ['sheet', 'scan_sheet', false]];
    const k = this.kind, soon = kinds.find(x => x[0] === k)[2];
    const recent = await db.kvGet('scanRecent', []);
    const brk = '<span class="brk tl"></span><span class="brk tr"></span><span class="brk bl"></span><span class="brk br"></span>';
    box.innerHTML =
      `<p class="scan-sub">${esc(t('scan_sub'))}</p>` +
      `<div class="scan-seg" role="tablist">${kinds.map(([id, key, sn]) =>
        `<button type="button" role="tab" aria-selected="${id === k}" class="${id === k ? 'on' : ''}" data-kind="${id}">${KIND_SVG[id]}<span>${esc(t(key))}</span>${sn ? `<small>${esc(t('scan_soon'))}</small>` : ''}</button>`).join('')}</div>` +
      `<div class="scan-view${soon ? ' soon' : ''}">${ill(k)}${brk}<span class="scan-busy-line"></span></div>` +
      `<p class="scan-kind-sub">${esc(t(kinds.find(x => x[0] === k)[1] + '_sub'))}</p>` +
      `<div class="scan-cta${soon ? ' soon' : ''}"><button class="scan-go gold" type="button" data-src="cam">${CAM_SVG}${esc(t('scan_take'))}</button>` +
      `<button class="scan-go ghost" type="button" data-src="gal">${GAL_SVG}${esc(t('scan_choose'))}</button></div>` +
      `<div class="scan-sec">${esc(t('scan_tips'))}</div><div class="scan-tips">` +
      [1, 2, 3].map(n => `<div class="scan-tip"><i>${n}</i>${esc(t(`scan_tip_${k}_${n}`))}</div>`).join('') + '</div>' +
      (recent.length ? `<div class="scan-sec">${esc(t('scan_recent'))}</div><div class="scan-recent">` +
        recent.map((r, i) => `<button class="scan-rc" type="button" data-i="${i}"><span class="mini-board">${miniBoardHtml(r.fen.split(' ')[0])}</span><span>${esc(dayLabel(r.at))}</span></button>`).join('') + '</div>' : '') +
      `<div class="scan-share">${t('scan_share_tip')}</div>` +
      `<div class="scan-priv">${LOCK_SVG}${esc(t('scan_private'))}</div>`;
    box.querySelectorAll('.scan-seg button').forEach(b => b.onclick = () => { this.kind = b.dataset.kind; this.paintLobby(); });
    box.querySelectorAll('.scan-go').forEach(b => b.onclick = () => this.pick(k, b.dataset.src));
    box.querySelectorAll('.scan-rc').forEach(b => b.onclick = () => { const r = recent[+b.dataset.i]; if (r) Setup.open(r.fen); });
  },

  pick(kind, src) {
    this.pending = kind;
    $(src === 'cam' ? 'scan-cam' : 'scan-gal').click();
  },

  // ── reading ──
  async fromFile(file, kind = 'diagram') {
    let pic;
    // a real board is read at the size its network was taught on (1200x1600)
    try { pic = await decode(file, kind === 'board' || kind === 'sheet' ? 1600 : MAX_SIDE); }
    catch (e) { console.error('[scan] decode failed', e); toast(t('scan_bad_image')); return; }
    if (activeScreenIsNotScan()) showScreen('scan');
    if (kind === 'board') { this.openCorners(pic, 'board'); return; }
    if (kind === 'sheet') { await this.readSheet(pic); return; }
    this.showBusy(pic.canvas);
    const t0 = performance.now();
    let r;
    try {
      await loadWeights();
      await nextPaint();
      r = scanDiagram(pic.img);
    } catch (e) {
      console.error('[scan] read failed', e);
      this.hideBusy(); toast(t('scan_bad_image')); return;
    }
    const wait = MIN_BUSY_MS - (performance.now() - t0);
    if (wait > 0) await new Promise(res => setTimeout(res, wait));
    this.hideBusy();
    if (!r.found) { this.openCorners(pic); return; }
    this.toReview(r, pic);
  },

  // A scoresheet: the photo at the size the reader was taught on (1600 px
  // tall), the busy line counting the boxes read, then the review (sheet-ui).
  async readSheet(pic) {
    this.showBusy(pic.canvas);
    const label = $('scan-busy').querySelector('b');
    let read;
    try { read = await readSheet(pic, s => { label.textContent = s; }); }
    catch (e) { console.error('[scan] sheet read failed', e); read = undefined; }
    this.hideBusy();
    label.textContent = t('scan_reading');
    if (read === undefined) { toast(t('scan_bad_image')); return; }
    if (!read) { toast(t('scan_sheet_none'), 4200); return; }
    SheetReview.open(pic, read);
  },

  showBusy(canvas) {
    const el = $('scan-busy');
    const img = $('scan-busy-img');
    img.src = canvas.toDataURL('image/jpeg', .8);
    el.classList.remove('hidden');
  },
  hideBusy() { $('scan-busy').classList.add('hidden'); $('scan-busy-img').removeAttribute('src'); },

  // r.corners: the board's corners in the picture, in reading order (the
  // picture's top-left square first); r.flipped: the reading was turned.
  async toReview(r, pic, kind = 'diagram') {
    const fen = gridToFen(r.grid);
    // the ORIGINAL picture (v385: Adrian — check against the photo you took,
    // not a cut-out), at most 1280 px, with the board and doubts marked on it
    const k = Math.min(1, 1280 / Math.max(pic.canvas.width, pic.canvas.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(pic.canvas.width * k); cv.height = Math.round(pic.canvas.height * k);
    cv.getContext('2d').drawImage(pic.canvas, 0, 0, cv.width, cv.height);
    const H = homography(r.corners.map(([x, y]) => [x * k, y * k]));
    const at = (x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [Math.round((H[0] * x + H[1] * y + H[2]) / w), Math.round((H[3] * x + H[4] * y + H[5]) / w)]; };
    const FILES = 'abcdefgh', name = i => FILES[i % 8] + (8 - Math.floor(i / 8));
    const doubt = r.doubt.map(name);
    const marks = {};
    for (let i = 0; i < 64; i++) {
      const j = r.flipped ? 63 - i : i;   // where square i of the reading is on the picture
      marks[name(i)] = at((j % 8) + .5, Math.floor(j / 8) + .5);
    }
    const side = Math.hypot(...[0, 1].map(d => r.corners[1][d] - r.corners[0][d])) * k;
    const recent = (await db.kvGet('scanRecent', [])).filter(x => x.fen !== fen);
    recent.unshift({ fen, at: Date.now(), kind });
    await db.kvSet('scanRecent', recent.slice(0, RECENT_MAX));
    Setup.open(fen, null, { scan: {
      photo: cv.toDataURL('image/jpeg', .85), w: cv.width, h: cv.height,
      outline: r.corners.map(([x, y]) => [Math.round(x * k), Math.round(y * k)]),
      marks, r: Math.max(6, Math.round(side / 22)), doubt,
    } });
  },

  // ── the board was not found: the user drags its 4 corners ──
  // kind 'board': a real board, marked on purpose (no search first). The
  // dots start as a board seen from the player's side: narrower far edge.
  openCorners(pic, kind = 'diagram') {
    this.pic = pic; this.cornerKind = kind;
    const box = $('scan-corners'), stage = $('scan-corners-stage');
    const im = $('scan-corners-img');
    $('scan-corners-title').textContent = t(kind === 'board' ? 'scan_mark_title' : 'scan_corners_title');
    $('scan-corners-hint').textContent = t(kind === 'board' ? 'scan_mark_hint' : 'scan_corners_hint');
    im.src = pic.canvas.toDataURL('image/jpeg', .85);
    box.classList.remove('hidden');
    im.onload = () => {
      const W = pic.canvas.width, H = pic.canvas.height, s = Math.min(W, H) * .32, cx = W / 2, cy = H / 2;
      this.corners = kind === 'board'
        ? [[cx - s * .78, cy - s * .7], [cx + s * .78, cy - s * .7], [cx + s * 1.15, cy + s * .8], [cx - s * 1.15, cy + s * .8]]
        : [[cx - s, cy - s], [cx + s, cy - s], [cx + s, cy + s], [cx - s, cy + s]];
      this.paintCorners();
    };
    stage.querySelectorAll('.scan-h-dot').forEach((dot, k) => {
      // The dot moves by how far the finger moves (it need not sit under the
      // finger), and a magnifier above the finger shows the corner 3x closer.
      dot.onpointerdown = e => {
        e.preventDefault(); dot.setPointerCapture(e.pointerId); dot.classList.add('drag');
        const r0 = im.getBoundingClientRect(), kx = pic.canvas.width / r0.width;
        const sx = e.clientX, sy = e.clientY, c0 = this.corners[k].slice();
        const move = ev => {
          this.corners[k] = [Math.max(0, Math.min(pic.canvas.width, c0[0] + (ev.clientX - sx) * kx)), Math.max(0, Math.min(pic.canvas.height, c0[1] + (ev.clientY - sy) * kx))];
          this.paintCorners();
          this.paintLoupe(k);
        };
        const up = () => {
          dot.classList.remove('drag'); $('scan-loupe').classList.add('hidden');
          dot.removeEventListener('pointermove', move); dot.removeEventListener('pointerup', up); dot.removeEventListener('pointercancel', up);
        };
        dot.addEventListener('pointermove', move); dot.addEventListener('pointerup', up); dot.addEventListener('pointercancel', up);
        this.paintLoupe(k);
      };
    });
  },

  paintLoupe(k) {
    const L = $('scan-loupe'), im = $('scan-corners-img'), pic = this.pic;
    const r = im.getBoundingClientRect(), st = $('scan-corners-stage').getBoundingClientRect();
    const size = 132, zoom = 3 * r.width / pic.canvas.width;   // loupe px per picture px
    const [x, y] = this.corners[k];
    const sx = r.left - st.left + x * r.width / pic.canvas.width, sy = r.top - st.top + y * r.width / pic.canvas.width;
    // above the dot; below it when there is no room above
    const top = sy - size - 40 >= 0 ? sy - size - 40 : sy + 40;
    L.style.left = Math.max(0, Math.min(st.width - size, sx - size / 2)) + 'px'; L.style.top = top + 'px';
    L.classList.remove('hidden');
    const ctx = L.getContext('2d'), d = devicePixelRatio || 1;
    if (L.width !== size * d) { L.width = L.height = size * d; }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
    const half = size / 2 / zoom;
    ctx.drawImage(pic.canvas, x - half, y - half, 2 * half, 2 * half, 0, 0, size, size);
    // the board's edges through this corner, and a cross on it
    ctx.strokeStyle = 'rgba(244, 193, 93, .9)'; ctx.lineWidth = 1.5;
    for (const j of [(k + 1) % 4, (k + 3) % 4]) {
      const [ox, oy] = this.corners[j];
      ctx.beginPath(); ctx.moveTo(size / 2, size / 2); ctx.lineTo(size / 2 + (ox - x) * zoom, size / 2 + (oy - y) * zoom); ctx.stroke();
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(size / 2 - 10, size / 2); ctx.lineTo(size / 2 + 10, size / 2); ctx.moveTo(size / 2, size / 2 - 10); ctx.lineTo(size / 2, size / 2 + 10); ctx.stroke();
  },

  paintCorners() {
    const im = $('scan-corners-img'), r = im.getBoundingClientRect(), st = $('scan-corners-stage').getBoundingClientRect();
    const k = r.width / this.pic.canvas.width, ox = r.left - st.left, oy = r.top - st.top;
    const pts = this.corners.map(([x, y]) => [ox + x * k, oy + y * k]);
    $('scan-corners-stage').querySelectorAll('.scan-h-dot').forEach((d, i) => { d.style.left = pts[i][0] + 'px'; d.style.top = pts[i][1] + 'px'; });
    // the 8x8 grid over the picture, so the user sees the squares line up
    const L = [];
    const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      const a = lerp(pts[0], pts[1], f), b = lerp(pts[3], pts[2], f), c = lerp(pts[0], pts[3], f), d = lerp(pts[1], pts[2], f);
      L.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`, `<line x1="${c[0]}" y1="${c[1]}" x2="${d[0]}" y2="${d[1]}"/>`);
    }
    $('scan-corners-grid').innerHTML = L.join('');
  },

  closeCorners() { $('scan-corners').classList.add('hidden'); this.pic = null; },

  async readCorners() {
    const pic = this.pic; if (!pic) return;
    if (this.cornerKind === 'board') { await this.readRealBoard(pic); return; }
    await loadWeights();
    let rd = readSquares(squaresOf(pic.img, this.corners));
    const flipped = diagramFlipped(rd.grid);
    if (flipped) rd = flipReading(rd);
    this.closeCorners();
    this.toReview({ ...rd, corners: this.corners, flipped }, pic);
  },
};

// The dots are [top-left, top-right, bottom-right, bottom-left] of the
// picture; the board's [a1, h1, h8, a8] puts a1 near-left (White's side —
// js/board-photo.js turns the reading if Black's pieces are near).
Scan.readRealBoard = async function (pic) {
  const [tl, tr, br, bl] = this.corners;
  this.closeCorners();
  this.showBusy(pic.canvas);
  const t0 = performance.now();
  const c = [bl, br, tr, tl];
  let r;
  try {
    r = await readInWorker(pic.img, c);
  } catch (e) {
    console.error('[scan] board read failed', e);
    this.hideBusy(); toast(t('scan_bad_image')); return;
  }
  const wait = MIN_BUSY_MS - (performance.now() - t0);
  if (wait > 0) await new Promise(res => setTimeout(res, wait));
  this.hideBusy();
  // a board photographed from low down reads badly (round-2 test: 67% of
  // squares against 92% from higher): say so, still show the reading
  if (lowAngle(c)) toast(t('scan_low_angle'), 4200);
  this.toReview({ ...r, corners: [c[3], c[2], c[1], c[0]] }, pic, 'board');
};

function readInWorker(img, corners) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./board-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = e => { w.terminate(); e.data.error ? reject(new Error(e.data.error)) : resolve(e.data); };
    w.onerror = e => { w.terminate(); reject(new Error(e.message || 'worker failed')); };
    w.postMessage({ img: { width: img.width, height: img.height, data: img.data }, corners });
  });
}

// The board's depth on the picture against its width: under ~0.45 the camera
// was close to the table's height.
export function lowAngle(c) {
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const wide = (d(c[0], c[1]) + d(c[3], c[2])) / 2, deep = (d(c[0], c[3]) + d(c[1], c[2])) / 2;
  return deep / wide < 0.45;
}

function activeScreenIsNotScan() { return $('screen-scan')?.classList.contains('hidden'); }

function dayLabel(at) {
  const d = new Date(at), now = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return t('history_today');
  if (diff === 1) return t('history_yesterday');
  return d.toLocaleDateString(document.documentElement.lang || undefined, { day: 'numeric', month: 'short' });
}
