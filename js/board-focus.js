// v415 (Adrian, 2026-12-22): on a screen with a board and its moves, the board
// stays whole and the moves fill the room under it.
//  - body.board-focus: the screen is one of FOCUS and shows a real board. The
//    CSS (style.css, "board focus") then lays the screen out as one column:
//    everything keeps its height and the move list (.fill) takes what is left
//    and scrolls by itself, so the page does not scroll the board away.
//  - body.nav-tucked: the bottom bar slides down until only the top of Inicio
//    shows. Its first tap brings the bar back up (and does nothing else); the
//    bar then works as usual until the next board screen is opened.
// Which screen shows a board changes inside a screen too (Play: setup → game),
// so the class is kept in step by watching the screens, once a frame at most.
import { t } from './i18n.js';

const FOCUS = new Set(['analysis', 'play', 'trainer', 'endgame', 'simul', 'torneos']);

export const BoardFocus = {
  on: false,

  init() {
    const main = document.querySelector('main'), bar = document.getElementById('navbar');
    if (!main || !bar) return;
    let queued = false;
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; this.sync(); }); } };
    new MutationObserver(later).observe(main, { attributes: true, attributeFilter: ['class'], subtree: true, childList: true });
    // Capture: runs before the bar's own buttons, so the first tap only opens it.
    bar.addEventListener('click', e => {
      if (!document.body.classList.contains('nav-tucked')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      this.tuck(false);
    }, true);
    // v416 (Adrian): once brought back, it can go down again: the small ⌄ tab
    // above Inicio, or a tap anywhere outside the bar (the board, the moves).
    const tab = document.createElement('button');
    tab.id = 'nav-tuck'; tab.type = 'button'; tab.className = 'nav-tuck';
    tab.setAttribute('aria-label', t('nav_tuck')); tab.title = t('nav_tuck');
    tab.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    tab.addEventListener('click', () => this.tuck(true));
    document.body.appendChild(tab);
    document.addEventListener('pointerdown', e => {
      const b = document.body.classList;
      if (!b.contains('board-focus') || b.contains('nav-tucked')) return;
      if (e.target.closest('#navbar, #tabbar, #nav-tuck, #modal-root, .modal, .sheet')) return;
      this.tuck(true);
    }, true);
    this.sync();
  },

  sync() {
    const scr = document.querySelector('main > .screen:not(.hidden)');
    const name = scr ? scr.id.replace(/^screen-/, '') : '';
    const on = FOCUS.has(name) && [...scr.querySelectorAll('.board')].some(b => b.getClientRects().length && b.offsetWidth > 120);
    if (on === this.on) return;
    this.on = on;
    document.body.classList.toggle('board-focus', on);
    this.tuck(on);
  },

  tuck(v) {
    document.body.classList.toggle('nav-tucked', v);
    document.getElementById('navbar')?.setAttribute('data-tucked', v ? '1' : '');
  },
};
