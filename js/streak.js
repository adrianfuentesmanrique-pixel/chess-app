// Daily streak: the flame ladder (STREAK_TIERS), Streak (count, restore, celebration) and noteStreakMove.
// Moved verbatim out of js/app.js (v420+ split, 2026-12-22). Imports from
// js/app.js (cycle): used inside functions only.
import { $, DailyMissions, Home, KaelQuotes, RemindInvite, activeScreen, todayStr } from './app.js';
import * as db from './db.js';
import { isYesterday, canRestore } from './streak-rules.js';
import { Auth } from './firebase.js';
import { Profile } from './profile.js';
import { Notifications } from './notifications.js';
import { Avatars } from './avatars.js';
import { Badges } from './badges.js';
import { t, getLang } from './i18n.js';

// ═════════════════════ daily streak ═════════════════════

// Streak tier ladder — icon art from streaks/{icon}.png, thresholds in days.
// Months converted at 30 days/month; the tail (rook/queen) extends the
// original artwork's 72-120 month cadence further so nothing repeats.
// 26 rungs ending at 5 years. The art drives the ladder: the set is six plain
// flames turning red -> blue, then the pieces in order, and each phase runs as
// long as it has icons. A month is 30 days and a year 360, as everywhere else
// here. Nothing in this table is persisted -- storage holds streakCount and
// bestStreak only -- so rungs can be added or renamed freely. Note js/badges.js
// has its OWN unrelated STREAK_TIERS whose ids ARE storage; do not merge them.
export const STREAK_TIERS = [
  { days: 1, icon: 'flame1', label: { es: '1 día', en: '1 day' } },
  { days: 7, icon: 'flame2', label: { es: '7 días', en: '7 days' } },
  { days: 15, icon: 'flame3', label: { es: '15 días', en: '15 days' } },
  { days: 30, icon: 'flame4', label: { es: '1 mes', en: '1 month' } },
  { days: 60, icon: 'flame5', label: { es: '2 meses', en: '2 months' } },
  { days: 120, icon: 'flame6', label: { es: '4 meses', en: '4 months' } },
  { days: 150, icon: 'pawn1', label: { es: '5 meses', en: '5 months' } },
  { days: 210, icon: 'pawn2', label: { es: '7 meses', en: '7 months' } },
  { days: 240, icon: 'pawn3', label: { es: '8 meses', en: '8 months' } },
  { days: 270, icon: 'pawn4', label: { es: '9 meses', en: '9 months' } },
  { days: 300, icon: 'pawn5', label: { es: '10 meses', en: '10 months' } },
  { days: 360, icon: 'pawn6', label: { es: '1 año', en: '1 year' } },
  { days: 420, icon: 'knight1', label: { es: '14 meses', en: '14 months' } },
  { days: 510, icon: 'knight2', label: { es: '17 meses', en: '17 months' } },
  { days: 600, icon: 'knight3', label: { es: '20 meses', en: '20 months' } },
  { days: 720, icon: 'knight4', label: { es: '2 años', en: '2 years' } },
  { days: 840, icon: 'bishop1', label: { es: '28 meses', en: '28 months' } },
  { days: 960, icon: 'bishop2', label: { es: '32 meses', en: '32 months' } },
  { days: 1020, icon: 'bishop3', label: { es: '34 meses', en: '34 months' } },
  { days: 1080, icon: 'bishop4', label: { es: '3 años', en: '3 years' } },
  { days: 1200, icon: 'rook1', label: { es: '40 meses', en: '40 months' } },
  { days: 1320, icon: 'rook2', label: { es: '44 meses', en: '44 months' } },
  { days: 1440, icon: 'rook3', label: { es: '4 años', en: '4 years' } },
  { days: 1560, icon: 'queen1', label: { es: '52 meses', en: '52 months' } },
  { days: 1680, icon: 'queen2', label: { es: '56 meses', en: '56 months' } },
  { days: 1800, icon: 'queen3', label: { es: '5 años', en: '5 years' } },
];

export function streakTierIndex(days) {
  let idx = -1;
  for (let i = 0; i < STREAK_TIERS.length; i++) if (days >= STREAK_TIERS[i].days) idx = i; else break;
  return idx; // -1 means below the first tier (0 days)
}
export function streakIcon(days) {
  const idx = streakTierIndex(days);
  return idx >= 0 ? STREAK_TIERS[idx].icon : 'flame1';
}

