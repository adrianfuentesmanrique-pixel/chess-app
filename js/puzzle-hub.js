// The Puzzles tab's home (v274, Adrian's design "A" of the design audit,
// 2026-12-01): the puzzle rating big with its week change, a gold "keep
// solving" button and the puzzle of the day, then the six modes as cards —
// each with its own rating or best — and "learn from your mistakes".
//
// The tab opens THIS screen (`pzhub`); the six mode screens keep their ids and
// get a "← Modes" bar over them instead of the old two rows of mode buttons
// (installBackBars). Everything still calling showScreen('puzzles') — Home,
// homework, the daily puzzle — goes straight to the board as before.
//
// Imports from js/app.js (cycle): touched inside functions only.
import { t, getLang } from './i18n.js';
import * as db from './db.js';
import { $, esc, showScreen, openPuzzleMode, DailyMissions, Puzzles } from './app.js';
import { dueItems, nextDue, dayStr } from './review-schedule.js';

// [mode, icon, tint] in the order of the old buttons.
const MODES = [
  ['puzzles', '🧩', '#f3e6cc'], ['blind', '🙈', '#efe9ff'], ['rush', '⚡', '#fff1e6'],
  ['survival', '🧗', '#f3e6cc'], ['pulso', '⚔️', '#fff4dc'], ['calc', '✉️', '#e8f7f0'],
];
const PIECE = { puzzles: '♞', blind: '♛', rush: '♜', survival: '♝', pulso: '♚', calc: '♟' };

// "🧩 Puzzles" → "Puzzles": the mode names carry their icon in the text.
export const modeName = mode => t('mode_' + mode).replace(/^\S+\s+/, '');

// Rating change over the last 7 days from a {date, value} history.
export function weekChange(hist, now) {
  if (!Array.isArray(hist) || !hist.length || typeof now !== 'number') return null;
  const cut = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  let base = hist[0];
  for (const h of hist) if (h && h.date <= cut) base = h;
  return typeof base?.value === 'number' ? Math.round(now - base.value) : null;
}

const fmt = n => String(Math.round(n));   // as ratings read everywhere else in the app

// v280: your numbers on a mode's start screen, as tiles — only what the
// phone keeps (no rank: that needs the server).
export async function paintModeStats(mode) {
  const tile = (n, key) => `<div class="mode-stat"><b>${esc(String(n))}</b><span>${esc(t(key))}</span></div>`;
  if (mode === 'rush') {
    // v375: the Endgames switch shows Endgame Rush's own bests.
    const eg = $('rush-kind')?.querySelector('.on')?.dataset.v === 'endgames' ? 'egRushBest' : 'rushBest';
    const [a, b] = await Promise.all([db.kvGet(eg + '180', 0), db.kvGet(eg + '300', 0)]);
    $('rush-stats').innerHTML = tile(a || 0, 'mode_stat_rush3') + tile(b || 0, 'mode_stat_rush5');
  } else if (mode === 'survival') {
    const best = await db.kvGet('survivalBest', 0);
    $('survival-stats').innerHTML = tile(best || 0, 'mode_stat_survival');
  } else if (mode === 'blind') {
    const [elo, secs, solved] = await Promise.all([db.kvGet('blindfoldElo', 1200), db.kvGet('blindfoldSeconds', null), db.kvGet('blindfoldSolved', {})]);
    $('blind-stats').innerHTML = tile(Math.round(elo), 'blindfold_elo')
      + (typeof secs === 'number' ? tile(secs + ' s', 'mode_stat_blind_secs') : '')
      + tile(Object.keys(solved || {}).length, 'mode_stat_solved');
  }
}

export const PzHub = {
  init() {
    $('pzh-go').onclick = () => showScreen('puzzles');
    $('pzh-daily').onclick = () => DailyMissions.goPuzzle();
    $('pzh-review').onclick = () => Puzzles.startReview();
    this.installBackBars();
  },

  // Over each mode screen: "← Modes" and the mode's name, where the two rows
  // of six buttons were (they stay in the page, hidden, for the tour's sake).
  installBackBars() {
    document.querySelectorAll('.seg.puzzle-modes').forEach(seg => {
      const mode = seg.dataset.mode || 'puzzles';
      const bar = document.createElement('div');
      bar.className = 'pz-backbar';
      bar.innerHTML = `<button type="button" class="nav-back pz-back"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span data-i18n="pzh_modes_back">${esc(t('pzh_modes_back'))}</span></button>` +
        `<b class="pz-mode-name">${esc(modeName(mode))}</b>`;
      bar.querySelector('.pz-back').onclick = () => showScreen('pzhub');
      seg.before(bar);
    });
  },

  async render() {
    const [elo, hist, blind, calc, rush3, rush5, surv, mistakes] = await Promise.all([
      db.kvGet('puzzleElo', 1200), db.kvGet('puzzleEloHistory', []), db.kvGet('blindfoldElo', 1200),
      db.kvGet('calcElo', null), db.kvGet('rushBest180', 0), db.kvGet('rushBest300', 0),
      db.kvGet('survivalBest', 0), db.kvGet('puzzleMistakes', [])]);
    $('pzh-elo').textContent = fmt(elo);
    const d = weekChange(hist, elo);
    const week = $('pzh-week');
    week.textContent = d ? `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} ${t('pzh_this_week')}` : '';
    week.className = 'pzh-week' + (d > 0 ? ' up' : d < 0 ? ' down' : '');
    // What each card shows in its corner: a rating, a best, or nothing yet.
    const best = Math.max(rush3 || 0, rush5 || 0);
    const pill = {
      puzzles: fmt(elo), blind: fmt(blind), calc: typeof calc === 'number' ? fmt(calc) : '',
      rush: best ? `🏆 ${best}` : '', survival: surv ? `🏆 ${surv}` : '', pulso: '',
    };
    $('pzh-modes').innerHTML = MODES.map(([m, icon, tint]) =>
      `<button type="button" class="pzh-mode" data-mode="${m}">` +
      (pill[m] ? `<span class="pzh-pill">${esc(pill[m])}</span>` : '') +
      `<span class="pzh-ic" style="--tint:${tint}">${icon}</span>` +
      `<b>${esc(modeName(m))}</b><span class="pzh-sub">${esc(t('pzh_sub_' + m))}</span>` +
      `<i aria-hidden="true">${PIECE[m]}</i></button>`).join('');
    for (const b of $('pzh-modes').querySelectorAll('.pzh-mode')) b.onclick = () => openPuzzleMode(b.dataset.mode);
    // v284: today's spaced reviews, and how many wait for a later day.
    const all = Array.isArray(mistakes) ? mistakes : [];
    const due = dueItems(all, dayStr()).length;
    $('pzh-foryou').classList.toggle('hidden', !all.length);
    $('pzh-review').classList.toggle('dim', !due);
    const nd = nextDue(all);
    const when = nd ? new Date(nd + 'T12:00').toLocaleDateString(getLang() === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short' }) : '';
    $('pzh-review-sub').textContent = due ? t('pzh_review_sub').replace('{n}', due).replace('{m}', all.length - due)
      : t('pzh_review_wait').replace('{d}', when);
  },
};
