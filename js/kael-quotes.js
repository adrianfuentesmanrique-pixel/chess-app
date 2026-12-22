// Kael's corner bubble (KaelQuotes) and pickKael, the line picker for his sayings.
// Moved verbatim out of js/app.js (v420+ split, 2026-12-22). Imports from
// js/app.js (cycle): used inside functions only.
import { $, esc } from './app.js';
import * as db from './db.js';
import { getLang } from './i18n.js';
import { KAEL_LINES, QUOTES } from './quotes-data.js';
import { Rush } from './rush.js';
import { PulsoMatch } from './pulso-match.js';
import { Sound } from './sound.js';

// ═════════════════════ KAEL QUOTES ═════════════════════
// A small, non-blocking corner widget — never a modal — so it never
// interrupts whatever the player is doing on the board.

export const KaelQuotes = {
  lastIdx: -1,
  timer: null,
  hideTimer: null,
  lastShownAt: 0,

  // Encouragement is decoration, not information. It used to fire on every
  // solved puzzle and every first mistake, which with auto-advance turned into
  // a bubble every few seconds. Chatter now has to clear both a quiet period
  // and a dice roll. Anything that actually tells the player something — a
  // badge, a mission, a hint they asked for — calls show() and always appears.
  MIN_GAP_MS: 90000,
  CHATTER_CHANCE: 0.25,

  // The action the current bubble runs when tapped. Null means "just dismiss",
  // which is what every caller except the daily-mission reminder wants.
  onTap: null,

  // v285, "Modo silencio" (Settings, kv kaelSilent, this device): no Kael in
  // the corner, no bubble, no chatter, no invitation, no check-in, no mode
  // introduction; a lesson's own text still shows, without his picture
  // (body.kael-silent in css/style.css).
  silent: false,
  async loadSilent() {
    this.setSilent(!!(await db.kvGet('kaelSilent', false)), false);
  },
  setSilent(on, save = true) {
    this.silent = on;
    document.body.classList.toggle('kael-silent', on);
    if (on) this.hide();
    if (save) db.kvSet('kaelSilent', on);
  },

  init() {
    this.loadSilent();
    // Tapping Kael is a toggle: shut him up if he is talking, summon him if he
    // is not. Re-rolling the quote out from under a half-read bubble is what
    // people complained about.
    $('kael-fab').onclick = () => {
      if ($('kael-bubble').classList.contains('show')) this.hide();
      else this.show(this.pick(), 6000, true);
    };
    // The bubble only takes input while it is actually visible (CSS gives it
    // pointer-events only under .show) — see the note on #kael-corner.
    $('kael-bubble').onclick = () => {
      if (!$('kael-bubble').classList.contains('show')) return;
      const act = this.onTap;
      this.hide();
      if (act) act();
    };
  },

  pick() {
    const lang = getLang();
    if (Math.random() < 0.3) {
      const lines = KAEL_LINES[lang];
      let idx = Math.floor(Math.random() * lines.length);
      if (lines.length > 1 && idx === this.lastIdx) idx = (idx + 1) % lines.length;
      this.lastIdx = idx;
      return { text: lines[idx], author: null };
    }
    let idx = Math.floor(Math.random() * QUOTES.length);
    if (idx === this.lastIdx) idx = (idx + 1) % QUOTES.length;
    this.lastIdx = idx;
    const item = QUOTES[idx];
    return { text: item.q, author: item.a };
  },

  // Kael says nothing over a timed Rush run or a Pulso match: a bubble there
  // covers the corner of a board the player is racing on. What he would have
  // said is dropped, not saved up. `asked` is the player tapping Kael himself.
  // What a bubble holds (the corner bubble).
  html(item) {
    const title = item.title ? `<b class="kael-quote-title">${esc(item.title)}</b>` : '';
    const cta = item.cta ? `<span class="kael-quote-cta">${esc(item.cta)}</span>` : '';
    const text = `${title}<p>${esc(item.text)}</p>${item.author ? `<span class="kael-quote-author">— ${esc(item.author)}</span>` : ''}${cta}`;
    // imageClass lets callers opt out of the square badge treatment — streak
    // art has variable widths and must be sized by height only.
    const imgClass = item.imageClass || 'kael-quote-badge';
    return item.image
      ? `<div class="kael-quote-row"><img src="${item.image}" class="${imgClass}" alt=""><div>${text}</div></div>`
      : text;
  },

  // The face he wears while he speaks: item.mood names one of these pictures
  // (icons/kael/kael-<mood>.png, made by tools/kael-art.py, cut for a round
  // frame). No mood, or one not listed, is his usual bust.
  MOODS: ['happy', 'proud', 'encouraging', 'idea', 'thinking'],
  setFace(img, mood) {
    const src = this.MOODS.includes(mood) ? `icons/kael/kael-${mood}.png` : 'icons/kael/kael-bust.png';
    if (img && img.getAttribute('src') !== src) img.src = src;
  },

  show(item, duration = 6000, asked = false) {
    if (this.silent) return;
    if (!asked && (Rush.running || PulsoMatch.id)) return;
    // v307: Home has no Kael at the top any more (Adrian); he speaks from
    // the corner there too, as on every other screen.
    const bubble = $('kael-bubble');
    bubble.innerHTML = this.html(item);
    this.onTap = item.onTap || null;
    // A gold edge marks the rare bubble that goes somewhere, so it reads
    // differently from the ordinary ones that only dismiss.
    bubble.classList.toggle('actionable', !!this.onTap);
    bubble.classList.add('show');
    this.setFace($('kael-fab').querySelector('img'), item.mood);
    $('kael-corner').classList.add('speaking');    // slide in from the edge
    Sound.play('kael-pop');
    this.lastShownAt = Date.now();
    clearTimeout(this.timer);
    clearTimeout(this.hideTimer);
    this.timer = setTimeout(() => this.hide(), duration);
  },

  hide() {
    const bubble = $('kael-bubble');
    bubble.classList.remove('show');
    bubble.classList.remove('actionable');
    this.onTap = null;
    $('kael-corner').classList.remove('speaking');
    // Emptying it matters as much as fading it. The bubble kept its text after
    // hiding, so it went on holding its full ~184x136px of layout at opacity 0
    // — which is what made the corner of the screen dead to touch, and what
    // would otherwise stop Kael parking neatly off the edge.
    // His usual face comes back once he has slid out, not halfway.
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => { bubble.innerHTML = ''; this.setFace($('kael-fab').querySelector('img')); }, 400);
  },

  // Optional flavour: skipped unless things have been quiet for a while, and
  // then only sometimes.
  chatter(item, duration = 4500) {
    if (Date.now() - this.lastShownAt < this.MIN_GAP_MS) return;
    if (Math.random() > this.CHATTER_CHANCE) return;
    this.show(item, duration);
  },

  showRandom() { this.show(this.pick()); },
};

// Picks a random line from a { es: [...], en: [...] } dict and wraps it in
// the { text, author } shape KaelQuotes.show() expects.
export function pickKael(dict) {
  const lines = dict[getLang()];
  return { text: lines[Math.floor(Math.random() * lines.length)], author: null };
}