export const Streak = {
  count: 0,
  lastDate: null,
  best: 0,        // bestStreak, for the streak icons on Profile's ladder

  initRun: 0,
  async init() {
    // Two inits can overlap (the boot one and the one after the account pull):
    // only the one started last may set the numbers.
    const run = ++this.initRun;
    const count = +(await db.kvGet('streakCount', 0));
    const best = +(await db.kvGet('bestStreak', 0)) || 0;
    const lastDate = await db.kvGet('streakLastDate', null);
    if (run !== this.initRun) return;
    this.count = count; this.best = best; this.lastDate = lastDate;
    const today = todayStr();
    // A stored date that is today or later is never a break. "Later" happens
    // exactly once per user: the old UTC day rule could file an evening
    // session under tomorrow, so the first launch after the local-time fix
    // must not read that as a missed day and wipe a live streak.
    if (this.lastDate && this.lastDate < today && !isYesterday(this.lastDate, today)) {
      // Write the 0. It used to live only in memory, so storage kept the old
      // number — and streakCount is one of the fields that syncs to the public
      // profile, which meant other players saw a streak that had already died.
      // bestStreak is deliberately untouched: the record still stands.
      this.count = 0;
      // Only once the account's copy is in (Auth.settled): before that, this
      // phone's date can be old only because another phone kept the streak,
      // and a 0 written now could land over the account's live streak.
      // The init that runs after the pull writes it if the streak really broke.
      if (Auth.settled) {
        // One missed day: keep what broke so it can be restored (js/rescue.js).
        if (count > 0 && canRestore({ count, lastDate }, lastDate, today)) await db.kvSet('streakLost', { count, lastDate });
        await db.kvSet('streakCount', 0);
      }
    }
    this.render();
  },

  // A live streak whose day has not been credited yet: the flame is drawn grey
  // with yesterday's number until recordActivity() runs. It is worked out from
  // lastDate every time and never stored — a saved flag would go stale at
  // midnight, which is exactly the moment it has to change.
  isPending() {
    return this.count > 0 && this.lastDate !== todayStr();
  },

  // The app can stay open past midnight, and nothing else re-reads the date.
  // Called when the app comes back to the front and on every screen change; it
  // is one string compare unless the day really moved, and then init() does the
  // work — grey after one midnight, 0 after a missed day.
  paintedFor: null,
  async checkDay() {
    if (!this.paintedFor || this.paintedFor === todayStr()) return;
    await this.init();
    // A new day also empties the three missions ("0 / 3") and brings a new
    // puzzle of the day: Home shows both, so it is drawn again.
    await DailyMissions.init();
    if (activeScreen === 'profile') Profile.renderStreakLadder();
    if (activeScreen === 'home') Home.refresh();
  },

  // midGame: the day was credited by a move on a live board, not by finishing
  // something. Kael's reminder invitation then waits for a screen change.
  async recordActivity({ midGame = false } = {}) {
    const today = todayStr();
    if (this.lastDate === today) { this.render(); return; }
    const wasPending = this.isPending();
    // Snapshot the tier before the count moves, so crossing into a new one is
    // a detectable event rather than a silent re-render. A broken-and-restarted
    // streak reads as a tier-up too (0 -> day 1), which is intentional — coming
    // back deserves the same acknowledgement as continuing.
    const prevTier = streakTierIndex(this.count);
    if (this.lastDate && isYesterday(this.lastDate, today)) this.count += 1;
    else this.count = 1;
    this.lastDate = today;
    RemindInvite.owe(midGame);
    Notifications.clearDaily();
    await db.kvSet('streakCount', this.count);
    await db.kvSet('streakLastDate', this.lastDate);
    const best = await db.kvGet('bestStreak', 0);
    if (this.count > best) {
      await db.kvSet('bestStreak', this.count);
      // A new best can win a profile icon (fire at 7 days ... shadow at a year).
      Avatars.celebrateStreak(best, this.count);
    }
    this.best = Math.max(+best || 0, this.count);
    const newTier = streakTierIndex(this.count);
    const tierUp = newTier > prevTier;
    this.render({ tierUp, lit: wasPending });
    if (tierUp) this.celebrateTier(newTier);
    // The badge card holds itself back until celebratingUntil has passed.
    Badges.checkNew();
  },

  // While this is in the future the badge card waits its turn. It has to be a
  // clock the card can read rather than a delay passed to one checkNew() call:
  // the move that raises the streak usually triggers a second checkNew() of its
  // own, and that one knew nothing about the celebration.
  celebratingUntil: 0,

  celebrateTier(tierIdx) {
    const tier = STREAK_TIERS[tierIdx];
    if (!tier) return;
    this.celebratingUntil = Date.now() + 5400;
    setTimeout(() => {
      KaelQuotes.show({
        title: '🔥 ' + t('streak_tier_up'),
        text: tier.label[getLang()],
        image: `streaks/${tier.icon}.png`,
        imageClass: 'kael-quote-streak',
        mood: 'encouraging',
      }, 5000);
    }, 400);
  },

  // tierUp is deliberately transient: the enlarged/glowing header icon marks
  // the moment it changed, then falls back to the compact status size on the
  // next render or app open. `lit` is the same idea for the smaller moment the
  // grey flame turns to colour; a tier-up on the same action wins.
  render({ tierUp = false, lit = false } = {}) {
    this.paintedFor = todayStr();
    const el = $('streak-badge');
    if (!el) return;
    el.innerHTML = `<img src="streaks/${streakIcon(this.count)}.png" alt="" class="streak-icon-img"><span>${this.count}</span>`;
    el.classList.toggle('zero', this.count === 0);
    el.classList.toggle('pending', this.isPending());
    el.classList.toggle('tier-up', tierUp);
    el.classList.toggle('lit', lit && !tierUp);
    // Kael's line on Home speaks of the streak: a sign-in or a new day that
    // changes it while Home is in view redraws the line.
    if (activeScreen === 'home') Home.render();
  },
};

// ── What counts as "using the app today" ──────────────────
// The flame used to survive on a single tap: one puzzle answered wrong kept
// it alive. A day now needs real work, and the Profile streak card spells the
// whole list out (`streak_how_*` in js/i18n.js) — keep the two in step.
//
// On a board you have to play 10 moves of your own; everywhere else you have
// to actually succeed. `noteStreakMove` is shared by Play, Openings and
// Analysis: it counts one player move and hands off once the tenth lands.
// Deliberately `>=` rather than `===` so a session left open past midnight
// still records the new day — Streak.recordActivity() ignores repeat calls
// on a day it has already banked.
const STREAK_MIN_MOVES = 10;
export const STREAK_MIN_RUSH_SOLVED = 3;   // a Pulso match counts by the same number (js/pulso-match.js)

export function noteStreakMove(obj) {
  obj.streakMoves = (obj.streakMoves || 0) + 1;
  if (obj.streakMoves >= STREAK_MIN_MOVES) Streak.recordActivity({ midGame: true });
}

