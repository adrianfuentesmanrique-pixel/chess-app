// v401 (Adrian, 2026-12-19): "Training mode" keeps the phone's screen on while
// a board or a book is open. The browser's Screen Wake Lock; the Android app's
// WebView has it too, so it needs no new version of the app.
//
// On or off in Settings (kv keepAwake: true | false, missing = not answered),
// and Kael asks once when the app is opened. The lock is held only while there
// is something to look at: a board at playing size, or an open book, on screen.
// After IDLE_MS without a touch it lets go, so a phone left on the table with a
// board open does not burn its battery down; the next touch takes it again.
//
// Imports from js/app.js (cycle): every binding is only touched inside a function.
import * as db from './db.js';
import { t } from './i18n.js';
import { RemindInvite, toast, activeScreen } from './app.js';

export const IDLE_MS = 30 * 60 * 1000;
const MIN_BOARD = 220;     // px: the thumbnails on Home and in the lists are smaller
const MAX_ASKS = 2;        // closed without an answer: one more time, then never

// Pure: should the screen be held on right now?
export function shouldHold({ on, visible, watching, idleMs }) {
  return !!on && !!visible && !!watching && idleMs < IDLE_MS;
}

const supported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;

export const Awake = {
  on: false, lock: null, asking: false, touched: Date.now(),
  supported,

  async init() {
    if (!supported()) return;
    this.on = (await db.kvGet('keepAwake', false)) === true;
    const touch = () => { this.touched = Date.now(); };
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchmove']) document.addEventListener(ev, touch, { passive: true, capture: true });
    // A tap may open or close a board; the screen it leads to needs a moment.
    document.addEventListener('click', () => setTimeout(() => this.sync(), 400));
    document.addEventListener('visibilitychange', () => { touch(); this.sync(); });
    setInterval(() => this.sync(), 5000);   // boards opened by a timer, and the idle limit
    this.sync();
  },

  watching() {
    const book = document.getElementById('read-reader');
    if (book?.offsetParent) return true;
    for (const b of document.querySelectorAll('.board, .ss-board')) if (b.offsetParent && b.offsetWidth >= MIN_BOARD) return true;
    return false;
  },

  async sync() {
    if (!supported() || this.asking) return;
    const want = shouldHold({ on: this.on, visible: document.visibilityState === 'visible', watching: this.on && this.watching(), idleMs: Date.now() - this.touched });
    if (want === !!this.lock) return;
    if (!want) { const l = this.lock; this.lock = null; l.release().catch(() => {}); return; }
    this.asking = true;
    try {
      const l = await navigator.wakeLock.request('screen');
      this.lock = l;
      // The phone takes it back by itself when the app leaves the screen.
      l.addEventListener('release', () => { if (this.lock === l) this.lock = null; });
    } catch { /* battery saver, or the app just left the screen: tried again by the timer */ }
    this.asking = false;
  },

  async set(on) {
    this.on = on;
    this.touched = Date.now();
    await db.kvSet('keepAwake', on);
    await this.sync();
  },

  // Once, on Home, when no other card is up. Not on the very first opening.
  async offer(tries = 40) {
    if (!supported() || typeof await db.kvGet('keepAwake', null) === 'boolean') return;
    const asks = +(await db.kvGet('keepAwakeAsks', 0)) || 0;
    if (asks >= MAX_ASKS) return;
    if (document.getElementById('modal-root')?.childElementCount || document.getElementById('tour-root')
      || document.querySelector('.badge-card.show') || activeScreen !== 'home' || document.visibilityState !== 'visible') {
      if (tries > 0) setTimeout(() => this.offer(tries - 1).catch(() => {}), 3000);
      return;
    }
    await db.kvSet('keepAwakeAsks', asks + 1);
    const yes = await RemindInvite.kael(t('awake_ask'), [[t('awake_yes'), () => true], [t('awake_no'), () => false]]);
    if (typeof yes !== 'boolean') return;
    await this.set(yes);
    toast(t(yes ? 'awake_done' : 'awake_later'), 4000);
  },
};
