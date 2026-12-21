// Profile: the player's page (ratings, summary, streak, trophies, stats and their radars).
// Moved verbatim out of js/app.js (2026-12-08 split). Imports from
// js/app.js (cycle): used inside functions only.
import { AVATAR_OPTIONS, Avatars, STREAK_AVATARS, avatarHtml } from './avatars.js';
import { emojiHtml, emojiPickerInto } from './name-emoji.js';
import { ActivityFeed } from './activity-log.js';
import { Auth, sendDeletionFeedback } from './firebase.js';
import { BANNERS, CHALLENGES, PLAIN_BANNERS, bannerToShow, owned } from './challenge-rules.js';
import { Badges } from './badges.js';
import { Challenges } from './challenges.js';
import { ColorMode } from './appearance.js';
import { ENDGAME_CATEGORIES } from './endgames-data.js';
import { Notifications } from './notifications.js';
import { Rescue } from './rescue.js';
import { Wall } from './wall.js';
import * as db from './db.js';
import { dueItems } from './review-schedule.js';
import { getLang, t, tn } from './i18n.js';
import { $, DailyMissions, Puzzles, RADAR_MIN, RADAR_MAX, STREAK_TIERS, Streak, askPassword, cleanStaleOpenings, esc, main, modal, noteStreakMove, openAuthModal, openEloHistoryModal, openRadarPicker, openSettings, radarSelection, setRadarSelection, radarThemes, shareStatCard, sheet, streakIcon, streakTierIndex, swipe, toast, todayStr } from './app.js';

