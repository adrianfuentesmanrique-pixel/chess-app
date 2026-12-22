// Daily missions: the three missions of the day, their streak and restore, and the puzzle of the day.
// Moved verbatim out of js/app.js (v420+ split, 2026-12-22). Imports from
// js/app.js (cycle): used inside functions only.
import { $, Home, KaelQuotes, Puzzles, activeScreen, askConfirm, esc, modal, showScreen, toast, todayStr } from './app.js';
import { bandOf, loadBand, puzzlesInBand, PUZZLES } from './puzzles.js';
import * as db from './db.js';
import { isYesterday, canRestore } from './streak-rules.js';
import { Avatars, MISSION_AVATARS, avatarHtml } from './avatars.js';
import { t, getLang, tn } from './i18n.js';
import { Badges } from './badges.js';
import { missionsDone } from './home.js';
import { Rescue, BUOY } from './rescue.js';

// ═════════════════════ DAILY MISSIONS ═════════════════════

// Deterministic small string hash — same input always yields the same
// number, so "today's" pick is stable across users/reloads without needing
// a server.
function dailySeed(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h;
}

// Rating bands the puzzle of the day scales across, keyed by the player's
// own puzzle ELO — a beginner and a 2500 get a different "puzzle of the
// day", but everyone in the same band gets the same one on a given date.
const PUZZLE_OF_DAY_BANDS = [0, 1800, 2000, 2300, 2500, 2800, Infinity];

