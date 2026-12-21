// Board theme, piece set, and light/dark colour mode.
// Extracted verbatim from js/app.js.
//
// This module imports from js/app.js, which imports it back. The cycle is safe
// because every app.js binding used here (Setup, Profile, activeScreen) is only
// read inside a method — never at module top level. See "The module boundary"
// in docs/superpowers/plans/2026-08-07-stockfish-game-history.md.
import * as db from './db.js';
import { NATIVE } from './native.js';
import { setPieceSet } from './board.js';
import { Setup, Profile, activeScreen } from './app.js';

export const Themes = {
  async init() {
    const boardTheme = await db.kvGet('boardTheme', 'wood');
    document.body.classList.add('theme-' + boardTheme);
    const pieceSet = await db.kvGet('pieceSet', 'pieces');
    setPieceSet(pieceSet);
    document.body.classList.add('varcol-' + await db.kvGet('variationColor', 'grey'));
  },
  setVariationColor(v) {
    document.body.classList.remove('varcol-grey', 'varcol-blue', 'varcol-gold');
    document.body.classList.add('varcol-' + v);
    db.kvSet('variationColor', v);
  },
  setBoardTheme(v) {
    document.body.classList.remove('theme-wood', 'theme-green', 'theme-blue', 'theme-navy', 'theme-stone', 'theme-coral');
    document.body.classList.add('theme-' + v);
    db.kvSet('boardTheme', v);
  },
  setPieceSetChoice(v) {
    setPieceSet(v);
    db.kvSet('pieceSet', v);
    Setup.buildPalette();
  },
};

export const ColorMode = {
  mode: 'dark',        // user preference: 'light' | 'dark' | 'system'
  mql: null,

  async init() {
    this.mode = await db.kvGet('colorMode', 'system');
    this.mql = window.matchMedia('(prefers-color-scheme: light)');
    this.mql.addEventListener('change', () => { if (this.mode === 'system') this.apply(); });
    this.apply();
  },

  set(mode) {
    this.mode = mode;
    db.kvSet('colorMode', mode);
    this.apply();
  },

  effective() {
    if (this.mode === 'system') return this.mql.matches ? 'light' : 'dark';
    return this.mode;
  },

  apply() {
    const eff = this.effective();
    document.body.classList.remove('mode-light', 'mode-dark');
    document.body.classList.add('mode-' + eff);
    // Both theme-color metas (the light-media one and the dark-media one) get
    // the effective colour: the mode can be forced independently of the OS, so
    // once JS is running it is the authority, not the media query. These must
    // stay equal to --bg in css/style.css — Android paints the status bar with
    // this, and Bubblewrap bakes the manifest's colours into the TWA splash.
    const eff_bg = eff === 'light' ? '#f4efe4' : '#0e131a';
    document.querySelectorAll('meta[name="theme-color"]')
      .forEach(m => m.setAttribute('content', eff_bg));
    // The Android app (2.0) paints its status and navigation bars itself.
    if (NATIVE) window.CTCNative.setBars(eff_bg, eff === 'light');
    // Pictures with a light and a dark version (the Home carousel) follow.
    document.querySelectorAll('img[data-light]').forEach(i => { const src = eff === 'light' ? i.dataset.light : i.dataset.dark; if (i.getAttribute('src') !== src) i.src = src; });
    if (activeScreen === 'profile') Profile.refresh();
  },
};