export const Profile = {
  charts: {},

  // ── v277: the four tabs under the card (design audit round 4 "A") ──
  // Resumen (missions, activity, ranking, friends, the Wall), Racha (the
  // ladder), Logros (the trophy case) and Estadísticas (the four charts).
  tab: 'sum',
  setTab(name) {
    this.tab = name;
    for (const b of document.querySelectorAll('#profile-tabs button')) {
      const on = b.dataset.t === name;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    }
    for (const p of document.querySelectorAll('#screen-profile .ptab-pane')) p.classList.toggle('hidden', p.dataset.ptab !== name);
    // A chart drawn while its tab was hidden has no size: let them measure again.
    if (name === 'stats') requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  },
  // Whatever sends the player to a part of the profile opens its tab first.
  reveal(el) {
    const pane = el && el.closest('.ptab-pane');
    if (pane && pane.classList.contains('hidden')) this.setTab(pane.dataset.ptab);
  },

  init() {
    for (const b of document.querySelectorAll('#profile-tabs button')) b.onclick = () => this.setTab(b.dataset.t);
    $('radar-pick').onclick = () => openRadarPicker();
    $('profile-review-btn').onclick = () => Puzzles.startReview();
    $('profile-edit-btn').onclick = () => this.openEditModal();
    $('profile-auth-btn').onclick = () => openAuthModal();
    // Sign out and Delete account now live in the Settings sheet (openSettings), not here.
    $('profile-elo-puzzle-card').onclick = async () => openEloHistoryModal(await db.kvGet('puzzleEloHistory', []), 'puzzle_elo');
    $('profile-elo-opening-card').onclick = async () => openEloHistoryModal(await db.kvGet('openingEloHistory', []), 'opening_elo');
    $('profile-elo-endgame-card').onclick = async () => openEloHistoryModal(await db.kvGet('endgameEloHistory', []), 'endgame_elo');
    $('profile-elo-blindfold-card').onclick = async () => openEloHistoryModal(await db.kvGet('blindfoldEloHistory', []), 'blindfold_elo');
    $('profile-share-streak').onclick = () => shareStatCard({
      emoji: '🔥',
      title: t('card_streak_title').replace('{n}', Streak.count),
      subtitle: t('card_streak_subtitle'),
    }, 'racha.png');
    Auth.onChange(() => this.renderAccount());
  },

  // Picking an icon here saves immediately (no Save step) — the username
  // is set once at account creation and can't be changed, so avatar is the
  // only thing left to edit.
  // v316: two pages you swipe between (or tap the switch on top): the icon, as
  // before, and the banner: four plain colours anyone can wear, then the
  // illustrated banners won in Desafíos (a locked one says how to win it). A
  // small copy of the Profile card shows the choice before closing.
  openEditModal(start = 0) {
    return modal((box, close) => {
      box.classList.add('pe-box');
      box.innerHTML = `<h3>${esc(t('edit_profile_title'))}</h3>`
        + `<div class="pe-seg" role="tablist"><span class="pe-ind" aria-hidden="true"></span>`
        + `<button type="button" role="tab" data-p="0">${esc(t('pe_tab_icon'))}</button>`
        + `<button type="button" role="tab" data-p="1">${esc(t('pe_tab_banner'))}</button>`
        + `<button type="button" role="tab" data-p="2">${esc(t('pe_tab_emoji'))}</button></div>`
        + `<div class="pe-pager"><section class="pe-pane"><div class="trophy-grid pe-icons"></div></section>`
        + `<section class="pe-pane"><div class="pe-preview" aria-hidden="true"><span class="pe-av"></span>`
        + `<span class="pe-who"><b class="pe-name"></b><span class="pe-elos"><i></i><i></i><i></i><i></i></span></span></div>`
        + `<h4 class="pe-h">${esc(t('pe_colours'))}<small>${esc(t('pe_colours_sub'))}</small></h4><div class="pe-colours"></div>`
        + `<h4 class="pe-h">${esc(t('pe_art'))}<small>${esc(t('pe_art_sub'))}</small></h4><div class="pe-arts"></div></section>`
        // 2026-12-22: the emoji after the name, here with the icon and banner.
        + `<section class="pe-pane"><div class="pe-emo-now"><b class="pe-emo-name"></b></div><div class="pe-emo"></div></section></div>`;
      const closeBtn = document.createElement('button');
      closeBtn.className = 'btn primary pe-done'; closeBtn.textContent = t('close');
      closeBtn.onclick = () => close(null);
      box.appendChild(closeBtn);

      const pager = box.querySelector('.pe-pager'), ind = box.querySelector('.pe-ind');
      const tabs = [...box.querySelectorAll('.pe-seg button')];
      const sync = () => {
        const f = pager.scrollLeft / Math.max(1, pager.clientWidth);
        ind.style.transform = `translateX(${Math.min(tabs.length - 1, Math.max(0, f)) * 100}%)`;
        tabs.forEach((b, k) => { const on = Math.round(f) === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      };
      pager.addEventListener('scroll', sync, { passive: true });
      tabs.forEach((b, k) => b.onclick = () => pager.scrollTo({ left: k * pager.clientWidth, behavior: 'smooth' }));
      requestAnimationFrame(() => { pager.scrollLeft = start * pager.clientWidth; sync(); });

      (async () => {
        // Icons
        const grid = box.querySelector('.pe-icons');
        const currentAvatar = await db.kvGet('avatarId', AVATAR_OPTIONS[0].id);
        const pick = async (id) => {
          await db.kvSet('avatarId', id);
          await Avatars.refresh();
          Avatars.renderGridInto(grid, id, pick);
          paintPreview();
        };
        Avatars.renderGridInto(grid, currentAvatar, pick);

        // Banners
        const done = await db.kvGet('chDone', {});
        const own = owned(done).banners;
        const prev = box.querySelector('.pe-preview');
        const paintPreview = async () => {
          const [av, name, cur] = await Promise.all([db.kvGet('avatarId', null), db.kvGet('profileName', ''), db.kvGet('bannerId', null)]);
          const show = bannerToShow(cur, done);
          prev.querySelector('.pe-av').innerHTML = avatarHtml(av, 46);
          prev.querySelector('.pe-name').textContent = name || t('your_name');
          Challenges.paintBanner(prev, show);
          box.querySelectorAll('[data-bn]').forEach(c => {
            const on = (c.dataset.bn || null) === show;
            c.classList.toggle('on', on); c.setAttribute('aria-pressed', on);
          });
        };
        const choose = async id => {
          await db.kvSet('bannerId', id);
          Challenges.applyBanner($('profile-account'));
          paintPreview();
        };
        const colours = [[null, 'pe_c_navy'], ...Object.keys(PLAIN_BANNERS).map(id => [id, 'pe_' + id])];
        box.querySelector('.pe-colours').innerHTML = colours.map(([id, key]) =>
          `<button type="button" class="pe-col" data-bn="${id || ''}" aria-pressed="false"><i class="pe-sw" data-c="${id || 'navy'}"></i><span>${esc(t(key))}</span></button>`).join('');
        box.querySelector('.pe-arts').innerHTML = Object.entries(BANNERS).filter(([, b]) => b.art).map(([id]) => {
          const has = own.includes(id);
          return `<button type="button" class="pe-art${has ? '' : ' locked'}" data-bn="${id}" data-has="${has ? 1 : ''}" aria-pressed="false">`
            + `<i style="background-image:url('banners/${id}.webp')"></i><span>${esc(t('rw_' + id))}</span>${has ? '' : '<em aria-hidden="true">🔒</em>'}</button>`;
        }).join('');
        box.querySelectorAll('[data-bn]').forEach(c => c.onclick = () => {
          if (c.classList.contains('pe-art') && !c.dataset.has) {
            const ch = CHALLENGES.find(x => x.reward[0] === 'banner' && x.reward[1] === c.dataset.bn);
            if (ch) Challenges.tipFor(c, ch.id);
            return;
          }
          choose(c.dataset.bn || null);
        });
        paintPreview();

        // Emoji
        const emoName = box.querySelector('.pe-emo-name');
        const paintEmo = async () => {
          const [name, emo] = await Promise.all([db.kvGet('profileName', ''), db.kvGet('nameEmoji', '')]);
          emoName.innerHTML = esc(name || t('your_name')) + emojiHtml(emo || '');
        };
        await emojiPickerInto(box.querySelector('.pe-emo'), () => { paintEmo(); this.renderAccount(); });
        paintEmo();
      })();
    });
  },

  async renderAccount() {
    const user = Auth.user;
    $('profile-auth-btn').classList.toggle('hidden', !!user);
    const profileName = await db.kvGet('profileName', '');
    $('profile-display-name').textContent = profileName || (user && (user.displayName || user.email)) || t('your_name');
    const emo = (await db.kvGet('nameEmoji', '')) || '';
    $('profile-name-emo').innerHTML = emojiHtml(emo);
    // School pilot: the group(s) I joined with a class code, saved by
    // js/students.js (refreshMyGroups) under this key.
    const badges = (user && await db.kvGet('groupBadges', null)) || [];
    const box = $('profile-groups');
    box.innerHTML = (Array.isArray(badges) ? badges : []).map(g =>
      `<span class="group-badge" title="${esc(g.school || '')}"><b aria-hidden="true">🎓</b>` +
      `<span>${esc(g.name)}${g.school ? ' · ' + esc(g.school) : ''}</span></span>`).join('');
    box.classList.toggle('hidden', !box.innerHTML);
  },

  // Terms §18 promises account + data deletion "anytime from Profile" —
  // this is that promise kept. Reauth is handled inline since Firebase
  // requires a "recent" login for this specific operation and a long-lived
  // session usually isn't recent enough.
  // v285: three steps before anything is deleted — what you would lose (with
  // keeping the account as the main button), why you are leaving (the answer
  // is sent to us without your name, js/firebase.js sendDeletionFeedback), and
  // typing the word to confirm. Then the deletion as before.
  async deleteAccountStepsOk() {
    const step = build => modal((box, close) => { box.classList.add('del-step'); build(box, close); });
    const buttons = (box, close, mainKey, nextKey, next) => {
      const row = document.createElement('div'); row.className = 'del-actions';
      const keep = document.createElement('button'); keep.className = 'btn primary'; keep.textContent = t(mainKey); keep.onclick = () => close(null);
      const go = document.createElement('button'); go.className = 'btn'; go.textContent = t(nextKey); go.onclick = () => next(go);
      row.append(keep, go); box.appendChild(row);
      return go;
    };
    // 1. what goes
    const s1 = await step((box, close) => {
      box.innerHTML = `<h3>${esc(t('del1_title'))}</h3><p>${esc(t('del1_text'))}</p><ul class="del-list">`
        + ['del1_l1', 'del1_l2', 'del1_l3', 'del1_l4'].map(k => `<li>${esc(t(k))}</li>`).join('') + '</ul>';
      buttons(box, close, 'del_keep', 'del_continue', () => close(true));
    });
    if (!s1) return null;
    // 2. why
    const reason = await step((box, close) => {
      const R = ['not_using', 'other_app', 'problems', 'privacy', 'notifications', 'other'];
      box.innerHTML = `<h3>${esc(t('del2_title'))}</h3><p class="hint">${esc(t('del2_text'))}</p><div class="del-reasons">`
        + R.map(r => `<label class="del-reason"><input type="radio" name="delr" value="${r}"><span>${esc(t('del2_' + r))}</span></label>`).join('')
        + `</div><textarea class="input del-note" maxlength="500" rows="3" placeholder="${esc(t('del2_note'))}"></textarea>`;
      const go = buttons(box, close, 'del_keep', 'del_continue', () => {
        const r = box.querySelector('input[name="delr"]:checked');
        if (!r) { toast(t('del2_pick')); return; }
        close({ reason: r.value, note: box.querySelector('.del-note').value.trim().slice(0, 500) });
      });
      go.disabled = true;
      box.querySelectorAll('input[name="delr"]').forEach(i => i.onchange = () => { go.disabled = false; });
    });
    if (!reason) return null;
    // 3. type the word
    const word = t('del3_word');
    const s3 = await step((box, close) => {
      box.innerHTML = `<h3>${esc(t('del3_title'))}</h3><p>${esc(t('del3_text').replace('{w}', word))}</p>`
        + `<input class="input del-word" autocomplete="off" autocapitalize="characters" spellcheck="false">`;
      const row = document.createElement('div'); row.className = 'del-actions';
      const keep = document.createElement('button'); keep.className = 'btn primary'; keep.textContent = t('del_keep'); keep.onclick = () => close(null);
      const kill = document.createElement('button'); kill.className = 'btn danger'; kill.textContent = t('del3_go'); kill.disabled = true;
      const inp = box.querySelector('.del-word');
      inp.oninput = () => { kill.disabled = inp.value.trim().toUpperCase() !== word; };
      kill.onclick = () => close(true);
      row.append(keep, kill); box.appendChild(row);
    });
    return s3 ? reason : null;
  },

  async deleteAccountFlow() {
    const why = await this.deleteAccountStepsOk();
    if (!why) return;
    // Sent first, while still signed in; never in the way of the deletion.
    await sendDeletionFeedback({ ...why, lang: getLang() }).catch(() => {});
    try {
      await Auth.deleteAccount();
    } catch (e) {
      if (e.code === 'auth/requires-recent-login') {
        const providerId = Auth.user?.providerData[0]?.providerId;
        try {
          if (providerId !== 'google.com') {
            const password = await askPassword(t('delete_account_reauth_password'));
            if (!password) return;
            await Auth.reauthenticate(password);
          } else {
            await Auth.reauthenticate();
          }
          await Auth.deleteAccount();
        } catch (e2) {
          toast(t('delete_account_failed'));
          return;
        }
      } else {
        toast(t('delete_account_failed'));
        return;
      }
    }
    await db.clearAllLocalData();
    toast(t('delete_account_done'));
    setTimeout(() => location.reload(), 1200);
  },

  // The 37-tier ladder, as a readable list rather than a strip of artwork.
  // Collapsed it shows the tier you are on plus the next five, which is the
  // only part a player can act on; expanded it shows all 37 so the whole path
  // is inspectable. The expanded/collapsed choice lives on Profile so it
  // survives a refresh() within the session but never has to be stored.
  streakLadderOpen: false,

  renderStreakLadder() {
    const el = $('profile-streak-ladder');
    if (!el) return;
    const lang = getLang();
    const days = Streak.count;
    const idx = streakTierIndex(days);         // -1 when there is no streak
    const cur = idx >= 0 ? STREAK_TIERS[idx] : null;
    const next = STREAK_TIERS[idx + 1] || null;

    const dayLine = days > 0 ? t('streak_day_n').replace('{n}', days) : t('streak_none');
    let nextLine, pct;
    if (days === 0) {
      // "1 day to 1 day" is what the generic branch would print here, so the
      // no-streak state gets its own line: an invitation, not a countdown.
      pct = 0;
      nextLine = t('streak_none_hint');
    } else if (next) {
      // Progress runs from the tier you are standing on to the next one, not
      // from zero — otherwise every bar past the early tiers looks nearly full.
      const from = cur ? cur.days : 0;
      pct = Math.max(0, Math.min(100, Math.round(((days - from) / (next.days - from)) * 100)));
      nextLine = tn('streak_next_goal', next.days - days);
    } else {
      pct = 100;
      nextLine = t('streak_top_tier');
    }

    const open = this.streakLadderOpen;
    const start = open ? 0 : Math.max(0, idx);
    const end = open ? STREAK_TIERS.length : Math.min(STREAK_TIERS.length, Math.max(0, idx) + 6);
    // The profile icons the streak wins (fire 7 days ... shadow a year), shown on
    // the rung of their day. They go by the BEST streak, so one already won stays
    // lit after the streak breaks. A day with no rung of its own (90, 180) gets a
    // row of its own between the rungs around it.
    const rewards = STREAK_AVATARS();
    const won = o => Streak.best >= o.streakDays;
    const gift = o => `<span class="streak-gift${won(o) ? ' won' : ''}">${esc(won(o)
      ? t('streak_gift_won').replace('{n}', o.name[lang]) : t('streak_gift').replace('{n}', o.name[lang]))}</span>`;
    const chip = o => `<button type="button" class="streak-gift-chip${won(o) ? ' won' : ''}" data-gift="${o.id}"
      aria-label="${esc(o.name[lang])}">${avatarHtml(o.id, 30)}${won(o) ? '' : '<span class="streak-gift-lock">🔒</span>'}</button>`;
    const state = (unlocked, d) => unlocked
      ? `<span class="streak-tier-check" title="${esc(t('streak_unlocked'))}">✓</span>`
      : `<span class="streak-tier-away">${esc(tn('streak_locked_in', d - days))}</span>`;
    const shown = STREAK_TIERS.slice(start, end);
    const lo = shown[0]?.days ?? 0, hi = shown[shown.length - 1]?.days ?? 0;
    const items = shown.map((tier, i) => ({ days: tier.days, tier, real: start + i }));
    for (const o of rewards) {
      if (!STREAK_TIERS.some(s => s.days === o.streakDays) && o.streakDays > lo && o.streakDays < hi) items.push({ days: o.streakDays, reward: o });
    }
    items.sort((a, b) => a.days - b.days);
    const rows = items.map(it => {
      if (it.reward) {
        const o = it.reward, reached = days >= o.streakDays;
        return `<div class="streak-tier-row streak-gift-row${reached ? ' unlocked' : ' locked'}">
          ${chip(o)}
          <span class="streak-tier-days">${esc(o.label[lang])}${gift(o)}</span>
          ${state(reached, o.streakDays)}
        </div>`;
      }
      const { tier, real } = it;
      const unlocked = real <= idx;
      const o = rewards.find(r => r.streakDays === tier.days);
      return `<div class="streak-tier-row${unlocked ? ' unlocked' : ' locked'}${real === idx ? ' current' : ''}">
        <img src="streaks/${tier.icon}.png" alt="" loading="lazy">
        <span class="streak-tier-days">${esc(tier.label[lang])}${o ? gift(o) : ''}</span>
        ${state(unlocked, tier.days)}
        ${o ? chip(o) : ''}
      </div>`;
    }).join('');

    const toggleLabel = open ? t('streak_show_less') : t('streak_show_all').replace('{n}', STREAK_TIERS.length);
    const showToggle = open || end - start < STREAK_TIERS.length;

    // `--streak-icon` feeds the .streak-now::before heat haze in css/style.css:
    // a blurred copy of this same (already cached) PNG drifting up behind it.
    // Both the class and the property are withheld at day 0 so a locked flame
    // stays completely still. The icon name comes from STREAK_TIERS, never user
    // input, so it is safe inside url().
    // The URL must be ABSOLUTE. A relative one inside a custom property is
    // resolved by Chrome against the stylesheet that reads it, not against this
    // document, so `streaks/x.png` became `css/streaks/x.png` and 404'd.
    // document.baseURI gives the same absolute URL the <img> below resolves to,
    // so the browser reuses the one cached file rather than fetching a second.
    // A streak still waiting for today (Streak.isPending) is drawn like the
    // header's: grey and still, no haze, but less faded than day 0 so "Day 5"
    // beside it does not read as lost. `locked` is what stops the flicker.
    const nowIcon = streakIcon(days);
    const hazeUrl = new URL(`streaks/${nowIcon}.png`, document.baseURI).href;
    const pending = Streak.isPending();
    const lit = days > 0 && !pending;
    el.innerHTML = `<div class="streak-now${lit ? ' has-flame' : ''}"${lit ? ` style="--streak-icon:url(&quot;${hazeUrl}&quot;)"` : ''}>
        <img class="streak-now-icon${lit ? '' : ' locked'}${pending ? ' pending' : ''}" src="streaks/${nowIcon}.png" alt="">
        <div class="streak-now-text">
          <div class="streak-now-day">${esc(dayLine)}</div>
          <div class="streak-now-next">${esc(nextLine)}</div>
          <div class="streak-now-bar"><span style="width:${pct}%"></span></div>
        </div>
      </div>
      <div class="rescue-slot"></div>
      <div class="streak-tier-list">${rows}</div>
      ${showToggle ? `<button class="btn small streak-ladder-more">${esc(toggleLabel)}</button>` : ''}
      ${this.streakHowHtml()}`;

    const btn = el.querySelector('.streak-ladder-more');
    if (btn) btn.onclick = () => { this.streakLadderOpen = !this.streakLadderOpen; this.renderStreakLadder(); };
    const how = el.querySelector('.streak-how-btn');
    if (how) how.onclick = () => { this.streakHowOpen = !this.streakHowOpen; this.renderStreakLadder(); };
    // A won icon opens the picker; one still to win says what it takes.
    el.querySelectorAll('.streak-gift-chip').forEach(b => b.onclick = () => {
      const o = rewards.find(r => r.id === b.dataset.gift);
      if (won(o)) this.openEditModal();
      else toast(t('avatar_streak_toast').replace('{d}', o.label[lang]));
    });
    Wall.paintButton();
    Notifications.profileRow(openSettings);
    // The streak restore row (js/rescue.js): read from storage, so drawn a beat later.
    Rescue.refresh().then(() => {
      const slot = el.querySelector('.rescue-slot');
      if (!slot) return;
      slot.innerHTML = Rescue.flameHtml();
      Rescue.wire(slot);
    }).catch(e => console.error('[rescue]', e));
  },

  // The rules the flame actually follows, in the one place the flame lives.
  // Every line here mirrors a real check in the code — if a streak trigger
  // changes, this list changes with it (see `noteStreakMove` and the
  // Streak.recordActivity call sites).
  streakHowHtml() {
    const open = this.streakHowOpen;
    const label = (open ? '▾ ' : '▸ ') + t('streak_how_title');
    if (!open) return `<button class="btn small streak-how-btn">${esc(label)}</button>`;
    const items = [
      ['🤖', 'streak_how_play'],
      ['🔍', 'streak_how_analysis'],
      ['📖', 'streak_how_openings'],
      ['🧩', 'streak_how_puzzles'],
      ['⚡', 'streak_how_rush'],
      ['🙈', 'streak_how_blindfold'],
      ['🎓', 'streak_how_endgame'],
      ['🎓', 'streak_how_lesson'],
    ].map(([ico, key]) =>
      `<li><span class="streak-how-ico">${ico}</span><span>${esc(t(key))}</span></li>`).join('');
    return `<button class="btn small streak-how-btn">${esc(label)}</button>
      <div class="streak-how-body">
        <p class="streak-how-lead">${esc(t('streak_how_lead'))}</p>
        <ul class="streak-how-list">${items}</ul>
        <p class="streak-how-foot">${esc(t('streak_how_day'))}</p>
        <p class="streak-how-foot">${esc(t('streak_how_missions'))}</p>
      </div>`;
  },

  async refresh() {
    // Re-read every time: the selection syncs across devices, so it can change
    // underneath us after a sign-in pulls the cloud copy down.
    setRadarSelection(await db.kvGet('radarThemes', null));
    await cleanStaleOpenings();
    await this.renderAccount();
    Challenges.applyBanner($('profile-account'));
    await Avatars.refresh();
    await DailyMissions.init();
    await Badges.checkNew();
    Badges.renderTrophyCase();
    // Re-read: a sign-in can bring a longer best streak from the cloud.
    Streak.best = Math.max(Streak.count, +(await db.kvGet('bestStreak', 0)) || 0);
    this.renderStreakLadder();
    ActivityFeed.render();

    const puzzleElo = await db.kvGet('puzzleElo', 1200);
    const themeElo = await db.kvGet('puzzleThemeElo', {});
    const openingElo = await db.kvGet('openingElo', {});
    const endgameElo = await db.kvGet('endgameElo', {});
    const blindfoldElo = await db.kvGet('blindfoldElo', 1200);

    const openingNames = Object.keys(openingElo);
    const openingAvg = openingNames.length
      ? openingNames.reduce((s, k) => s + openingElo[k], 0) / openingNames.length : 1200;
    const endgameNames = ENDGAME_CATEGORIES.filter(c => endgameElo[c] != null);
    const endgameAvg = endgameNames.length
      ? endgameNames.reduce((s, c) => s + endgameElo[c], 0) / endgameNames.length : 1200;

    $('profile-elo-puzzle').textContent = Math.round(puzzleElo);
    $('profile-elo-opening').textContent = openingNames.length ? Math.round(openingAvg) : '—';
    $('profile-elo-endgame').textContent = endgameNames.length ? Math.round(endgameAvg) : '—';
    $('profile-elo-blindfold').textContent = Math.round(blindfoldElo);
    $('profile-review-count').textContent = dueItems(Puzzles.loaded ? Puzzles.mistakes : await db.kvGet('puzzleMistakes', []), todayStr()).length;

    this.drawRadar('overall',
      [t('radar_axis_opening'), t('radar_axis_puzzle'), t('radar_axis_endgame')],
      [openingNames.length ? openingAvg : RADAR_MIN, puzzleElo, endgameNames.length ? endgameAvg : RADAR_MIN]);

    $('profile-opening-empty').classList.toggle('hidden', openingNames.length > 0);
    $('chart-opening').classList.toggle('hidden', openingNames.length === 0);
    if (openingNames.length) {
      this.drawRadar('opening', openingNames, openingNames.map(k => openingElo[k]));
    }

    this.drawRadar('puzzle',
      radarThemes().map(th => t('theme_' + th)),
      radarThemes().map(th => themeElo[th] ?? 1200));

    this.drawRadar('endgame',
      ENDGAME_CATEGORIES.map(c => t('cat_' + c)),
      ENDGAME_CATEGORIES.map(c => endgameElo[c] ?? 1200));
  },

  drawRadar(key, labels, data) {
    const canvas = $('chart-' + key);
    if (!canvas) return;
    const light = ColorMode.effective() === 'light';
    const labelColor = light ? '#2a2521' : '#f0ece6';
    const gridColor = light ? 'rgba(42,37,33,0.15)' : 'rgba(240,236,230,0.15)';
    // A long theme name ("Removing the defender", "Discovered attack") was cut
    // at the edge of a 375px phone: anything over 11 letters goes on two lines,
    // split at the space nearest its middle (Chart.js draws an array as lines).
    const wrap = l => {
      if (typeof l !== 'string' || l.length <= 11 || !l.includes(' ')) return l;
      const mid = l.length / 2;
      let at = -1;
      for (let i = 0; i < l.length; i++) if (l[i] === ' ' && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) at = i;
      return [l.slice(0, at), l.slice(at + 1)];
    };
    const cfg = {
      type: 'radar',
      data: {
        labels: labels.map(wrap),
        datasets: [{
          data,
          backgroundColor: 'rgba(127,166,80,0.25)',
          borderColor: '#7fa650',
          pointBackgroundColor: '#7fa650',
          borderWidth: 2,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: { legend: { display: false } },
        scales: {
          r: {
            min: RADAR_MIN, max: RADAR_MAX,
            ticks: { display: false, stepSize: 350 },
            grid: { color: gridColor },
            angleLines: { color: gridColor },
            pointLabels: { color: labelColor, font: { size: 11 } },
          },
        },
      },
    };
    if (this.charts[key]) { this.charts[key].destroy(); }
    this.charts[key] = new Chart(canvas, cfg);
  },
};