// Drawn from one whole rating band, never from "whatever is loaded" — the
// puzzle of the day has to be identical for every player in a tier, and the
// set of loaded bands varies by session.
// `onlyItsBand`: nothing at all when that band's file cannot be had, instead of
// a stand-in from the bands already loaded. Home's board asks this way: a
// stand-in changes as more bands load, so the board would not be the puzzle the
// button then opens.
export async function puzzleOfDay(playerElo, { onlyItsBand = false } = {}) {
  let tier = 0;
  for (let i = 1; i < PUZZLE_OF_DAY_BANDS.length - 1; i++) if (playerElo >= PUZZLE_OF_DAY_BANDS[i]) tier = i;
  const band = bandOf(PUZZLE_OF_DAY_BANDS[tier]);
  try { await loadBand(band); } catch { if (onlyItsBand) return null; /* else fall back to whatever is already loaded */ }
  const pool = puzzlesInBand(band);
  const list = pool.length ? pool : PUZZLES;
  if (!list.length) return null;
  // Sorted so the pick depends only on the band's contents, not on the order
  // bands happened to be appended in.
  const sorted = [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const seed = dailySeed(todayStr() + '_tier' + tier);
  return sorted[seed % sorted.length];
}

export const DailyMissions = {
  date: null,
  done: { puzzle: false, play: false, opening: false },
  streak: 0,
  reminded: false,

  async init() {
    const today = todayStr();
    this.date = await db.kvGet('dailyMissionsDate', null);
    this.done = await db.kvGet('dailyMissionsDone', { puzzle: false, play: false, opening: false });
    this.streak = +(await db.kvGet('dailyMissionStreak', 0));
    this.best = +(await db.kvGet('bestDailyMissionStreak', 0)) || 0;
    if (this.date !== today) {
      const lastComplete = await db.kvGet('dailyMissionLastCompleteDate', null);
      if (!(lastComplete && isYesterday(lastComplete, today))) {
        // One missed day: keep what broke so it can be restored (js/rescue.js).
        if (this.streak > 0 && canRestore({ count: this.streak, lastDate: lastComplete }, lastComplete, today)) {
          await db.kvSet('missionLost', { count: this.streak, lastDate: lastComplete });
        }
        this.streak = 0;
      }
      this.date = today;
      this.done = { puzzle: false, play: false, opening: false };
      await db.kvSet('dailyMissionsDate', this.date);
      await db.kvSet('dailyMissionsDone', this.done);
      await db.kvSet('dailyMissionStreak', this.streak);
    }
    this.render();
  },

  async complete(key) {
    if (this.date !== todayStr()) await this.init();
    if (this.done[key]) return;
    this.done[key] = true;
    await db.kvSet('dailyMissionsDone', this.done);
    const doneMsgKey = { puzzle: 'mission_done_puzzle', play: 'mission_done_play', opening: 'mission_done_opening' }[key];
    if (this.done.puzzle && this.done.play && this.done.opening) {
      const today = todayStr();
      await db.kvSet('dailyMissionLastCompleteDate', today);
      this.streak += 1;
      await db.kvSet('dailyMissionStreak', this.streak);
      const best = await db.kvGet('bestDailyMissionStreak', 0);
      if (this.streak > best) {
        await db.kvSet('bestDailyMissionStreak', this.streak);
        // A new best run can win a mission icon (griffin at 7 days ... void at 2 years).
        Avatars.celebrateMissions(best, this.streak);
      }
      this.best = Math.max(+best || 0, this.streak);
      KaelQuotes.show({ title: '🎯 ' + t('daily_missions_complete'), text: t(doneMsgKey), mood: 'proud' }, 5500);
      // delayed so it doesn't immediately overwrite the message just shown above
      setTimeout(() => Badges.checkNew(), 5700);
    } else {
      KaelQuotes.show({ text: t(doneMsgKey), mood: 'happy' }, 4000);
      setTimeout(() => Badges.checkNew(), 4200);
    }
    this.render();
  },

  // A one-time-per-session nudge if the player hasn't touched their daily
  // missions yet — not shown if they're already all done, and never more
  // than once per app load.
  // The three missions and where each one goes. The order is the order the
  // Profile card lists them in, and it is also cheapest-first — which is why
  // the reminder below names the first pending one.
  rows() {
    return [
      { key: 'puzzle', label: t('mission_puzzle'), go: () => this.goPuzzle() },
      { key: 'play', label: t('mission_play'), go: () => showScreen('play') },
      { key: 'opening', label: t('mission_opening'), go: () => showScreen('trainer') },
    ];
  },

  remindIfIncomplete() {
    // Home already shows the missions: the reminder would only repeat them.
    if (activeScreen === 'home') return;
    if (this.reminded) return;
    this.reminded = true;
    const rows = this.rows();
    const next = rows.find(r => !this.done[r.key]);
    if (!next) return;
    const n = rows.filter(r => this.done[r.key]).length;
    const text = (n === 0 ? t('daily_missions_reminder_none') : t('daily_missions_reminder').replace('{n}', n))
      .replace('{task}', next.label);
    // Longer than a normal quote because this one is meant to be tapped, and
    // it always asks first — nobody should lose their screen by accident.
    KaelQuotes.show({
      text,
      author: null,
      cta: t('daily_missions_tap'),
      onTap: async () => {
        if (await askConfirm(`${esc(t('mission_go_confirm'))}<br><b>${esc(next.label)}</b>`)) next.go();
      },
    }, 12000);
  },

  // The missions are on Home: the puzzle of the day has its own row there
  // (Home.render), the other two are drawn here as rows. Profile keeps one
  // line, "n / 3", and the missions' own counter.
  render() {
    const el = $('daily-missions-list');
    if (!el) return;
    const streakEl = $('daily-missions-streak');
    if (streakEl) streakEl.textContent = this.streak > 0 ? `🔥 ${this.streak}` : '';
    const count = $('profile-missions-count');
    if (count) count.textContent = `${missionsDone(this.done)} / 3`;
    Home.render();
    const rows = this.rows().filter(r => r.key !== 'puzzle');
    el.innerHTML = '';
    for (const row of rows) {
      const done = !!this.done[row.key];
      const btn = document.createElement('button');
      btn.className = 'daily-mission-row' + (done ? ' done' : '');
      // v309: the icon of the tab the mission opens, in a navy tile (Home's
      // premium "Hoy"); the tick sits on the right.
      const ico = document.querySelector(`#tabbar button[data-screen="${row.key === 'play' ? 'play' : 'trainer'}"] svg`)?.outerHTML || '';
      btn.innerHTML = `<span class="dm-ico" aria-hidden="true">${ico}</span><span class="daily-mission-label">${esc(row.label)}</span><span class="daily-mission-check">✓</span>`;
      btn.onclick = () => row.go();
      el.appendChild(btn);
    }
    this.renderRun();
  },

  best: 0,   // bestDailyMissionStreak: the mission icons go by it

  // The foot of Home's missions card: the run of full days, a bar to the next
  // mission icon, and that icon. Tapping it opens the missions ladder.
  renderRun() {
    const el = $('home-missions-run');
    if (!el) return;
    const lang = getLang();
    const icons = MISSION_AVATARS();
    const next = icons.find(o => this.best < o.missionDays);
    const head = this.streak > 0 ? tn('missions_run', this.streak) : t('missions_run_none');
    const sub = next
      ? tn('missions_run_next', next.missionDays - this.streak).replace('{name}', next.name[lang])
      : t('missions_run_all');
    const pct = next ? Math.max(0, Math.min(100, Math.round(this.streak / next.missionDays * 100))) : 100;
    const icon = next || icons[icons.length - 1];
    el.innerHTML = `<span class="mrun-text"><b>${esc(head)}</b>
        <span class="mrun-bar"><span style="width:${pct}%"></span></span>
        <small>${esc(sub)}</small></span>
      <span class="streak-gift-chip${next ? '' : ' won'}">${avatarHtml(icon.id, 34)}${next ? '<span class="streak-gift-lock">🔒</span>' : ''}</span>
      <span class="daily-mission-arrow" aria-hidden="true">›</span>`;
    el.onclick = () => this.openLadder();
    el.classList.remove('rescue');
    // A run that missed one day and can be restored: the row says so and opens the offer.
    Rescue.refresh().then(() => {
      const s = Rescue.state.missions;
      if (!s || this.streak > 0) return;
      el.classList.add('rescue');
      el.querySelector('.mrun-text b').textContent = tn('rescue_row', s.count);
      el.querySelector('.mrun-text small').textContent = tn('rescue_row_left', s.left);
      el.onclick = () => Rescue.open('missions');
    }).catch(e => console.error('[rescue]', e));
  },

  // Every mission icon and the run it needs, in a sheet.
  async openLadder() {
    await Rescue.refresh().catch(e => console.error('[rescue]', e));
    const lang = getLang();
    const won = o => this.best >= o.missionDays;
    const rows = MISSION_AVATARS().map(o => {
      const state = won(o)
        ? `<span class="streak-tier-check" title="${esc(t('streak_unlocked'))}">✓</span>`
        : `<span class="streak-tier-away">${esc(tn('streak_locked_in', o.missionDays - this.streak))}</span>`;
      return `<div class="streak-tier-row streak-gift-row${won(o) ? ' unlocked' : ' locked'}">
        <span class="streak-gift-chip${won(o) ? ' won' : ''}">${avatarHtml(o.id, 30)}${won(o) ? '' : '<span class="streak-gift-lock">🔒</span>'}</span>
        <span class="streak-tier-days">${esc(o.label[lang])}<span class="streak-gift${won(o) ? ' won' : ''}">${esc(t(won(o) ? 'streak_gift_won' : 'streak_gift').replace('{n}', o.name[lang]))}</span></span>
        ${state}
      </div>`;
    }).join('');
    modal((box, close) => {
      box.classList.add('mladder');
      box.innerHTML = `<h3 class="stage-sheet-title">🎯 ${esc(t('missions_ladder_title'))}</h3>
        <p class="mladder-lead">${esc(t('missions_ladder_lead').replace('{n}', this.streak).replace('{b}', this.best))}</p>
        ${Rescue.state.missions ? `<button type="button" class="rescue-row" data-rescue="missions">${BUOY}
          <span class="rescue-row-text"><b>${esc(tn('rescue_row', Rescue.state.missions.count))}</b><small>${esc(tn('rescue_row_left', Rescue.state.missions.left))}</small></span>
          <span class="daily-mission-arrow" aria-hidden="true">›</span></button>`
          : `<p class="rescue-note">${BUOY}${esc(Rescue.noteText('missions'))}</p>`}
        <div class="streak-tier-list">${rows}</div>
        <p class="hint mladder-hint">${esc(t('missions_ladder_hint'))}</p>`;
      box.querySelectorAll('[data-rescue]').forEach(b => b.onclick = () => { close(null); setTimeout(() => Rescue.open('missions'), 250); });
      const ok = document.createElement('button');
      ok.className = 'btn big'; ok.textContent = t('close'); ok.onclick = () => close(null);
      box.appendChild(ok);
    });
  },

  async goPuzzle() {
    showScreen('puzzles');
    await Puzzles.ensureLoaded();
    const elo = await db.kvGet('puzzleElo', 1200);
    // Only its own band, as Home's board: a stand-in from other bands (what
    // happened offline) is not the puzzle of the day.
    const daily = await puzzleOfDay(elo, { onlyItsBand: true });
    if (!daily) { toast(t('puzzles_unavailable')); return; }
    if (Puzzles.review) { Puzzles.review = false; Puzzles.paintReview(); }
    Puzzles.loadPuzzle(daily);
    Puzzles.isDailyPuzzle = true;
  },
};
