// Chess Training Center — main application.
import { Chess, validateFen } from '../vendor/chess.js';
import { t, tn, getLang, setLang, applyStatic } from './i18n.js';
import { usernameField } from './username-ui.js';
import { GameTree, parsePgn, splitPgn, START_FEN, toggleNag } from './tree.js';
import { Board, parsePlacement, setPieceSet, getPieceSet, miniBoardHtml } from './board.js';
import { Engine, uciToMove, pvWithNumbers, LEVELS, uciLineToSan } from './engine.js';
// v286, "Kael explica": what a move does, in chess words (rules, no engine).
import { explainMove, dangers, isSlip, describe } from './move-explain.js';
// v287: "Informe de tus partidas" (Profile, Play, and each base).
import { Report } from './report-ui.js';
// v289: the weekly plan; WeekPlan.note() ticks its tasks from each mode.
import { WeekPlan } from './week-plan-ui.js';
import { PlanNotes } from './plan-notes.js';
import { NATIVE, nativeShareFiles, nativeIncomingFile, nativeCanSaveBig } from './native.js';
import { Transfer, isBackupFile, openSaveSheet, openMoveSheet, pickBackup, bringIn } from './transfer.js';
import { Challenges } from './challenges.js';
import { Torneos } from './torneos.js';
import { sortItems } from './sort-list.js';
import { activeSeason, daysLeft, BANNERS, PLAIN_BANNERS, CHALLENGES, owned, bannerToShow } from './challenge-rules.js';
// v290: "Adivina la jugada" with classic games (from Puzzles).
import { Guess } from './guess-move-ui.js';
import * as db from './db.js';
import { PUZZLES, PUZZLE_THEMES, PUZZLE_PATTERNS, TRACKED_THEMES,
         BANDS as PUZZLE_BANDS, bandOf, loadBand, ensureForRating,
         puzzlesInBand } from './puzzles.js';
import { ENDGAMES, ENDGAME_CATEGORIES } from './endgames-data.js';
import { LEARNING_CATEGORIES } from './learning-data.js';
import { LESSON_NOTES } from './stage-notes.js';
import { blindEloResult, blindExtraPreview, blindExtraFactor, blindLongLookFactor, clampBlindSeconds, BLIND_SECONDS_DEFAULT, BLIND_LIST_PAY_SECONDS, BLIND_LIST_READ_SECONDS, BLIND_LIST_PEEK_SECONDS } from './blind-elo.js';
import { blindPieceList, blindSanLocal } from './blind-list.js';
import { blindPick, BLIND_PICK_MIN } from './blind-pick.js';
import { QUOTES, KAEL_LINES, KAEL_PRAISE, KAEL_MISTAKE, KAEL_CHECKIN, KAEL_BLINDFOLD, KAEL_HINT_WARNING, KAEL_GAME_REVIEW, KAEL_ALT_MOVE } from './quotes-data.js';
import { Auth, authErrorMessage, fetchLeaderboard,
         MAX_MASTERCLASSES, MAX_CHAPTERS, MAX_CHAPTER_BYTES, MAX_MEMBERS,
         MAX_STUDENTS, MAX_TEACHERS, sendDeletionFeedback } from './firebase.js';
import { LEGAL_TERMS, LEGAL_PRIVACY } from './legal-data.js';
import { classifyOpening, VALID_OPENING_NAMES } from './openings-eco.js';
import * as History from './history.js';
import * as Read from './read.js';
import { Sound } from './sound.js';
import { REPLY_MS, THINK_MS } from './move-feel.js';
import { openingMove, playMove, usesGuardAllGame, GUARD_LINES } from './play-book.js';
import { TIME_CONTROLS, controlById, controlLabel, createClock, startClock, stopClock, pressClock,
         timeLeft, flagged, formatClock, thinkTime, flagOutcome, LOW_MS } from './play-clock.js';
import { Themes, ColorMode } from './appearance.js';
import { renderMoveList } from './movelist.js';
import { fenKey, nodeAt, PositionIndex } from './explore-index.js';
import { AVATAR_OPTIONS, avatarHtml, Avatars, STREAK_AVATARS, MISSION_AVATARS } from './avatars.js';
import { BADGE_DEFS, badgeLabel, Badges } from './badges.js';
import { BadgeCard } from './badge-card.js';
import { Leaderboard, PublicProfile } from './leaderboard.js';
import { Wall } from './wall.js';
import { isYesterday, canRestore } from './streak-rules.js';
import { Rescue, BUOY } from './rescue.js';
import { Friends } from './friends.js';
import { PulsoUI } from './pulso-ui.js';
import { PulsoMatch } from './pulso-match.js';
import { CalcUI } from './calc-ui.js';
import { PzHub, paintModeStats } from './puzzle-hub.js';
// v284: spaced review — what you got wrong comes back after 1, 3, 7, 21 days.
import { scheduleMiss, scheduleSolve, dueItems, nextDue } from './review-schedule.js';
import { CoordUI } from './coord-ui.js';
import { MiniGames } from './minigames.js';
import { Scan, CAM_SVG } from './scan-ui.js';
import { StagesUI } from './stages-ui.js';
// A course's text in the app's language (the stage data carries {es, en}).
export const StagesL = o => (o && (o[getLang()] || o.es)) || '';
import { OpeningLib } from './opening-lib-ui.js';
import { eloAfter, startElo } from './elo.js';
import { freshState } from './endgame-fresh.js';
import { Masterclass } from './masterclass.js';
import { Students } from './students.js';
// A teacher's own problems in a homework (v273): no rating, no opening move,
// and the engine's answers when the teacher allows another good line.
import { isCustom, judgeMove } from './custom-puzzles.js';
import { SimulUI } from './simul-ui.js';
import { Activity } from './activity.js';
import { Survival } from './survival.js';
import { NEWS, pickNews, SLIDE_MS as NEWS_SLIDE_MS } from './new-features.js';
import { showAccountNotice } from './account-notice.js';
import { logActivity, ActivityFeed } from './activity-log.js';
import { Notifications } from './notifications.js';
import { shouldInvite, MAX_ASKS } from './remind-invite.js';
import { Awake } from './awake.js';
import { BoardFocus } from './board-focus.js';
import { hourLabel } from './remind-time.js';
import Tour from './tour.js';
import { kaelLine, greetName, welcomeChips, missionsDone, HOME_OPENINGS, discoverPick, homeBlock } from './home.js';
import { numbered } from './opening-lib.js';
import { Rush } from './rush.js';
import { Blind } from './blind.js';
import { Endgame } from './endgame.js';
import { Fav, starHtml, onStarClick } from './favorites.js';
import { Profile } from './profile.js';
import { Play } from './play.js';
import { Trainer } from './trainer.js';
import { initIcons } from './ui-icons.js';
export { Trainer };   // moved to js/trainer.js; still exported here for the modules that import it from app.js
export { Play };   // moved to js/play.js; still exported here for the modules that import it from app.js
export { Profile };   // moved to js/profile.js; still exported here for the modules that import it from app.js
export { Endgame };   // moved to js/endgame.js; still exported here for the modules that import it from app.js
export { Blind };   // moved to js/blind.js; still exported here for the modules that import it from app.js
export { Rush };   // moved to js/rush.js; still exported here for the modules that import it from app.js

// Free-tier usage limits — not membership-gated yet, but kept as named
// constants so they're easy to loosen for supporting users once that
// feature actually exists again.
// MAX_ENGINE_LINES is capped at 2, not 3: the bundled Stockfish "lite"
// single-threaded WASM build hits a fatal "unreachable" trap and dies
// when asked for MultiPV 3 — a binary-level limitation, not a bug in
// this file. Don't raise this without switching to a build that
// actually supports it.
const MAX_ENGINE_LINES = 2;
const MAX_DATABASES = 10;
// The row cap on an advanced search — the most a filter will draw at once.
// Module-level so the Limits & storage page can name it without a second copy.
const MAX_SEARCH_RESULTS = 2000;

// One-time cleanup for accounts that accumulated openingElo entries before
// openings were tracked by detected name instead of by (possibly
// mislabeled) study base name — those stale keys would otherwise sit in
// the radar forever since nothing ever overwrites or removes them.
export async function cleanStaleOpenings() {
  const elo = await db.kvGet('openingElo', {});
  let changed = false;
  for (const name of Object.keys(elo)) {
    if (!VALID_OPENING_NAMES.has(name)) { delete elo[name]; changed = true; }
  }
  if (changed) await db.kvSet('openingElo', elo);
}

// A short Kael line about the opening the player just reached, flavored by
// its general character (gambit, sharp, solid, hypermodern, classical…)
// rather than needing hand-written text for every single named opening.
export function openingFlavorMsg(name) {
  const lower = name.toLowerCase();
  let flavor;
  if (/gambit/.test(lower)) flavor = { es: 'un gambito atrevido', en: 'a bold gambit' };
  else if (/sicilian/.test(lower)) flavor = { es: 'una elección afilada y combativa', en: 'a sharp, fighting choice' };
  else if (/king's indian|grünfeld|grunfeld|benoni/.test(lower)) flavor = { es: 'una apertura hipermoderna y contundente', en: 'a hypermodern, punchy opening' };
  else if (/french|caro-kann|slav|scheveningen|karpov/.test(lower)) flavor = { es: 'una elección sólida y bien fundamentada', en: 'a solid, well-founded choice' };
  else if (/queen's gambit|london|catalan|torre/.test(lower)) flavor = { es: 'un planteamiento clásico y estable', en: 'a classical, stable setup' };
  else if (/dutch|budapest|latvian|owl|nimzowitsch defense/.test(lower)) flavor = { es: 'una apertura poco común y llena de vida', en: 'an uncommon opening full of life' };
  else if (/ruy lopez|italian|scotch|petrov|philidor|vienna/.test(lower)) flavor = { es: 'una apertura clásica con mucha historia', en: 'a classical opening with a lot of history' };
  else if (/english|réti|reti|bird|larsen|sokolsky/.test(lower)) flavor = { es: 'un enfoque flexible por el flanco', en: 'a flexible flank approach' };
  else if (/najdorf|dragon|sveshnikov|winawer/.test(lower)) flavor = { es: 'una variante afilada de mucho peso teórico', en: 'a sharp, theory-heavy variation' };
  else flavor = { es: 'una buena elección', en: 'a good choice' };
  return getLang() === 'es' ? `${name}, ¡${flavor.es}!` : `${name}, ${flavor.en}!`;
}

export const $ = id => document.getElementById(id);
const engine = new Engine();
export { engine };   // v287: the report's deep analysis uses the same engine

// The engine is a 7 MB WebAssembly download. When it fails — nearly always a
// dropped connection on mobile — the raw abort text ("Aborted(NetworkError:
// Failed to execute 'send' on 'XMLHttpRequest'...)") tells the player nothing.
export function engineErrorText(e) {
  const raw = String(e && (e.message || e.reason || e)) || '';
  return /NetworkError|Aborted|wasm|fetch|Failed to load|504/i.test(raw)
    ? t('engine_download_failed')
    : (raw || t('engine_download_failed'));
}

// ═════════════════════ small UI helpers ═════════════════════

let toastTimer = null;
export function toast(msg, ms = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

// v312: the dialogs open now, newest last, so Android Back can close the top
// one (popstate handler) instead of changing the screen underneath it. Adrian
// saw Settings stay on top of a screen that Back had already left.
const openModals = [];
export function modal(contentBuilder) {
  return new Promise(resolve => {
    const root = $('modal-root');
    const back = document.createElement('div');
    back.className = 'modal-back';
    const box = document.createElement('div');
    box.className = 'modal-box';
    back.appendChild(box);
    const entry = { back, close: null };
    const close = (v) => {
      const i = openModals.indexOf(entry);
      if (i >= 0) openModals.splice(i, 1);
      back.remove(); resolve(v);
    };
    entry.close = close;
    openModals.push(entry);
    back.addEventListener('click', e => { if (e.target === back) close(null); });
    // Some builders are async (Game Review analyses the whole game before it
    // can draw anything). Nothing awaits them, so a rejection inside one used
    // to escape to window.onunhandledrejection — which the crash guard turns
    // into a full-screen "something went wrong" over an app that is otherwise
    // fine. A broken dialog must never cost the user their session; report it
    // and leave the rest of the app alone.
    try {
      const built = contentBuilder(box, close);
      if (built && typeof built.catch === 'function') {
        built.catch(err => console.error('[modal] content builder failed', err));
      }
    } catch (err) {
      console.error('[modal] content builder failed', err);
    }
    root.appendChild(back);
  });
}

export function askText(title, initial = '') {
  return modal((box, close) => {
    box.innerHTML = `<h3>${title}</h3>`;
    const inp = document.createElement('input');
    inp.className = 'input'; inp.value = initial;
    const row = document.createElement('div'); row.className = 'row';
    const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('ok');
    const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = t('cancel');
    ok.onclick = () => close(inp.value.trim() || null);
    ca.onclick = () => close(null);
    inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
    row.append(ok, ca);
    box.append(inp, row);
    setTimeout(() => inp.focus(), 50);
  });
}

// Wraps a password input with a reveal button. Typing a password blind on a
// phone keyboard is the single most common cause of a failed sign-in, and it
// is worse on a confirm field where the user cannot tell the two apart.
function withPasswordToggle(input) {
  const wrap = document.createElement('div');
  wrap.className = 'pw-wrap';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pw-toggle';
  const sync = () => {
    const shown = input.type === 'text';
    btn.textContent = shown ? '🙈' : '👁';
    btn.setAttribute('aria-label', t(shown ? 'password_hide' : 'password_show'));
    btn.setAttribute('aria-pressed', String(shown));
  };
  btn.onclick = () => {
    input.type = input.type === 'password' ? 'text' : 'password';
    sync();
    input.focus();
  };
  sync();
  input.replaceWith(wrap);
  wrap.append(input, btn);
  return wrap;
}

// Blocking progress panel for a long import. Shown as a plain overlay rather
// than through modal(), because modal() resolves on close and this needs to
// stay up while the caller keeps working.
function importProgress(filename, onCancel) {
  const wrap = document.createElement('div');
  wrap.className = 'import-overlay';
  wrap.innerHTML =
    `<div class="import-card">
       <h3>${esc(t('importing'))}</h3>
       <p class="hint">${esc(filename)}</p>
       <div class="import-bar"><div class="import-bar-fill"></div></div>
       <p class="import-count"></p>
     </div>`;
  const cancel = document.createElement('button');
  cancel.className = 'btn';
  cancel.textContent = t('cancel');
  cancel.onclick = () => { cancel.disabled = true; onCancel(); };
  wrap.querySelector('.import-card').appendChild(cancel);
  document.body.appendChild(wrap);
  const fill = wrap.querySelector('.import-bar-fill');
  const count = wrap.querySelector('.import-count');
  return {
    update(imported, skipped, frac) {
      fill.style.width = Math.min(100, Math.round(frac * 100)) + '%';
      count.textContent = t('import_count')
        .replace('{n}', imported.toLocaleString())
        .replace('{s}', skipped.toLocaleString());
    },
    close() { wrap.remove(); },
  };
}

export function askPassword(title) {
  return modal((box, close) => {
    box.innerHTML = `<h3>${title}</h3>`;
    const inp = document.createElement('input');
    inp.className = 'input'; inp.type = 'password';
    const row = document.createElement('div'); row.className = 'row';
    const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('ok');
    const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = t('cancel');
    ok.onclick = () => close(inp.value || null);
    ca.onclick = () => close(null);
    inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
    row.append(ok, ca);
    box.append(inp, row);
    withPasswordToggle(inp);
    setTimeout(() => inp.focus(), 50);
  });
}

export function askConfirm(msg) {
  return modal((box, close) => {
    box.innerHTML = `<p>${msg}</p>`;
    const row = document.createElement('div'); row.className = 'row';
    const ok = document.createElement('button'); ok.className = 'btn danger'; ok.textContent = t('yes');
    const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = t('no');
    ok.onclick = () => close(true); ca.onclick = () => close(false);
    row.append(ok, ca);
    box.append(row);
  });
}

// v360: every button that costs rating (a hint, the solution, giving up, a
// peek) asks first, so a stray tap never takes ELO (Adrian, 2026-12-15: the
// hint's magnifying glass read as "search"). Every time, no "don't ask again".
// kind -> i18n cost_<kind>_q / cost_<kind>_ok. Resolves true to go ahead.
export function confirmCost(kind) {
  return modal((box, close) => {
    box.innerHTML = `<h3>${esc(t('cost_' + kind + '_t'))}</h3><p>${esc(t('cost_' + kind + '_q'))}</p>`;
    const row = document.createElement('div'); row.className = 'row';
    const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('cost_' + kind + '_ok');
    const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = t('cancel');
    ok.onclick = () => close(true); ca.onclick = () => close(false);
    row.append(ca, ok);
    box.append(row);
  }).then(v => v === true);
}

// Paints a live "used/cap" pill in a screen header, so a limit is watched
// climbing instead of hit blind. Turns gold when one slot is left (or none).
// Pass used=null when the count is genuinely unknown — Masterclass while signed
// out or offline — and the pill shows nothing rather than a misleading 0.
export function paintCapCounter(id, used, cap) {
  const el = $(id);
  if (!el) return;
  if (used == null) { el.textContent = ''; el.classList.remove('low'); el.hidden = true; return; }
  el.hidden = false;
  el.textContent = `${used}/${cap}`;
  el.classList.toggle('low', cap - used <= 1);
}

// Bottom-sheet menu; items = [{label, action, danger}]
// v316: "Sort by" — the choices with a gold tick on the current one.
// Resolves to the chosen mode, or null when closed.
export function pickSort(current, modes) {
  return modal((box, close) => {
    box.classList.add('sheet', 'sort-sheet');
    box.innerHTML = `<h3>${esc(t('sort_title'))}</h3>`;
    for (const m of modes) {
      const b = document.createElement('button');
      b.className = 'sheet-btn sort-opt' + (m === current ? ' on' : '');
      b.innerHTML = `<span>${esc(t('sort_' + m))}</span><i aria-hidden="true">${m === current ? '✓' : ''}</i>`;
      b.onclick = () => close(m);
      box.appendChild(b);
    }
  });
}

export function sheet(items) {
  return modal((box, close) => {
    box.classList.add('sheet');
    for (const it of items) {
      const b = document.createElement('button');
      b.className = 'sheet-btn' + (it.danger ? ' danger' : '');
      b.textContent = it.label;
      b.onclick = () => { close(null); it.action(); };
      box.appendChild(b);
    }
    const ca = document.createElement('button');
    ca.className = 'sheet-btn cancel'; ca.textContent = t('cancel');
    ca.onclick = () => close(null);
    box.appendChild(ca);
  });
}

// A small menu attached to an element (Adrian, 2026-12-09: the move menu in
// Analysis should come out of the move, not cover the bottom of the screen).
// Built on modal(), so Back and a tap outside close it like any sheet. It sits
// under the element, or above it when there is no room below, inside the
// screen; its little arrow points at the element.
export function popMenu(anchor, items) {
  return modal((box, close) => {
    box.classList.add('pop-menu');
    box.parentElement.classList.add('pop-back');
    // Opened on a finger LIFT: the click the phone sends right after lands on
    // this see-through backdrop and would close the menu at once. Ignore it.
    const t0 = performance.now();
    box.parentElement.addEventListener('click', e => { if (performance.now() - t0 < 450) e.stopImmediatePropagation(); }, true);
    for (const it of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pop-btn' + (it.danger ? ' danger' : '');
      b.textContent = it.label;
      b.onclick = () => { close(null); it.action(); };
      box.appendChild(b);
    }
    requestAnimationFrame(() => {
      const r = anchor.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight, gap = 10;
      const left = Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - 34));
      const below = r.bottom + gap + h <= vh - 8 || r.top - gap - h < 8;
      box.style.left = left + 'px';
      box.style.top = (below ? r.bottom + gap : r.top - gap - h) + 'px';
      box.style.setProperty('--ax', Math.max(14, Math.min(w - 28, r.left + r.width / 2 - left - 7)) + 'px');
      box.classList.add(below ? 'below' : 'above', 'shown');
    });
  });
}

// Exported for js/masterclass.js, which picks a base to take a chapter from.
// One word, no behaviour change — same as askText() in Masterclass commit 2.
// `suggest`: the name a new base starts with (Torneos offers the event's).
export async function chooseBase(allowCreate = true, suggest = '') {
  let bases = await db.listBases();
  if (!bases.length) {
    const id = await db.createBase(t('my_games'));
    bases = [{ id, name: t('my_games'), count: 0 }];
  }
  return modal((box, close) => {
    box.innerHTML = `<h3>${t('choose_base')}</h3>`;
    for (const b of bases) {
      const btn = document.createElement('button');
      btn.className = 'sheet-btn';
      btn.textContent = `${b.name} (${b.count ?? 0} ${tn('games', b.count ?? 0)})`;
      btn.onclick = () => close(b.id);
      box.appendChild(btn);
    }
    if (allowCreate) {
      const nb = document.createElement('button');
      nb.className = 'sheet-btn';
      nb.textContent = '＋ ' + t('new_base');
      nb.onclick = async () => {
        const name = await askText(t('base_name'), suggest || '');
        if (name) { const id = await db.createBase(name); close(id); } else close(null);
      };
      box.appendChild(nb);
    }
    const ca = document.createElement('button');
    ca.className = 'sheet-btn cancel'; ca.textContent = t('cancel');
    ca.onclick = () => close(null);
    box.appendChild(ca);
  });
}

function openLegalModal(doc) {
  return modal((box, close) => {
    const content = doc[getLang()];
    box.innerHTML = `<h3>${esc(content.title)}</h3><p class="hint">${esc(content.updated)}</p>` +
      content.sections.map(s => `<h4 class="legal-h">${esc(s.h)}</h4><p class="legal-p">${esc(s.p)}</p>`).join('');
    const ok = document.createElement('button');
    ok.className = 'btn primary big'; ok.textContent = t('close');
    ok.onclick = () => close(null);
    box.appendChild(ok);
  });
}

// Exported for js/students.js — its signed-out line has a sign-in button.
export function openAuthModal() {
  return modal((box, close) => {
    let mode = 'signin';

    const tabs = document.createElement('div');
    tabs.className = 'auth-tabs';
    const tabIn = document.createElement('button'); tabIn.textContent = t('sign_in_tab'); tabIn.classList.add('on');
    const tabUp = document.createElement('button'); tabUp.textContent = t('sign_up_tab');
    tabs.append(tabIn, tabUp);

    const form = document.createElement('div');
    const errorEl = document.createElement('div'); errorEl.className = 'auth-error';

    const googleBtn = document.createElement('button');
    googleBtn.className = 'btn google-btn';
    googleBtn.innerHTML = `<img src="icons/google-g.svg" alt=""><span>${t('continue_with_google')}</span>`;
    const divider = document.createElement('div'); divider.className = 'auth-divider'; divider.textContent = t('or_divider');
    const switchLink = document.createElement('button'); switchLink.className = 'auth-link';

    const consentWrap = document.createElement('label');
    consentWrap.className = 'auth-consent hidden';
    const consentCb = document.createElement('input'); consentCb.type = 'checkbox';
    const consentText = document.createElement('span');
    const termsLink = document.createElement('a');
    termsLink.href = '#'; termsLink.textContent = t('terms_link_text');
    termsLink.onclick = (e) => { e.preventDefault(); e.stopPropagation(); openLegalModal(LEGAL_TERMS); };
    const privacyLink = document.createElement('a');
    privacyLink.href = '#'; privacyLink.textContent = t('privacy_link_text');
    privacyLink.onclick = (e) => { e.preventDefault(); e.stopPropagation(); openLegalModal(LEGAL_PRIVACY); };
    consentText.append(t('agree_terms_prefix') + ' ', termsLink, ' ' + t('agree_terms_middle') + ' ', privacyLink, '.');
    consentWrap.append(consentCb, consentText);

    function updateGate() {
      const needsConsent = mode === 'signup';
      consentWrap.classList.toggle('hidden', !needsConsent);
      const blocked = needsConsent && !consentCb.checked;
      googleBtn.disabled = blocked;
      const submit = form.querySelector('button.primary');
      if (submit) submit.disabled = blocked;
    }
    consentCb.onchange = updateGate;

    async function withBusy(btn, fn) {
      errorEl.textContent = '';
      btn.disabled = true;
      const original = btn.textContent;
      btn.textContent = '…';
      try {
        await fn();
        close(null);
      } catch (e) {
        const msg = e._msg ?? authErrorMessage(e.code, getLang());
        if (msg) errorEl.textContent = msg;
      } finally {
        btn.disabled = false;
        btn.textContent = original;
      }
    }

    googleBtn.onclick = () => withBusy(googleBtn, () => Auth.signInWithGoogle());

    function fieldInput(labelKey, type) {
      const wrap = document.createElement('div');
      const label = document.createElement('label'); label.className = 'fld-label'; label.textContent = t(labelKey);
      const input = document.createElement('input'); input.className = 'input'; input.type = type;
      wrap.append(label, input);
      if (type === 'password') withPasswordToggle(input);
      return { wrap, input };
    }

    function renderForm() {
      form.innerHTML = '';
      errorEl.textContent = '';
      if (mode === 'signin') {
        const email = fieldInput('email', 'email');
        const pass = fieldInput('password', 'password');
        const submit = document.createElement('button');
        submit.className = 'btn primary big'; submit.textContent = t('sign_in_tab');
        submit.onclick = () => withBusy(submit, () => Auth.signInWithEmail(email.input.value.trim(), pass.input.value));
        switchLink.textContent = t('no_account_yet');
        form.append(email.wrap, pass.wrap, submit);
      } else {
        const first = fieldInput('first_name', 'text');
        const last = fieldInput('last_name', 'text');
        // Unique names (2026-12-21): checked live as it is typed.
        const username = usernameField();
        const dob = fieldInput('date_of_birth', 'date');
        const email = fieldInput('email', 'email');
        const pass = fieldInput('password', 'password');
        const pass2 = fieldInput('confirm_password', 'password');
        const submit = document.createElement('button');
        submit.className = 'btn primary big'; submit.textContent = t('create_account_btn');
        submit.onclick = () => withBusy(submit, async () => {
          if (pass.input.value !== pass2.input.value) { const e = new Error('mismatch'); e.code = null; e._msg = t('passwords_dont_match'); throw e; }
          if (!username.input.value.trim()) { const e = new Error('no username'); e.code = null; e._msg = t('username_required'); throw e; }
          if (!await username.ready()) { const e = new Error('username'); e.code = null; e._msg = t('username_fix'); throw e; }
          return Auth.signUpWithEmail({
            email: email.input.value.trim(), password: pass.input.value,
            firstName: first.input.value.trim(), lastName: last.input.value.trim(),
            username: username.input.value.trim(), dateOfBirth: dob.input.value,
          });
        });
        switchLink.textContent = t('have_account_already');
        form.append(first.wrap, last.wrap, username.wrap, dob.wrap, email.wrap, pass.wrap, pass2.wrap, submit);
      }
      updateGate();
    }

    tabIn.onclick = () => { mode = 'signin'; tabIn.classList.add('on'); tabUp.classList.remove('on'); renderForm(); };
    tabUp.onclick = () => { mode = 'signup'; tabUp.classList.add('on'); tabIn.classList.remove('on'); renderForm(); };
    switchLink.onclick = () => (mode === 'signin' ? tabUp : tabIn).click();

    renderForm();
    box.append(tabs, form, consentWrap, errorEl, divider, googleBtn, switchLink);
  });
}

function openCompleteProfileModal() {
  return modal(async (box, close) => {
    box.innerHTML = `<h3>${t('complete_profile_title')}</h3><p class="hint">${t('complete_profile_hint')}</p>`;
    const first = document.createElement('input'); first.className = 'input'; first.placeholder = t('first_name');
    const last = document.createElement('input'); last.className = 'input'; last.placeholder = t('last_name');
    const username = usernameField();
    const dob = document.createElement('input'); dob.className = 'input'; dob.type = 'date'; dob.placeholder = t('date_of_birth');
    const errorEl = document.createElement('div'); errorEl.className = 'auth-error';
    // This dialog is no longer only for brand-new accounts: an account that
    // predates usernames reaches it with a name it already gave us, and a
    // Google account reaches it with whatever the provider supplied. Making
    // those people retype a name we are holding is how a required dialog turns
    // into a dismissed one — and every field here is required, so a blank
    // first name would block Save on a profile that only lacked a username.
    // pullOrBootstrap() has already written the remote values into kv, so
    // these are the stored answers, not guesses.
    first.value = (await db.kvGet('firstName', '')) || '';
    last.value = (await db.kvGet('lastName', '')) || '';
    dob.value = (await db.kvGet('dateOfBirth', '')) || '';
    const submit = document.createElement('button');
    submit.className = 'btn primary big'; submit.textContent = t('save');
    submit.onclick = async () => {
      // Only the username is required: real name and birth date are optional
      // (school pilot — collect as little as possible about children).
      if (!username.input.value.trim()) { errorEl.textContent = t('username_required'); return; }
      submit.disabled = true;
      if (!await username.ready()) { errorEl.textContent = t('username_fix'); submit.disabled = false; return; }
      try {
        await Auth.completeProfile({ firstName: first.value.trim(), lastName: last.value.trim(), username: username.input.value.trim(), dateOfBirth: dob.value });
        close(null);
      } catch (e) {
        errorEl.textContent = authErrorMessage(e.code, getLang());
        submit.disabled = false;
      }
    };
    box.append(first, last, username.wrap, dob, errorEl, submit);
  });
}

// Unique names (Adrian, 2026-12-21): an account whose name went to an older
// account, or is not a valid name (two players were both "?"), chooses a new
// one, once. Same live check as sign-up. Progress is untouched.
async function openRenameModal() {
  const old = (await db.kvGet('username', '')) || '';
  return modal((box, close) => {
    const bad = !old || !/^[\p{L}\p{N}_-]{3,20}$/u.test(old);
    box.innerHTML = `<h3>${esc(t('rename_title'))}</h3><p class="hint">${esc(t(bad ? 'rename_invalid_hint' : 'rename_taken_hint').replace('{old}', old))}</p>`;
    const username = usernameField();
    const errorEl = document.createElement('div'); errorEl.className = 'auth-error';
    const submit = document.createElement('button');
    submit.className = 'btn primary big'; submit.textContent = t('save');
    submit.onclick = async () => {
      submit.disabled = true;
      if (!await username.ready()) { errorEl.textContent = t('username_fix'); submit.disabled = false; return; }
      try {
        await Auth.renameUsername(username.input.value.trim());
        close(null);
      } catch (e) {
        errorEl.textContent = authErrorMessage(e.code, getLang());
        submit.disabled = false;
      }
    };
    box.append(username.wrap, errorEl, submit);
  });
}

// ═════════════════════ KAEL ONBOARDING ═════════════════════

const LEVEL_TIERS = [
  { id: 'beginner', min: 0, max: 1200, color: '#2bb673', icon: '♟' },
  { id: 'intermediate', min: 1201, max: 1900, color: '#3659d9', icon: '♞' },
  { id: 'expert', min: 1901, max: 2300, color: '#f5b942', icon: '♝' },
  // The top tier is open-ended on purpose: a hard "-3000" ceiling reads as
  // fiction when the world number one sits around 2830.
  { id: 'master', min: 2301, max: 2700, color: '#eb5757', icon: '♛', openEnded: true },
];

function kaelRecoText(levelId) {
  if (levelId === 'beginner') return t('kael_reco_beginner');
  if (levelId === 'master') return t('kael_reco_master');
  return t('kael_reco_middle');
}

// Everything the tour needs from this file, handed over explicitly so the two
// modules do not import each other.
function tourCtx() {
  // The tour opens the menu with push:false so its highlighting never touches
  // the history stack (see the bottom-menu section).
  return {
    db, modal, toast, showScreen, activeScreen: () => activeScreen,
    openMenu: g => openMenu(false, g), closeMenu: () => closeMenu(false),
  };
}

const Onboarding = {
  async maybeShow() {
    const done = await db.kvGet('onboardingDone', false);
    if (done) return false;
    await this.run();
    // Straight after the level picker, offer the guided tour. Declining is
    // remembered, so this is the only time it ever appears by itself.
    if (await db.kvGet('tourDone', null) === null) await Tour.offer(tourCtx());
    return true;
  },

  async run() {
    let chosen = null;
    await modal((box, close) => {
      let step = 1;

      const render = () => {
        box.innerHTML = '';
        const head = document.createElement('div');
        head.className = 'kael-modal-head';
        head.innerHTML = `<img src="icons/kael/kael-welcome.png" class="kael-portrait" alt="Kael">`;
        box.appendChild(head);

        const bubble = document.createElement('div');
        bubble.className = 'kael-bubble';
        box.appendChild(bubble);

        if (step === 1) {
          bubble.innerHTML = `<b>${t('kael_welcome_title')}</b><p>${t('kael_welcome_body')}</p>`;
          const next = document.createElement('button');
          next.className = 'btn primary big'; next.textContent = t('kael_continue');
          next.onclick = () => { step = 2; render(); };
          box.appendChild(next);
        } else if (step === 2) {
          bubble.innerHTML = `<p>${t('kael_level_question')}</p>`;
          const grid = document.createElement('div');
          grid.className = 'kael-level-grid';
          for (const tier of LEVEL_TIERS) {
            const cell = document.createElement('button');
            cell.className = 'kael-level-cell';
            cell.style.setProperty('--tier-color', tier.color);
            cell.innerHTML = `
              <span class="kael-level-icon" style="background:${tier.color}">${tier.icon}</span>
              <b>${t('level_' + tier.id + '_name')}</b>
              <span class="kael-level-range">ELO ${tier.min}-${tier.max}${tier.openEnded ? '+' : ''}</span>
              <span class="kael-level-desc">${t('level_' + tier.id + '_desc')}</span>
            `;
            cell.onclick = () => { chosen = tier.id; step = 3; render(); };
            grid.appendChild(cell);
          }
          box.appendChild(grid);
        } else {
          const tier = LEVEL_TIERS.find(x => x.id === chosen);
          bubble.innerHTML = `<b>${t('level_' + chosen + '_name')}</b><p>${kaelRecoText(chosen)}</p>`;
          const done = document.createElement('button');
          done.className = 'btn primary big'; done.textContent = t('kael_start_btn');
          done.onclick = async () => {
            await db.kvSet('onboardingDone', true);
            await db.kvSet('userLevel', chosen);
            await applyStartLevel().catch(e => console.error('[start level]', e));
            close(null);
          };
          box.appendChild(done);
        }
      };
      render();
    });
  },
};

// v366/v369: tapping Kael on Home plays his wave (Adrian's Kling video, green
// keyed out) once. Only on a tap, never by itself. The picture on the card is
// the clip's first frame, and the clip eases back into that same frame, so
// start and end are seamless. The clip is a transparent WebM: Safari draws its
// see-through parts black, so there (and with reduced motion, or if it fails
// to load) he stays still and only talks. Read as a blob, once Home is drawn,
// so a tap plays at once and the service worker's cached copy works offline.
let waveBlob = null;
const canWave = () => !matchMedia('(prefers-reduced-motion: reduce)').matches
  && !/^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent)
  && document.createElement('video').canPlayType('video/webm; codecs="vp9"') !== '';
// v370: phones honour preload="none" strictly, so v369 waited for a
// "loadeddata" that never came and fell back to the old sway (Adrian saw him
// rock side to side). Now the clip is fetched as a blob and handed to the
// video with preload="auto"; a tap plays it, and the clip is shown only once
// its first frame (which is the still) is on screen. No sway any more.
function loadWave() {
  if (!waveBlob && canWave()) {
    waveBlob = fetch('icons/kael/kael-wave3.webm')
      .then(r => r.ok ? r.blob() : Promise.reject(new Error('wave ' + r.status)))
      .then(b => {
        const v = $('home-hello-kael').querySelector('video');
        v.preload = 'auto'; v.src = URL.createObjectURL(b); v.load();
        return v;
      })
      .catch(e => { console.warn('[kael] wave', e); waveBlob = null; return null; });
  }
  return waveBlob || Promise.resolve(null);
}
function kaelWave(k) {
  if (k.classList.contains('waving')) return;   // a second tap only talks
  loadWave().then(v => {
    if (!v) return;
    const done = () => k.classList.remove('waving');
    v.onended = done;
    const show = () => k.classList.add('waving');
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(show);
    else v.addEventListener('playing', show, { once: true });
    try { v.currentTime = 0; } catch { /* not seekable yet: it starts at 0 anyway */ }
    v.play().catch(done);
  });
}

// A carousel picture. Drawn ones have a Marfil light version (<id>-light.webp,
// v338); js/appearance.js swaps every [data-light] picture when the theme
// changes. A season banner (f.img) is the reward itself and has one look.
function newsImg(f) {
  if (f.img) return `<img src="${f.img}" alt="" decoding="async">`;
  const dark = `icons/news/${f.id}.webp`, light = `icons/news/${f.id}-light.webp`;
  return `<img src="${document.body.classList.contains('mode-light') ? light : dark}" data-dark="${dark}" data-light="${light}" alt="" decoding="async">`;
}

// The level picked on the welcome screen sets where the puzzle rating starts
// (js/elo.js startElo). Once per account (startEloDone is synced, so a second
// phone does not add it again), and only while the first 10 rated puzzles are
// not over: a settled rating is never touched (Adrian, 2026-12-09).
async function applyStartLevel() {
  if (await db.kvGet('startEloDone', false)) return;
  const level = await db.kvGet('userLevel', null);
  if (!level) return;
  await db.kvSet('startEloDone', true);
  const next = startElo(level, await db.kvGet('puzzleElo', 1200), await db.kvGet('puzzleAttemptCount', 0));
  if (next == null) return;
  await db.kvSet('puzzleElo', next);
  if (Puzzles.loaded) { Puzzles.elo = next; Puzzles.updateEloBadge(); }
  if (activeScreen === 'home') Home.refresh();
}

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

// Hand a text file to the OS: the native share sheet first (so it can go to
// Files, Drive, WhatsApp, another device…), falling back to a plain download.
// The one path every export in the app uses — a PGN, or the whole-library
// backup — so they all behave identically.
export async function shareTextFile(filename, text, mime = 'application/x-chess-pgn') {
  const file = new File([text], filename, { type: mime });
  if (NATIVE) { await nativeShareFiles([file], filename); return; }   // the Android app's share sheet
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  // fallback: download
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(t('saved'));
}

export function sharePgnText(filename, text) {
  return shareTextFile(filename, text, 'application/x-chess-pgn');
}

// ── shareable stat cards ──────────────────────────────────────────
function wrapCanvasText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', lines = [];
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  const startY = y - (lines.length - 1) * lineHeight / 2;
  lines.forEach((l, i) => ctx.fillText(l, cx, startY + i * lineHeight));
}

function renderStatCard({ emoji, title, subtitle }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000; canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 1000);
  grad.addColorStop(0, '#22201c'); grad.addColorStop(1, '#0f0d0b');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1000, 1000);
  ctx.strokeStyle = '#7fa650'; ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, 952, 952);
  ctx.textAlign = 'center';
  ctx.font = '220px sans-serif';
  ctx.fillText(emoji, 500, 430);
  ctx.fillStyle = '#f0ece6';
  ctx.font = 'bold 64px system-ui, sans-serif';
  wrapCanvasText(ctx, title, 500, 570, 820, 76);
  ctx.fillStyle = '#a99f92';
  ctx.font = '38px system-ui, sans-serif';
  wrapCanvasText(ctx, subtitle, 500, 680, 780, 48);
  ctx.fillStyle = '#7fa650';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('♞ Chess Training Center', 500, 940);
  return canvas;
}

const PIECE_GLYPHS = {
  w: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕', k: '♔' },
  b: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' },
};

function parseFenBoard(fen) {
  return fen.split(' ')[0].split('/').map(row => {
    const cells = [];
    for (const ch of row) {
      if (/\d/.test(ch)) { for (let i = 0; i < Number(ch); i++) cells.push(null); }
      else cells.push({ color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() });
    }
    return cells;
  });
}

// Renders the puzzle position itself (not a "solved!" card) so it can be
// shared before, during, or after solving.
function renderPuzzleCard(puzzle, orientation) {
  const W = 1000, H = 1250;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#22201c'); grad.addColorStop(1, '#0f0d0b');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#7fa650'; ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f0ece6';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(`🧩 ${t('puzzles_title')} · ${puzzle.rating}`, W / 2, 96);

  const toMove = puzzle.fen.split(' ')[1] === 'w' ? 'w' : 'b';
  ctx.fillStyle = '#a99f92';
  ctx.font = '34px system-ui, sans-serif';
  ctx.fillText(`${t(toMove === 'w' ? 'white' : 'black')} ${t('to_move_find')}`, W / 2, 148);

  const boardSize = 800, boardX = (W - boardSize) / 2, boardY = 190, sq = boardSize / 8;
  let rows = parseFenBoard(puzzle.fen);
  if (orientation === 'b') rows = rows.slice().reverse().map(r => r.slice().reverse());

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#e9d5b0' : '#a5713f';
      ctx.fillRect(boardX + c * sq, boardY + r * sq, sq, sq);
    }
  }
  ctx.strokeStyle = '#3a352c'; ctx.lineWidth = 3;
  ctx.strokeRect(boardX, boardY, boardSize, boardSize);

  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2;
  ctx.font = `${Math.round(sq * 0.72)}px 'Segoe UI Symbol', 'DejaVu Sans', sans-serif`;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = rows[r][c];
      if (!piece) continue;
      const glyph = PIECE_GLYPHS[piece.color][piece.type];
      const x = boardX + c * sq + sq / 2, y = boardY + r * sq + sq / 2 + 6;
      ctx.strokeStyle = piece.color === 'w' ? '#1c1a17' : '#f5f1ea';
      ctx.strokeText(glyph, x, y);
      ctx.fillStyle = piece.color === 'w' ? '#f5f1ea' : '#1c1a17';
      ctx.fillText(glyph, x, y);
    }
  }

  ctx.fillStyle = '#7fa650';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('♞ Chess Training Center', W / 2, H - 60);
  return canvas;
}

// One canvas, or several shared together (a class report cut into pages:
// "report.png" becomes "report-1.png", "report-2.png"…).
export async function shareCanvas(canvas, filename) {
  const list = [].concat(canvas);
  const names = list.length === 1 ? [filename] : list.map((_, i) => filename.replace(/\.png$/, `-${i + 1}.png`));
  const blobs = await Promise.all(list.map(c => new Promise(res => c.toBlob(res, 'image/png'))));
  const files = blobs.map((b, i) => new File([b], names[i], { type: 'image/png' }));
  if (NATIVE) { await nativeShareFiles(files, filename); return; }
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  blobs.forEach((blob, i) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = names[i];
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
  toast(t('saved'));
}

export async function shareStatCard(cardOpts, filename) {
  const canvas = renderStatCard(cardOpts);
  const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
  const file = new File([blob], filename, { type: 'image/png' });
  if (NATIVE) { await nativeShareFiles([file], filename); return; }
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(t('saved'));
}

function headersFromPgn(pgnText) {
  const h = {};
  const re = /^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm;
  let m;
  while ((m = re.exec(pgnText)) !== null) h[m[1]] = m[2];
  return h;
}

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

// ═════════════════════ REMINDER INVITATION ═════════════════════
// Kael asks once whether to switch the daily reminder on, so nobody has to find
// it in Settings. Once more a week after a "Not now", then never; the rule is
// js/remind-invite.js. The phone's own permission question comes only from the
// Yes button, through Notifications.enable() — there is no second way to subscribe.
// Spec: docs/superpowers/specs/2026-10-09-reminder-invitation-design.md
export const RemindInvite = {
  owed: false,     // a day was credited in this session and nobody was asked yet
  showing: false,

  // Finishing something is a pause, so ask shortly after — and again once a
  // streak celebration or a badge card has had its turn. A move on a live
  // board is not a pause.
  owe(midGame) {
    if (KaelQuotes.silent) return;   // v285: silence mode, no invitation
    this.owed = true;
    if (!midGame) for (const ms of [1800, 7000, 15000]) this.soon(ms);
  },

  soon(ms = 600) {
    if (this.owed) setTimeout(() => this.maybe().catch(e => console.warn('[remind] invite', e)), ms);
  },

  kael(text, buttons) {
    return modal((box, close) => {
      // Kael as the reminder itself shows him (icons/notif/, the art made for it).
      box.innerHTML = `<div class="kael-modal-head"><img src="icons/notif/daily.png" class="kael-portrait" alt="Kael" style="width:110px;"></div><p>${esc(text)}</p>`;
      const row = document.createElement('div'); row.className = 'row';
      buttons.forEach(([label, onTap], i) => {
        const b = document.createElement('button');
        b.className = i ? 'btn' : 'btn primary'; b.textContent = label;
        b.onclick = () => close(onTap());
        row.append(b);
      });
      box.append(row);
    });
  },

  async maybe() {
    if (!this.owed || this.showing) return;
    const busy = Rush.running || CoordUI.running || PulsoMatch.holds() || Date.now() < Streak.celebratingUntil
      || !!BadgeCard.current || BadgeCard.queue.length > 0 || $('modal-root').childElementCount > 0;
    const asks = +(await db.kvGet('remindAskCount', 0));
    const lastAsk = +(await db.kvGet('remindAskLast', 0));
    if (this.showing || !shouldInvite({ owed: this.owed, state: Notifications.state(), asks, lastAsk,
      now: Date.now(), online: navigator.onLine, busy })) return;
    this.showing = true;
    this.owed = false;
    await db.kvSet('remindAskCount', asks + 1);
    await db.kvSet('remindAskLast', Date.now());
    const h = hourLabel(Notifications.hour);
    // enable() is called INSIDE the tap: the permission prompt needs the gesture.
    const result = await this.kael(t('remind_invite_text').replace('{h}', h), [
      [t('remind_invite_yes'), () => { db.kvSet('remindAskCount', MAX_ASKS); return Notifications.enable(); }],
      [t('remind_invite_no'), () => null],
    ]);
    this.showing = false;
    Notifications.profileRow();
    if (result === 'on') toast(t('remind_invite_done').replace('{h}', h), 4000);
    else if (result === 'denied' || result === 'failed') await this.kael(t(Notifications.hintKey()), [[t('remind_invite_ok'), () => null]]);
    // Swiped the phone's question away, or the first "Not now".
    else if (result || asks === 0) toast(t('remind_invite_later'), 3200);
  },
};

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
async function puzzleOfDay(playerElo, { onlyItsBand = false } = {}) {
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

// ═════════════════════ HOME ("Inicio") ═════════════════════
// The screen the app opens on (#screen-home): Kael's one line and the "Hoy"
// card. It is drawn only from what is already on the phone, so it never waits.
// Which sentence Kael says is decided in js/home.js; the two mission rows in
// the card are DailyMissions.render()'s. The two boards (the puzzle of the day
// and "Descubre") are a step of their own, drawBoards(), after render().
export const Home = {
  init() {
    $('home-puzzle-btn').onclick = () => DailyMissions.goPuzzle();
    $('home-puzzle-board').onclick = () => DailyMissions.goPuzzle();
    $('home-discover-btn').onclick = () => this.goDiscover();
    $('home-discover-board').onclick = () => this.goDiscover();
    $('home-new-track').onclick = e => {
      if (Date.now() - this.newsSwiped < 400) return;   // the end of a swipe is not a tap
      const s = e.target.closest('.news-card');
      if (s) this.openNew(this.news[+s.dataset.i]);
    };
    // v304 (Adrian: "the swipe in the carousel is not working"): a sideways
    // drag on the carousel follows the finger and turns the card; a short
    // one springs back. Up and down still scroll the page (touch-action pan-y).
    // v305 (Adrian: "still not working"): the drag is caught on the whole stage,
    // arrows included. The arrows cover the picture's sides, right where a thumb
    // starts a swipe, and a drag that began on one used to do nothing.
    {
      const vp = $('home-new-viewport'), tr = $('home-new-track'), stage = vp.parentElement;
      let g = null;
      stage.addEventListener('pointerdown', e => {
        if (!e.isPrimary || this.news.length < 2) return;
        g = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null, w: vp.clientWidth || 1 };
      });
      stage.addEventListener('pointermove', e => {
        if (!g || e.pointerId !== g.id) return;
        const dx = e.clientX - g.x, dy = e.clientY - g.y;
        if (!g.axis) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
          g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
          if (g.axis === 'y') { g = null; return; }
          this.stopNews();
          tr.style.transition = 'none';
          try { stage.setPointerCapture(e.pointerId); } catch { /* fine without */ }
        }
        tr.style.transform = `translateX(calc(-${this.newsAt * 100}% + ${dx}px))`;
      });
      const end = e => {
        if (!g || e.pointerId !== g.id) return;
        const dx = e.clientX - g.x, moved = g.axis === 'x';
        g = null;
        if (!moved) return;
        tr.style.transition = '';
        this.newsSwiped = Date.now();
        const turn = e.type === 'pointerup' && Math.abs(dx) > 50 ? (dx < 0 ? 1 : -1) : 0;
        this.showNews(this.newsAt + turn);
      };
      stage.addEventListener('pointerup', end);
      stage.addEventListener('pointercancel', end);
    }
    $('home-new-prev').onclick = () => { if (Date.now() - this.newsSwiped >= 400) this.showNews(this.newsAt - 1); };
    $('home-new-next').onclick = () => { if (Date.now() - this.newsSwiped >= 400) this.showNews(this.newsAt + 1); };
    $('home-new-dots').onclick = e => {
      const d = e.target.closest('.home-new-dot');
      if (d) this.showNews(+d.dataset.i);
    };
    // The time stops while the app is in the background and starts again after.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopNews(); else if (activeScreen === 'home') this.startNews();
    });
    $('profile-missions-row').onclick = () => showScreen('home');
    // v310: Kael's welcome card.
    $('home-hello-chips').onclick = e => {
      const k = e.target.closest('.hh-chip')?.dataset.go;
      if (k === 'puzzle') DailyMissions.goPuzzle();
      else if (k === 'opening') showScreen('trainer');
      else if (k) showScreen(k);   // play, challenges, plan
    };
    $('home-hello-kael').onclick = () => {
      const k = $('home-hello-kael');
      kaelWave(k);
      if ($('kael-bubble').classList.contains('show')) KaelQuotes.hide();
      else KaelQuotes.show(KaelQuotes.pick(), 6000, true);
    };
    $('home-next-list').onclick = e => {
      const row = e.target.closest('.home-row');
      if (row) this.goNext(this.nextRows[+row.dataset.i]);
    };
    // A homework arrives, is seen, or goes with the account (Students.paintDot).
    // The same signal brings the teachers' news slide once the lists are in.
    Students.onHomework = () => { if (activeScreen === 'home') { this.drawNext(); this.drawNew(); } };
  },

  async render() {
    const done = missionsDone(DailyMissions.done);
    $('home-today-chip').textContent = `${done} / 3`;
    $('home-today-chip').style.setProperty('--p', Math.round(done / 3 * 100));   // v309: the ring
    const btn = $('home-puzzle-btn');
    const solved = !!DailyMissions.done.puzzle;
    btn.textContent = t(solved ? 'home_solved' : 'home_solve');
    btn.classList.toggle('done', solved);
    this.renderHello(done);
  },

  // v310: Kael's welcome card at the top of Home (Adrian's design "B"): his
  // greeting, the line about the streak (kaelLine in js/home.js), and two
  // shortcuts (welcomeChips). Tapping him makes him talk, as his corner does.
  async renderHello(done) {
    const [bestStreak, bestMissions, profileName] = await Promise.all([
      db.kvGet('bestStreak', 0), db.kvGet('bestDailyMissionStreak', 0), db.kvGet('profileName', ''),
    ]);
    const line = kaelLine({
      streak: Streak.count, pending: Streak.isPending(), bestStreak: +bestStreak || 0,
      done, everMission: +bestMissions > 0,
      name: Auth.user ? greetName(profileName, Auth.user.displayName) : '',
      hour: new Date().getHours(),
    });
    $('home-hello-title').textContent = line.greet
      ? t('home_hi_' + line.greet.part).replace('{name}', line.greet.name) : t('home_hi_anon');
    $('home-hello-line').textContent = line.rule === 'pending' || line.rule === 'counted'
      ? tn('home_line_' + line.rule, line.n) : t('home_line_' + line.rule);
    // v369: no face swap here any more: the still is the wave clip's own first
    // frame, so a tap starts the wave without a jump (Adrian, 2026-12-15).
    setTimeout(loadWave, 1200);   // after Home is on screen
    const chips = welcomeChips(DailyMissions.done);
    const html = chips.map((k, i) => `<button type="button" class="hh-chip${i ? ' alt' : ''}" data-go="${k}">${esc(t('home_chip_' + k))}</button>`).join('');
    if ($('home-hello-chips').innerHTML !== html) $('home-hello-chips').innerHTML = html;
  },

  // All of Home again: on entering it, when the account or the day changes
  // under it, and when the app comes back to the front. "Descubre" keeps its
  // pick through every one of these (drawDiscover only throws when it has none).
  refresh() {
    this.render();
    this.drawNew();
    this.drawNext();
    this.drawBoards();
    Torneos.paintHome();   // v305: the "live now" strip, when a top event is being played
    Transfer.paintHome().catch(e => console.error('[transfer]', e));   // v399: data left behind in Chrome by app 1.x
  },

  // ── "¡Nuevo!": a carousel of the features not tried yet (js/new-features.js) ──
  // One slide per feature, turning every SLIDE_MS while Home is in view; the
  // active dot fills up as its time runs (the timer). An arrow or a dot moves
  // by hand and starts the time again.
  news: [],
  newsAt: 0,
  newsTimer: null,
  async drawNew() {
    // A teacher is anyone with a class group or a student (js/students.js).
    const teacher = !!(Students.asTeacher?.length || Students.groups?.length);
    const today = todayStr(), season = activeSeason(today);
    const list = pickNews(NEWS, { teacher, season });
    // A season card says how many days are left (its own text key holds {d}).
    const text = f => t(`news_${f.id}_text`).replace('{d}', f.season ? daysLeft(f.season, today) : '');
    const ids = list.map(f => f.id).join();
    const card = $('home-new');
    card.classList.toggle('hidden', !list.length);
    if (!list.length) { this.news = []; this.stopNews(); return; }
    // Redrawn only when the set changed, so a slide is never jerked back to 1.
    if (ids !== this.news.map(f => f.id).join()) {
      this.news = list;
      this.newsAt = Math.min(this.newsAt, list.length - 1);
      $('home-new-track').innerHTML = list.map((f, i) =>
        `<button class="news-card" type="button" data-i="${i}" role="group" aria-label="${i + 1} / ${list.length}: ${esc(t(`news_${f.id}_title`))}">` +
        `<span class="news-img">${newsImg(f)}` +
        (f.sample ? `<span class="news-sample">${esc(t('news_sample'))}</span>` : '') + `</span>` +
        `<span class="news-body"><span class="news-tag hue-${f.hue}">${esc(t(f.tag))}</span>` +
        `<span class="news-cta hue-${f.hue}">${esc(t(`news_${f.id}_btn`))} →</span>` +
        `<b class="news-title">${esc(t(`news_${f.id}_title`))}</b>` +
        `<span class="news-text">${esc(text(f))}</span></span>` +
        `<span class="news-timer"><i class="hue-${f.hue}"></i></span></button>`).join('');
      $('home-new-dots').innerHTML = list.map((f, i) =>
        `<button class="home-new-dot" type="button" data-i="${i}" aria-label="${esc(t(`news_${f.id}_title`))}"></button>`).join('');
      card.classList.toggle('single', list.length < 2);
    }
    this.showNews(this.newsAt);
  },
  newsSwiped: 0,
  showNews(i) {
    const n = this.news.length;
    if (!n) return;
    this.newsAt = (i + n) % n;
    $('home-new-track').style.transform = `translateX(-${this.newsAt * 100}%)`;
    const cards = $('home-new-track').querySelectorAll('.news-card');
    cards.forEach((s, k) => {
      s.setAttribute('aria-hidden', String(k !== this.newsAt));
      s.tabIndex = k === this.newsAt ? 0 : -1;
      s.classList.remove('on');
    });
    $('home-new-dots').querySelectorAll('.home-new-dot').forEach((d, k) => d.classList.toggle('on', k === this.newsAt));
    // The timer bar restarts on the card now showing: off, a frame, back on.
    void $('home-new-track').offsetWidth;
    if (n > 1) cards[this.newsAt]?.classList.add('on');
    this.startNews();
  },
  startNews() {
    this.stopNews();
    if (this.news.length < 2 || activeScreen !== 'home' || document.hidden) return;
    this.newsTimer = setTimeout(() => this.showNews(this.newsAt + 1), NEWS_SLIDE_MS);
  },
  stopNews() { clearTimeout(this.newsTimer); this.newsTimer = null; },
  // Where each card leads. The cards stay whatever the player does there.
  openNew(f) {
    if (!f) return;
    this.stopNews();
    // Profile draws itself after it opens: wait for the card, then bring it up.
    const toProfile = id => {
      showScreen('profile');
      const go = (tries = 0) => {
        const el = $(id);
        Profile.reveal(el);
        if (el && !el.classList.contains('hidden') && el.offsetHeight) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        else if (tries < 20) setTimeout(() => go(tries + 1), 150);
      };
      go();
    };
    if (f.id === 'survival') openPuzzleMode('survival');
    else if (f.id === 'activity') toProfile('profile-activity');
    else if (f.id === 'wall') Wall.open();
    else if (f.id === 'restore') toProfile('profile-streak-ladder');
    else if (f.id === 'guess') Guess.open();
    else if (f.id === 'egrush') Rush.openIntro('endgames');
    else if (f.id === 'minigames') showScreen('minigames');
    else if (f.id === 'rewards') { showScreen('profile'); setTimeout(() => Profile.setTab('trophy'), 200); }
    else if (f.id === 'scan') showScreen('scan');
    else if (f.id === 'plan') WeekPlan.open();
    // The tab restores the last view as it opens: make that view "My tree".
    else if (f.id === 'tree') db.kvSet('trainerView', 'tree').then(() => { showScreen('trainer'); OpeningLib.setView('tree'); });
    else if (f.id === 'report') Report.openPlay('home');
    else if (f.id === 'explain') { showScreen('analysis'); toast(t('news_explain_how'), 4500); }
    else if (f.id === 'silence') openSettings();
    else if (f.id === 'myproblems') showScreen('students');
    else if (f.id === 'review' || f.id === 'spaced') {
      // Nothing missed yet: to Puzzles, saying a miss will be kept to replay.
      db.kvGet('puzzleMistakes', []).then(m => { if (m?.length) Puzzles.startReview(); else { showScreen('puzzles'); toast(t('news_review_none'), 4000); } });
    }
    else if (f.id === 'teachers') showScreen('students');
    else if (f.id === 'challenges' || f.season) showScreen('challenges');
    else if (f.id === 'torneos') { Torneos.view = 'list'; showScreen('torneos'); }
  },

  // ── "Tu entrenamiento": homework, book, game ──
  // A step after render(): two small reads of the phone's own database (the
  // books, the last game) and what Students already holds. No server, no
  // engine. The three slots, and whether each is the thing to continue or an
  // invitation to start it, is homeBlock() in js/home.js. The block is
  // replaced only when what it shows has changed, so coming back to Home
  // moves nothing under a finger; an invitation becomes the real row on the
  // next draw after the thing was done (refresh() below, Students.onHomework).
  nextRows: [],
  nextHtml: null,
  nextRun: 0,
  async drawNext() {
    const run = ++this.nextRun;
    const [books, last] = await Promise.all([
      db.listBookSummaries().catch(() => []),
      db.pageHistory({ count: 1 }).catch(() => ({ items: [] })),
    ]);
    if (run !== this.nextRun) return;   // a later call is on its way
    const block = homeBlock({
      homework: Students.homework, seen: Students.hwSeen,
      book: books[0] || null, game: last.items[0] || null,
      signedIn: !!Auth.user, links: Students.asStudent, teaching: Students.hasStudents(),
    });
    this.nextRows = block.rows;
    const head = t('home_next');
    const rows = block.rows.map((row, i) => this.nextRowHtml(row, i)).join('');
    if (head + rows === this.nextHtml) return;
    this.nextHtml = head + rows;
    $('home-next-head').textContent = head;
    $('home-next-list').innerHTML = rows;
  },

  // One row: the icon of the screen it opens (the menu's own drawing), a title
  // and one grey line, in the words that screen itself uses. An empty slot is
  // the same row as an invitation: what to start, and a button in place of the
  // arrow (the whole row takes the tap, as for the others).
  nextRowHtml(row, i) {
    const it = row.item;
    let ico, title, sub, pill = '', go = '', tile = '', prog = '';
    if (row.invite) {
      ico = { homework: 'students', book: 'read', game: 'play' }[row.type];
      if (row.type === 'homework') {
        const why = row.invite;
        const who = why === 'pending' ? Students.who(row.link.teacherUid).profileName : '';
        title = why === 'pending' ? (who && who !== '?' ? t('home_inv_hw_pending').replace('{n}', who) : t('home_inv_hw_pending_anon'))
          : why === 'idle' || why === 'teaching' ? t('home_inv_hw_' + why) : t('home_inv_hw');
        sub = t('home_inv_hw_' + why + '_sub');
        go = t(why === 'signedout' ? 'home_inv_signin' : 'home_inv_open');
      } else {
        title = t('home_inv_' + row.type); sub = t('home_inv_' + row.type + '_sub');
        go = t(row.type === 'book' ? 'home_inv_add' : 'tab_play');
      }
    } else if (row.type === 'homework') {
      const who = Students.who(it.teacherUid);
      ico = 'students'; title = it.title;
      sub = [t('hw_title'), Students.hwSub(it, who.profileName === '?' ? null : who),
        row.count > 1 ? t('home_hw_open').replace('{n}', row.count) : ''].filter(Boolean).join(' · ');
      if (row.isNew) pill = `<span class="hw-new">${esc(t('hw_card_new'))}</span>`;
    } else if (row.type === 'book') {
      ico = 'read'; title = it.name;
      sub = t('tab_read') + ' · ' + t('read_page_of').replace('{p}', it.page || 1).replace('{n}', it.pageCount || '?');
      // v308: the book's own cover as its tile, and how far through it is.
      if (it.cover) tile = `<img src="${esc(it.cover)}" alt="">`;
      if (it.pageCount) prog = `<i class="home-row-prog"><b style="width:${Math.min(100, Math.round((it.page || 1) / it.pageCount * 100))}%"></b></i>`;
    } else {
      const { white, black } = History.namesFor(it);
      ico = 'play'; title = `${white} – ${black} · ${History.displayResult(it)}`;
      sub = [t('history_end_' + it.endReason), `${it.moveCount} ${tn('history_moves', it.moveCount)}`, History.formatWhen(it.playedAt)].join(' · ');
    }
    const svg = document.querySelector(`#tabbar button[data-screen="${ico}"] svg`)?.outerHTML || '';
    return `<button class="list-item home-row${row.invite ? ' invite' : ''}" type="button" data-i="${i}" data-type="${row.type}"${row.invite ? ` data-invite="${row.invite}"` : ''}><span class="home-row-ico${tile ? ' has-cover' : ''}">${tile || svg}</span>` +
      `<span class="home-row-text"><b>${esc(title)}</b><span class="sub">${esc(sub)}</span>${prog}</span>${pill}` +
      (go ? `<span class="home-row-go">${esc(go)}</span>` : '<span class="home-row-arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span>') + '</button>';
  },

  goNext(row) {
    if (!row) return;
    // An invitation opens the tab where that thing is started; signed out,
    // Students is its own sign-in page.
    if (row.invite) showScreen({ homework: 'students', book: 'read', game: 'play' }[row.type]);
    else if (row.type === 'homework') showScreen('students');
    // That book, at its saved page: Read opens the one named on entering.
    else if (row.type === 'book') { Read.openOnEnter(row.item.id); showScreen('read'); }
    // As Play's history opens a game: its moves, in Analysis.
    else History.openGame(row.item);
  },

  // ── the two boards ──
  // Drawn after render(), never inside it. "Descubre" costs nothing (the
  // endgames are in memory, an opening is a few moves); the puzzle of the day
  // needs one whole puzzle file, so its board is asked for only once the page
  // has been painted and fills in when the file has come.
  pick: null,       // "Descubre": { kind, index }, thrown once each time the app is opened
  puzzle: null,     // the puzzle on the "Hoy" board: { id, placement, side, last }

  drawBoards() {
    this.drawDiscover();
    this.paintPuzzle();
    if (activeScreen === 'home') this.loadPuzzle();
  },

  async loadPuzzle() {
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const p = await puzzleOfDay(await db.kvGet('puzzleElo', 1200), { onlyItsBand: true });
    this.puzzle = null;
    if (p) {
      // What the Puzzles screen shows once it has settled (Puzzles.loadPuzzle):
      // the puzzle's first move is the opponent's, so the position to solve is
      // the one after it, seen from the side of the player, who moves next.
      const chess = new Chess(p.fen);
      const side = chess.turn() === 'w' ? 'b' : 'w';
      let last = null;
      try { const m = chess.move(uciToMove(p.moves[0])); last = { from: m.from, to: m.to }; } catch {}
      this.puzzle = { id: p.id, placement: chess.fen().split(' ')[0], side, last };
    }
    this.paintPuzzle();
  },

  // With no puzzle (the file has not come, or cannot: offline) there is no
  // board and no empty box, and the row is title and button as before.
  paintPuzzle() {
    const p = this.puzzle, board = $('home-puzzle-board');
    board.classList.toggle('hidden', !p);
    board.parentElement.classList.toggle('has-board', !!p);
    board.setAttribute('aria-label', t('home_puzzle_title'));
    board.innerHTML = p ? miniBoardHtml(p.placement, { flipped: p.side === 'b', last: p.last }) : '';
    $('home-puzzle-side').textContent = p ? t('home_to_move_' + p.side) : '';
  },

  drawDiscover() {
    this.pick ??= discoverPick(Math.random(), ENDGAMES.length);
    const lang = getLang(), endgame = this.pick.kind === 'endgame';
    let placement, flipped = false, name, sub;
    if (endgame) {
      const pos = ENDGAMES[this.pick.index];
      placement = pos.fen.split(' ')[0];
      flipped = practiceColor(pos) === 'b';   // the way the study itself faces
      name = pos.name[lang];
      sub = t('home_discover_endgame_q') + (pos.subtitle ? ' ' + pos.subtitle[lang] : '');
    } else {
      const [n, moves] = HOME_OPENINGS[this.pick.index];
      const chess = new Chess();
      for (const san of moves.split(' ')) chess.move(san);
      placement = chess.fen().split(' ')[0];
      name = n;
      sub = t('home_discover_opening_q') + ' ' + numbered(moves);
    }
    $('home-discover-kind').textContent = t('home_kind_' + this.pick.kind);
    const board = $('home-discover-board');
    board.innerHTML = miniBoardHtml(placement, { flipped });
    board.setAttribute('aria-label', name);
    $('home-discover-name').textContent = name;
    $('home-discover-sub').textContent = sub;
    $('home-discover-btn').textContent = t(endgame ? 'home_discover_learn' : 'home_discover_play');
  },

  // An endgame: Learn, with that study open, and its own Back leading to the
  // list it belongs to. An opening: Openings, with the library's own Study
  // question for that line (the library is loaded here, not before).
  goDiscover() {
    const p = this.pick;
    if (!p) return;
    if (p.kind === 'endgame') {
      const pos = ENDGAMES[p.index];
      showScreen('endgame');
      Endgame.category = pos.category;
      Endgame.openPosition(pos);
    } else OpeningLib.studyLine(...HOME_OPENINGS[p.index]);
  },
};

// The player's own calendar day, not UTC. toISOString() rolls over at 19:00 in
// Panama, so an evening session used to be filed under tomorrow — you could
// keep a streak alive on a day you never opened the app, and lose one on a day
// you did. Everything else that needs a date derives from this one function —
// monthStr() slices it, and the PGN Date header reformats it — so there is a
// single place where "what day is it" is decided.
// 'YYYY-MM-DD' → a short local date ("5 dic"), for the review messages (v284).
function fmtDay(day) {
  if (!day) return '';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(getLang() === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short' });
}
export function todayStr() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
// 'YYYY-MM' — the season key for the monthly leaderboards.
export function monthStr() { return todayStr().slice(0, 7); }

// Appends (or updates today's) point to a dated ELO history array kept in kv.
export async function recordEloHistory(key, value) {
  const hist = await db.kvGet(key, []);
  const today = todayStr();
  const last = hist[hist.length - 1];
  if (last && last.date === today) last.value = Math.round(value);
  else hist.push({ date: today, value: Math.round(value) });
  while (hist.length > 400) hist.shift();
  await db.kvSet(key, hist);
}

// ═════════════════════ tabs ═════════════════════

// v294: the label of Analysis's way back, by the screen it was opened from.
const BACK_LABEL = { puzzles: 'ana_back_puzzle', play: 'ana_back_play', trainer: 'ana_back_trainer', calc: 'ana_back_calc', guess: 'ana_back_guess' };
const SCREENS = ['guess', 'plan', 'challenges', 'torneos', 'report', 'home', 'analysis', 'base', 'play', 'read', 'trainer', 'pzhub', 'puzzles', 'setup', 'endgame', 'profile', 'leaderboard', 'wall', 'public-profile', 'friends', 'friends-leaderboard', 'friends-blocked', 'masterclass', 'rush', 'survival', 'pulso', 'blind', 'calc', 'students', 'simul', 'minigames', 'scan'];
// Starts as Home (HOME_SCREEN below), the base of the Back stack, so the
// showScreen('home') that ends main() adds no history entry of its own.
export let activeScreen = 'home';

export function showScreen(name) {
  const prev = activeScreen;
  // A Pulso match in play is not walked out of by accident: the menu, a swipe
  // and the back gesture all get "Leave? You will lose this Pulso." first, and
  // PulsoMatch comes back here if the answer is yes. A back gesture has
  // already taken its history entry, so that entry is put back.
  if (prev === 'pulso' && name !== 'pulso' && PulsoMatch.leaving(name)) {
    if (poppingTab) { try { history.pushState({ tab: prev }, ''); tabStack.push(prev); } catch {} }
    return;
  }
  activeScreen = name;
  Streak.checkDay();
  for (const s of SCREENS) $('screen-' + s).classList.toggle('hidden', s !== name);
  $('scan-full')?.classList.add('hidden');   // v385: the scanned photo full screen
  document.querySelectorAll('#tabbar button').forEach(b =>
    b.classList.toggle('on', b.dataset.screen === name));
  // Profile is not in the drawer: its light is the ring on the top bar's
  // avatar, on for Profile and every screen reached from it.
  $('btn-profile')?.classList.toggle('on', MENU_AREA[name] === 'profile');
  // v307: Kael is in the corner on Home too (no more line at its top).
  if (name === 'home') Home.refresh();
  // Every screen scrolls in the same <main>. Home is the long one, and its rows
  // and "Descubre" are tapped from far down it: what they open starts at its top.
  if (prev === 'home' && name !== 'home') document.querySelector('main').scrollTop = 0;
  if (name !== 'analysis') Analysis.pauseEngine();
  if (name !== 'endgame') { engine.stop(); Endgame.engineOn = false; }
  if (name === 'base') Base.refresh();
  // Leaving Read closes the open book — rendered PDF pages hold real memory — but
  // REMEMBERS it (closeBook(true)) so re-entering reopens it at its page instead
  // of dumping the user on the shelf (e.g. after long-press → Setup → back).
  if (name === 'read') Read.onEnter(); else Read.closeBook(true);
  if (name === 'trainer') { Trainer.refreshBases(); OpeningLib.onEnter(); }
  if (name === 'puzzles') Puzzles.ensureLoaded();
  if (name === 'pzhub') PzHub.render();
  if (name === 'home') { WeekPlan.paintHome(); Challenges.paintHome(); PlanNotes.paintHome(); }
  if (name === 'challenges') Challenges.onEnter();
  if (name === 'torneos') Torneos.onEnter();
  if (name === 'scan') Scan.onEnter();
  if (name === 'plan') { WeekPlan.onEnter(); PlanNotes.paint(); }
  if (name === 'rush' || name === 'survival' || name === 'blind') paintModeStats(name);
  if (name === 'play') Play.drawRecent?.();
  if (name === 'endgame') Endgame.ensureLoaded();
  if (name === 'profile') Profile.refresh();
  if (name === 'students') Students.onEnter();
  // Starts the teacher's simul listener on its screen and stops it off it.
  SimulUI.onScreen(name);
  if (name !== 'blind') Blind.cleanup();
  if (name !== 'puzzles') { Puzzles.disarmCheckin(); Puzzles.board?.clearPremove(); }
  // Leaving the Rush screen ends the run. Without this the clock kept ticking
  // on a hidden board and the run "finished" while the player was elsewhere.
  if (name !== 'rush') Rush.stop();
  if (name !== 'survival') Survival.stop();
  if (name !== 'home') Home.stopNews();
  // The same for a Coordinates run in Learn: its clock does not outlive the screen.
  if (name !== 'endgame') CoordUI.stop();
  // v380: Mini-games (Play tab). Coordinates opened from there lights Mini-games
  // (setMenuArea in js/coord-ui.js) until another screen is opened.
  if (name !== 'endgame') MENU_AREA.endgame = 'endgame';
  if (name === 'minigames') MiniGames.onEnter(); else MiniGames.stop();
  // The same for a Pulso board. The match itself goes on without this phone:
  // either it was just forfeited (above), or it was already over.
  if (name !== 'pulso') PulsoMatch.stop();
  if (name === 'pulso') PulsoUI.onEnter();
  if (name === 'calc') CalcUI.onEnter();
  if (MENU_AREA[name] === 'puzzles') syncPuzzleModeSeg(name);
  if (name !== prev) pushTabHistory(name);
  updateTabMenu();
  RemindInvite.soon();
  setTimeout(() => Awake.sync(), 400);
}

// ── tab history & swipe navigation ─────────────────────────────────────────
// Home ("Inicio") is home. Every move to a different screen also pushes an entry into
// the browser history, so the Android back gesture arrives here as a popstate
// and walks back through the screens the user actually visited instead of
// closing the app on the first swipe. Once the stack is back down to Home
// none of our entries are left, so the next system back exits — the behaviour
// Android users expect from a home screen.
const HOME_SCREEN = 'home';
const tabStack = [HOME_SCREEN];
let poppingTab = false;

// v297 (Adrian): Home resets Back. Arriving at Home by any way but Back
// rewinds our history entries to the first one, so Back walks the screens
// since the last visit to Home, and then stops (the next system back exits).
let rewinding = false;
function pushTabHistory(name) {
  if (poppingTab) return;
  if (name === HOME_SCREEN) {
    const n = tabStack.length - 1;
    tabStack.length = 1;
    if (n > 0) { rewinding = true; try { history.go(-n); } catch { rewinding = false; } }
    return;
  }
  // Only mirror the stack once the history entry really exists, so the two can
  // never drift apart if pushState is refused (file:// and friends).
  try { history.pushState({ tab: name }, ''); } catch { return; }
  tabStack.push(name);
}

window.addEventListener('popstate', () => {
  if (rewinding) { rewinding = false; return; } // Home's rewind landing
  // Our own history.back() from closeMenu — swallow it, then run any navigation
  // a tapped destination deferred so its entry replaces the menu's.
  if (closingMenu) {
    closingMenu = false;
    if (pendingNav) { const n = pendingNav; pendingNav = null; openFromMenu(n); }
    return;
  }
  // Android back with the menu open closes the menu and nothing else.
  if (menuOpen) { closeMenu(true); return; }
  for (let i = openModals.length - 1; i >= 0; i--) if (!openModals[i].back.isConnected) openModals.splice(i, 1);
  // v349: an entry made for a level or a dialog (syncInner): Back takes it and
  // climbs one step. Nothing is pushed back, so no entry is ever left that
  // Chrome would skip. A stale one (its level already left) passes Back on.
  if (tabStack.length > 1 && tabStack[tabStack.length - 1] === INNER) {
    tabStack.pop();
    if (openModals.length) openModals[openModals.length - 1].close(null);
    else if (!innerBack() && tabStack.length > 1) history.back();
    return;
  }
  // The older way, for a level or dialog that has no entry of its own: close
  // or climb it and put the entry back.
  if (openModals.length) {
    openModals[openModals.length - 1].close(null);
    if (tabStack.length > 1) { try { history.pushState({ tab: topScreen() }, ''); } catch {} }
    return;
  }
  if (tabStack.length > 1 && innerBack()) {
    try { history.pushState({ tab: topScreen() }, ''); } catch {}
    return;
  }
  if (tabStack.length <= 1) return; // nothing of ours left — the system back exits
  tabStack.pop();
  poppingTab = true;
  try { showScreen(topScreen()); } finally { poppingTab = false; }
});

// v344 (Adrian, 2026-12-10): Back steps up one level inside a screen, the way
// the screen's own back button does, by pressing that button. Per screen, its
// level buttons deepest first, each with how deep its level is; only the one
// on show counts (a hidden view's button has no offsetParent). Step-back
// buttons that move along a line (the walk-throughs' ◀) are not levels.
const INNER_BACK = {
  read: { '#read-back': 2, '#read-folder-back': 1 },
  endgame: { '#endgame-back-pos': 3, '#endgame-back-cat': 2, '#endgame-back-sections': 1, '#learn-back-lessons': 2, '#learn-back-cat': 1,
    '#coord-back': 1, '#stage-back': 2, '#stage-back-list': 1 },
  trainer: { '#tree-p-back': 2, '#lib-preview-back': 2, '#trainer-back': 1, '#lib-opening-back': 1 },
  base: { '#base-back': 1 },
  torneos: { '#tr-back': 1 },
  students: { '#cls-back': 1 },
  guess: { '#guess-back': 1 },
  play: { '#play-back': 1 },
};
function levelButton() {
  for (const [sel, depth] of Object.entries(INNER_BACK[activeScreen] || {})) {
    const b = document.querySelector(sel);
    if (!b || !b.offsetParent || b.disabled) continue;
    // Guess: its Back leaves the screen when no game is open.
    if (b.id === 'guess-back' && $('guess-play').classList.contains('hidden')) continue;
    return { b, depth };
  }
  return null;
}
function innerBack() {
  const l = levelButton();
  if (l) l.b.click();
  return !!l;
}

// v349 (Adrian: Back in the Endgames lists left the app). Android does not
// count the back gesture as a tap, and Chrome skips, on the next Back, an entry
// the page left by pushing a new one without a tap — so climbing a level and
// pushing the entry back made the second Back close the app. Now every level
// and dialog gets its own entry right after the tap that opened it, and Back
// only ever takes entries away. INNER marks those entries in tabStack.
const INNER = '>';
function topScreen() {
  for (let i = tabStack.length - 1; i >= 0; i--) if (tabStack[i] !== INNER) return tabStack[i];
  return HOME_SCREEN;
}
function innerCount() {
  let k = 0;
  for (let i = tabStack.length - 1; i > 0 && tabStack[i] === INNER; i--) k++;
  return k;
}
function syncInner() {
  if (menuOpen || rewinding || closingMenu || poppingTab || topScreen() !== activeScreen) return;
  const want = (levelButton()?.depth || 0) + openModals.filter(m => m.back.isConnected).length;
  const have = innerCount();
  if (want > have) {
    for (let i = have; i < want; i++) {
      try { history.pushState({ tab: activeScreen, inner: true }, ''); } catch { return; }
      tabStack.push(INNER);
    }
  } else if (want < have) {
    tabStack.length -= have - want;
    rewinding = true;
    try { history.go(want - have); } catch { rewinding = false; }
  }
}
document.addEventListener('click', () => setTimeout(syncInner, 350));

// v315: a screen's own Back button passes where to go when there is no
// history left (the screen was the first one opened).
export function goBackTab(fallback) {
  // The screen's own level entries go with it, in the same step.
  const k = innerCount();
  if (tabStack.length - k > 1) {
    tabStack.length -= k;
    history.go(-(k + 1)); // the popstate handler above does the work
  } else if (fallback) showScreen(fallback);
}

// ── menu drawer ─────────────────────────────────────────────────────────────
// The nine destinations (Home first) live in #tabbar, a drawer that slides in from the left
// when #tabmenu-btn (☰, top-left) is tapped; the top bar's title names the
// screen you're on (updateTabMenu). Opening the menu
// pushes a history entry so the Android back gesture closes the menu — and only
// the menu — instead of navigating; a programmatic close consumes that entry
// itself (see the popstate handler above). A tapped destination carries a
// pendingNav through the same back, so the menu entry is replaced by the
// destination's tab entry rather than stacked on top of it.
//
// The guided tour opens the menu with push:false, so its highlighting never
// touches history and can never drift the back stack.
let menuOpen = false;
let menuPushed = false;
let closingMenu = false;
let pendingNav = null;

// Every screen resolves to one of the nine tabs, so the title always reads as
// a real destination even on a sub-screen (a friend's profile, Rush, a
// leaderboard). Mirrors the tab the app lights via .on for those screens.
const MENU_AREA = {
  home: 'home',
  analysis: 'analysis', setup: 'analysis',
  endgame: 'endgame',
  base: 'base', masterclass: 'students',
  trainer: 'trainer',
  pzhub: 'pzhub', puzzles: 'pzhub', rush: 'pzhub', survival: 'pzhub', blind: 'pzhub', pulso: 'pzhub', calc: 'pzhub',
  play: 'play', minigames: 'minigames', scan: 'scan',
  read: 'read',
  students: 'students', simul: 'students',
  profile: 'profile', 'public-profile': 'profile',
  // v315: in Comunidad now.
  leaderboard: 'leaderboard', wall: 'wall',
  friends: 'friends', 'friends-leaderboard': 'friends', 'friends-blocked': 'friends',
  report: 'profile', plan: 'plan', challenges: 'challenges', torneos: 'torneos', guess: 'pzhub',
};
// v287: the report belongs to where it was opened from (Profile, Play, Bases).
export function setMenuArea(screen, area) { MENU_AREA[screen] = area; }

// Paints the top bar's title: the icon and name of the current tab.
export function updateTabMenu() {
  const name = $('app-title-name');
  if (!name) return;
  // Follow whichever tab is actually lit in the drawer, so the title can never
  // disagree with the highlight: updateBaseNav()/Masterclass override .on to
  // 'base'/'play' for a game opened from a base or from Play history while
  // activeScreen stays 'analysis'. When no tab is lit (rush/blind/leaderboard/
  // friends/public-profile light none), map the raw screen to its home tab.
  // Reusing the tab's own already-translated label follows a language switch
  // for free, and copying its currentColor SVG gives a title icon in the
  // title's ink.
  const btn = document.querySelector('#tabbar button.on') ||
    document.querySelector(`#tabbar button[data-screen="${MENU_AREA[activeScreen] || 'analysis'}"]`);
  // v311: the floating bar lights the group of that section (none on Profile).
  const group = MENU_AREA[activeScreen] === 'profile' && !document.querySelector('#tabbar button.on') ? null : btn?.dataset.group;
  document.querySelectorAll('#navbar button').forEach(b => b.classList.toggle('on', b.dataset.group === group));
  // Profile and the screens reached from it have no drawer button to copy
  // (the way in is #btn-profile, the avatar in the top bar), so their title
  // is written here.
  // v383: Scan has no drawer button either (the way in is #scan-btn).
  if (activeScreen === 'scan') {
    name.textContent = t('scan_title');
    const ico = $('app-title-ico');
    if (ico) ico.innerHTML = CAM_SVG.replace('<svg ', '<svg class="tab-ico" width="24" height="24" ');
    return;
  }
  if (!btn && MENU_AREA[activeScreen] === 'profile') {
    name.textContent = t('tab_profile');
    const ico = $('app-title-ico');
    if (ico) ico.innerHTML = PROFILE_ICO;
    return;
  }
  name.textContent = btn?.querySelector('[data-i18n]')?.textContent ?? '';
  const ico = btn?.querySelector('.tab-ico');
  $('app-title-ico')?.replaceChildren(...(ico ? [ico.cloneNode(true)] : []));
}
const PROFILE_ICO = '<svg class="tab-ico" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-4 3.8-6.5 7.5-6.5s6.7 2.5 7.5 6.5"/></svg>';

// v280: the card on top of the menu — face, name, streak and puzzle rating.
async function paintMenuMe() {
  const [name, elo, avatar] = await Promise.all([db.kvGet('profileName', ''), db.kvGet('puzzleElo', 1200), db.kvGet('avatarId', null)]);
  $('menu-me-av').innerHTML = avatarHtml(avatar, 44);
  $('menu-me-name').textContent = name || t('your_name');
  $('menu-me-sub').textContent = `🔥 ${Streak.count || 0} · ${t('puzzle_elo')} ${Math.round(elo)}`;
}

// v311: the panel shows one group (data-group): the one tapped in the bar, or
// for the guided tour the group of the section it points at.
function openMenu(push = true, group = 'home') {
  $('tabbar').dataset.group = group;
  $('tabbar-head-t').textContent = t('nav_' + group);
  document.querySelectorAll('#navbar button').forEach(b => b.classList.toggle('open', b.dataset.group === group));
  if (menuOpen) return;
  menuOpen = true;
  menuPushed = false;
  document.body.classList.add('menu-open');
  $('tabmenu-btn')?.setAttribute('aria-expanded', 'true');
  paintMenuMe();
  // Mirror the history entry only once it really exists (as pushTabHistory does).
  if (push) { try { history.pushState({ menu: true }, ''); menuPushed = true; } catch {} }
}

// byBack === true when the browser already popped our entry (the popstate path),
// so we must not pop it again; otherwise we consume it ourselves via back().
function closeMenu(byBack) {
  if (!menuOpen) return;
  menuOpen = false;
  document.body.classList.remove('menu-open');
  document.querySelectorAll('#navbar button.open').forEach(b => b.classList.remove('open'));
  $('tabmenu-btn')?.setAttribute('aria-expanded', 'false');
  if (!byBack && menuPushed) {
    closingMenu = true;
    try { history.back(); } catch { closingMenu = false; }
  }
}

// A destination was tapped: close the menu, then navigate. When our history
// entry is in play the navigation is deferred until the back lands (popstate),
// so the menu entry is swapped for the destination's instead of left behind.
function navigateFromMenu(name) {
  // v349: a screen opened from the menu takes over the menu's own entry, so no
  // entry is pushed after the tap is gone (Chrome would skip the one below).
  if (menuOpen && menuPushed && name !== HOME_SCREEN && name !== activeScreen && activeScreen !== 'pulso'
    && !['friends', 'leaderboard', 'wall'].includes(name)) {
    closeMenu(true);
    try { history.replaceState({ tab: name }, ''); } catch {}
    tabStack.push(name);
    poppingTab = true;
    try { showScreen(name); } finally { poppingTab = false; }
    return;
  }
  if (menuOpen && menuPushed) {
    pendingNav = name;
    closeMenu(false);
  } else {
    closeMenu(false);
    openFromMenu(name);
  }
}
// v315: these sections load their list when opened, so the menu opens them
// the way their old Profile buttons did.
function openFromMenu(name) {
  if (name === 'friends') Friends.open();
  else if (name === 'leaderboard') Leaderboard.open();
  else if (name === 'wall') Wall.open();
  else showScreen(name);
}

// A gesture must not be stolen from anything that legitimately wants a
// horizontal drag: the sideways strips, and a board when the touch could be a
// move (boardOwnsTouch). The strips are named explicitly rather
// than detected, because whether they overflow depends on the language and on
// how many buttons the current state shows — a swipe that works on one phone
// and not the next is worse than one that never fires there. The walk below
// then catches any other real horizontal scroller.
const SWIPE_SAFE = '.modal-back, .drag-ghost, input, textarea, select, ' +
  '.seg.scroll, .puzzle-modes, .plog, #puzzle-actions, .nag-bar, .movelist, #read-stage, ' +
  '#rush-countdown, .home-new-stage'; // Rush's count-in lies over its board, which keeps every touch (boardOwnsTouch)

// The board acts the moment a finger lands (board.js _tap runs on pointerdown),
// so it keeps the touch whenever that landing means something: a piece you can
// pick up (.grabbable, which also claims touch-action), any square while a
// piece is selected (it would be a move or a reselect), a queued pre-move (any
// tap cancels it), arrow drawing, a drag already running, and the Setup
// editor. Anywhere else — an empty square, a piece that is not yours to move —
// the touch does nothing on the board, so a sideways drag there swipes tabs.
// Three boards keep every touch, because a swipe that slipped there would cost
// something: Blindfold's, where the pieces are hidden and nobody can tell an
// empty square from their own piece, Rush's, which is only on screen during
// a run that leaving the screen ends, and Sealed Moves', where the piece to
// tap is wherever it stands in the player's head, not where the board shows it.
// Read before the board handles the touch: see the capture flag on pointerdown.
function boardOwnsTouch(el) {
  const board = el.closest('.board');
  if (!board) return false;
  return board.id === 'setup-board' || board.id === 'blind-board' || board.id === 'rush-board' || board.id === 'calc-board' ||
    board.matches('.drawing, .dragging') ||
    !!el.closest('.sq.grabbable') ||
    !!board.querySelector('.sq.selected, .sq.premove');
}

function swipeBlocked(el) {
  if (!el || !el.closest) return true;
  if (el.closest(SWIPE_SAFE) || boardOwnsTouch(el)) return true;
  // Stop at <main>: it is the page scroller and computes to overflow-x:auto
  // just because overflow-y is set, so any stray pixel of horizontal overflow
  // there would otherwise kill swiping across the whole app.
  for (let n = el; n && n !== document.body && n.tagName !== 'MAIN'; n = n.parentElement) {
    if (n.scrollWidth - n.clientWidth > 4) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

const SWIPE_EDGE = 28;     // px from a screen edge that counts as an edge swipe
const SWIPE_MIN = 60;      // px of travel for a swipe
const SWIPE_LOCK = 10;     // px before a gesture commits to an axis
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
export let swipe = null;          // the gesture under the finger

// v297 (Adrian): no more swiping from tab to tab — ten tabs in a row were
// never found by swiping, and a slanted scroll could throw you into another
// one. Two gestures are left:
//  - from either EDGE inwards: Back (goBackTab), as before;
//  - anywhere else, sideways: the next / previous VIEW of the screen's own
//    switch — Biblioteca | Mis bases | Mi árbol in Aperturas, Aprendo |
//    Enseño in Clase — by tapping its button, so the screen does exactly what
//    a tap does. Elsewhere a sideways swipe does nothing.
// Decided on release (distance and speed). Pointer events, not touch events:
// a document touch listener kills piece dragging on every board (the board
// claims the gesture with touch-action at pointerdown). A non-primary pointer
// is a second finger — a pinch or a zoom, never a swipe.
const SUBVIEWS = { trainer: '#trainer-views button', students: '#cls-seg button' };
function goSubView(dir) {
  const sel = SUBVIEWS[activeScreen];
  if (!sel) return;
  const btns = [...document.querySelectorAll(sel)].filter(b => b.offsetParent && !b.disabled && !b.classList.contains('hidden'));
  const i = btns.findIndex(b => b.classList.contains('on'));
  const next = i === -1 ? null : btns[i + dir];
  if (!next) return;
  next.click();
  const sc = $('screen-' + activeScreen);
  if (!reduceMotion.matches) {
    sc.classList.remove('sv-in-l', 'sv-in-r'); void sc.offsetWidth;
    sc.classList.add(dir > 0 ? 'sv-in-r' : 'sv-in-l');
    setTimeout(() => sc.classList.remove('sv-in-l', 'sv-in-r'), 260);
  }
}

document.addEventListener('pointerdown', e => {
  swipe = null;
  // With the drawer open a sideways drag must not act behind it.
  if (e.pointerType !== 'touch' || !e.isPrimary || menuOpen || swipeBlocked(e.target)) return;
  // edge: +1 on the left edge, -1 on the right — the inward direction there.
  const edge = e.clientX <= SWIPE_EDGE ? 1 : e.clientX >= window.innerWidth - SWIPE_EDGE ? -1 : 0;
  swipe = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId, edge, axis: null };
}, true); // capture: judge a board touch before board.js acts on it (boardOwnsTouch)

document.addEventListener('pointermove', e => {
  const s = swipe;
  if (!s || e.pointerId !== s.id || s.axis) return;
  const dx = e.clientX - s.x, dy = e.clientY - s.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_LOCK) return;
  if (Math.abs(dy) >= Math.abs(dx)) { swipe = null; return; } // vertical — the page scrolls
  s.axis = 'x';
});

// The browser took the gesture over (a scroll, a long-press menu).
document.addEventListener('pointercancel', () => { swipe = null; });

document.addEventListener('pointerup', e => {
  const s = swipe;
  swipe = null;
  if (!s || e.pointerId !== s.id) return;
  const dx = e.clientX - s.x, dy = e.clientY - s.y;
  if (Date.now() - s.t > 700) return; // a slow drag is not a swipe
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 2) return;
  if (s.edge && Math.sign(dx) === s.edge) { if (tabStack.length > 1) history.back(); else if (!innerBack()) goBackTab(); }
  else if (!s.edge) goSubView(dx < 0 ? 1 : -1);
});

// ── puzzle mode switcher ──
// The same segmented control sits on all five puzzle screens, so any mode can
// reach the others without going back out to the tab bar first.
function syncPuzzleModeSeg(mode) {
  document.querySelectorAll('.puzzle-modes').forEach(seg =>
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === mode)));
}

export function openPuzzleMode(mode) {
  if (mode === 'blind') Blind.open();
  else if (mode === 'rush') Rush.openIntro();
  else if (mode === 'survival') Survival.open();
  else if (mode === 'pulso') PulsoUI.open();
  else if (mode === 'calc') CalcUI.open();
  else showScreen('puzzles');
}

document.querySelectorAll('.puzzle-modes').forEach(seg => {
  seg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) openPuzzleMode(b.dataset.v);
  });
});

document.querySelectorAll('#tabbar button').forEach(b =>
  b.addEventListener('click', () => navigateFromMenu(b.dataset.screen)));

$('tabmenu-btn')?.addEventListener('click', () => openMenu());

// v311: the floating bar. A tap opens its group's panel; the same group again
// closes it; another group swaps the panel's contents in place. Icons are the
// sections' own, copied once. A group shows a dot when one of its sections has
// one (an invitation, a Pulso challenge), kept in step by watching #tabbar.
function initNavbar() {
  document.querySelectorAll('#navbar .nb-ic[data-from], .profile-quick .pq-ic').forEach(el => {
    const from = el.dataset.from;
    const svg = (document.querySelector(`#tabbar button[data-screen="${from}"] svg`) || $(from)?.querySelector('svg'))?.cloneNode(true);
    if (svg) el.replaceChildren(svg);
  });
  // Each section's icon sits in a navy tile in the panel.
  document.querySelectorAll('#tabbar button > .tab-ico').forEach(svg => {
    const tile = document.createElement('span');
    tile.className = 'tb-tile';
    svg.replaceWith(tile); tile.appendChild(svg);
  });
  document.querySelectorAll('#navbar button').forEach(b => b.addEventListener('click', () => {
    const g = b.dataset.group;
    // v312: Inicio is a destination, not a group.
    if (g === 'home') { navigateFromMenu('home'); return; }
    if (menuOpen && $('tabbar').dataset.group === g) closeMenu(false);
    else openMenu(true, g);
  }));
  const dots = () => document.querySelectorAll('#navbar button').forEach(b => b.classList.toggle('has-dot',
    !!document.querySelector(`#tabbar button[data-group="${b.dataset.group}"]:is(.has-dot, .pulso-dot):not(.hidden)`)));
  new MutationObserver(dots).observe($('tabbar'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  dots();
  // v314 (design "F"): one gold highlight that slides to the lit item. On
  // Inicio it fades out, because Inicio fills with gold itself (CSS).
  const nb = $('navbar');
  const ind = document.createElement('span');
  ind.className = 'nb-ind'; ind.setAttribute('aria-hidden', 'true');
  nb.prepend(ind);
  const place = () => {
    const b = nb.querySelector('button.on');
    if (!b || !b.offsetWidth) { ind.style.opacity = 0; return; }
    ind.style.left = b.offsetLeft + 'px'; ind.style.width = b.offsetWidth + 'px';
    ind.style.opacity = b.classList.contains('nb-home') ? 0 : 1;
  };
  new MutationObserver(place).observe(nb, { subtree: true, attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', place);
  place();
  // Settings and Limits & storage, now on Profile under the banner.
  $('profile-settings-btn').onclick = () => openSettings();
  $('profile-limits-btn').onclick = () => openLimitsSheet();
}
initNavbar();
$('tabsheet-backdrop')?.addEventListener('click', () => closeMenu(false));
// v318: ▶ Guía on a panel runs that group's chapter of the tour.
for (const ev of ['click', 'keydown']) $('tabbar-guide')?.addEventListener(ev, e => {
  if (ev === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
  e.stopPropagation();
  const g = $('tabbar').dataset.group || 'home';
  closeMenu(false);
  setTimeout(() => Tour.start(tourCtx(), [g]), 150);
});

// The Limits & storage and Settings rows in the drawer. Not destinations: each
// closes the menu (consuming its history entry the same way a tap on a tab
// does) and opens its sheet, so Android back still just shuts the menu.
for (const [id, open] of [['menu-limits', () => openLimitsSheet()], ['menu-settings', () => openSettings()]]) {
  const go = () => { closeMenu(false); open(); };
  const link = $(id);
  link?.addEventListener('click', go);
  link?.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
  });
}

// The card on top of the menu goes to Profile too (v280).
for (const ev of ['click', 'keydown']) $('menu-me')?.addEventListener(ev, e => {
  if (ev === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
  closeMenu(false); showScreen('profile');
});

// The avatar in the top bar is the way to Profile, from any screen.
$('btn-profile')?.addEventListener('click', () => { closeMenu(false); showScreen('profile'); });

// segment control helper
export function segInit(el, onChange) {
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    el.querySelectorAll('button').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    if (onChange) onChange(b.dataset.v);
  });
}
export function segValue(el) { return el.querySelector('button.on')?.dataset.v; }

// `rich` renders the Play tab's card grid — robot badge, name and strength
// range. Without it you get the compact button strip the Trainer tab uses.
export function buildLevelSeg(el, def = 2, rich = false) {
  el.innerHTML = '';
  el.classList.toggle('lvgrid', rich);
  el.classList.toggle('seg', !rich);
  const names = t('level_names');
  LEVELS.forEach((lv, i) => {
    const b = document.createElement('button');
    b.dataset.v = i;
    if (rich) {
      b.innerHTML = `<img src="icons/badges/beat_engine_${i}.png" alt="" width="64" height="64">`
        + `<span class="lv-name">${esc(names[i])}</span>`
        + `<span class="lv-elo">${esc(t('level_n').replace('{n}', i + 1))}</span>`;
    } else {
      b.textContent = (i + 1) + '·' + names[i];
    }
    if (i === def) b.classList.add('on');
    el.appendChild(b);
  });
}

// ═════════════════════ ANALYSIS ═════════════════════

export const Analysis = {
  tree: new GameTree(),
  board: null,
  engineOn: false,
  ctx: { baseId: null, gameId: null },   // where this game lives, if saved
  restartTimer: null,
  _commentTarget: null,   // node the comment box is currently editing
  _holdTimer: null,       // long-press timer for the move-list context menu
  _holdXY: null,
  _justHeld: false,       // suppresses the click-to-navigate right after a long-press fires
  undoStack: [],          // snapshots for undoing annotation mistakes (shapes/NAGs/deletions) — never moves

  // Snapshots the tree (as PGN, which round-trips shapes/NAGs/comments) plus
  // the current node's FEN, so a mistaken annotation, NAG, or variation
  // deletion can be undone without touching the actual move history.
  pushUndo() {
    this.undoStack.push({ pgn: this.tree.toPgn(), fen: this.tree.current.fen });
    if (this.undoStack.length > 20) this.undoStack.shift();
  },

  undoAnnotation() {
    if (!this.undoStack.length) { toast(t('nothing_to_undo')); return; }
    const snap = this.undoStack.pop();
    const tree = parsePgn(snap.pgn);
    let target = tree.root;
    const stack = [tree.root];
    while (stack.length) {
      const n = stack.pop();
      if (n.fen === snap.fen) { target = n; break; }
      stack.push(...n.children);
    }
    tree.current = target;
    this.tree = tree;
    this.refresh();
  },

  init() {
    this.board = new Board($('ana-board'), {
      // Moves accumulate across the whole session here, not per position — the
      // point of this tab is that you set a position up, push a few moves,
      // then set up another one. Ten moves in total is a day's use.
      onMove: (mv) => {
        if (this.practiceRun) { if (this.practice.active) this.practice.checkMove(mv); return; }
        if (this.tree.play(mv)) { noteStreakMove(this); this.refresh(); }
      },
      onShapesChange: (shapes) => {
        if (this.practiceRun) return;
        this.pushUndo();
        this.tree.current.shapes = shapes;
        // Drawing does not go through refresh(), so the live board needs its
        // own nudge. A no-op unless I own this class and am broadcasting.
        if (this.ctx && this.ctx.fromMasterclass) {
          Masterclass.onBoardChange(this.ctx.fromMasterclass, this.tree);
        }
      },
      onSound: type => Sound.play(type),
    });
    // Chapter homework in practice mode — see startPractice().
    this.practice = createWalker({
      board: () => this.board,
      fen: () => this.practiceRun.fen,
      line: () => this.practiceRun.line,
      orientation: () => this.practiceRun.color,
      playerFirst: () => this.practiceRun.fen.split(' ')[1] === this.practiceRun.color,
      noArrow: true,
      ids: {
        nav: 'ana-pr-nav', back: 'ana-pr-back',
        show: 'ana-pr-show', counter: 'ana-pr-counter',
        status: 'ana-pr-status',
      },
      onStart: () => {},
      onFinish: () => { if (this.practiceRun.onDone) this.practiceRun.onDone(this.practice.misses); },
    });
    $('ana-pr-back').onclick = () => this.practice.back();
    $('ana-pr-show').onclick = () => this.practice.showMe();
    $('ana-pr-restart').onclick = () => { if (this.practiceRun) this.practice.start(); };
    $('ana-pr-exit').onclick = () => this.stopPractice();
    $('ana-first').onclick = () => { this.tree.toStart(); this.refresh(); };
    $('ana-prev').onclick = () => { this.tree.prev(); this.refresh(); };
    $('ana-next').onclick = () => { this.tree.next(); this.refresh(); };
    $('ana-last').onclick = () => { this.tree.toEnd(); this.refresh(); };
    // A board flipped on a game from a base is remembered (Adrian, 2026-11-30):
    // the next game from a base opens facing the same way.
    $('ana-explain').onclick = () => this.explain();
    $('ana-flip').onclick = () => {
      this.board.flip();
      if (this.ctx.baseId) { this.baseOrientation = this.board.orientation; db.kvSet('baseOrientation', this.baseOrientation); }
    };
    db.kvGet('baseOrientation', null).then(v => { if (v === 'w' || v === 'b') this.baseOrientation ??= v; });
    $('ana-engine-toggle').onclick = () => this.toggleEngine();
    $('ana-lines-minus').onclick = () => this.changeLines(-1);
    $('ana-lines-plus').onclick = () => this.changeLines(1);
    $('ana-explore').onclick = () => this.openExplore();
    $('ana-view-tab').addEventListener('click', e => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      if (b.dataset.v === 'games') { this.showGamesTab(); this.searchAgain(); } else this.showMovesTab();
    });
    $('ana-setup-btn').onclick = () => Setup.open(this.tree.fen());
    // New game (Adrian, 2026-12-09): moves on the board (or a set-up position)
    // ask first; only arrows or marked squares are simply wiped; an empty
    // board does nothing.
    $('ana-new-game-btn').onclick = async () => {
      if (this.tree.root.children.length || this.tree.startFen !== START_FEN) {
        if (await askConfirm(esc(t('ana_new_game_confirm')))) this.loadTree(new GameTree());
        return;
      }
      const sh = this.board.shapes;
      if (sh && (sh.arrows.length || sh.squares.length)) this.board.clearShapes();
    };
    $('ana-undo-btn').onclick = () => this.undoAnnotation();
    $('ana-more').onclick = () => this.moreMenu();
    $('ana-base-back').onclick = () => this.backToBase();
    $('ana-base-exit').onclick = () => this.exitBase();
    $('ana-gr-exit').onclick = () => this.exitGameReview();
    $('ana-base-prev').onclick = () => this.gotoAdjacentGame(-1);
    $('ana-base-next').onclick = () => this.gotoAdjacentGame(1);
    $('ana-hist-back').onclick = () => this.backToHistory();
    $('ana-mc-back').onclick = () => Masterclass.backFromChapter();
    $('ana-mc-save').onclick = () => Masterclass.saveToChapter();
    $('ana-hist-prev').onclick = () => this.gotoAdjacentHistory(-1);
    $('ana-hist-next').onclick = () => this.gotoAdjacentHistory(1);
    $('ana-annotate-toggle').onclick = () => {
      const nowHidden = $('ana-annotate').classList.toggle('hidden');
      if (nowHidden) {
        this.board.setDrawColor(null);
        $('ana-annotate').querySelectorAll('.annotate-btn[data-color]').forEach(x => x.classList.remove('active'));
      }
    };
    $('ana-annotate-clear').onclick = () => this.board.clearShapes();
    $('ana-annotate').querySelectorAll('.annotate-btn[data-color]').forEach(b => {
      b.onclick = () => {
        const active = b.classList.contains('active');
        $('ana-annotate').querySelectorAll('.annotate-btn[data-color]').forEach(x => x.classList.remove('active'));
        if (active) { this.board.setDrawColor(null); }
        else { b.classList.add('active'); this.board.setDrawColor(b.dataset.color); }
      };
    });
    $('ana-comment-save').onclick = () => {
      (this._commentTarget || this.tree.current).comment = $('ana-comment-text').value.trim();
      $('ana-comment-box').classList.add('hidden');
      this._commentTarget = null;
      this.renderMoves();
    };
    $('ana-comment-cancel').onclick = () => { $('ana-comment-box').classList.add('hidden'); this._commentTarget = null; };
    $('ana-moves').addEventListener('click', e => {
      if (this._justHeld) { this._justHeld = false; return; }
      const span = e.target.closest('[data-node]');
      if (!span) return;
      const node = this.tree.findById(+span.dataset.node);
      if (node) { this.tree.goto(node); this.refresh(); }
    });
    // Hold a move: after half a second it lights up gold (and the phone gives
    // a short buzz); the menu opens when the finger LIFTS, next to the move
    // (Adrian, 2026-12-09: it used to open under a still-pressing finger).
    // Moving the finger more than 10 px first is a scroll: nothing happens.
    const unheld = () => { this._heldSpan?.classList.remove('held'); this._heldSpan = null; this._heldNode = null; };
    $('ana-moves').addEventListener('pointerdown', e => {
      const span = e.target.closest('.mv[data-node]');
      if (!span) return;
      const node = this.tree.findById(+span.dataset.node);
      if (!node) return;
      unheld();
      this._holdXY = { x: e.clientX, y: e.clientY };
      clearTimeout(this._holdTimer);
      this._holdTimer = setTimeout(() => {
        this._holdTimer = null;
        this._heldSpan = span; this._heldNode = node;
        span.classList.add('held');
        try { navigator.vibrate?.(15); } catch {}
      }, 500);
    });
    const release = () => {
      clearTimeout(this._holdTimer); this._holdTimer = null; this._holdXY = null;
      const node = this._heldNode, span = this._heldSpan;
      if (!node) return;
      this._justHeld = true;
      unheld();
      this.tree.goto(node);
      this.refresh();
      // refresh() redraws the list: anchor to the move's new element.
      this.moveContextMenu(node, $('ana-moves').querySelector(`.mv[data-node="${node.id}"]`) || span);
    };
    const cancelHold = () => { clearTimeout(this._holdTimer); this._holdTimer = null; this._holdXY = null; unheld(); };
    $('ana-moves').addEventListener('pointerup', release);
    // A long press can end in pointercancel on some phones: once the move is
    // lit, the finger did hold, so the menu still opens.
    $('ana-moves').addEventListener('pointercancel', () => (this._heldNode ? release() : cancelHold()));
    $('ana-moves').addEventListener('contextmenu', e => { if (e.target.closest('.mv[data-node]')) e.preventDefault(); });
    $('ana-moves').addEventListener('pointermove', e => {
      if (!this._holdXY) return;
      if (Math.abs(e.clientX - this._holdXY.x) > 10 || Math.abs(e.clientY - this._holdXY.y) > 10) cancelHold();
    });
    // ± swaps the row of move signs for the position signs, and back.
    $('ana-nag-switch').onclick = () => this.nagSwitch(!$('ana-nag-bar').classList.contains('ev'));
    $('ana-nag-bar').addEventListener('click', e => {
      const btn = e.target.closest('button[data-nag]');
      if (!btn || !this.tree.current.san) return;
      this.pushUndo();
      const nag = +btn.dataset.nag;
      this.tree.current.nags = toggleNag(this.tree.current.nags, nag);   // one sign per group
      this.renderMoves();
      this.updateNagBar();
    });
    this.refresh();
  },

  // ── Practice mode (chapter homework) ──
  // The student plays one side of the chapter's MAIN line from memory and the
  // other side's moves play themselves: the guided walker, with no arrow shown
  // first. It moves the board only, never the tree, so nothing here goes
  // through refresh() or Masterclass.onBoardChange() — stepping to the end of
  // the chapter is not what counts; reaching the end of the practice is
  // (onDone, with the wrong moves + 👁 Show me as its mistakes).
  practice: null,      // the walker, built in init()
  practiceRun: null,   // { fen, line, color, onDone } while practising
  startPractice(color, onDone = null) {
    const line = [];
    for (let n = this.tree.root.children[0]; n; n = n.children[0]) {
      const promo = (n.san.match(/=([QRBN])/) || [])[1];
      line.push(n.from + n.to + (promo ? promo.toLowerCase() : ''));
    }
    if (!line.length) return false;
    if (this.engineOn) this.toggleEngine();
    this.practiceRun = { fen: this.tree.root.fen, line, color, onDone };
    $('screen-analysis').classList.add('practicing');
    $('ana-pr-head').textContent = t('mc_pr_head').replace('{c}', t('hw_pos_' + color));
    this.board.setLiveShapes(null);
    this.practice.start();
    return true;
  },

  // Back to the chapter as it was. `redraw` is false when a new game is about
  // to be loaded over it anyway.
  stopPractice(redraw = true) {
    if (!this.practiceRun) return;
    this.practice.stop();
    this.practiceRun = null;
    $('screen-analysis').classList.remove('practicing');
    $('ana-pr-status').classList.add('hidden');
    this.board.interactive = true;
    if (redraw) this.refresh();
  },

  loadTree(tree, ctx = { baseId: null, gameId: null }, at = null) {
    this.stopPractice(false);
    this.tree = tree;
    // v294: opened from another screen with a way back (a puzzle, a game, …):
    // remember that screen, so "← Volver al puzzle" really goes back to it.
    if (ctx.fromGameReview && !ctx.backScreen && activeScreen !== 'analysis') ctx = { ...ctx, backScreen: activeScreen };
    this.ctx = ctx;
    this.undoStack = [];
    // A newly opened game starts on its moves. That also parks the live
    // database search (it only runs while its results are on screen), so a
    // Masterclass chapter never searches unless 🔎 is pressed on it.
    this.showMovesTab();
    this.tree.toStart();
    this.tree.toEnd();
    // A game tapped in the search results passes `at`, the position that was on
    // the board: it opens there, not on its last move. Everything else opens
    // on the last move, and so does a game that never reaches the position.
    const found = at && nodeAt(tree, at);
    if (found) this.tree.goto(found);
    this.refresh();
    showScreen('analysis');
    this.updateBaseNav();
  },

  // A game from a base opens facing the way the player last flipped a base
  // game (Analysis.baseOrientation, kv 'baseOrientation'); until they ever
  // have, the way it was saved, and a record with no orientation has White at
  // the bottom. It opens at the start of the game (Adrian, 2026-11-30) —
  // except a game tapped in the search results, which opens on `at`.
  openSavedGame(full, at = null) {
    const tree = parsePgn(full.pgn);   // first, so a bad PGN leaves the board alone
    this.board.setOrientation(this.baseOrientation ?? (full.orientation === 'b' ? 'b' : 'w'));
    this.loadTree(tree, { baseId: full.baseId, gameId: full.id }, at);
    if (!at) { this.tree.toStart(); this.refresh(); }
  },

  // Opening a game from a database keeps the player oriented in the Bases
  // tab — same board/engine/comment tools, but the tab bar stays on
  // "Bases" and there's a way back to the list plus prev/next game.
  updateBaseNav() {
    const inBase = !!this.ctx.baseId;
    $('ana-base-nav').classList.toggle('hidden', !inBase);
    if (inBase) {
      document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.screen === 'base'));
      // Same list the arrows step through, so greying-out at the ends matches
      // the visible list, not the whole base.
      const list = Base.visibleGames();
      const idx = list.findIndex(g => g.id === this.ctx.gameId);
      $('ana-base-prev').disabled = idx <= 0;
      $('ana-base-next').disabled = idx === -1 || idx >= list.length - 1;
    }
    // The game's particulars beside the board's buttons, as its row in the list.
    // A Torneos game (ctx.showHead) shows the same line, from its own headers.
    const H = this.tree.headers;
    const head = inBase ? (Base.visibleGames().find(g => g.id === this.ctx.gameId) ?? Base.gamesCache?.find(g => g.id === this.ctx.gameId))
      : this.ctx.showHead ? { white: H['White'] ?? '?', black: H['Black'] ?? '?', result: H['Result'], event: H['BroadcastName'] || H['Event'], date: H['Date'] } : null;
    $('ana-game-head').innerHTML = head ? `<b>${esc(head.white)} – ${esc(head.black)}</b><span class="sub">` +
      [`<span class="result">${esc(head.result ?? '*')}</span>`, ...[head.event, head.date].filter(x => x && x !== '?').map(esc)].join(' · ') + '</span>' : '';
    $('ana-game-head').classList.toggle('hidden', !head);
    $('ana-game-card').classList.toggle('hidden', !head);
    $('ana-gr-nav').classList.toggle('hidden', !this.ctx.fromGameReview);
    if (this.ctx.fromGameReview) {
      const key = BACK_LABEL[this.ctx.backScreen];
      $('ana-gr-exit').textContent = '← ' + t(key || 'ana_back');
    }

    // A Masterclass chapter is deliberately opened with baseId: null — it is
    // not a local game, so none of the base nav applies and 💾 Save to database
    // asks which base to put a COPY in rather than writing anywhere by itself.
    // But the player still came from the Clase tab, so that tab stays lit and
    // they get their own way back to the class.
    const inMc = !!this.ctx.fromMasterclass;
    $('ana-mc-nav').classList.toggle('hidden', !inMc);
    // v271: Masterclass lives in the Clase tab now, so that tab stays lit.
    // Owner-only, and only on a chapter board. A follower is looking at a
    // chapter too, so `inMc` alone is not the question — canSaveChapter() is.
    $('ana-mc-save').classList.toggle('hidden', !Masterclass.canSaveChapter());
    if (inMc) {
      document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.screen === 'students'));
    }
    // #ana-mc-live is the second copy of the live bar, so the Stop following /
    // Go live control is reachable from the board you are actually looking at.
    // renderLive() hides it by itself when the board is not a Masterclass one.
    Masterclass.renderLive();

    const inHist = !!this.ctx.historyId;
    $('ana-hist-nav').classList.toggle('hidden', !inHist);
    if (inHist) {
      // Keep the player oriented: they came from the Play tab, so that is the
      // tab that stays lit.
      document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.screen === 'play'));
      const idx = History.state.items.findIndex(g => g.id === this.ctx.historyId);
      $('ana-hist-prev').disabled = idx <= 0;
      $('ana-hist-next').disabled = idx === -1 || idx >= History.state.items.length - 1;
      const rec = History.state.items[idx];
      $('ana-hist-head').textContent = rec ? History.headline(rec) : '';
    }
    // Re-sync the menu button after any of the .on overrides above (or their
    // absence), so its label matches the tab this leaves lit.
    updateTabMenu();
  },

  backToHistory() {
    showScreen('play');
    History.open();
  },

  gotoAdjacentHistory(dir) {
    const idx = History.state.items.findIndex(g => g.id === this.ctx.historyId);
    if (idx === -1) return;
    const next = History.state.items[idx + dir];
    if (!next) return;
    History.openGame(next);
  },

  backToBase() {
    const baseId = this.ctx.baseId;
    showScreen('base');
    Base.openBase(baseId);
  },

  // Leaves the base-linked context without leaving the game on screen —
  // stays on this position, but as a normal, un-linked Analysis session.
  exitBase() {
    this.ctx = { baseId: null, gameId: null, historyId: null };
    showScreen('analysis');
    this.updateBaseNav();
  },

  // Leaves the "just analyzed this played game" context without discarding
  // the position on screen — same idea as exitBase() but for games that
  // arrived here via Game Review's "Analyze the game" button.
  // v294: back to the screen it came from (before, this only hid the bar).
  exitGameReview() {
    const back = this.ctx.backScreen;
    this.ctx = { baseId: null, gameId: null, historyId: null };
    this.updateBaseNav();
    if (back && SCREENS.includes(back)) showScreen(back);
  },

  async gotoAdjacentGame(dir) {
    // Walk the list the player is actually looking at (filter + quick search),
    // in display order — not the whole base.
    const list = Base.visibleGames();
    const idx = list.findIndex(g => g.id === this.ctx.gameId);
    if (idx === -1) return;
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= list.length) return;
    const g = list[newIdx];
    try {
      // gamesCache holds SUMMARIES — listGameSummaries() omits the PGN text to
      // keep memory flat — so g.pgn is undefined here. Fetch the full record the
      // way Base.openGame() does, and guard a record that genuinely has none.
      const full = g.pgn ? g : await db.getGame(g.id);
      if (!full || !full.pgn) { toast(t('import_failed')); return; }
      this.openSavedGame(full);
    } catch { toast(t('import_failed')); }
  },

  refresh() {
    const cur = this.tree.current;
    const last = cur.san ? { from: cur.from, to: cur.to } : null;
    this.paintExplain();
    this.board.setPosition(this.tree.fen(), last);
    this.board.setShapes(cur.shapes);
    // A Masterclass teacher's arrows, drawn apart from mine; null everywhere else.
    this.board.setLiveShapes(this.ctx && this.ctx.fromMasterclass
      ? Masterclass.liveShapesFor(this.tree) : null);
    this.renderMoves();
    this.updateNagBar();
    if (this.engineOn) this.restartEngine();
    // The live board. refresh() is the one choke point every board change here
    // goes through — a move, an arrow key, a click in the moves list — so the
    // broadcast needs exactly this one hook rather than four. It does nothing
    // unless this game came from a Masterclass AND I am its owner AND I have
    // switched broadcasting on; the write itself is throttled to one a second.
    if (this.ctx && this.ctx.fromMasterclass) {
      Masterclass.onBoardChange(this.ctx.fromMasterclass, this.tree);
    }
    // The live database search, on the same choke point. One check and nothing
    // else unless a base's results are on screen right now.
    if (this.exploreLive()) this.searchLive();
    else if (this.internetLive()) this.internetSoon();
  },

  updateNagBar() {
    const nags = this.tree.current.nags;
    $('ana-nag-bar').querySelectorAll('button[data-nag]').forEach(b => {
      b.classList.toggle('on', nags.includes(+b.dataset.nag));
    });
    // A sign set in the row that is not showing: a dot on the switch.
    const ev = $('ana-nag-bar').classList.contains('ev');
    $('ana-nag-switch').classList.toggle('has', !!$('ana-nag-bar').querySelector(ev ? '.nag-q .on' : '.nag-e .on'));
  },
  nagSwitch(ev) {
    $('ana-nag-bar').classList.toggle('ev', ev);
    $('ana-nag-switch').textContent = ev ? '!?' : '±';
    $('ana-nag-switch').setAttribute('aria-label', t(ev ? 'nag_switch_moves' : 'nag_switch_eval'));
    this.updateNagBar();
  },

  // --- explore (find games matching the current position) ------------
  showMovesTab() {
    $('ana-moves').classList.remove('hidden');
    $('ana-nag-bar').classList.remove('off');
    $('ana-games-view').classList.add('hidden');
    $('ana-view-tab').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === 'moves'));
  },

  showGamesTab() {
    $('ana-moves').classList.add('hidden');
    // Greyed, not hidden: it sits above the tabs, and they must not jump.
    $('ana-nag-bar').classList.add('off');
    $('ana-games-view').classList.remove('hidden');
    $('ana-view-tab').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === 'games'));
  },

  // The database search is LIVE. The chosen base is remembered in
  // `this.explore` — deliberately not in `this.ctx`, which loadTree() replaces
  // when a result is opened — and while its results are on screen every board
  // change looks the new position up (refresh() calls searchLive()). There is
  // no off switch: with the moves showing it costs one check, and 🔎 brings
  // the results back for the same base. The Internet search is live the same
  // way and remembered the same way (exploreSource) — see exploreInternet().
  explore: null,        // { baseId, name, index, rev, syncing } + opened, noStore, at (syncExplore)
  exploreSource: null,  // what the results list holds: 'local' | 'lichess'
  exploreSeq: 0,        // newest search wins when an index build is still running

  gamesShowing() { return !$('ana-games-view').classList.contains('hidden'); },
  exploreLive() { return !!this.explore && this.exploreSource === 'local' && this.gamesShowing(); },

  async openExplore() {
    // Moves showing and a source already chosen: straight back to its results
    // for the position on the board. Changing base (or going to the Internet)
    // is only offered from the results themselves.
    if ((this.explore || this.internetChosen()) && !this.gamesShowing()) { this.showGamesTab(); this.searchAgain(); return; }
    sheet([
      { label: '📚 ' + t('explore_database'), action: () => this.exploreDatabase() },
      { label: '🌐 ' + t('explore_internet'), action: () => this.exploreInternet() },
    ]);
  },

  async exploreDatabase() {
    const allBases = await db.listBases();
    // A base always exists (main() auto-creates "My games"), so check for
    // any games at all rather than any bases — an empty default base
    // shouldn't silently search nothing and report "no results".
    const bases = allBases.filter(b => b.count > 0);
    if (!bases.length) {
      await modal((box, close) => {
        box.innerHTML = `<p>${esc(t('explore_need_base'))}</p>`;
        const ok = document.createElement('button');
        ok.className = 'btn primary big'; ok.textContent = t('ok');
        ok.onclick = () => close(null);
        box.appendChild(ok);
      });
      return;
    }
    let baseId = bases[0].id;
    if (bases.length > 1) {
      baseId = await modal((box, close) => {
        box.innerHTML = `<h3>${t('choose_base')}</h3>`;
        for (const b of bases) {
          const btn = document.createElement('button');
          btn.className = 'sheet-btn';
          btn.textContent = `${this.explore && this.explore.baseId === b.id ? '✓ ' : ''}${b.name} (${b.count ?? 0} ${tn('games', b.count ?? 0)})`;
          btn.onclick = () => close(b.id);
          box.appendChild(btn);
        }
        const ca = document.createElement('button');
        ca.className = 'sheet-btn cancel'; ca.textContent = t('cancel');
        ca.onclick = () => close(null);
        box.appendChild(ca);
      });
      if (!baseId) return;
    }
    // Same base as before keeps its index; another base starts a fresh one.
    if (!this.explore || this.explore.baseId !== baseId) {
      this.explore = { baseId, name: '', index: new PositionIndex(), rev: -1, syncing: null };
    }
    this.showGamesTab();
    this.searchLive();
  },

  // Shows the remembered base's games for the position on the board. The index
  // is (re)read only when the games store has been written to since it was
  // built — db.gamesRev — so the normal case, a move on the board, is a lookup
  // with no database access at all.
  async searchLive() {
    const ex = this.explore;
    if (!ex) return;
    this.exploreSource = 'local';
    const seq = ++this.exploreSeq;
    if (ex.rev !== db.gamesRev) {
      $('ana-games-status').textContent = t('explore_searching');
      $('ana-games-list').innerHTML = '';
      if (!ex.syncing) ex.syncing = this.syncExplore(ex).finally(() => { ex.syncing = null; });
      let found;
      try { found = await ex.syncing; }
      catch (e) { if (seq === this.exploreSeq) $('ana-games-status').textContent = '⚠️ ' + (e.message || e); return; }
      // A newer search (another move, another base, the Internet) owns the list now.
      if (seq !== this.exploreSeq || this.explore !== ex) return;
      // The remembered base was deleted: forget it and ask again.
      if (!found) { this.explore = null; this.showMovesTab(); this.openExplore(); return; }
    }
    this.renderGameResults(ex.index.find(this.tree.fen()), 'local');
  },

  // Brings the index in line with the base. False = base gone.
  //
  // The index is kept on disk (db.js posIndex), so reading every game happens
  // once per base, not once per app start: the first search after a start
  // reopens the stored index, and if no game of the base was written since it
  // was saved (built === rev) that is all — the base itself is not read.
  // Otherwise db.js's list of the games written since (posIndexChanges) says
  // which few to read again, and the blocks they sit in are saved. Only when
  // that list cannot vouch for everything since the index was last right — a
  // bulk import, a first build — is the base's whole game list walked, the
  // games' updatedAt deciding which are read.
  async syncExplore(ex) {
    const rev = db.gamesRev;
    const base = await db.getBase(ex.baseId);
    if (!base) return false;
    ex.name = base.name;
    if (!ex.opened) {
      ex.opened = true;
      try {
        const stored = await db.loadPosIndex(ex.baseId);
        ex.index.load(stored.blocks);
        ex.at = stored.built;
        if (stored.built === stored.rev) { ex.rev = rev; return true; }
      } catch {
        // Unreadable: start again rather than build on top of it.
        ex.index = new PositionIndex();
        ex.at = null;
        await db.clearPosIndex(ex.baseId).catch(() => {});
      }
    }
    // Storing is silent and optional: when the device is short of space the
    // stored copy is dropped and the search carries on in memory, as it did
    // before the index was kept. Once off, it stays off until the next start,
    // because the blocks on disk would no longer match the ones in memory.
    const changes = await db.posIndexChanges(ex.baseId).catch(() => null);
    const diskRev = changes ? changes.rev : null;
    // ex.at = the base's counter when the index was last right. Unmoved: the
    // write that brought us here went to another base.
    const known = typeof ex.at === 'number';
    if (known && diskRev === ex.at) { ex.rev = rev; return true; }
    if (!ex.noStore && (diskRev === null || !(await this.roomForIndex()))) await this.stopStoringIndex(ex);
    const opts = {
      onProgress: (done, total) => {
        if (total > 1 && this.explore === ex && this.exploreLive()) {
          $('ana-games-status').textContent = `${t('explore_indexing')} ${done} / ${total}`;
        }
      },
      onBlock: async (n, block) => {
        if (ex.noStore) return;
        try { await db.savePosBlock(ex.baseId, n, block); } catch { await this.stopStoringIndex(ex); }
      },
    };
    if (known && changes.log && changes.log.since <= ex.at) {
      await ex.index.patch(changes.log.ids, async id => {
        const g = await db.getGame(id);
        return g && g.baseId === ex.baseId ? { summary: db.gameSummary(g), pgn: g.pgn } : null;
      }, opts);
    } else {
      const summaries = await db.listGameSummaries(ex.baseId);
      await ex.index.sync(summaries, async id => (await db.getGame(id)).pgn, opts);
    }
    // diskRev was read BEFORE the games were: a game written meanwhile leaves
    // the counter ahead of it (and stays on the list), so it is not missed.
    if (diskRev !== null) await db.markPosIndexBuilt(ex.baseId, diskRev, { stored: !ex.noStore }).catch(() => {});
    ex.at = diskRev;
    ex.rev = rev;
    return true;
  },

  // The largest index measured is 120 MB (177,000 games). Keep well clear of a
  // full device: the user's bases and books matter more than a faster search.
  async roomForIndex() {
    try {
      const { quota, usage } = await navigator.storage.estimate();
      return quota - usage > 300 * 1048576;
    } catch { return true; }
  },

  async stopStoringIndex(ex) {
    ex.noStore = true;
    await db.clearPosIndex(ex.baseId).catch(() => {});
  },

  // Lichess answers 401 to the explorer without a token (since Oct 2026), so
  // the Internet search needs a linked account — see Lichess below.
  //
  // Like the database search it is LIVE while its results are on screen
  // (refresh() → internetSoon()). What keeps that polite: every request to the
  // explorer goes through ONE chain, so there is never more than one in the air
  // (their rule); a move waits half a second before it is looked up, so stepping
  // quickly through a game asks once; a position and a game already fetched are
  // answered from memory; and after a 429 the live search rests for a minute.
  masterSearch: new Map(),   // fen → topGames
  masterPgn: new Map(),      // game id → PGN
  masterChain: Promise.resolve(),
  lichessTimer: null,
  lichessWait: 0,            // no live lookups before this time (set by a 429)

  internetLive() { return this.exploreSource === 'lichess' && this.gamesShowing(); },

  lichessFetch(url, alive = () => true) {
    const run = async () => {
      if (!alive()) throw new Error('stale');
      const token = Lichess.token();
      if (!token) throw new Error('401');
      let res;
      try { res = await fetch(url, { headers: { Authorization: 'Bearer ' + token } }); }
      catch { throw new Error('net'); }
      if (res.status === 429) this.lichessWait = Date.now() + 60000;
      if (!res.ok) throw new Error(String(res.status));
      return res;
    };
    const p = this.masterChain.then(run, run);
    this.masterChain = p.catch(() => { });
    return p;
  },

  // A board change while the Internet results are showing.
  internetSoon() {
    this.exploreSeq++;   // whatever is filling the old list stops here
    clearTimeout(this.lichessTimer);
    $('ana-games-list').innerHTML = '';
    if (Date.now() < this.lichessWait) { $('ana-games-status').textContent = '⚠️ ' + t('lichess_rate_limited'); return; }
    $('ana-games-status').textContent = t('explore_searching');
    this.lichessTimer = setTimeout(() => { if (this.internetLive()) this.exploreInternet(); },
      this.masterSearch.has(this.tree.fen()) || !Lichess.token() ? 0 : 500);
  },

  // The remembered source's results for the position on the board. The
  // Internet only counts as remembered while an account is linked: someone who
  // looked at the Connect offer once still gets their database back from 🔎.
  internetChosen() { return this.exploreSource === 'lichess' && (!!Lichess.token() || !this.explore); },
  searchAgain() { return this.internetChosen() ? this.exploreInternet() : this.searchLive(); },

  async exploreInternet() {
    this.exploreSource = 'lichess';
    const seq = ++this.exploreSeq;
    clearTimeout(this.lichessTimer);
    this.showGamesTab();
    $('ana-games-list').innerHTML = '';
    if (!Lichess.token()) { this.offerLichess(t('lichess_explain')); return; }
    $('ana-games-status').textContent = t('explore_searching');
    const fen = this.tree.fen();
    try {
      let games = this.masterSearch.get(fen);
      if (!games) {
        const res = await this.lichessFetch(`https://explorer.lichess.org/masters?fen=${encodeURIComponent(fen)}&topGames=15`, () => seq === this.exploreSeq);
        games = (await res.json()).topGames || [];
        if (this.masterSearch.size > 300) this.masterSearch.clear();
        this.masterSearch.set(fen, games);
      }
      if (seq !== this.exploreSeq) return;
      this.renderGameResults(games, 'lichess');
      const row = document.createElement('div'); row.className = 'row wrap lichess-row';
      const note = document.createElement('span'); note.className = 'hint'; note.textContent = t('lichess_connected_line');
      const off = document.createElement('button'); off.className = 'btn small'; off.textContent = t('lichess_disconnect');
      off.onclick = async () => { await Lichess.disconnect(); $('ana-games-list').innerHTML = ''; this.offerLichess(t('lichess_explain')); };
      row.append(note, off);
      $('ana-games-list').appendChild(row);
      this.fillMasterMoves(seq);
    } catch (e) {
      if (seq !== this.exploreSeq || e.message === 'stale') return;
      // A stored token that is refused has expired or was revoked on lichess.org.
      if (e.message === '401') { Lichess.clear(); this.offerLichess(t('lichess_expired')); return; }
      $('ana-games-status').textContent = '⚠️ ' + (e.message === '429' ? t('lichess_rate_limited')
        : /^\d+$/.test(e.message) ? `Lichess: ${e.message}` : t('explore_lichess_unavailable'));
    }
  },

  // The explorer's result names the games but carries no moves; each game is
  // its own request, kept once fetched — opening one already listed costs nothing.
  async fetchMasterPgn(id, alive) {
    if (this.masterPgn.has(id)) return this.masterPgn.get(id);
    const pgn = await (await this.lichessFetch(`https://explorer.lichess.org/masters/pgn/${encodeURIComponent(id)}`, alive)).text();
    if (this.masterPgn.size > 600) this.masterPgn.clear();
    this.masterPgn.set(id, pgn);
    return pgn;
  },

  // Third line of each result: the game's moves from the position on the board
  // on. Stops at the first refusal (429 above all) or when a newer search starts.
  async fillMasterMoves(seq) {
    const f = this.tree.fen().split(' ');
    const ply = (+f[5] - 1) * 2 + (f[1] === 'b' ? 1 : 0);
    const alive = () => seq === this.exploreSeq;
    for (const el of [...$('ana-games-list').querySelectorAll('.moves[data-id]')]) {
      if (!alive()) return;
      try { el.textContent = pgnLineFrom(await this.fetchMasterPgn(el.dataset.id, alive), ply); }
      catch { return; }
    }
  },

  async openMasterGame(id) {
    const at = this.tree.fen();   // the board at the tap, before anything is awaited
    try {
      this.loadTree(parsePgn(await this.fetchMasterPgn(id)), undefined, at);
    } catch (e) {
      if (e.message === '401') { Lichess.clear(); this.offerLichess(t('lichess_expired')); }
      else toast(t(e.message === '429' ? 'lichess_rate_limited' : 'explore_lichess_unavailable'), 4000);
    }
  },

  // Not linked (or the link just died): say why, and offer the one button.
  offerLichess(msg) {
    $('ana-games-status').textContent = msg;
    const el = $('ana-games-list');
    el.innerHTML = '';
    const btn = document.createElement('button'); btn.className = 'btn primary'; btn.style.width = '100%'; btn.style.marginTop = '8px';
    btn.textContent = t('lichess_connect');
    btn.onclick = () => Lichess.connect();
    const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = t('lichess_connect_hint');
    el.append(btn, hint);
  },

  renderGameResults(list, source) {
    const SHOWN = 200;   // the start position matches the whole base; draw a screenful
    if (source === 'local') {
      // Which base is being searched, and how many of its games reach this position.
      $('ana-games-status').innerHTML = `<b>📚 ${esc(this.explore.name)}</b> · ${list.length} ${tn('games', list.length)}`
        + (list.length > SHOWN ? ` · ${esc(t('explore_first_shown').replace('{n}', SHOWN))}` : '')
        + (list.length ? '' : `<br>${esc(t('explore_no_results'))}`);
    } else {
      $('ana-games-status').textContent = list.length ? '' : t('explore_no_results');
    }
    const el = $('ana-games-list');
    el.innerHTML = '';
    for (const item of list.slice(0, SHOWN)) {
      const btn = document.createElement('button');
      btn.className = 'list-item';
      if (source === 'local') {
        btn.innerHTML = `<b>${esc(item.white)} — ${esc(item.black)}</b><span class="sub">${esc(item.event || '')} ${esc(item.date || '')} · ${esc(item.result)}</span>`;
        // The index keeps no PGN, so the game is fetched when it is opened.
        btn.onclick = async () => {
          const at = this.tree.fen();   // the board at the tap, before anything is awaited
          try {
            const full = await db.getGame(item.id);
            this.openSavedGame(full, at);
          } catch { toast(t('import_failed')); }
        };
      } else {
        const w = item.white?.name ?? '?', b = item.black?.name ?? '?';
        const res = item.winner === 'white' ? '1-0' : item.winner === 'black' ? '0-1' : '½-½';
        btn.innerHTML = `<b>${esc(w)} — ${esc(b)}</b><span class="sub">${item.year ?? ''} · ${res}</span><span class="sub moves" data-id="${esc(item.id)}"></span>`;
        btn.onclick = () => this.openMasterGame(item.id);
      }
      el.appendChild(btn);
    }
  },

  renderMoves() {
    const el = $('ana-moves');
    renderMoveList(el, this.tree, this.tree.current);
    const curEl = el.querySelector('.mv.current');
    if (curEl) {
      // Keep the current move visible inside #ana-moves ONLY. scrollIntoView
      // scrolls every scrollable ancestor including the document, so on a game
      // with a long comment the whole page jumps and the board moves under the
      // player. Adjust the container's own scrollTop by exactly how far the move
      // sits outside the list's visible box — the page is never touched.
      const cr = curEl.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      if (cr.top < er.top) el.scrollTop -= (er.top - cr.top);
      else if (cr.bottom > er.bottom) el.scrollTop += (cr.bottom - er.bottom);
    }
  },

  // --- engine ---
  // linesCount is kept in memory (not re-read from the async db on every
  // click) so rapid +/- clicks can't race each other and silently drop a step.
  // ── v286: "Kael explica" (the 💡 among the tools) ──
  // Only on a tap. The 💡 glows when the move on the board gave something
  // away (paintExplain, from refresh()).
  paintExplain() {
    const cur = this.tree.current, btn = $('ana-explain');
    if (!btn) return;
    let slip = false;
    try { slip = !!(cur.san && cur.parent && isSlip(explainMove(cur.parent.fen, cur.san))); } catch { slip = false; }
    btn.classList.toggle('glow', slip);
  },

  async bestMoveHere(fen) {
    // The live lines when they are for this position; else one short search
    // (the engine is off, or has not caught up yet).
    if (this.engineOn) {
      for (let i = 0; i < 15 && this._linesFen !== fen; i++) await sleep(100);
      if (this._linesFen === fen && this._lines?.[0]?.firstUci) return { uci: this._lines[0].firstUci, pv: this._lines[0].pvSan || [] };
      return null;
    }
    try {
      const r = await engine.evaluateBest(fen, 700);
      return r.ok && r.best ? { uci: r.best, pv: uciLineToSan(fen, [r.best]) } : null;
    } catch { return null; }
  },

  async explain() {
    const lang = getLang(), loc = san => blindSanLocal(san, lang);
    const fen = this.tree.fen(), cur = this.tree.current;
    return modal(async (box, close) => {
      box.classList.add('kx-sheet');
      box.innerHTML = `<div class="kx-head"><img src="icons/kael/kael-idea.png" alt="Kael"><b>${esc(t('kx_title'))}</b>`
        + `<button class="kx-x" aria-label="${esc(t('close'))}">✕</button></div><div class="kx-body"><p class="hint">${esc(t('kx_thinking'))}</p></div>`;
      box.querySelector('.kx-x').onclick = () => close(null);
      const sec = (title, lines) => `<div class="kx-sec"><b>${esc(title)}</b>${lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>`;
      let html = '';
      if (cur.san && cur.parent) {
        html += sec(t('kx_last').replace('{m}', loc(cur.san)), describe(explainMove(cur.parent.fen, cur.san), lang, loc));
      }
      const game = new Chess(fen);
      if (game.isGameOver()) {
        html += sec(t('kx_over'), [t(game.isCheckmate() ? 'kx_over_mate' : 'kx_over_draw')]);
      } else {
        const best = await this.bestMoveHere(fen);
        if (best) {
          const san = uciLineToSan(fen, [best.uci])[0];
          const pv = (best.pv || []).slice(0, 5).map(loc).join(' ');
          html += sec(t('kx_best').replace('{m}', loc(san)), [...describe(explainMove(fen, san), lang, loc), ...(pv && (best.pv || []).length > 1 ? [t('kx_line').replace('{l}', pv)] : [])]);
        } else html += sec(t('kx_best_none'), [t('kx_best_none_text')]);
        const d = dangers(fen);
        if (d.length) html += sec(t('kx_watch'), describe(d, lang, loc));
      }
      const body = box.querySelector('.kx-body');
      if (body) body.innerHTML = html;
    });
  },

  async toggleEngine() {
    this.engineOn = !this.engineOn;
    $('ana-engine').classList.toggle('hidden', !this.engineOn);
    $('ana-engine-toggle').classList.toggle('on', this.engineOn);
    if (this.engineOn) {
      $('ana-engine-lines').innerHTML = `<div class="engine-line">${t('loading')}</div>`;
      this.linesCount = Math.min(MAX_ENGINE_LINES, +(await db.kvGet('engineLines', 2)));
      this.updateLinesControl();
      engine.onLine = lines => this.showLines(lines);
      this.restartEngine();
      if (!(await db.kvGet('firstEngineUsed', false))) { await db.kvSet('firstEngineUsed', true); Badges.checkNew(); }
      Challenges.noteAnalyzed(this.ctx);
    } else {
      engine.stop();
    }
  },

  setLinesCount(n) {
    this.linesCount = n;
    this.updateLinesControl();
    if (this.engineOn) this.restartEngine();
  },

  changeLines(delta) {
    const next = Math.min(MAX_ENGINE_LINES, Math.max(1, (this.linesCount ?? 2) + delta));
    if (next === this.linesCount) return;
    db.kvSet('engineLines', next);
    this.setLinesCount(next);
  },

  updateLinesControl() {
    const n = this.linesCount ?? 2;
    $('ana-lines-count').textContent = n;
    $('ana-lines-minus').disabled = n <= 1;
    $('ana-lines-plus').disabled = n >= MAX_ENGINE_LINES;
  },

  restartEngine() {
    clearTimeout(this.restartTimer);
    clearTimeout(this._engineWatchdog);
    this._engineGen = (this._engineGen || 0) + 1;
    const gen = this._engineGen;
    const fen = this.tree.fen();
    this.restartTimer = setTimeout(async () => {
      const n = this.linesCount ?? Math.min(MAX_ENGINE_LINES, +(await db.kvGet('engineLines', 2)));
      engine.onLine = lines => this.showLines(lines);
      engine.analyse(fen, n).catch(err => {
        if (gen !== this._engineGen) return;
        $('ana-engine-lines').innerHTML = `<div class="engine-line">⚠️ ${esc(engineErrorText(err))}</div>`;
      });
      // Guards against a worker that spawns fine but never emits a single
      // analysis line — no crash event fires in that case, so without this
      // the "loading" placeholder would sit there forever with no way out.
      this._engineWatchdog = setTimeout(() => {
        if (gen !== this._engineGen || !this.engineOn) return;
        $('ana-engine-lines').innerHTML = `<div class="engine-line">⚠️ ${t('engine_timeout')} <button class="btn small" id="ana-engine-retry">${t('retry_btn')}</button></div>`;
        $('ana-engine-retry').onclick = () => this.restartEngine();
      }, 8000);
    }, 200);
  },

  pauseEngine() { if (this.engineOn) engine.stop(); },

  showLines(lines) {
    if (!this.engineOn || activeScreen !== 'analysis') return;
    clearTimeout(this._engineWatchdog);
    // Real analysis counts on its own, with no move requirement — but only
    // once the engine has actually returned a line, so flipping the toggle on
    // and off is not a free streak. Dated rather than a plain flag, or a
    // session left open overnight would never bank the new day. The engine
    // emits several lines a second, so the guard also keeps this cheap.
    if (this._streakEngineDate !== todayStr()) {
      this._streakEngineDate = todayStr();
      Streak.recordActivity({ midGame: true });
    }
    // v286: kept for Kael's explanation of this very position.
    this._lines = lines; this._linesFen = this.tree.fen();
    const el = $('ana-engine-lines');
    el.innerHTML = '';
    for (const ln of lines) {
      const div = document.createElement('div');
      div.className = 'engine-line';
      div.innerHTML = `<b class="${ln.scoreNum >= 0 ? 'good' : 'bad'}">${ln.scoreText}</b> <span class="depth">d${ln.depth}</span> ${pvWithNumbers(this.tree.fen(), ln.pvSan)}`;
      div.onclick = () => { if (ln.firstUci && this.tree.play(uciToMove(ln.firstUci))) this.refresh(); };
      el.appendChild(div);
    }
  },

  editComment(node = this.tree.current) {
    this._commentTarget = node;
    const box = $('ana-comment-box');
    box.classList.remove('hidden');
    $('ana-comment-text').value = node.comment || '';
    $('ana-comment-text').focus();
  },

  // Long-press on a move in the list — quick edit actions for that move.
  moveContextMenu(node, anchor = null) {
    const items = [
      { label: '💬 ' + t('text_before_move'), action: () => this.editComment(node.parent) },
      { label: '💬 ' + t('text_after_move'), action: () => this.editComment(node) },
      // Only a move inside a variation can be promoted (Adrian, 2026-12-09).
      ...(this.tree.isInVariation(node) ? [{ label: '⬆️ ' + t('promote_var'), action: () => { this.pushUndo(); this.tree.promote(node); this.refresh(); } }] : []),
      { label: '🗑 ' + t('delete') + '…', action: () => this.deleteSubmenu(node, anchor), danger: true },
    ];
    if (anchor?.isConnected) popMenu(anchor, items); else sheet(items);
  },

  deleteSubmenu(node, anchor = null) {
    const items = [];
    if (this.tree.isInVariation(node)) {
      items.push({ label: '🗑 ' + t('delete_variation'), action: () => { this.pushUndo(); this.tree.deleteVariation(node); this.refresh(); }, danger: true });
    }
    items.push({ label: '🗑 ' + t('delete_remaining'), action: () => { this.pushUndo(); this.tree.deleteNode(node); this.refresh(); }, danger: true });
    if (node.parent && node.parent !== this.tree.root) {
      items.push({ label: '🗑 ' + t('delete_previous'), action: () => { this.pushUndo(); this.tree.truncateBefore(node); this.refresh(); }, danger: true });
    }
    if (anchor?.isConnected) popMenu(anchor, items); else sheet(items);
  },

  async moreMenu() {
    const items = [
      { label: '📝 ' + t('game_details'), action: () => this.editDetails() },
      { label: '💾 ' + t('save_to_base'), action: () => this.saveToBase() },
      { label: '📤 ' + t('share_game'), action: () => sharePgnText(gameFilename(this.tree.headers), this.tree.toPgn()) },
      { label: '📋 ' + t('copy_pgn'), action: () => { copyText(this.tree.toPgn()); } },
      { label: '📋 ' + t('copy_fen'), action: () => { copyText(this.tree.fen()); } },
      { label: t('hist_view_pgn'), action: () => this.viewPgn() },
      { label: '🤖 ' + t('play_from_here'), action: () => Play.startFromFen(this.tree.fen()) },
    ];
    if (this.tree.current.san) {
      if (this.tree.isInVariation(this.tree.current)) items.push({ label: '⬆️ ' + t('promote_var'), action: () => { this.pushUndo(); this.tree.promote(this.tree.current); this.refresh(); } });
      items.push({ label: '🗑 ' + t('delete'), action: () => this.deleteSubmenu(this.tree.current) });
    }
    if (this.ctx.historyId) {
      items.push({ label: t('hist_delete_game'), danger: true, action: async () => {
        if (await askConfirm(t('history_delete_confirm'))) {
          await db.deleteHistoryGame(this.ctx.historyId);
          this.ctx = { baseId: null, gameId: null, historyId: null };
          this.backToHistory();
        }
      } });
    }
    sheet(items);
  },

  // Copy and Export already exist; this is for actually reading the game text.
  viewPgn() {
    const text = this.tree.toPgn();
    modal((box, close) => {
      box.innerHTML = `<h3>PGN</h3>`;
      const pre = document.createElement('pre');
      pre.className = 'pgn-view';
      pre.textContent = text;
      box.appendChild(pre);
      const row = document.createElement('div');
      row.className = 'row';
      const copy = document.createElement('button');
      copy.className = 'btn primary';
      copy.textContent = t('copy_pgn');
      copy.onclick = () => copyText(text);
      const ok = document.createElement('button');
      ok.className = 'btn';
      ok.textContent = t('ok');
      ok.onclick = () => close(null);
      row.append(copy, ok);
      box.appendChild(row);
    });
  },

  editDetails() {
    const H = this.tree.headers;
    modal((box, close) => {
      box.innerHTML = `<h3>${t('game_details')}</h3>`;
      const fields = [
        ['White', t('white')], ['Black', t('black')],
        ['Event', t('event')], ['Date', t('date')],
      ];
      const inputs = {};
      for (const [k, label] of fields) {
        const l = document.createElement('label'); l.textContent = label; l.className = 'fld-label';
        const i = document.createElement('input'); i.className = 'input';
        i.value = H[k] && H[k] !== '?' ? H[k] : '';
        if (k === 'Date') i.placeholder = '2026.07.05';
        inputs[k] = i;
        box.append(l, i);
      }
      const l = document.createElement('label'); l.textContent = t('result'); l.className = 'fld-label';
      const sel = document.createElement('select'); sel.className = 'input';
      for (const r of ['*', '1-0', '0-1', '1/2-1/2']) {
        const o = document.createElement('option'); o.value = r; o.textContent = r;
        if ((H['Result'] ?? '*') === r) o.selected = true;
        sel.appendChild(o);
      }
      box.append(l, sel);
      const row = document.createElement('div'); row.className = 'row';
      const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('ok');
      ok.onclick = () => {
        for (const [k] of fields) this.tree.setHeader(k, inputs[k].value.trim());
        this.tree.setHeader('Result', sel.value);
        close(null);
      };
      const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = t('cancel');
      ca.onclick = () => close(null);
      row.append(ok, ca);
      box.appendChild(row);
    });
  },

  async saveToBase() {
    let { baseId, gameId } = this.ctx;
    if (!baseId) {
      baseId = await chooseBase();
      if (!baseId) return;
    }
    const H = this.tree.headers;
    const rec = {
      baseId,
      white: H['White'] ?? '?', black: H['Black'] ?? '?',
      event: H['Event'] ?? '', date: H['Date'] ?? '',
      result: H['Result'] ?? '*',
      pgn: this.tree.toPgn(),
      // Which side was at the bottom, so the game opens the same way again
      // (openSavedGame). Not part of the PGN: a shared .pgn file loses it.
      orientation: this.board.orientation === 'b' ? 'b' : 'w',
      updatedAt: Date.now(),
    };
    // A Torneos game keeps its address, so Torneos' "save" finds it later.
    if (H['GameURL']) rec.src = H['GameURL'];
    if (gameId) { rec.id = gameId; await db.updateGame(rec); }
    else { const id = await db.addGame(rec); this.ctx = { baseId, gameId: id }; }
    toast(t('saved'));
  },
};

function copyText(text) {
  navigator.clipboard?.writeText(text).then(() => toast(t('copied'))).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove(); toast(t('copied'));
  });
}

function gameFilename(H) {
  const w = (H['White'] ?? 'blancas').replace(/[^\w-]+/g, '_');
  const b = (H['Black'] ?? 'negras').replace(/[^\w-]+/g, '_');
  return `${w}_vs_${b}.pgn`;
}

// ═════════════════════ DATABASE ═════════════════════

// v276: the colours and signs a base's book can wear (Base.customise).
export const BASE_COLORS = ['#1d4e89', '#1fa774', '#8b5cf6', '#f07b2a', '#e04848', '#0e9f9a', '#c08a1c', '#475569'];
export const BASE_SIGNS = ['♞', '♜', '♛', '♚', '♝', '♟', '★', '🏆', '🔥', '🧩', '🎓', '⚔'];

const Base = {
  currentBaseId: null,
  gamesCache: [],
  basesCache: [],
  filter: null,          // structured advanced-search criteria, or null
  filterResults: null,   // summaries matching `filter`, or null when unfiltered
  filterCapped: false,   // true when the result hit the row cap
  favOnly: false,        // v361: the ★ button — only my starred games

  init() {
    $('base-new').onclick = async () => {
      const bases = await db.listBases();
      if (bases.length >= MAX_DATABASES) {
        toast(t('database_limit_toast').replace('{n}', MAX_DATABASES));
        return;
      }
      const name = await askText(t('base_name'));
      if (name) { await db.createBase(name); this.refresh(); }
    };
    $('base-back').onclick = () => this.showList();
    $('base-hero-cover').onclick = async () => {
      const base = await db.getBase(this.currentBaseId);
      if (!base) return;
      await this.customise(base);
      this.paintHero(base);
    };
    $('base-import').onclick = () => $('pgn-file').click();
    $('pgn-file').addEventListener('change', e => this.importFile(e.target.files[0]));
    // List-view import: take the file first and name the database after it,
    // same as a shared/"open with" PGN (routeIncomingFile) — no name prompt.
    $('base-import-new').onclick = () => $('pgn-file-new').click();
    $('pgn-file-new').addEventListener('change', async e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const bases = await db.listBases();
      if (bases.length >= MAX_DATABASES) {
        toast(t('database_limit_toast').replace('{n}', MAX_DATABASES));
        return;
      }
      const id = await db.createBase(file.name.replace(/\.[^.]+$/, '') || t('my_games'));
      await this.openBase(id);
      await this.importFile(file);
    });
    $('bases-empty-import').onclick = () => $('base-import-new').click();
    $('base-report').onclick = () => Report.openBase(this.currentBaseId);
    $('bases-cbh').onclick = () => modal((box, close) => {
      box.innerHTML = `<p>${esc(t('cbh_note'))}</p>`;
      const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('ok'); ok.onclick = () => close(null);
      box.appendChild(ok);
    });
    $('base-newgame').onclick = () => {
      const tree = new GameTree();
      Analysis.loadTree(tree, { baseId: this.currentBaseId, gameId: null });
    };
    $('base-share').onclick = () => this.shareBase();
    $('base-rename').onclick = async () => {
      const base = await db.getBase(this.currentBaseId);
      const name = await askText(t('base_name'), base.name);
      if (name) { await db.renameBase(this.currentBaseId, name); this.openBase(this.currentBaseId); }
    };
    $('base-delete').onclick = async () => {
      if (await askConfirm(t('delete_base_confirm'))) {
        await db.deleteBase(this.currentBaseId);
        this.showList();
      }
    };
    // Debounced: re-filtering on every keystroke means a full pass over the
    // base per character, which is imperceptible at 500 games and janky at
    // 60,000. A short pause costs nothing and only runs the filter once.
    $('game-search').addEventListener('input', debounce(() => {
      this.gamesShown = 0;                 // a new query starts from page one
      this.renderGames();
    }, 250));
    $('base-search').addEventListener('input', debounce(() => this.renderBases(), 150));
    $('base-sort').onclick = async () => {
      const m = await pickSort(this.sortMode || 'old', ['az', 'za', 'new', 'old']);
      if (!m) return;
      this.sortMode = m; await db.kvSet('baseSort', m); this.renderBases();
    };
    $('game-advanced').onclick = () => this.openAdvanced();
    $('game-fav').onclick = () => {
      this.favOnly = !this.favOnly;
      $('game-fav').classList.toggle('on', this.favOnly);
      $('game-fav').setAttribute('aria-pressed', String(this.favOnly));
      this.gamesShown = 0;
      this.renderGames();
    };
  },

  // Structured filter over the fields a PGN header actually gives us. Elo, ECO
  // and material are deliberately absent: they are not stored, and inventing
  // them would mean re-parsing every game on import.
  openAdvanced() {
    modal((box, close) => {
      const f = this.filter ?? {};
      box.innerHTML = `<h3>${t('adv_search')}</h3>`;

      const mkInput = (labelKey, value = '', extra = {}) => {
        const wrap = document.createElement('div');
        const lab = document.createElement('label');
        lab.className = 'hint';
        lab.style.cssText = 'display:block; margin-bottom:2px;';
        lab.textContent = t(labelKey);
        const inp = document.createElement('input');
        inp.className = 'input';
        inp.value = value;
        Object.assign(inp, extra);
        wrap.append(lab, inp);
        return { wrap, inp };
      };

      const white = mkInput('adv_white', f.white ?? '');
      const black = mkInput('adv_black', f.black ?? '');
      box.append(white.wrap, black.wrap);

      const eitherRow = document.createElement('label');
      eitherRow.className = 'theme-pick-row';
      eitherRow.innerHTML = `<input type="checkbox"><span>${esc(t('adv_either'))}</span>`;
      const eitherCb = eitherRow.querySelector('input');
      eitherCb.checked = !!f.either;
      box.appendChild(eitherRow);

      const event = mkInput('adv_event', f.event ?? '');
      box.appendChild(event.wrap);

      const yearsLab = document.createElement('label');
      yearsLab.className = 'hint';
      yearsLab.style.cssText = 'display:block; margin:8px 0 2px;';
      yearsLab.textContent = t('adv_years');
      const grid = document.createElement('div');
      grid.className = 'adv-grid';
      const from = document.createElement('input');
      from.className = 'input'; from.type = 'number'; from.inputMode = 'numeric';
      from.placeholder = t('adv_from'); from.value = f.yearFrom ?? '';
      const to = document.createElement('input');
      to.className = 'input'; to.type = 'number'; to.inputMode = 'numeric';
      to.placeholder = t('adv_to'); to.value = f.yearTo ?? '';
      grid.append(from, to);
      box.append(yearsLab, grid);

      const resLab = document.createElement('label');
      resLab.className = 'hint';
      resLab.style.cssText = 'display:block; margin:10px 0 4px;';
      resLab.textContent = t('adv_result');
      const seg = document.createElement('div');
      seg.className = 'seg scroll';
      for (const [v, label] of [['', t('adv_any')], ['1-0', '1-0'], ['0-1', '0-1'], ['1/2-1/2', '½-½'], ['*', '*']]) {
        const b = document.createElement('button');
        b.dataset.v = v; b.textContent = label;
        if ((f.result ?? '') === v) b.classList.add('on');
        seg.appendChild(b);
      }
      if (!seg.querySelector('button.on')) seg.firstElementChild.classList.add('on');
      segInit(seg);
      box.append(resLab, seg);

      const row = document.createElement('div');
      row.className = 'row';
      row.style.marginTop = '12px';
      const apply = document.createElement('button');
      apply.className = 'btn primary'; apply.textContent = t('adv_apply');
      const clear = document.createElement('button');
      clear.className = 'btn'; clear.textContent = t('adv_clear');
      apply.onclick = () => {
        const next = {
          white: white.inp.value.trim(),
          black: black.inp.value.trim(),
          either: eitherCb.checked,
          event: event.inp.value.trim(),
          yearFrom: from.value.trim(),
          yearTo: to.value.trim(),
          result: segValue(seg) ?? '',
        };
        close(null);
        this.applyFilter(Object.values(next).some(v => v !== '' && v !== false) ? next : null);
      };
      clear.onclick = () => { close(null); this.applyFilter(null); };
      row.append(apply, clear);
      box.appendChild(row);
    });
  },

  // Runs the structured filter and caches the result for renderGames().
  //
  // Only `date` and `result` are served from an index: their semantics are
  // exact, so an index range means the same thing the user asked for. Name and
  // tournament matching is case- and accent-insensitive substring matching,
  // which an IndexedDB key range cannot express — using a prefix range there
  // would silently drop "Magnus" from "Carlsen, Magnus". Those are applied as
  // a predicate instead, either inside the index cursor or over the summaries
  // already in memory.
  async applyFilter(filter) {
    this.filter = filter;
    this.gamesShown = 0;
    if (!filter) {
      this.filterResults = null;
      this.renderFilterChip();
      this.renderGames();
      return;
    }

    const nq = s => normalizeSearch(s);
    const wantWhite = nq(filter.white), wantBlack = nq(filter.black);
    const wantEvent = nq(filter.event);
    const yFrom = filter.yearFrom, yTo = filter.yearTo;

    const match = (g) => {
      if (wantEvent && !nq(g.event).includes(wantEvent)) return false;
      if (filter.either) {
        // Either name may sit on either side of the board.
        for (const want of [wantWhite, wantBlack].filter(Boolean)) {
          if (!nq(g.white).includes(want) && !nq(g.black).includes(want)) return false;
        }
      } else {
        if (wantWhite && !nq(g.white).includes(wantWhite)) return false;
        if (wantBlack && !nq(g.black).includes(wantBlack)) return false;
      }
      // PGN dates are "YYYY.MM.DD"; a missing or "????" year fails a year filter.
      if (yFrom || yTo) {
        const year = parseInt(String(g.date ?? '').slice(0, 4), 10);
        if (!Number.isFinite(year)) return false;
        if (yFrom && year < +yFrom) return false;
        if (yTo && year > +yTo) return false;
      }
      if (filter.result && g.result !== filter.result) return false;
      return true;
    };

    const LIMIT = MAX_SEARCH_RESULTS;
    try {
      if (yFrom && yTo) {
        this.filterResults = await db.findGamesBy(this.currentBaseId, 'date',
          { from: String(yFrom), to: String(yTo) + '￿' }, { limit: LIMIT, match });
      } else if (filter.result) {
        this.filterResults = await db.findGamesBy(this.currentBaseId, 'result',
          { equals: filter.result }, { limit: LIMIT, match });
      } else {
        this.filterResults = this.gamesCache.filter(match).slice(0, LIMIT);
      }
    } catch (e) {
      // An index query can only fail if the upgrade did not run; falling back
      // to the in-memory pass keeps search working rather than showing nothing.
      this.filterResults = this.gamesCache.filter(match).slice(0, LIMIT);
    }
    this.filterResults.sort((a, b) => b.updatedAt - a.updatedAt);
    this.filterCapped = this.filterResults.length >= LIMIT;
    this.renderFilterChip();
    this.renderGames();
  },

  renderFilterChip() {
    const el = $('game-filter-chip');
    el.classList.toggle('hidden', !this.filter);
    $('game-advanced').classList.toggle('on', !!this.filter);
    if (!this.filter) return;
    const f = this.filter;
    const bits = [];
    if (f.white) bits.push((f.either ? '' : '⚪ ') + f.white);
    if (f.black) bits.push((f.either ? '' : '⚫ ') + f.black);
    if (f.event) bits.push(f.event);
    if (f.yearFrom || f.yearTo) bits.push(`${f.yearFrom || '…'}–${f.yearTo || '…'}`);
    if (f.result) bits.push(f.result);
    const count = tn('adv_matches', this.filterResults?.length ?? 0);
    const label = document.createElement('span');
    label.className = 'ellipsis';
    label.textContent = `${bits.join(' · ')} — ${count}`;
    const btn = document.createElement('button');
    btn.textContent = t('filter_clear');
    btn.onclick = () => this.applyFilter(null);
    el.innerHTML = '';
    el.append(label, btn);
    if (this.filterCapped) toast(t('adv_capped').replace('{n}', this.filterResults.length));
  },

  async refresh() {
    if (this.currentBaseId) return;
    this.showList();
  },

  async showList() {
    this.currentBaseId = null;
    $('base-list-view').classList.remove('hidden');
    $('base-games-view').classList.add('hidden');
    this.basesCache = await db.listBases();
    this.looks = await db.kvGet('baseLooks', {}) || {};
    this.sortMode = await db.kvGet('baseSort', 'old');
    this.renderBases();
    // The Masterclass list moved to the Clase tab in v271 (Students.onEnter
    // fetches it); Bases keeps only a link to it (#base-mc-go).
  },

  // v276 (design audit "A"): each base a coloured book with a small sign on
  // its cover, both the user's to choose (kv baseLooks {id: {c, i}}, this
  // phone only), its games, and ⋯ for "Customise". Kael's three steps while
  // there is no game in any base yet.
  renderBases() {
    const q = normalizeSearch($('base-search').value);
    const el = $('base-list');
    el.innerHTML = '';
    // Count every base I own, not the search-narrowed view — the cap is on how
    // many exist, not how many match the box.
    paintCapCounter('base-count', this.basesCache.length, MAX_DATABASES);
    $('bases-empty').classList.toggle('hidden', this.basesCache.some(b => b.count > 0));
    // v316: the chosen order (oldest first, as before, unless changed).
    $('base-sort-lbl').textContent = t('sort_s_' + (this.sortMode || 'old'));
    const bases = sortItems(this.basesCache, this.sortMode || 'old', { added: b => b.createdAt ?? b.id })
      .filter(b => !q || normalizeSearch(b.name).includes(q));
    bases.forEach(b => {
      const look = this.lookOf(b);
      const item = document.createElement('div');
      item.className = 'list-item base-card';
      item.tabIndex = 0;
      item.setAttribute('role', 'button');
      item.innerHTML = `<span class="base-cover" style="--c:${look.c}" aria-hidden="true">${esc(look.i)}</span>`
        + `<span class="base-txt"><b>${esc(b.name)}</b><span class="sub">${b.count} ${tn('games', b.count)}</span></span>`
        + `<button class="fr-more base-more" type="button" aria-label="${esc(t('base_customise'))}">⋯</button>`;
      item.onclick = () => this.openBase(b.id);
      item.onkeydown = e => { if (e.key === 'Enter' && e.target === item) this.openBase(b.id); };
      item.querySelector('.base-more').onclick = e => {
        e.stopPropagation();
        sheet([
          { label: '🎨 ' + t('base_customise'), action: () => this.customise(b) },
          { label: '📂 ' + t('base_open'), action: () => this.openBase(b.id) },
        ]);
      };
      el.appendChild(item);
    });
  },

  looks: {},
  // A base's cover: the user's choice, else a colour and sign of its own from
  // its id, so two new bases are not the same navy book.
  lookOf(b) {
    const k = String(b.id), mine = this.looks[k] || {};
    const n = Math.abs([...k].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 7));
    return { c: BASE_COLORS.includes(mine.c) ? mine.c : BASE_COLORS[n % BASE_COLORS.length],
      i: BASE_SIGNS.includes(mine.i) ? mine.i : BASE_SIGNS[n % 6] };
  },

  customise(b) {
    const look = this.lookOf(b);
    let c = look.c, i = look.i;
    return modal((box, close) => {
      box.innerHTML = `<h3>${esc(t('base_customise'))}</h3>`
        + `<div class="base-cz-preview"><span class="base-cover big" style="--c:${c}">${esc(i)}</span><b>${esc(b.name)}</b></div>`
        + `<label class="hw-label">${esc(t('base_color'))}</label><div class="base-cz-colors">`
        + BASE_COLORS.map(x => `<button type="button" class="base-sw${x === c ? ' on' : ''}" data-c="${x}" style="--c:${x}" aria-label="${x}"></button>`).join('') + `</div>`
        + `<label class="hw-label">${esc(t('base_sign'))}</label><div class="base-cz-signs">`
        + BASE_SIGNS.map(x => `<button type="button" class="base-sg${x === i ? ' on' : ''}" data-i="${esc(x)}">${esc(x)}</button>`).join('') + `</div>`;
      const cover = box.querySelector('.base-cover');
      box.querySelectorAll('.base-sw').forEach(sw => sw.onclick = () => {
        c = sw.dataset.c; cover.style.setProperty('--c', c);
        box.querySelectorAll('.base-sw').forEach(x => x.classList.toggle('on', x === sw));
      });
      box.querySelectorAll('.base-sg').forEach(sg => sg.onclick = () => {
        i = sg.dataset.i; cover.textContent = i;
        box.querySelectorAll('.base-sg').forEach(x => x.classList.toggle('on', x === sg));
      });
      const row = document.createElement('div');
      row.className = 'row';
      const ok = document.createElement('button');
      ok.className = 'btn primary'; ok.textContent = t('save');
      ok.onclick = async () => {
        this.looks[String(b.id)] = { c, i };
        await db.kvSet('baseLooks', this.looks);
        close(true);
        this.renderBases();
      };
      const ca = document.createElement('button');
      ca.className = 'btn'; ca.textContent = t('cancel');
      ca.onclick = () => close(null);
      row.append(ok, ca);
      box.appendChild(row);
    });
  },

  async openBase(id) {
    // openBase() also runs when Analysis.backToBase() returns to the SAME base.
    // Only a real base SWITCH throws away the search box and the filter — a
    // filter belongs to the base it was built against. Coming back to the same
    // base keeps them.
    const sameBase = this.currentBaseId === id;
    this.currentBaseId = id;
    const base = await db.getBase(id);
    if (!base) { this.showList(); return; }
    $('base-list-view').classList.add('hidden');
    $('base-games-view').classList.remove('hidden');
    $('base-games-title').textContent = base.name;
    // Summaries only — the PGN text is fetched when a game is actually opened.
    this.gamesCache = await db.listGameSummaries(id);
    this.gamesCache.sort((a, b) => b.updatedAt - a.updatedAt);
    this.gamesShown = 0;
    this.paintHero(base);
    if (sameBase) {
      // Keep the search text and the filter, but RE-RUN the filter against the
      // freshly loaded gamesCache via applyFilter() rather than reusing the old
      // filterResults array — that array can still name games since deleted.
      if (this.filter) await this.applyFilter(this.filter);
      else this.renderGames();
    } else {
      $('game-search').value = '';
      this.filter = null;
      this.filterResults = null;
      this.filterCapped = false;
      this.renderFilterChip();
      this.renderGames();
    }
  },

  // v352: the top of an open base — its cover (tap it to change it), how many
  // games, and how they ended, counted over the whole base, not the search.
  paintHero(base) {
    const look = this.lookOf(base), cover = $('base-hero-cover');
    cover.style.setProperty('--c', look.c);
    cover.textContent = look.i;
    const n = this.gamesCache.length;
    $('base-hero-count').textContent = `${n} ${tn('games', n)}`;
    const c = { '1-0': 0, '1/2-1/2': 0, '0-1': 0 };
    for (const g of this.gamesCache) if (g.result in c) c[g.result]++;
    $('base-hero-stats').innerHTML = [['1-0', 'w', 'base_res_w'], ['1/2-1/2', 'd', 'base_res_d'], ['0-1', 'b', 'base_res_b']]
      .map(([r, k, key]) => `<span class="base-st ${k}" title="${esc(t(key))}" aria-label="${esc(t(key))}: ${c[r]}"><i>${resultShort(r)}</i><b>${c[r]}</b></span>`).join('');
  },

  // The one source of truth for what the game list is showing, in display
  // order: the advanced filter's results (or the whole base) narrowed by the
  // quick-search box. renderGames() draws these; Analysis.gotoAdjacentGame()
  // and Analysis.updateBaseNav() step through the SAME list, so the ◀ ▶ arrows
  // can never disagree with what is on screen.
  //
  // Match only White/Black — the visible name of each entry. Event is
  // excluded: repertoire-style PGNs (one big book, many chapters) tend to
  // repeat the same Event string across every game, which would make search
  // match nearly the whole database instead of narrowing it. The quick search
  // narrows whatever the advanced filter left, so the two combine.
  visibleGames() {
    const q = normalizeSearch($('game-search').value);
    const source = this.filterResults ?? this.gamesCache;
    return source.filter(g => (!this.favOnly || Fav.has('game', g.id)) &&
      (!q || normalizeSearch(`${g.white} ${g.black}`).includes(q)));
  },

  renderGames() {
    const el = $('game-list');
    el.innerHTML = '';
    const games = this.visibleGames();
    if (!games.length) {
      el.innerHTML = `<p class="hint">${esc(t(this.favOnly ? 'fav_none_game' : 'no_games'))}</p>`;
      return;
    }
    // Draw a page at a time. One <button> per game meant a large base built
    // tens of thousands of DOM nodes on open, which froze the tab even when
    // the data itself fitted in memory.
    const PAGE = 200;
    this.gamesShown = Math.max(PAGE, Math.min(this.gamesShown || PAGE, games.length));
    const page = games.slice(0, this.gamesShown);
    for (const g of page) {
      const item = document.createElement('button');
      item.className = 'list-item game-row';
      item.innerHTML = gameRowHtml(g).replace('<span class="gr-chev"', starHtml('game', g.id) + '<span class="gr-chev"');
      item.onclick = e => {
        if (onStarClick(e, on => { if (!on && this.favOnly) item.remove(); })) return;
        this.openGame(g);
      };
      item.oncontextmenu = (e) => { e.preventDefault(); this.gameMenu(g); };
      // long-press for mobile
      let timer = null;
      item.addEventListener('pointerdown', () => { timer = setTimeout(() => { timer = null; this.gameMenu(g); }, 550); });
      item.addEventListener('pointerup', () => clearTimeout(timer));
      item.addEventListener('pointermove', () => clearTimeout(timer));
      el.appendChild(item);
    }
    if (games.length > page.length) {
      const more = document.createElement('button');
      more.className = 'btn';
      more.style.cssText = 'margin-top:8px; width:100%';
      more.textContent = `${t('load_more')} (${t('games_shown')
        .replace('{n}', page.length).replace('{total}', games.length)})`;
      more.onclick = () => { this.gamesShown = page.length + PAGE; this.renderGames(); };
      el.appendChild(more);
    }
  },

  gameMenu(g) {
    sheet([
      { label: '📤 ' + t('share_game'), action: async () => {
          const full = await db.getGame(g.id);          // summaries carry no PGN
          if (full) sharePgnText(gameFilename({ White: g.white, Black: g.black }), full.pgn);
        } },
      { label: '🗑 ' + t('delete'), action: async () => {
          if (await askConfirm(t('delete_game_confirm'))) { await db.deleteGame(g.id); Fav.forget('game', g.id); this.openBase(this.currentBaseId); }
        }, danger: true },
    ]);
  },

  async openGame(g) {
    try {
      // The list holds summaries only, so fetch the move text on demand.
      const full = g.pgn ? g : await db.getGame(g.id);
      if (!full || !full.pgn) { toast(t('import_failed')); return; }
      Analysis.openSavedGame(full);
    } catch (e) {
      toast(t('import_failed'));
    }
  },

  // Streams the file instead of reading it whole. The old version held the
  // entire text, an array of every line, and an array of every parsed game in
  // memory at once — about 3x the file size — so a large PGN killed the tab
  // long before IndexedDB was ever the limit. Here memory stays flat: one
  // buffer plus one batch, no matter how big the file is.
  async importFile(file) {
    if (!file) return;
    $('pgn-file').value = '';
    if (/\.cbh$/i.test(file.name)) { await modal((box, close) => { box.innerHTML = `<p>${t('cbh_note')}</p>`; const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = t('ok'); b.onclick = () => close(null); box.appendChild(b); }); return; }

    const BATCH = 500;
    const baseId = this.currentBaseId;
    let imported = 0, skipped = 0, cancelled = false;

    const ui = importProgress(file.name, () => { cancelled = true; });
    try {
      // Read in slices rather than via streams: Blob.slice().text() is
      // supported everywhere the app runs, and a 1 MB window is small enough
      // that decoding never spikes memory.
      const SLICE = 1 << 20;
      let offset = 0, buf = '', batch = [], bytes = 0;
      const readNext = async () => {
        if (offset >= file.size) return null;
        const blob = file.slice(offset, Math.min(offset + SLICE, file.size));
        offset += SLICE;
        return await blob.text();
      };

      const flush = async () => {
        if (!batch.length) return;
        await db.addGamesBatch(batch);
        imported += batch.length;
        batch = [];
        ui.update(imported, skipped, bytes / file.size);
      };
      const take = (chunk) => {
        const H = headersFromPgn(chunk);
        if (!H['White'] && !/\d+\./.test(chunk)) { skipped++; return; }
        batch.push({ baseId, white: H['White'] ?? '?', black: H['Black'] ?? '?',
                     event: H['Event'] ?? '', date: H['Date'] ?? '',
                     result: H['Result'] ?? '*', pgn: chunk.trim(), updatedAt: Date.now() });
      };

      for (;;) {
        const value = await readNext();
        if (value === null || cancelled) break;
        bytes += value.length;
        buf += value;
        // Keep the trailing fragment: the last game in the buffer may be cut
        // mid-way through this chunk, so only games before the final header
        // block are complete.
        const parts = splitPgn(buf);
        if (parts.length > 1) {
          buf = parts.pop();
          for (const p of parts) take(p);
          while (batch.length >= BATCH) {
            const slice = batch.splice(0, BATCH);
            await db.addGamesBatch(slice);
            imported += slice.length;
            ui.update(imported, skipped, bytes / file.size);
          }
        }
        // let the UI paint between chunks
        await new Promise(r => setTimeout(r, 0));
      }
      if (!cancelled && buf.trim()) for (const p of splitPgn(buf)) take(p);
      await flush();

      ui.close();
      if (!imported) { toast(t('import_failed')); return; }
      toast(`${imported} ${tn('imported', imported)}`);
      if (!(await db.kvGet('firstImportDone', false))) { await db.kvSet('firstImportDone', true); Badges.checkNew(); }
      this.openBase(baseId);
    } catch (e) {
      ui.close();
      console.error('import failed', e);
      toast(t('import_failed'));
    }
  },

  async shareBase() {
    const base = await db.getBase(this.currentBaseId);
    const games = await db.listGames(this.currentBaseId);
    const all = games.map(g => g.pgn.trim()).join('\n\n') + '\n';
    sharePgnText(`${base.name.replace(/[^\w-]+/g, '_')}.pgn`, all);
  },
};

// Runs fn once the caller has stopped calling for `wait` ms.
export function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function normalizeSearch(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// One game as a .list-item's contents: "White – Black  result" over
// "event · date". Shared by the Bases game list and the Openings game picker so
// a game reads the same wherever it is listed.
// v352: a game in a base — its result as a badge on the left, White over
// Black (the winner in bold), then the event and the date.
const resultShort = r => r === '1/2-1/2' ? '½–½' : r === '1-0' ? '1–0' : r === '0-1' ? '0–1' : (r || '*');
export function gameRowHtml(g) {
  const sub = [g.event, g.date].filter(x => x && x !== '?').join(' · ');
  const r = g.result ?? '*', k = r === '1-0' ? 'w' : r === '0-1' ? 'b' : r === '1/2-1/2' ? 'd' : 'u';
  return `<span class="gr-res ${k}" aria-label="${esc(r)}">${esc(resultShort(r))}</span>`
    + `<span class="gr-txt"><span class="gr-p${k === 'w' ? ' win' : ''}"><i class="gr-dot w"></i>${esc(g.white)}</span>`
    + `<span class="gr-p${k === 'b' ? ' win' : ''}"><i class="gr-dot b"></i>${esc(g.black)}</span>`
    + (sub ? `<span class="sub">${esc(sub)}</span>` : '') + `</span><span class="gr-chev" aria-hidden="true">›</span>`;
}

// ═════════════════════ LIMITS & STORAGE ═════════════════════
// One page that names every real cap. Each number is pulled from the constant
// that ENFORCES it — never retyped — so the page can't drift when a cap moves.
// MAX_DATABASES / MAX_ENGINE_LINES / MAX_SEARCH_RESULTS are module consts here;
// MAX_MASTERCLASSES / MAX_CHAPTERS / MAX_CHAPTER_BYTES / MAX_MEMBERS /
// MAX_STUDENTS / MAX_TEACHERS come from
// firebase.js; MAX_RADAR_THEMES and Rush.MAX_STRIKES live further down this
// file and are read at call time, once the module has finished evaluating.
function capRows() {
  return [
    [t('cap_databases'), String(MAX_DATABASES)],
    [t('cap_masterclasses'), String(MAX_MASTERCLASSES)],
    [t('cap_chapters'), String(MAX_CHAPTERS)],
    [t('cap_chapter_size'), `${Math.round(MAX_CHAPTER_BYTES / 1000)} KB`],
    [t('cap_members'), String(MAX_MEMBERS)],
    [t('cap_students'), String(MAX_STUDENTS)],
    [t('cap_teachers'), String(MAX_TEACHERS)],
    [t('cap_search'), MAX_SEARCH_RESULTS.toLocaleString()],
    [t('cap_engine_lines'), String(MAX_ENGINE_LINES)],
    [t('cap_radar'), String(MAX_RADAR_THEMES)],
    [t('cap_rush'), String(Rush.MAX_STRIKES)],
    // Books (Read tab) have no fixed count cap — the only limit is the device's
    // own storage, which the Read shelf shows live. This row keeps that fact in
    // the one place every other limit is named.
    [t('cap_books'), t('cap_books_val')],
  ];
}

function openLimitsSheet() {
  modal((box, close) => {
    const rows = capRows().map(([label, val]) =>
      `<div class="cap-row"><span>${esc(label)}</span><b>${esc(val)}</b></div>`).join('');
    box.innerHTML =
      `<h3>${esc(t('limits_title'))}</h3>` +
      `<div class="cap-list">${rows}</div>` +
      `<h3 class="cap-storage-h">${esc(t('storage_heading'))}</h3>` +
      `<p class="hint cap-storage-body">${esc(t('storage_body'))}</p>`;
    const actions = document.createElement('div');
    actions.className = 'cap-actions';
    const backup = document.createElement('button');
    // v399: a browser saves everything in one file (js/transfer.js), and so does
    // the Android app from 2.0.2. 2.0.0 and 2.0.1 save the bases only: their
    // share sheet cannot carry a shelf of books.
    const basesOnly = NATIVE && !nativeCanSaveBig;
    backup.className = 'btn primary'; backup.textContent = '📤 ' + t(basesOnly ? 'backup_all' : 'tr_save_btn');
    backup.onclick = () => { close(null); if (basesOnly) backupAllBases(); else openSaveSheet(); };
    const restore = document.createElement('button');
    restore.className = 'btn'; restore.textContent = '📥 ' + t('restore_backup');
    restore.onclick = () => { close(null); pickBackup(async f => { if (await isBackupFile(f)) bringIn(f); else restoreBackup(f); }); };
    const move = document.createElement('button');
    move.className = 'btn'; move.textContent = '🔄 ' + t('tr_card_btn');
    move.onclick = () => { close(null); openMoveSheet(); };
    const done = document.createElement('button');
    done.className = 'btn cap-close'; done.textContent = t('close');
    done.onclick = () => close(null);
    actions.append(backup, restore, ...(NATIVE ? [move] : []), done);
    box.append(actions);
  });
}

// Every base and its games in one JSON file, base names preserved, handed to
// the OS through the same share/download path a single-base export uses.
async function backupAllBases() {
  const bases = await db.listBases();
  if (!bases.length) { toast(t('backup_empty')); return; }
  const out = { app: 'chess-training-center', type: 'bases-backup', version: 1,
                exportedAt: Date.now(), bases: [] };
  for (const b of bases) {
    const games = await db.listGames(b.id);
    // Store only the fields a game needs — never the local id or baseId, which
    // are meaningless on the device that restores them.
    out.bases.push({
      name: b.name,
      games: games.map(g => ({ white: g.white, black: g.black, event: g.event,
        date: g.date, result: g.result, pgn: g.pgn, updatedAt: g.updatedAt })),
    });
  }
  const stamp = new Date().toISOString().slice(0, 10);
  await shareTextFile(`chess-bases-backup-${stamp}.json`, JSON.stringify(out), 'application/json');
}

// Two small stacked-choice dialogs. Neither restore question has a safe default,
// so each is asked plainly and cancels (returns null) on tap-outside.
function askDupChoice(n) {
  return modal((box, close) => {
    box.innerHTML = `<h3>${esc(t('restore_dup_title'))}</h3><p class="hint">${esc(t('restore_dup_body').replace('{n}', n))}</p>`;
    const wrap = document.createElement('div'); wrap.className = 'cap-actions';
    const copy = document.createElement('button'); copy.className = 'btn primary'; copy.textContent = t('restore_dup_copy');
    const skip = document.createElement('button'); skip.className = 'btn'; skip.textContent = t('restore_dup_skip');
    const ca = document.createElement('button'); ca.className = 'btn cap-close'; ca.textContent = t('cancel');
    copy.onclick = () => close('copy'); skip.onclick = () => close('skip'); ca.onclick = () => close(null);
    wrap.append(copy, skip, ca); box.append(wrap);
  });
}

function askCapChoice(have, want) {
  return modal((box, close) => {
    const body = t('restore_cap_body').replace('{have}', have).replace('{want}', want).replace('{max}', MAX_DATABASES);
    box.innerHTML = `<h3>${esc(t('restore_cap_title'))}</h3><p class="hint">${esc(body)}</p>`;
    const wrap = document.createElement('div'); wrap.className = 'cap-actions';
    const fit = document.createElement('button'); fit.className = 'btn primary'; fit.textContent = t('restore_cap_fit');
    const ca = document.createElement('button'); ca.className = 'btn cap-close'; ca.textContent = t('cancel');
    fit.onclick = () => close('fit'); ca.onclick = () => close(null);
    wrap.append(fit, ca); box.append(wrap);
  });
}

// Reads a backup file back into local bases. Two guards, both required by the
// task: never silently pass the 10-base cap, and never silently duplicate a
// base that is already here — ask instead. Recreated through addGamesBatch in
// 500-game chunks so a big restore never opens one giant transaction.
async function restoreBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); }
  catch { toast(t('restore_bad')); return; }
  const incoming = data && Array.isArray(data.bases) ? data.bases : null;
  if (!incoming) { toast(t('restore_bad')); return; }
  const valid = incoming.filter(b => b && typeof b.name === 'string' && Array.isArray(b.games));
  if (!valid.length) { toast(t('restore_none')); return; }

  const existing = await db.listBases();
  const existingNames = new Set(existing.map(b => b.name));

  // A base whose name is already here is a duplicate: ask once for the whole set.
  const dups = valid.filter(b => existingNames.has(b.name));
  let importDups = false;
  if (dups.length) {
    const choice = await askDupChoice(dups.length);
    if (choice === null) return;                 // cancelled
    importDups = choice === 'copy';
  }
  let toCreate = importDups ? valid : valid.filter(b => !existingNames.has(b.name));
  if (!toCreate.length) { toast(t('restore_nothing_new')); return; }

  // Never blow past the cap. If the restore would, offer to fill only what fits.
  const room = MAX_DATABASES - existing.length;
  if (toCreate.length > room) {
    if (await askCapChoice(existing.length, toCreate.length) !== 'fit') return;
    toCreate = toCreate.slice(0, Math.max(0, room));
    if (!toCreate.length) { toast(t('restore_full')); return; }
  }

  const BATCH = 500;
  const total = toCreate.reduce((n, b) => n + b.games.length, 0);
  let cancelled = false;
  const ui = importProgress(file.name, () => { cancelled = true; });
  let done = 0, basesMade = 0;
  try {
    for (const b of toCreate) {
      if (cancelled) break;
      // A copy of an existing base keeps a distinct name from the original.
      let name = existingNames.has(b.name) ? `${b.name} (${t('restore_copy_tag')})` : b.name;
      const baseId = await db.createBase(name);
      existingNames.add(name);
      basesMade++;
      let batch = [];
      for (const g of b.games) {
        if (cancelled) break;
        batch.push({ baseId, white: g.white ?? '?', black: g.black ?? '?',
          event: g.event ?? '', date: g.date ?? '', result: g.result ?? '*',
          pgn: String(g.pgn ?? ''), updatedAt: g.updatedAt ?? Date.now() });
        if (batch.length >= BATCH) {
          await db.addGamesBatch(batch); done += batch.length; batch = [];
          ui.update(done, 0, total ? done / total : 1);
          await new Promise(r => setTimeout(r, 0));
        }
      }
      if (batch.length) { await db.addGamesBatch(batch); done += batch.length; ui.update(done, 0, total ? done / total : 1); }
    }
    ui.close();
    toast(t('restore_done').replace('{b}', basesMade).replace('{g}', done.toLocaleString()));
    if (activeScreen === 'base') Base.showList();
  } catch (e) {
    ui.close();
    console.error('restore failed', e);
    toast(t('restore_bad'));
  }
}


// ═════════════════════ GAME REVIEW ═════════════════════

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const GR_CATEGORY_COLOR = { brilliant: '#1fb6a6', best: 'var(--success)', good: 'var(--accent)', mistake: 'var(--warning)', blunder: 'var(--danger)' };
// v363: the move-quality marks are coloured chess signs, not emoji.
const GR_MARK = { brilliant: ['!!', '#1fa774'], best: ['!', '#2e9d5a'], good: ['✓', '#8a9a5b'], mistake: ['?', '#e08a2a'], blunder: ['??', '#e04848'] };
const GR_CATEGORY_ICON = Object.fromEntries(Object.entries(GR_MARK).map(([k, [m, c]]) => [k, `<span class="gr-mark" style="background:${c}">${m}</span>`]));
const GR_CATEGORIES = ['brilliant', 'best', 'good', 'mistake', 'blunder'];

function grClassify(cpLoss, isSac) {
  if (cpLoss <= 10) return isSac ? 'brilliant' : 'best';
  if (cpLoss <= 50) return 'good';
  if (cpLoss <= 200) return 'mistake';
  return 'blunder';
}

// A capture-or-hang move that the opponent could immediately recapture at a
// material loss for the mover, yet the engine still rates it near-best —
// a simple proxy for "brilliant" sacrifices. Excludes forced moves (the
// only legal move is never a "choice") and moves made from an already
// clearly-lost position (delaying an inevitable loss isn't brilliant).
function grIsSacrifice(move, legalMoveCount, evalBeforeMover) {
  if (legalMoveCount <= 1) return false;
  if (evalBeforeMover < -300) return false;
  const movedVal = PIECE_VALUE[move.piece] || 0;
  const gainedVal = move.captured ? (PIECE_VALUE[move.captured] || 0) : 0;
  if (movedVal - gainedVal < 2) return false;
  const chessAfter = new Chess(move.afterFen);
  return chessAfter.moves({ verbose: true }).some(m => m.to === move.to && m.captured);
}

function grAccuracy(avgCpLoss) {
  const acc = 103.1668 * Math.exp(-0.04354 * avgCpLoss) - 3.1668;
  return Math.max(0, Math.min(100, acc));
}

function grBuildMoves(startFen, sanHistory) {
  const chess = new Chess(startFen);
  const moves = [];
  for (const san of sanHistory) {
    const legalMoveCount = chess.moves().length;
    const mv = chess.move(san);
    moves.push({ san: mv.san, color: mv.color, piece: mv.piece, captured: mv.captured, to: mv.to, afterFen: chess.fen(), legalMoveCount });
  }
  return moves;
}

function grChartSvg(evals, cats) {
  const W = 600, H = 110, CLAMP = 500;
  const N = evals.length;
  const clamp = v => Math.max(-CLAMP, Math.min(CLAMP, v));
  const xFor = i => (i / (N - 1)) * W;
  const yFor = v => H / 2 - (clamp(v) / CLAMP) * (H / 2 - 6);
  let line = `M 0 ${yFor(evals[0]).toFixed(1)}`;
  for (let i = 1; i < N; i++) line += ` L ${xFor(i).toFixed(1)} ${yFor(evals[i]).toFixed(1)}`;
  const area = `${line} L ${W} ${H} L 0 ${H} Z`;
  const dots = cats.map((cat, idx) => {
    if (cat !== 'brilliant' && cat !== 'mistake' && cat !== 'blunder') return '';
    const i = idx + 1;
    return `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(evals[i]).toFixed(1)}" r="4.5" fill="${GR_CATEGORY_COLOR[cat]}" stroke="var(--panel)" stroke-width="1.5"/>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="gr-chart" preserveAspectRatio="none">
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="var(--muted)" stroke-opacity=".35" stroke-width="1"/>
    <path d="${area}" fill="var(--text)" fill-opacity=".12"/>
    <path d="${line}" fill="none" stroke="var(--text)" stroke-width="2"/>
    ${dots}
  </svg>`;
}

export const GameReview = {
  async open({ startFen, sanHistory, whiteName, blackName, outcome }) {
    const moves = grBuildMoves(startFen, sanHistory);
    const fens = [startFen, ...moves.map(m => m.afterFen)];

    await modal(async (box, close) => {
      box.innerHTML = `
        <div class="kael-modal-head"><img src="icons/kael/kael-bust.png" class="kael-portrait" alt="Kael"></div>
        <div class="kael-bubble"><b>${esc(t('game_review_title'))}</b><p>${esc(t('game_review_analyzing'))}</p></div>
        <div class="gr-spinner"></div>
        <div class="gr-progress" id="gr-progress">0 / ${fens.length}</div>`;

      // Reviewing a game means one engine evaluation per position, so a long
      // game keeps this loop running for many seconds. Dismissing the modal in
      // the middle of that (a tap on the backdrop) detaches `box`, and every
      // $('gr-…') lookup below it then returns null. Bail out the moment the
      // modal is gone: without this the loop ran on and wrote its results into
      // the detached box, and the resulting TypeError — thrown inside an async
      // builder nobody awaits — reached the page as an unhandled rejection and
      // put the full-screen crash overlay over a perfectly healthy app.
      const evals = [];
      for (let i = 0; i < fens.length; i++) {
        evals.push(await engine.evaluate(fens[i], 220));
        if (!box.isConnected) { engine.stop(); return; }
        const p = $('gr-progress');
        if (p) p.textContent = `${i + 1} / ${fens.length}`;
      }

      const cats = moves.map((mv, i) => {
        const before = evals[i], after = evals[i + 1];
        const cpLoss = Math.max(0, mv.color === 'w' ? before - after : after - before);
        const evalBeforeMover = mv.color === 'w' ? before : -before;
        const isSac = cpLoss <= 10 && grIsSacrifice(mv, mv.legalMoveCount, evalBeforeMover);
        return grClassify(cpLoss, isSac);
      });
      const cpLosses = moves.map((mv, i) => {
        const before = evals[i], after = evals[i + 1];
        return Math.max(0, mv.color === 'w' ? before - after : after - before);
      });

      const counts = { w: {}, b: {} };
      for (const c of GR_CATEGORIES) { counts.w[c] = 0; counts.b[c] = 0; }
      let cplW = 0, cplB = 0, nW = 0, nB = 0;
      moves.forEach((mv, i) => {
        const side = mv.color === 'w' ? 'w' : 'b';
        counts[side][cats[i]]++;
        if (side === 'w') { cplW += cpLosses[i]; nW++; } else { cplB += cpLosses[i]; nB++; }
      });
      const accW = grAccuracy(nW ? cplW / nW : 0);
      const accB = grAccuracy(nB ? cplB / nB : 0);

      const kaelMsg = pickKael(KAEL_GAME_REVIEW[outcome] || KAEL_GAME_REVIEW.draw);
      const tableRows = GR_CATEGORIES.map(c => `
        <tr>
          <td>${GR_CATEGORY_ICON[c]} ${esc(t('cat_' + c))}</td>
          <td style="color:${GR_CATEGORY_COLOR[c]}">${counts.w[c]}</td>
          <td style="color:${GR_CATEGORY_COLOR[c]}">${counts.b[c]}</td>
        </tr>`).join('');

      box.innerHTML = `
        <div class="kael-modal-head"><img src="icons/kael/kael-bust.png" class="kael-portrait" alt="Kael"></div>
        <div class="kael-bubble"><b>${esc(t('game_review_title'))}</b><p>${esc(kaelMsg.text)}</p></div>
        ${grChartSvg(evals, cats)}
        <div class="gr-players">
          <div class="gr-player"><b>${esc(whiteName)}</b><span class="gr-accuracy">${accW.toFixed(1)}</span></div>
          <div class="gr-player"><b>${esc(blackName)}</b><span class="gr-accuracy">${accB.toFixed(1)}</span></div>
        </div>
        <table class="gr-table">${tableRows}</table>
        <div class="gr-cpl"><span>${esc(t('game_review_cpl'))}: ${Math.round(cplW)}</span><span>${Math.round(cplB)}</span></div>
        <div class="gr-actions">
          <button class="btn" id="gr-analyze">${esc(t('analyze_game'))}</button>
          <button class="btn primary" id="gr-close">${esc(t('close'))}</button>
        </div>`;
      $('gr-close').onclick = () => close(null);
      $('gr-analyze').onclick = () => {
        close(null);
        const tree = treeFromHistory(startFen, moves.map(m => m.san));
        const NAG_FOR = { brilliant: 3, mistake: 2, blunder: 4 };
        let node = tree.root;
        moves.forEach((mv, i) => {
          node = node.children[0];
          const nag = NAG_FOR[cats[i]];
          if (nag) node.nags.push(nag);
        });
        tree.setHeader('White', whiteName);
        tree.setHeader('Black', blackName);
        tree.setHeader('Date', todayStr().replace(/-/g, '.'));
        const finalChess = new Chess(fens[fens.length - 1]);
        if (finalChess.isCheckmate()) tree.setHeader('Result', finalChess.turn() === 'w' ? '0-1' : '1-0');
        else if (finalChess.isDraw()) tree.setHeader('Result', '1/2-1/2');
        engine.stop();
        Analysis.loadTree(tree, { baseId: null, gameId: null, fromGameReview: true });
      };
    });
  },
};

export function treeFromHistory(startFen, sanList) {
  const tree = new GameTree(startFen === START_FEN ? undefined : startFen);
  for (const san of sanList) tree.play(san);
  return tree;
}


export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ═════════════════════ PUZZLE SESSION LOG ═════════════════════
// A per-mode record of the puzzles attempted since the app opened, drawn as a
// strip of dots under the board: green solved, red missed. It exists so that
// "next puzzle" is no longer a one-way door — any earlier puzzle can be
// reopened and stepped through. Review happens on its own modal board so the
// puzzle currently in play keeps its state untouched.

// "+10" / "-10" — the ELO an attempt moved, for the badge and the strip.
export const eloDeltaText = d => (d > 0 ? '+' : '') + d;

export const PuzzleLog = {
  logs: { puzzles: [], blind: [], rush: [], calc: [], survival: [] },
  // Sealed Moves has no row to spare under its board: its strip is drawn in the
  // sheet its rating opens (js/calc-ui.js openProgress), while that is open.
  containers: { puzzles: 'puzzle-log', blind: 'blind-log', rush: 'rush-log', calc: 'calc-log', survival: 'survival-log' },

  // `delta` is the ELO that attempt moved. Null where a puzzle has no rating
  // of its own (a Rush run is scored as one run), and those dots keep showing
  // their position in the strip instead.
  // `note` ({ icon, text }) marks a dot as special — a Blindfold puzzle played
  // in list mode — with the icon on the dot and the text in its label.
  // `text` replaces what the dot shows (Survival: "1532 (45 s)").
  add(mode, puzzle, solved, delta = null, note = null, text = null) {
    if (!puzzle) return;
    const entry = { puzzle, solved, delta, note, text };
    this.logs[mode].push(entry);
    this.render(mode);
    return entry;
  },

  reset(mode) { this.logs[mode] = []; this.render(mode); },

  render(mode) {
    const el = $(this.containers[mode]);
    if (!el) return;
    el.innerHTML = '';
    // v355 (audit): a card with "This session" and the two totals on top, and
    // each attempt as a soft green or red chip with a tick or a cross.
    const list = this.logs[mode], ok = list.filter(e => e.solved).length;
    el.classList.toggle('has', list.length > 0);
    if (list.length) {
      const head = document.createElement('div');
      head.className = 'plog-head';
      head.innerHTML = `<span>${esc(t('plog_session'))}</span><span><b class="ok">✓ ${ok}</b><b class="miss">✗ ${list.length - ok}</b></span>`;
      el.appendChild(head);
    }
    list.forEach((entry, i) => {
      const b = document.createElement('button');
      b.className = 'plog-dot ' + (entry.solved ? 'ok' : 'miss');
      b.innerHTML = `<i class="plog-i" aria-hidden="true">${entry.solved ? '✓' : '✗'}</i>` + esc((entry.note ? entry.note.icon : '') +
        (entry.text ?? (entry.delta == null ? String(i + 1) : eloDeltaText(entry.delta))));
      const label = `${t('log_review_title').replace('{n}', i + 1)} — ${t(entry.solved ? 'log_solved' : 'log_missed')}` +
        (entry.text ? ` — ${entry.text}` : '') +
        (entry.delta == null ? '' : ` — ${t(mode === 'calc' ? 'calc_elo' : 'puzzle_elo')} ${eloDeltaText(entry.delta)}`) +
        (entry.note ? ` — ${entry.note.text}` : '');
      b.title = label;
      b.setAttribute('aria-label', label);
      b.onclick = () => this.review(mode, i);
      el.appendChild(b);
    });
  },

  // Read-only replay: the position the player faced, then the solution one
  // move at a time.
  review(mode, i) {
    const entry = this.logs[mode]?.[i];
    if (!entry) return;
    this.show(entry.puzzle, t('log_review_title').replace('{n}', i + 1),
      `${t(entry.solved ? 'log_solved' : 'log_missed')} · ${t('log_rating').replace('{n}', entry.puzzle.rating)}`,
      { give: true });
  },

  // The replay itself, for any puzzle object — also a student's homework
  // result on the teacher's phone (js/students.js, stage 6), where `give` is
  // off: that puzzle is already homework.
  show(p, title, metaText, { give: canGive = false } = {}) {
    const chess = new Chess(p.fen);
    const frames = [{ fen: chess.fen(), last: null }];
    for (const u of p.moves) {
      let m = null;
      try { m = chess.move(uciToMove(u)); } catch { break; }
      frames.push({ fen: chess.fen(), last: { from: m.from, to: m.to } });
    }
    // The side to move in a puzzle FEN is the opponent — their move is the
    // first in the list — so the player has the other colour.
    const playerColor = new Chess(p.fen).turn() === 'w' ? 'b' : 'w';

    modal((box, close) => {
      box.innerHTML = `<h3>${esc(title)}</h3>`;
      const meta = document.createElement('p');
      meta.className = 'hint';
      meta.textContent = metaText;
      box.appendChild(meta);

      const holder = document.createElement('div');
      holder.className = 'board-wrap';
      box.appendChild(holder);
      const board = new Board(holder, { interactive: false });
      board.setOrientation(playerColor);

      const nav = document.createElement('div');
      nav.className = 'toolbar';
      const mk = label => {
        const b = document.createElement('button');
        b.className = 'tool-btn'; b.textContent = label;
        nav.appendChild(b); return b;
      };
      const bFirst = mk('⏮'), bPrev = mk('◀'), bNext = mk('▶'), bLast = mk('⏭');
      box.appendChild(nav);

      // Opens on the position the player actually saw — after the opponent's
      // move — rather than the raw FEN, which is one ply earlier.
      let idx = Math.min(1, frames.length - 1);
      const draw = () => {
        const f = frames[idx];
        board.setPosition(f.fen, f.last);
        bFirst.disabled = bPrev.disabled = idx <= 0;
        bNext.disabled = bLast.disabled = idx >= frames.length - 1;
      };
      bFirst.onclick = () => { idx = 0; draw(); };
      bPrev.onclick = () => { idx = Math.max(0, idx - 1); draw(); };
      bNext.onclick = () => { idx = Math.min(frames.length - 1, idx + 1); draw(); };
      bLast.onclick = () => { idx = frames.length - 1; draw(); };
      draw();

      // Students stage 5: a teacher collects puzzles for one student's list
      // (sent later, as ONE homework, from that student's page). Only shown
      // with at least one student who has accepted me.
      if (canGive && Students.hasStudents()) {
        const give = document.createElement('button');
        give.className = 'btn btn-wide';
        give.style.marginTop = '8px';
        give.textContent = '🎯 ' + t('hw_assign_puzzle');
        give.onclick = () => Students.addToDraft(p);
        box.appendChild(give);
      }

      const closeBtn = document.createElement('button');
      closeBtn.className = 'btn primary big';
      closeBtn.style.marginTop = '8px';
      closeBtn.textContent = t('close');
      closeBtn.onclick = () => close(null);
      box.appendChild(closeBtn);
    });
  },
};

// ═════════════════════ PUZZLES ═════════════════════

// How far from the player's own ELO each difficulty aims. A 2000-rated player
// solving 1700s gains ~3 ELO a puzzle, which feels like standing still; this
// lets them ask for puzzles at or above their level instead.
// "Learn from your mistakes": the list's length cap, and what a solve pays.
const MISTAKES_MAX = 300;
const REVIEW_FACTOR = 0.25;

const DIFFICULTY_LEVELS = [
  { v: -500, key: 'diff_easiest' },
  { v: -250, key: 'diff_easy' },
  { v: 0, key: 'diff_normal' },
  { v: 250, key: 'diff_hard' },
  { v: 500, key: 'diff_harder' },
];

// The homework bar over a puzzle board (Puzzles has its own; Blindfold and
// Sealed Moves share this one, v273): title, n/count and a filling bar.
export function paintHwBar(id, hw) {
  const bar = $(id);
  if (!bar) return;
  bar.classList.toggle('hidden', !hw);
  if (!hw) return;
  bar.querySelector('.puzzle-hw-title').textContent = hw.title;
  bar.querySelector('.puzzle-hw-count').textContent = t('hw_progress').replace('{d}', hw.done).replace('{n}', hw.count);
  bar.querySelector('.puzzle-hw-fill').style.width = `${Math.min(100, Math.round(hw.done / hw.count * 100))}%`;
}

export const Puzzles = {
  board: null,
  current: null,       // puzzle object
  chess: null,
  moveIdx: 0,          // index into puzzle.moves
  solved: {},          // id -> true
  failedThis: false,
  eloRecorded: false,
  lastDelta: null,        // ELO the current puzzle has moved, for the badge and the strip
  loaded: false,
  elo: 1200,
  themeElo: {},
  attemptCount: 0,            // rated attempts so far — first 10 calibrate faster
  hwRated: {},                // homework id (or 'daily:<date>') -> puzzle ids it has already rated
  // "Learn from your mistakes": puzzles whose rated attempt was a miss, oldest
  // first ({id, fen, moves, rating, themes}, kv puzzleMistakes, this device
  // only). `review` is the mode that replays them, on top of everything else
  // like homework.
  mistakes: [],
  review: false,
  themeFilter: 'random',      // 'random' | Set<themeId>
  // Students homework mode: {id, title, themes[], minRating, maxRating, count,
  // done} while a homework runs (started from its card, js/students.js). It
  // sits ON TOP of themeFilter/difficulty and never writes them, so Exit puts
  // the player back exactly where they were.
  homework: null,
  difficulty: 0,              // ELO offset applied when picking the next puzzle
  autoNext: false,            // load the next puzzle as soon as this one is solved
  logged: false,              // this puzzle already recorded in the session log
  isDailyPuzzle: false,
  posHistory: [],             // [{fen, lastMove}] snapshots for the nav buttons
  viewIdx: -1,                 // index into posHistory currently shown on the board
  liveInteractive: false,      // whether the board should accept moves at the live position
  timerInterval: null,
  timerStart: 0,

  async init() {
    this.board = new Board($('puzzle-board'), { turnDot: true, onMove: mv => this.userMove(mv), onSound: type => Sound.play(type), premove: true });
    $('puzzle-theme-btn').onclick = () => this.openThemePicker();
    $('puzzle-hw-exit').onclick = () => this.exitHomework();
    $('puzzle-review-exit').onclick = () => this.exitReview();
    $('puzzle-options').onclick = () => this.openOptions();
    // One handler on the bar, not one on the button and one on the bar: a tap
    // on the button bubbles here, and two nextPuzzle()s must never run.
    // Only this tap asks before skipping: nextPuzzle() is also run by theme
    // changes, homework, loading and auto-advance, and those never ask.
    $('puzzle-status').onclick = async e => {
      const done = e.currentTarget.classList.contains('done');
      if (!e.target.closest('#puzzle-next') && !done) return;
      if (!done && this.current && !await this.askSkip()) return;
      this.nextPuzzle();
    };
    $('puzzle-hint').onclick = () => this.hint();
    $('puzzle-solution').onclick = () => this.showSolution();
    $('puzzle-share').onclick = () => this.shareProblem();
    $('puzzle-analyze').onclick = () => this.toAnalysis();
    $('puzzle-nav-first').onclick = () => this.gotoHistory(0);
    $('puzzle-nav-prev').onclick = () => this.gotoHistory(this.viewIdx - 1);
    $('puzzle-nav-next').onclick = () => this.gotoHistory(this.viewIdx + 1);
    $('puzzle-nav-last').onclick = () => this.gotoHistory(this.posHistory.length - 1);
    this.updateNavButtons();
  },

  // Next on a puzzle not solved yet (the bar is not .done): Kael asks first.
  // Only a nudge — a wrong move, hint or solution already charged the rating
  // (markFailed), and a skip changes nothing. Resolves true to skip. The
  // switch is 'puzzleSkipConfirm' in Settings, synced like soundEnabled.
  async askSkip() {
    if (!await db.kvGet('puzzleSkipConfirm', true)) return true;
    if (this.skipAsking) return false;   // a second tap while it is open
    this.skipAsking = true;
    const puzzle = this.current;
    const line = t('skip_motiv_' + (1 + Math.floor(Math.random() * 5)));
    const skip = await modal((box, close) => {
      box.innerHTML = `<div class="kael-modal-head"><img src="icons/kael/kael-encouraging.png" class="kael-portrait" alt="Kael" style="width:90px;"></div>
        <h3>${esc(t('skip_confirm_q'))}</h3><p>${esc(line)}</p>
        <label class="theme-pick-row" style="font-weight:400"><input type="checkbox" id="skip-dont-show"><span>${esc(t('skip_dont_show'))}</span></label>
        <p class="hint">${esc(t('skip_dont_show_hint'))}</p>`;
      const cb = box.querySelector('#skip-dont-show');
      const done = v => { if (cb.checked) db.kvSet('puzzleSkipConfirm', false); close(v); };
      const row = document.createElement('div'); row.className = 'row';
      const keep = document.createElement('button'); keep.className = 'btn primary'; keep.id = 'skip-keep'; keep.textContent = t('skip_keep_trying');
      const go = document.createElement('button'); go.className = 'btn'; go.id = 'skip-go'; go.textContent = t('skip_do');
      keep.onclick = () => done(false); go.onclick = () => done(true);
      row.append(keep, go);
      box.append(row);
      setTimeout(() => keep.focus(), 50);
    });
    this.skipAsking = false;
    // Moved on some other way while it was open (a theme change, homework):
    // that puzzle is gone, so there is nothing left to skip.
    return skip === true && this.current === puzzle;
  },

  // Blindfold opens this same picker for its own theme: it passes the filter
  // it holds and what Apply should do with the new one.
  openThemePicker({ filter = this.themeFilter, apply = f => { this.themeFilter = f; this.nextPuzzle(); } } = {}) {
    modal((box, close) => {
      box.innerHTML = `<h3>${t('select_theme')}</h3>`;
      let mode = filter === 'random' ? 'random' : 'themes';
      let selected = filter === 'random' ? new Set() : new Set(filter);

      const randomRow = document.createElement('label');
      randomRow.className = 'theme-pick-row';
      randomRow.innerHTML = `<input type="checkbox" id="tp-random"><span>${t('theme_random')}</span>`;
      box.appendChild(randomRow);

      const themeRows = [];
      // Motifs first, then the named mating patterns under their own heading.
      // Patterns are trainable and rated, they just never become radar axes.
      for (const th of PUZZLE_THEMES) {
        const row = document.createElement('label');
        row.className = 'theme-pick-row';
        row.innerHTML = `<input type="checkbox" data-th="${th}"><span>${t('theme_' + th)}</span>`;
        box.appendChild(row);
        themeRows.push(row);
      }
      const patternHead = document.createElement('div');
      patternHead.className = 'hint';
      patternHead.style.cssText = 'margin:10px 0 4px; font-weight:600;';
      patternHead.textContent = t('theme_patterns_head');
      box.appendChild(patternHead);
      for (const th of PUZZLE_PATTERNS) {
        const row = document.createElement('label');
        row.className = 'theme-pick-row';
        row.innerHTML = `<input type="checkbox" data-th="${th}"><span>${t('theme_' + th)}</span>`;
        box.appendChild(row);
        themeRows.push(row);
      }

      const randomCb = randomRow.querySelector('input');
      function syncUI() {
        randomCb.checked = mode === 'random';
        for (const row of themeRows) {
          const cb = row.querySelector('input');
          cb.checked = mode === 'themes' && selected.has(cb.dataset.th);
        }
      }
      syncUI();

      randomCb.onchange = () => { mode = 'random'; selected.clear(); syncUI(); };
      for (const row of themeRows) {
        const cb = row.querySelector('input');
        cb.onchange = () => {
          mode = 'themes';
          if (cb.checked) selected.add(cb.dataset.th);
          else selected.delete(cb.dataset.th);
          if (selected.size === 0) { cb.checked = true; selected.add(cb.dataset.th); }
          syncUI();
        };
      }

      const applyBtn = document.createElement('button');
      applyBtn.className = 'btn primary big'; applyBtn.textContent = t('apply');
      applyBtn.onclick = () => {
        close(null);
        apply(mode === 'random' ? 'random' : selected);
      };
      box.appendChild(applyBtn);
    });
  },

  // Difficulty and auto-advance live together: both change how the flow of a
  // session feels rather than what a single puzzle is.
  // Blindfold opens this same sheet for its own two settings: `owner` holds
  // difficulty, autoNext and targetRating(), `keys` is where they are stored.
  // Sealed Moves has no room for a theme button of its own, so it passes
  // `theme`: { label, pick }, a first row that shows the theme chosen and
  // opens the picker in place of this sheet. `hints` are the i18n keys of the
  // lines under the difficulty and under auto-next.
  openOptions({ owner = this, keys = { difficulty: 'puzzleDifficulty', autoNext: 'puzzleAutoNext' }, theme = null, hints = { difficulty: 'difficulty_hint', autoNext: 'auto_next_hint' } } = {}) {
    modal((box, close) => {
      box.innerHTML = `<h3>${t('puzzle_options')}</h3>`;
      if (theme) {
        const themeBtn = document.createElement('button');
        themeBtn.className = 'btn ellipsis options-theme';
        themeBtn.textContent = theme.label;
        themeBtn.onclick = () => { close(null); theme.pick(); };
        box.appendChild(themeBtn);
      }

      const diffLabel = document.createElement('label');
      diffLabel.className = 'hint';
      diffLabel.style.cssText = 'display:block; margin-bottom:6px; font-weight:600;';
      diffLabel.textContent = t('difficulty');
      const seg = document.createElement('div');
      seg.className = 'seg scroll';
      for (const lv of DIFFICULTY_LEVELS) {
        const b = document.createElement('button');
        b.dataset.v = String(lv.v);
        b.textContent = t(lv.key);
        if (lv.v === owner.difficulty) b.classList.add('on');
        seg.appendChild(b);
      }
      const target = document.createElement('p');
      target.className = 'hint';
      target.style.marginTop = '6px';
      const showTarget = () => {
        target.textContent = t('difficulty_target').replace('{n}', Math.round(owner.targetRating()));
      };
      segInit(seg, v => { owner.difficulty = +v; db.kvSet(keys.difficulty, owner.difficulty); showTarget(); });
      showTarget();

      const diffHint = document.createElement('p');
      diffHint.className = 'hint';
      diffHint.textContent = t(hints.difficulty);

      const autoRow = document.createElement('label');
      autoRow.className = 'theme-pick-row';
      autoRow.style.marginTop = '10px';
      autoRow.innerHTML = `<input type="checkbox"><span>${esc(t('auto_next'))}</span>`;
      const autoCb = autoRow.querySelector('input');
      autoCb.checked = owner.autoNext;
      autoCb.onchange = () => { owner.autoNext = autoCb.checked; db.kvSet(keys.autoNext, owner.autoNext); };
      const autoHint = document.createElement('p');
      autoHint.className = 'hint';
      autoHint.textContent = t(hints.autoNext);

      const okBtn = document.createElement('button');
      okBtn.className = 'btn primary big';
      okBtn.textContent = t('close');
      // Applying a new difficulty mid-puzzle would yank the board away, so it
      // takes effect on the next puzzle — which is the very next thing the
      // player does anyway.
      okBtn.onclick = () => close(null);

      box.append(diffLabel, seg, target, diffHint, autoRow, autoHint, okBtn);
    });
  },

  // The rating band the picker aims at. Clamped to the library's real range so
  // "Harder" at the very top still returns puzzles rather than nothing.
  targetRating() {
    return Math.max(600, Math.min(3000, this.elo + this.difficulty));
  },

  // One load at a time. Starting a homework from Students calls showScreen
  // ('puzzles'), which starts a load, and then waits for one itself; two
  // loads ran two nextPuzzle()s, and a hand-picked list skipped its first
  // puzzle. The second caller now waits on the first load instead.
  ensureLoaded() {
    if (this.loaded) return Promise.resolve();
    if (!this.loading) this.loading = this.loadOnce().finally(() => { this.loading = null; });
    return this.loading;
  },
  loading: null,

  async loadOnce() {
    this.solved = await db.kvGet('puzzlesSolved', {});
    this.elo = await db.kvGet('puzzleElo', 1200);
    this.themeElo = await db.kvGet('puzzleThemeElo', {});
    this.attemptCount = await db.kvGet('puzzleAttemptCount', 0);
    this.hwRated = await db.kvGet('puzzleHwRated', {});
    this.mistakes = await db.kvGet('puzzleMistakes', []);
    this.difficulty = await db.kvGet('puzzleDifficulty', 0);
    this.autoNext = await db.kvGet('puzzleAutoNext', false);
    $('puzzle-progress').textContent = t('puzzles_loading');
    try {
      await ensureForRating(this.targetRating());
    } catch {
      $('puzzle-progress').textContent = t('puzzles_unavailable');
      return;                                   // stay unloaded so a retry works
    }
    this.loaded = true;
    this.updateEloBadge();
    this.nextPuzzle();
  },

  pool() {
    if (this.review) return this.mistakes;
    if (this.homework && this.homework.list) return this.homework.list;
    if (this.homework) return PUZZLES.filter(p => this.hwMatches(p));
    if (this.themeFilter === 'random') return PUZZLES;
    return PUZZLES.filter(p => p.themes.some(th => this.themeFilter.has(th)));
  },

  // ── Students homework mode ──
  // In the band AND (no themes set, or any theme shared). Also the test for
  // "does this solve count", so the pool and the count cannot disagree.
  // A hand-picked list (stage 5) matches its own puzzles that are not solved
  // yet — by id, so a copy of the same puzzle from the rating bands counts too.
  hwMatches(p) {
    const hw = this.homework;
    if (hw && hw.list) return !!p && hw.list.some(x => x.id === p.id) && !hw.doneIds.includes(p.id);
    if (!hw || !p || typeof p.rating !== 'number') return false;
    if (p.rating < hw.minRating || p.rating > hw.maxRating) return false;
    return !hw.themes.length || (p.themes || []).some(th => hw.themes.includes(th));
  },

  async startHomework(hw) {
    this.review = false;
    this.paintReview();
    this.homework = hw;
    this.paintHomework();
    if (activeScreen !== 'puzzles') showScreen('puzzles');
    window.scrollTo(0, 0);
    // A hand-picked list carries its own puzzles: nothing to load.
    if (hw.list) {
      if (!this.loaded) { await this.ensureLoaded(); return; }
      this.nextPuzzle();
      return;
    }
    // Every band the homework spans, so the pool is not just "what happened to
    // be loaded near my own rating".
    const lo = bandOf(hw.minRating), hi = bandOf(hw.maxRating);
    try {
      await Promise.all(PUZZLE_BANDS.map((_, i) => i).filter(i => i >= lo && i <= hi).map(loadBand));
    } catch { /* play what is there */ }
    if (!this.loaded) { await this.ensureLoaded(); return; }
    this.nextPuzzle();
  },

  // Exit by hand, or the homework was finished (js/students.js calls this).
  exitHomework() {
    if (!this.homework) return;
    // A puzzle that was attempted and got away is a miss in the results too.
    if (this.current && !this.logged && this.failedThis) this.log(false);
    this.homework = null;
    Students.hwStop();
    this.paintHomework();
    if (this.loaded) this.nextPuzzle();
  },

  // ── "Learn from your mistakes" (Profile, under the themes radar) ──
  // Replays the puzzles missed before, oldest first. A clean solve pays a
  // quarter of the usual gain (0 under 1 point) and takes it off the list; a
  // miss costs nothing and it stays (Adrian, 2026-10-27).
  async startReview() {
    if (!this.loaded) await this.ensureLoaded();
    if (!this.mistakes.length) { toast(t('review_empty')); return; }
    // v284: only what is due today; the rest waits for its day.
    if (!this.dueMistakes().length) { toast(t('review_none_today').replace('{d}', fmtDay(nextDue(this.mistakes))), 4000); return; }
    if (this.homework) { this.homework = null; Students.hwStop(); this.paintHomework(); }
    this.review = true;
    this.paintReview();
    if (activeScreen !== 'puzzles') showScreen('puzzles');
    window.scrollTo(0, 0);
    this.nextPuzzle();
  },

  exitReview() {
    if (!this.review) return;
    this.review = false;
    this.paintReview();
    if (this.loaded) this.nextPuzzle();
  },

  paintReview() {
    $('puzzle-review').classList.toggle('hidden', !this.review);
    $('puzzle-theme-btn').classList.toggle('hidden', this.review || !!this.homework);
    if (this.review) $('puzzle-review').querySelector('.puzzle-hw-count').textContent =
      t('review_left').replace('{n}', this.dueMistakes().length);
  },
  dueMistakes() { return dueItems(this.mistakes, todayStr()); },

  // A rated miss goes on the list (once, newest last, at most MISTAKES_MAX);
  // a clean solve anywhere takes it off.
  // v284, spaced: a miss (new or again) is due tomorrow from the first step;
  // a clean solve of a due one moves it on (1, 3, 7, 21 days) and the last
  // step takes it off — js/review-schedule.js.
  noteMistake(p, missed) {
    const at = this.mistakes.findIndex(x => x.id === p.id);
    const today = todayStr();
    if (missed) {
      const base = at >= 0 ? this.mistakes[at] : { id: p.id, fen: p.fen, moves: p.moves, rating: p.rating, themes: p.themes || [] };
      const next = scheduleMiss(base, today);
      if (at >= 0) this.mistakes[at] = next;
      else {
        this.mistakes.push(next);
        if (this.mistakes.length > MISTAKES_MAX) this.mistakes.splice(0, this.mistakes.length - MISTAKES_MAX);
      }
    } else if (at >= 0) {
      const next = scheduleSolve(this.mistakes[at], today);
      if (next === this.mistakes[at]) return;   // not due yet: nothing moves
      if (next) this.mistakes[at] = next; else this.mistakes.splice(at, 1);
    } else return;
    db.kvSet('puzzleMistakes', this.mistakes);
  },

  // The gold bar over the board: title, n/count, Exit. The theme button hides
  // while it shows — the homework decides the themes.
  paintHomework() {
    const bar = $('puzzle-hw');
    const hw = this.homework;
    bar.classList.toggle('hidden', !hw);
    $('puzzle-theme-btn').classList.toggle('hidden', !!hw || this.review);
    if (!hw) return;
    bar.querySelector('.puzzle-hw-title').textContent = hw.title;
    bar.querySelector('.puzzle-hw-count').textContent =
      t('hw_progress').replace('{d}', hw.done).replace('{n}', hw.count);
    bar.querySelector('.puzzle-hw-fill').style.width = `${Math.min(100, Math.round(hw.done / hw.count * 100))}%`;
  },

  updateProgress() {
    const pool = this.pool();
    const done = pool.filter(p => this.solved[p.id]).length;
    $('puzzle-progress').textContent = `${done} ${t('solved_count')}`;
  },

  updateEloBadge() {
    $('puzzle-elo').textContent = `${t('puzzle_elo')}: ${Math.round(this.elo)}`;
  },

  // What the attempt just scored cost or earned, beside the badge. Stays up
  // until the next puzzle loads, so it is still readable after a wrong move
  // while the player keeps trying.
  showEloDelta(d) {
    const el = $('puzzle-elo-delta');
    if (!el || d == null) return;
    el.textContent = eloDeltaText(d);
    el.classList.remove('hidden', 'up', 'down', 'flat');
    el.classList.add(d > 0 ? 'up' : d < 0 ? 'down' : 'flat');
    el.setAttribute('aria-label', `${t('puzzle_elo')} ${eloDeltaText(d)}`);
  },

  clearEloDelta() {
    const el = $('puzzle-elo-delta');
    if (!el) return;
    el.textContent = '';
    el.classList.add('hidden');
  },

  // A mistake costs the rating there and then. It used to be charged only when
  // the puzzle ended, so tapping Next after a wrong move walked away from the
  // loss — failing and skipping was the cheapest way to keep a rating. Every
  // route that means "no longer a clean solve" comes through here: a wrong
  // move, a hint, and the solution button. recordResult() is guarded by
  // eloRecorded, so a later solve cannot pay it back.
  markFailed() {
    if (this.failedThis) return;
    this.failedThis = true;
    this.recordResult(false);
  },

  recordResult(win) {
    if (this.eloRecorded || !this.current) return;
    this.eloRecorded = true;
    logActivity('puzzle', win ? { ok: true } : { miss: true });
    if (win) WeekPlan.note(this.review ? 'review' : 'puzzles', { themes: this.current.themes || [] });
    // Inside a homework a puzzle is rated once: its first win or first miss.
    // Replaying it in the same homework (a list brings a missed one back, a
    // student can reopen the homework) shows ±0 and moves nothing (Adrian,
    // 2026-10-22). The puzzle of the day the same, once per day, whichever
    // puzzle it is (it can change with the rating's band) - reopening it from
    // Home paid again (2026-10-24). Kept on this device only, so no rules
    // change; only today's daily entry is kept.
    if (this.review) { this.recordReview(win); return; }
    // A teacher's own problem (v273) never moves the rating.
    if (isCustom(this.current)) {
      this.lastDelta = 0;
      this.showEloDelta(0);
      if (!this.customSaid) { this.customSaid = true; toast(t('custom_no_elo')); }
      if (win) Streak.recordActivity();
      return;
    }
    // A puzzle already solved pays nothing and costs nothing (v262). Once a
    // theme's loaded puzzles were all solved, the picker served them again and
    // each known answer paid in full: two accounts climbed past 2900 on the
    // same 29 mate-in-1 puzzles (Adrian, 2026-11-26).
    if (this.wasSolved) {
      this.lastDelta = 0;
      this.showEloDelta(0);
      if (!this.ratedOnceSaid) { this.ratedOnceSaid = true; toast(t('puzzle_rated_once')); }
      if (win) {
        Streak.recordActivity();
        this.noteMistake(this.current, false);
        if (this.isDailyPuzzle) DailyMissions.complete('puzzle');
      }
      return;
    }
    const daily = !this.homework && this.isDailyPuzzle;
    const scope = this.homework ? this.homework.id : daily ? 'daily:' + todayStr() : null;
    if (scope) {
      if (daily) for (const k of Object.keys(this.hwRated)) if (k.startsWith('daily:') && k !== scope) delete this.hwRated[k];
      const ids = Array.isArray(this.hwRated[scope]) ? this.hwRated[scope] : (this.hwRated[scope] = []);
      if (daily ? ids.length : ids.includes(this.current.id)) {
        this.lastDelta = 0;
        this.showEloDelta(0);
        if (win) { Streak.recordActivity(); this.noteMistake(this.current, false); }
        // A miss first, then the solve on a reopen: the mission still counts.
        if (win && daily) DailyMissions.complete('puzzle');
        return;
      }
      ids.push(this.current.id);
      db.kvSet('puzzleHwRated', this.hwRated);
    }
    // First 10 rated attempts calibrate fast (a strong player starting at
    // 1200 shouldn't have to grind slowly through puzzles far below their
    // level) — up to ~±190 swing, then settle into the normal K.
    // The arithmetic is js/elo.js, shared with Sealed Moves.
    const attemptCount = this.attemptCount, rating = this.current.rating;
    this.attemptCount++;
    db.kvSet('puzzleAttemptCount', this.attemptCount);
    const before = this.elo;
    this.elo = eloAfter({ elo: this.elo, rating, win, attemptCount });
    // Whole points, measured off the rounded rating, so the number always
    // matches what the badge reads before and after (the stored rating keeps
    // its fraction).
    this.lastDelta = Math.round(this.elo) - Math.round(before);
    db.kvSet('puzzleElo', this.elo);
    for (const th of this.current.themes) {
      this.themeElo[th] = eloAfter({ elo: this.themeElo[th] ?? 1200, rating, win, attemptCount });
    }
    db.kvSet('puzzleThemeElo', this.themeElo);
    this.updateEloBadge();
    this.showEloDelta(this.lastDelta);
    recordEloHistory('puzzleEloHistory', this.elo);
    // Solved only. A wrong answer used to keep the flame alive, which was the
    // cheapest way to "use the app" in the whole product.
    if (win) Streak.recordActivity();
    if (win && this.isDailyPuzzle) DailyMissions.complete('puzzle');
    this.noteMistake(this.current, !win);
    Badges.checkNew();
  },

  // A puzzle replayed from "Learn from your mistakes". A miss moves nothing and
  // it stays on the list. A clean solve pays a quarter of what it would pay
  // now (theme ratings too), nothing when that is under one point, does not
  // count as a new rated attempt, and takes it off the list.
  recordReview(win) {
    // v284: missed again — back to the first step, due tomorrow.
    if (!win) { this.lastDelta = 0; this.showEloDelta(0); this.noteMistake(this.current, true); this.paintReview(); return; }
    const attemptCount = this.attemptCount, rating = this.current.rating;
    const quarter = elo => {
      const gain = eloAfter({ elo, rating, win: true, attemptCount, factor: REVIEW_FACTOR }) - elo;
      return gain >= 1 ? elo + gain : elo;
    };
    const before = this.elo;
    this.elo = quarter(this.elo);
    this.lastDelta = Math.round(this.elo) - Math.round(before);
    db.kvSet('puzzleElo', this.elo);
    for (const th of this.current.themes || []) this.themeElo[th] = quarter(this.themeElo[th] ?? 1200);
    db.kvSet('puzzleThemeElo', this.themeElo);
    this.updateEloBadge();
    this.showEloDelta(this.lastDelta);
    if (this.elo !== before) recordEloHistory('puzzleEloHistory', this.elo);
    Streak.recordActivity();
    this.noteMistake(this.current, false);
    this.paintReview();
    Badges.checkNew();
  },

  // Shares the puzzle position itself — always available, regardless of
  // whether it's been solved yet.
  async shareProblem() {
    if (!this.current) return;
    const canvas = renderPuzzleCard(this.current, this.board.orientation);
    await shareCanvas(canvas, 'puzzle.png');
  },

  toAnalysis() {
    if (!this.current || !this.chess) return;
    const tree = treeFromHistory(this.current.fen, this.chess.history());
    tree.setHeader('Event', getLang() === 'es' ? 'Puzzle de táctica' : 'Tactics puzzle');
    engine.stop();
    Analysis.loadTree(tree, { baseId: null, gameId: null, fromGameReview: true });
  },

  startTimer() {
    this.stopTimer();
    this.timerStart = Date.now();
    const update = () => {
      const s = Math.floor((Date.now() - this.timerStart) / 1000);
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      $('puzzle-timer').textContent = `⏱ ${mm}:${ss}`;
    };
    update();
    this.timerInterval = setInterval(update, 1000);
  },

  stopTimer() {
    clearInterval(this.timerInterval);
  },

  // Sets whether the board should be interactive once the user is viewing
  // the live (most recent) position — and applies it immediately if so.
  setLiveInteractive(v) {
    this.liveInteractive = v;
    if (this.viewIdx === this.posHistory.length - 1) this.board.interactive = v;
  },

  // Renders a move and records it in the browsable history.
  place(fen, lastMove) {
    this.board.setPosition(fen, lastMove);
    this.posHistory.push({ fen, lastMove });
    this.viewIdx = this.posHistory.length - 1;
    this.updateNavButtons();
  },

  updateNavButtons() {
    const atStart = this.viewIdx <= 0;
    const atEnd = this.viewIdx >= this.posHistory.length - 1;
    $('puzzle-nav-first').disabled = atStart;
    $('puzzle-nav-prev').disabled = atStart;
    $('puzzle-nav-next').disabled = atEnd;
    $('puzzle-nav-last').disabled = atEnd;
  },

  gotoHistory(idx) {
    if (!this.posHistory.length) return;
    idx = Math.max(0, Math.min(idx, this.posHistory.length - 1));
    this.viewIdx = idx;
    const snap = this.posHistory[idx];
    // Stepping back through the solution abandons the position the pre-move
    // was aimed at, so the queue goes with it.
    this.board.clearPremove();
    this.board.setPosition(snap.fen, snap.lastMove);
    const live = idx === this.posHistory.length - 1;
    this.board.interactive = live && this.liveInteractive;
    this.updateNavButtons();
  },

  async nextPuzzle() {
    // Moving on from a puzzle that was attempted and got away still counts as
    // a miss in the strip; skipping one that was never touched does not.
    if (this.current && !this.logged && this.failedThis) this.log(false);
    // Learn from your mistakes: the next one on the list after this puzzle,
    // wrapping round, so one missed again does not come straight back.
    if (this.review) {
      const list = this.dueMistakes();   // v284: today's reviews only
      if (!list.length) { toast(t('review_done')); this.exitReview(); return; }
      const at = list.findIndex(p => p.id === this.current?.id);
      this.isDailyPuzzle = false;
      this.paintReview();
      this.loadPuzzle(list[(at + 1) % list.length] || list[0]);
      return;
    }
    // In homework mode, aim at the player's own level clamped into the band.
    const hw = this.homework;
    // A hand-picked list goes in the teacher's order: the next unsolved one
    // after this puzzle, wrapping round, so one missed first try comes back.
    if (hw && hw.list) {
      const left = hw.list.filter(p => !hw.doneIds.includes(p.id));
      if (!left.length) return;
      const at = hw.list.findIndex(p => p.id === this.current?.id);
      const next = left.find(p => hw.list.indexOf(p) > at) || left[0];
      this.isDailyPuzzle = false;
      this.loadPuzzle(next);
      return;
    }
    const target = hw ? Math.max(hw.minRating, Math.min(hw.maxRating, this.targetRating()))
      : this.targetRating();
    // v353 (Adrian: "I open the puzzle of the day and get another one, mainly
    // without internet"): the waits below are slow offline, and the first
    // visit's pick used to land AFTER the puzzle of the day and replace it.
    // Any puzzle loaded meanwhile wins; this pick then gives up.
    const pick = this.picks;
    // Bands used to be fetched once, at the rating the app started with. If the
    // rating then moved — climbing through a session, or arriving from the
    // cloud after sign-in — the pool stayed where it was, and the picker could
    // only serve puzzles hundreds of points below the player. Ask for the band
    // that matches the target every time; loadBand() is a no-op once cached.
    try { await ensureForRating(target); } catch { /* keep playing what we have */ }
    if (this.picks !== pick) return;
    let pool = this.pool();
    if (!pool.length) return;
    let fresh = pool.filter(p => !this.solved[p.id]);
    // Every loaded puzzle of this choice is solved: bring in the other rating
    // files before serving one again (a solved one moves nothing anyway).
    if (!fresh.length && !hw) {
      try { await ensureForRating(target, PUZZLE_BANDS.length); } catch { /* play what is there */ }
      if (this.picks !== pick) return;
      pool = this.pool();
      fresh = pool.filter(p => !this.solved[p.id]);
    }
    const list = fresh.length ? fresh : pool;
    let windowSize = 100, candidates = [];
    while (candidates.length === 0 && windowSize <= 1200) {
      candidates = list.filter(p => Math.abs(p.rating - target) <= windowSize);
      windowSize += 100;
    }
    if (!candidates.length) candidates = list;
    this.isDailyPuzzle = false;
    this.loadPuzzle(candidates[Math.floor(Math.random() * candidates.length)]);
  },

  picks: 0,        // bumped by every loadPuzzle(); see nextPuzzle()
  loadPuzzle(puzzle) {
    this.picks++;
    $('puzzle-analyze').classList.add('hidden');
    this.setDone(false);
    this.board.clearPremove();
    this.current = puzzle;
    // Anything still waiting to move a piece — a reply, a solution being
    // played out — belongs to the puzzle before this one, and stops here.
    this.token = {};
    this.chess = new Chess(this.current.fen);
    this.moveIdx = 0;
    this.failedThis = false;
    this.eloRecorded = false;
    // Solved before (on any device): rated once, so this time it moves nothing.
    this.wasSolved = !!this.solved?.[puzzle.id];
    this.lastDelta = null;
    this.clearEloDelta();
    this.logged = false;
    this.posHistory = [];
    this.viewIdx = -1;
    this.updateProgress();
    this.armCheckin();
    this.startTimer();
    this.offBook = null;
    // the first move in the list is the opponent's move — play it. A
    // teacher's own problem (v273) starts on the student's move instead.
    const custom = isCustom(puzzle);
    const playerColor = custom ? this.chess.turn() : this.chess.turn() === 'w' ? 'b' : 'w';
    this.board.setOrientation(playerColor);
    this.place(this.chess.fen());
    if (custom) {
      clearTimeout(this.openTimer);
      this.setLiveInteractive(true);
      this.setStatus(`${t(playerColor === 'w' ? 'white' : 'black')} ${t('to_move_find')}`);
      return;
    }
    this.setLiveInteractive(false);
    // Armed from the instant the puzzle is on screen: the opponent's opening
    // move is a wait like any other, and a tap made during it must not be lost.
    this.board.armPremove();
    // One opening move per puzzle — a second Next inside the wait would
    // otherwise leave two of these pending, and the late one rewinds moveIdx.
    clearTimeout(this.openTimer);
    this.openTimer = setTimeout(() => {
      const m = this.applyUci(this.current.moves[0]);
      this.moveIdx = 1;
      this.place(this.chess.fen(), m ? { from: m.from, to: m.to } : null);
      this.setLiveInteractive(true);
      this.setStatus(`${t(playerColor === 'w' ? 'white' : 'black')} ${t('to_move_find')} (${this.current.rating})`);
      this.board.firePremove();
    }, REPLY_MS.puzzleOpening);
  },

  applyUci(u) {
    try { return this.chess.move(uciToMove(u)); } catch { return null; }
  },

  setStatus(msg) { $('puzzle-status-text').textContent = msg; },
  // The puzzle is over (solved, or the solution was shown): the status bar
  // turns gold and all of it is the Next button. loadPuzzle() takes it back.
  setDone(on) { $('puzzle-status').classList.toggle('done', on); },

  async userMove(mv) {
    if (this.offBook) return this.offBookMove(mv);
    if (!this.current || this.moveIdx >= this.current.moves.length) return;
    const expected = this.current.moves[this.moveIdx];
    const tryUci = mv.from + mv.to + (mv.promotion ?? '');
    // test the move
    let m;
    try { m = this.chess.move(mv); } catch { return; }
    const isMate = this.chess.isCheckmate();
    if (tryUci === expected || (isMate && (this.moveIdx === this.current.moves.length - 1 || isCustom(this.current)))) {
      this.moveIdx++;
      this.place(this.chess.fen(), { from: m.from, to: m.to });
      if (this.moveIdx >= this.current.moves.length || isMate) {
        this.solvedNow();
        return;
      }
      this.setStatus(t('correct'));
      // opponent reply
      this.setLiveInteractive(false);
      this.board.armPremove();
      const token = this.token;
      await sleep(REPLY_MS.puzzleReply);
      if (token !== this.token) return;   // Next or Show solution got in first
      const r = this.applyUci(this.current.moves[this.moveIdx]);
      this.moveIdx++;
      this.place(this.chess.fen(), r ? { from: r.from, to: r.to } : null);
      this.setLiveInteractive(true);
      // Straight back through userMove, so a pre-move that turns out to be the
      // wrong answer costs a mistake exactly like a move made by hand.
      this.board.firePremove();
    } else {
      // A teacher's own problem whose homework allows the engine (v273):
      // another good move is answered by the engine instead of refused.
      if ((this.engineMoves() || this.ownGamePuzzle()) && await this.engineAccepts(m)) return;
      this.wrongMove();
    }
  },

  // How many moves the engine may answer for, here: a teacher's own problem
  // in a homework that set it, else 0.
  engineMoves() {
    return isCustom(this.current) && this.homework && this.homework.engine > 0 ? this.homework.engine : 0;
  },
  // v287: a mistake from my own games (the report's "into puzzles"): another
  // move the engine finds as good solves it too (the engine does not answer).
  ownGamePuzzle() { return String(this.current?.id || '').startsWith('c_my_'); },

  // The move `m` (already on this.chess) is not the answer's. The engine
  // decides: a good one starts (or continues) the engine's line — it answers,
  // `left` times in all, and the next good move after the last answer solves
  // the problem. → true when the move was taken.
  async engineAccepts(m) {
    const token = this.token;
    const fenAfter = this.chess.fen();
    this.chess.undo();
    const fenBefore = this.chess.fen();
    this.chess.move(m.san);
    this.setLiveInteractive(false);
    this.place(fenAfter, { from: m.from, to: m.to });
    this.setStatus(t('custom_engine_checking'));
    let v = null;
    try { v = await judgeMove(engine, fenBefore, fenAfter); } catch { v = null; }
    if (token !== this.token) return true;   // Next or the solution got in first
    this.setLiveInteractive(true);
    if (!v || !v.ok) return false;
    this.offBook ||= { left: this.engineMoves() };
    if (this.offBook.left <= 0 || !v.reply) { this.solvedNow(); return true; }
    this.setStatus(t('correct'));
    this.setLiveInteractive(false);
    await sleep(REPLY_MS.puzzleReply);
    if (token !== this.token) return true;
    const r = this.applyUci(v.reply);
    this.offBook.left--;
    this.place(this.chess.fen(), r ? { from: r.from, to: r.to } : null);
    this.setLiveInteractive(true);
    this.setStatus(t('custom_engine_your_move'));
    return true;
  },

  // A move once the engine's line has started: every move is the engine's to judge.
  async offBookMove(mv) {
    let m;
    try { m = this.chess.move(mv); } catch { return; }
    if (this.chess.isCheckmate()) { this.place(this.chess.fen(), { from: m.from, to: m.to }); this.solvedNow(); return; }
    if (await this.engineAccepts(m)) return;
    this.wrongMove();
  },

  // A wrong move (still on this.chess): undo, charge it, shake.
  wrongMove() {
    const firstMistake = !this.failedThis;
    this.chess.undo();
    this.markFailed();
    Sound.play('puzzle-wrong');
    if (firstMistake) KaelQuotes.chatter(pickKael(KAEL_MISTAKE));
    this.board.setPosition(this.chess.fen());
    this.setStatus(t('wrong_try'));
    $('puzzle-board').classList.add('shake');
    setTimeout(() => $('puzzle-board').classList.remove('shake'), 500);
  },

  // The answer is complete (or the engine's line ran out): solved.
  solvedNow() {
    this.offBook = null;
    this.disarmCheckin();
    this.stopTimer();
    Sound.play('puzzle-correct');
    KaelQuotes.chatter(pickKael(KAEL_PRAISE));
    this.setStatus(t('solved'));
    const clean = !this.failedThis;
    if (clean && !isCustom(this.current)) {
      // Store the themes, not just a flag. The library is split across
      // rating bands now, so a later lookup by id would miss any puzzle
      // whose band isn't loaded — and the theme-mastery badges would
      // quietly under-count. Old records saved as `true` still work.
      this.solved[this.current.id] = this.current.themes ?? true;
      db.kvSet('puzzlesSolved', this.solved);
    }
    // Students homework (plan 3.2): counted HERE, at the moment of a
    // first-try solve, because puzzlesSolved has no date or rating and
    // cannot tell "since assigned". Only in homework mode, only a match.
    // Decided BEFORE log(): log() writes this attempt into the homework's
    // results (stage 6), and for a list hwMatches() turns false once the
    // puzzle is counted. Counted AFTER log(), so the finishing save
    // carries the last result with it.
    const hwHit = clean && this.homework && this.hwMatches(this.current);
    this.recordResult(clean);
    this.log(clean);
    if (hwHit) Students.hwSolved(this.current.id);
    this.updateProgress();
    $('puzzle-analyze').classList.remove('hidden');
    this.setDone(true);
    this.setLiveInteractive(false);
    this.board.clearPremove();
    // Long enough to see the final move land and hear the sound, short
    // enough that a session keeps its rhythm. The identity check stops a
    // queued jump from firing after the player already moved on by hand.
    if (this.autoNext) {
      const solvedPuzzle = this.current;
      setTimeout(() => {
        if (activeScreen === 'puzzles' && this.current === solvedPuzzle) this.nextPuzzle();
      }, 1100);
    }
  },

  // Records the puzzle in the session strip exactly once, however it ended
  // (solved, given up on, or revealed with the solution button).
  log(solved) {
    if (this.logged || !this.current) return;
    this.logged = true;
    // Students stage 6: the teacher sees every homework attempt, right or
    // wrong, with its time. This is the one place every ending comes through.
    if (this.homework && this.hwMatches(this.current)) Students.hwResult(this.current, solved);
    PuzzleLog.add('puzzles', this.current, solved, this.lastDelta);
  },

  // Would a hint or the solution still cost rating? Not once the puzzle is
  // failed or rated, nor on a teacher's own problem (never rated).
  costsRating() {
    return !!this.current && !this.failedThis && !this.eloRecorded && !isCustom(this.current);
  },

  async hint() {
    if (!this.current || this.offBook || this.moveIdx >= this.current.moves.length) return;
    if (this.costsRating()) {
      const p = this.current;
      if (!await confirmCost('hint') || p !== this.current) return;
      if (this.offBook || this.moveIdx >= this.current.moves.length) return;
    }
    this.markFailed();
    const u = this.current.moves[this.moveIdx];
    const sq = this.board.squares[u.slice(0, 2)];
    if (sq) { sq.classList.add('hintsq'); setTimeout(() => sq.classList.remove('hintsq'), 1500); }
  },

  async showSolution() {
    if (!this.current) return;
    if (this.costsRating()) {
      const p = this.current;
      if (!await confirmCost('solution') || p !== this.current) return;
    }
    this.disarmCheckin();
    this.stopTimer();
    this.markFailed();
    this.log(false);
    clearTimeout(this.openTimer);   // the loop below plays the opening move itself
    // Off the answer on the engine's line (v273): the answer is shown from the start.
    if (this.offBook) { this.offBook = null; this.chess = new Chess(this.current.fen); this.moveIdx = 0; }
    this.board.clearPremove();
    this.setLiveInteractive(false);
    // A new token takes over from a reply that was about to land, and from an
    // earlier tap on this same button; loadPuzzle() takes it back from us.
    const token = this.token = {};
    while (this.moveIdx < this.current.moves.length) {
      const m = this.applyUci(this.current.moves[this.moveIdx]);
      this.moveIdx++;
      this.place(this.chess.fen(), m ? { from: m.from, to: m.to } : null);
      await sleep(700);
      if (token !== this.token) return;
    }
    this.setStatus(t('solved'));
    $('puzzle-analyze').classList.remove('hidden');
    this.setDone(true);
    this.setLiveInteractive(true);
  },

  // If a puzzle sits unsolved for 5 minutes, Kael checks in rather than
  // leaving the player stuck silently.
  armCheckin() {
    this.disarmCheckin();
    this.checkinTimer = setTimeout(() => this.showCheckin(), 5 * 60 * 1000);
  },

  disarmCheckin() {
    clearTimeout(this.checkinTimer);
  },

  showCheckin() {
    if (KaelQuotes.silent) return;   // v285: silence mode
    if (!this.current || activeScreen !== 'puzzles') return;
    const msg = KAEL_CHECKIN[getLang()];
    modal((box, close) => {
      box.innerHTML = `<div class="kael-modal-head"><img src="icons/kael/kael-bust.png" class="kael-portrait" alt="Kael" style="width:90px;"></div>
        <div class="kael-bubble"><p>${esc(msg.text)}</p></div>`;
      const okBtn = document.createElement('button');
      okBtn.className = 'btn primary big'; okBtn.textContent = msg.okBtn;
      okBtn.onclick = () => { close(null); this.hint(); };
      const dismissBtn = document.createElement('button');
      dismissBtn.className = 'btn'; dismissBtn.style.marginTop = '8px';
      dismissBtn.textContent = msg.dismissBtn;
      dismissBtn.onclick = () => close(null);
      box.append(okBtn, dismissBtn);
    });
  },
};



// ═════════════════════ ENDGAME STUDY ═════════════════════

export const NOMINAL_PRACTICE_RATING = 1500; // difficulty baseline for graded endgame/opening practice

// Which side the player takes in an endgame study.
//
// Normally it is the side to move — they are the one with something to prove.
// The exception is a study marked `result: 'loss'`, which means the side to
// move is LOST: the position exists to show how that mistake gets punished,
// and the technique being taught belongs to the other side. Handing the player
// the losing side there makes the study pointless — they would be practising
// how to lose. So they take the winning side and the book plays the losing
// move for them.
//
// v308: a draw study can name the side to play (`play: 'w' | 'b'`). Adrian
// found draws that put him on the side with nothing to find. The side that
// has to hold the draw is the one the study is for; where that is not the side
// to move, the book plays the first move. `play` was set from the Lichess
// tablebase (only the side whose moves can lose, with at most two that keep
// the draw, has something to find; on a tie, the side with less material).
export function practiceColor(pos) {
  if (pos.play === 'w' || pos.play === 'b') return pos.play;
  const toMove = pos.fen.split(' ')[1];
  return pos.result === 'loss' ? (toMove === 'w' ? 'b' : 'w') : toMove;
}

// The nine sibling views inside #screen-endgame (the "Learn" tab).
export const VIEWS = [
  'endgame-sections-view',
  'coord-view',
  'learn-lesson-list-view', 'learn-lesson-view',
  'stage-list-view', 'stage-view',
  'endgame-list-view', 'endgame-positions-view', 'endgame-viewer-view',
  'eg-history-view',   // v390
];

// ═════════════ GUIDED WALKTHROUGH — shared by two screens ═════════════
// Shows the next move of a scripted line as an arrow, clears it, then asks the
// player to play that same move back. Correct → the opponent's scripted reply
// plays itself and the next move is shown, on to the end of the line.
//
// Used by Basic Checkmates (over `lesson.demo.moves`) and by Endings (over
// `endgame.moves`). It is ONE implementation on purpose: the two screens are
// meant to feel identical, and two copies would drift.
//
// It persists nothing and grades nothing. Endings is a rated domain, so the
// walker must never reach `Endgame.finishPractice` — the only writer of
// `endgameElo`. Its own state machine is entirely separate from `mode`.
//
// A third user, chapter homework in practice mode (Analysis.startPractice),
// sets `noArrow`: the move is never shown first, because remembering it is
// the point. `misses` counts wrong moves + 👁 Show me for its report.
//
// Design: docs/superpowers/specs/2026-08-14-learn-walkthrough-design.md
export function createWalker(cfg) {
  return {
    cfg,
    active: false,
    idx: 0,
    chess: null,
    tries: 0,
    misses: 0,
    timer: null,
    // True from a move being played until the next one is shown — the stretch
    // that covers the opponent's reply. The board is dead then, but the nav
    // buttons are not, and letting 👁 Show me fire in that gap would play the
    // opponent's move as if it were the player's and flip the mode onto the
    // wrong side for the rest of the line.
    busy: false,

    // A legal move list always alternates, so whose ply this is follows from
    // who moves first. In most studies that is the player; in a "the side to
    // move is lost" study the book plays the losing move first.
    isMine(i) { return i % 2 === (this.cfg.playerFirst() ? 0 : 1); },

    start() {
      const c = this.cfg;
      clearTimeout(this.timer);
      this.timer = null;
      this.active = true;
      this.idx = 0;
      this.tries = 0;
      this.misses = 0;
      this.busy = false;
      this.chess = new Chess(c.fen());
      const b = c.board();
      b.setOrientation(c.orientation());
      b.setPosition(this.chess.fen());
      b.setShapes({ squares: [], arrows: [] });
      b.interactive = false;
      $(c.ids.nav).classList.remove('hidden');
      $(c.ids.status).classList.remove('hidden', 'good', 'bad');
      c.onStart();
      this.step();
    },

    stop() {
      clearTimeout(this.timer);
      this.timer = null;
      this.active = false;
      this.busy = false;
      $(this.cfg.ids.nav).classList.add('hidden');
    },

    renderNav() {
      const c = this.cfg;
      $(c.ids.counter).textContent = `${this.idx} / ${c.line().length}`;
      $(c.ids.back).disabled = this.busy || this.idx < (this.cfg.playerFirst() ? 2 : 3);
      $(c.ids.show).disabled = this.busy;
      c.onStep?.(this.idx);   // v345: Endings paints Kael's note for this move
    },

    // Walk forward over any moves that are not the player's, then show theirs.
    step() {
      const c = this.cfg;
      const line = c.line();
      if (this.idx >= line.length) { this.busy = false; this.renderNav(); this.finish(); return; }
      if (this.isMine(this.idx)) { this.busy = false; this.renderNav(); this.show(); return; }
      this.busy = true;
      this.renderNav();
      this.timer = setTimeout(() => {
        if (!this.active) return;
        const m = this.chess.move(uciToMove(line[this.idx]));
        this.idx++;
        c.board().setPosition(this.chess.fen(), { from: m.from, to: m.to });
        this.step();
      }, 600);
    },

    // Draw the move, hold it, then clear it and hand over. It is cleared on
    // purpose: recalling the move is the point. 👁 Show me is the way out.
    show() {
      const c = this.cfg;
      const b = c.board();
      const status = $(c.ids.status);
      if (c.noArrow) {
        // Nothing to watch: straight to the player. A "try again" stays up.
        clearTimeout(this.timer);
        b.setShapes({ squares: [], arrows: [] });
        if (!status.classList.contains('bad')) {
          status.classList.remove('good');
          status.textContent = t('learn_practice_prompt');
        }
        b.interactive = true;
        return;
      }
      const mv = uciToMove(c.line()[this.idx]);
      b.interactive = false;
      b.setShapes({ squares: [], arrows: [{ from: mv.from, to: mv.to, color: 'green' }] });
      status.classList.remove('good', 'bad');
      status.textContent = t('learn_walk_watch');
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (!this.active) return;
        b.setShapes({ squares: [], arrows: [] });
        status.textContent = t('learn_practice_prompt');
        b.interactive = true;
      }, 1400);
    },

    checkMove(mv) {
      const c = this.cfg;
      const expected = c.line()[this.idx];
      const played = mv.from + mv.to + (expected.length > 4 ? (mv.promotion || '') : '');
      if (played === expected) { this.play(true); return; }
      this.tries++;
      this.misses++;
      Sound.play('puzzle-wrong');
      c.board().setPosition(this.chess.fen());
      const status = $(c.ids.status);
      status.classList.remove('good');
      status.classList.add('bad');
      status.textContent = t('learn_try_again');
      const el = c.board().el;
      el.classList.add('shake');
      setTimeout(() => el.classList.remove('shake'), 500);
      // Second miss on the same move: show it again rather than let them grind.
      if (this.tries >= 2) { this.tries = 0; this.show(); }
    },

    // byPlayer is false when 👁 Show me played it, so the walkthrough never
    // congratulates the player for a move they did not find.
    play(byPlayer) {
      const c = this.cfg;
      this.tries = 0;
      this.busy = true;
      clearTimeout(this.timer);
      const b = c.board();
      b.interactive = false;
      b.setShapes({ squares: [], arrows: [] });
      const m = this.chess.move(uciToMove(c.line()[this.idx]));
      this.idx++;
      b.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      const status = $(c.ids.status);
      status.classList.remove('good', 'bad');
      if (byPlayer) {
        Sound.play('puzzle-correct');
        status.textContent = t('learn_correct');
        status.classList.add('good');
      }
      this.renderNav();
      this.step();
    },

    showMe() {
      if (!this.active || this.busy) return;
      clearTimeout(this.timer);
      this.misses++;
      this.play(false);
    },

    back() {
      const c = this.cfg;
      const first = c.playerFirst() ? 2 : 3;
      if (!this.active || this.busy || this.idx < first) return;
      clearTimeout(this.timer);
      this.idx -= 2;
      this.tries = 0;
      this.chess = new Chess(c.fen());
      let last = null;
      for (let i = 0; i < this.idx; i++) last = this.chess.move(uciToMove(c.line()[i]));
      c.board().setPosition(this.chess.fen(), last ? { from: last.from, to: last.to } : null);
      this.renderNav();
      this.show();
    },

    finish() {
      const c = this.cfg;
      clearTimeout(this.timer);
      this.timer = null;
      this.active = false;
      this.busy = false;
      c.board().interactive = false;
      c.board().setShapes({ squares: [], arrows: [] });
      const status = $(c.ids.status);
      status.classList.remove('bad');
      status.classList.add('good');
      status.textContent = t('learn_walk_done');
      $(c.ids.nav).classList.add('hidden');
      c.onFinish();
      Streak.recordActivity();
      WeekPlan.note('blind');
    },
  };
}


// ═════════ LEARN TAB — sections 1 & 2 (Rules, Basic Checkmates) ═════════
// Lives on the Endgame object because it shares its screen, but it is a
// separate namespace with separate state. It persists NOTHING: no ELO, no
// history, no badges. That isolation is deliberate — only the Endings section
// may touch `endgameElo`, which is one of the four rated domains.

Endgame.Lessons = {
  board: null,
  category: null,
  lessons: [],
  lessonIdx: 0,
  practicing: false,
  practiceFen: null,
  vsEngine: false,
  chess: null,
  thinking: false,
  demoIdx: 0,
  demoTimer: null,
  progressEvals: [],
  hintCooldown: 0,
  // Walkthrough mode — see createWalker. Runs off demo.moves with no extra
  // lesson data. All five Basic Checkmates start with White, so the player
  // always moves first here.
  walker: null,

  init() {
    this.board = new Board($('learn-board'), {
      interactive: false,
      onMove: mv => this.checkPracticeMove(mv),
      onSound: type => Sound.play(type),
    });
    $('learn-back-cat').onclick = () => Endgame.showSections();
    $('learn-back-lessons').onclick = () => this.openCategory(this.category);
    $('learn-prev-lesson').onclick = () => this.openLesson(this.lessonIdx - 1);
    $('learn-next-lesson').onclick = () => this.openLesson(this.lessonIdx + 1);
    $('learn-practice-btn').onclick = () => this.startPractice();
    $('learn-demo-prev').onclick = () => this.demoStep(-1);
    $('learn-demo-next').onclick = () => this.demoStep(1);
    $('learn-demo-play').onclick = () => this.demoTogglePlay();
    this.walker = createWalker({
      board: () => this.board,
      fen: () => this.lessons[this.lessonIdx].fen,
      line: () => this.lessons[this.lessonIdx].demo.moves,
      orientation: () => this.lessons[this.lessonIdx].fen.split(' ')[1],
      playerFirst: () => true,
      ids: {
        nav: 'learn-walk-nav', back: 'learn-walk-back',
        show: 'learn-walk-show', counter: 'learn-walk-counter',
        status: 'learn-practice-status',
      },
      onStep: idx => this.moveNote(idx, true),
      onStart: () => {
        this.practicing = false;
        this.vsEngine = false;
        clearInterval(this.demoTimer);
        this.demoTimer = null;
        $('learn-demo-nav').classList.add('hidden');
        $('learn-walk-btn').classList.add('hidden');
        $('learn-practice-btn').classList.add('hidden');
      },
      onFinish: () => {
        const lesson = this.lessons[this.lessonIdx];
        $('learn-walk-btn').classList.remove('hidden');
        $('learn-practice-btn').classList.toggle('hidden', !lesson.practice);
        // Hand the demo scrubber back pointing at the end of the line, so its
        // counter matches the position that is actually on the board.
        this.demoIdx = lesson.demo.moves.length;
        $('learn-demo-counter').textContent = `${this.demoIdx} / ${this.demoIdx}`;
        $('learn-demo-prev').disabled = false;
        $('learn-demo-next').disabled = true;
        $('learn-demo-nav').classList.remove('hidden');
      },
    });
    $('learn-walk-btn').onclick = () => this.walker.start();
    $('learn-walk-back').onclick = () => this.walker.back();
    $('learn-walk-show').onclick = () => this.walker.showMe();
  },

  openCategory(cat) {
    this.category = cat;
    Endgame.showView('learn-lesson-list-view');
    $('learn-cat-title').textContent = cat.title[getLang()];
    this.lessons = cat.lessons;
    const el = $('learn-lesson-list');
    el.innerHTML = '';
    cat.lessons.forEach((lesson, i) => {
      const item = document.createElement('button');
      item.className = 'list-item';
      item.innerHTML = `<b>${esc(lesson.title[getLang()])}</b>`;
      item.onclick = () => this.openLesson(i);
      el.appendChild(item);
    });
  },

  openLesson(idx) {
    if (idx < 0 || idx >= this.lessons.length) return;
    this.lessonIdx = idx;
    const lesson = this.lessons[idx];
    Endgame.showView('learn-lesson-view');
    $('learn-lesson-title').textContent = lesson.title[getLang()];
    this.sayLesson();
    this.practicing = false;
    this.vsEngine = false;
    this.walker.stop();
    clearInterval(this.demoTimer);
    this.demoTimer = null;
    $('learn-walk-btn').classList.toggle('hidden', !lesson.demo);
    this.board.interactive = false;
    this.board.setOrientation('w');
    this.board.setPosition(lesson.fen);
    this.board.setShapes(lesson.shapes || { squares: [], arrows: [] });
    $('learn-practice-status').classList.add('hidden');
    $('learn-practice-btn').classList.toggle('hidden', !lesson.practice);
    $('learn-practice-btn').disabled = false;
    $('learn-prev-lesson').disabled = idx === 0;
    $('learn-next-lesson').disabled = idx === this.lessons.length - 1;
    if (lesson.demo) {
      $('learn-demo-nav').classList.remove('hidden');
      $('learn-demo-play').textContent = '▷';
      this.demoIdx = 0;
      this.renderDemoStep();
    } else {
      $('learn-demo-nav').classList.add('hidden');
    }
    if (lesson.setupMove) {
      setTimeout(() => {
        if (this.lessons[this.lessonIdx] !== lesson) return;
        const c = new Chess(lesson.fen);
        let mv;
        try { mv = c.move(uciToMove(lesson.setupMove)); } catch { mv = null; }
        if (mv) this.board.setPosition(c.fen(), { from: mv.from, to: mv.to });
      }, 900);
    }
  },

  // v351: Kael's bubble. The lesson's own text, until a move is on show.
  sayLesson() {
    const lesson = this.lessons[this.lessonIdx];
    $('learn-bub-k').textContent = '';
    $('learn-lesson-text').textContent = lesson.text[getLang()];
  },
  // Kael's note for one of the player's moves (LESSON_NOTES, js/stage-notes.js):
  // "Jugada 3 · Rd3" and what it does. The walk-through names the move it is
  // about to ask for (ply = the next one); the replay, the last one played.
  moveNote(ply, next) {
    const lesson = this.lessons[this.lessonIdx];
    const notes = LESSON_NOTES[lesson.id];
    const line = lesson.demo?.moves || [];
    let p = next ? ply : ply - 1;
    if (p % 2) p += next ? 1 : -1;
    // The walk-through over: the last move (the mate) stays explained.
    if (next && p >= line.length) p = (line.length - 1) - ((line.length - 1) % 2);
    if (!notes || p < 0 || p >= line.length) { this.sayLesson(); return; }
    const c = new Chess(lesson.fen);
    for (let i = 0; i < p; i++) c.move(uciToMove(line[i]));
    const san = c.move(uciToMove(line[p]))?.san || '';
    const loc = getLang() === 'es' ? san.replace(/[KQRBN]/g, x => ({ K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' })[x]) : san;
    const n = notes[p];
    $('learn-bub-k').textContent = t('eg_walk_k').replace('{i}', p / 2 + 1).replace('{m}', loc);
    $('learn-lesson-text').textContent = n ? n[getLang() === 'es' ? 0 : 1] : lesson.text[getLang()];
  },

  renderDemoStep() {
    const lesson = this.lessons[this.lessonIdx];
    const demo = lesson.demo;
    const c = new Chess(lesson.fen);
    let last = null;
    for (let i = 0; i < this.demoIdx; i++) last = c.move(uciToMove(demo.moves[i]));
    this.board.setPosition(c.fen(), last ? { from: last.from, to: last.to } : null);
    this.moveNote(this.demoIdx, false);
    $('learn-demo-counter').textContent = `${this.demoIdx} / ${demo.moves.length}`;
    $('learn-demo-prev').disabled = this.demoIdx === 0;
    $('learn-demo-next').disabled = this.demoIdx === demo.moves.length;
  },

  demoStep(dir) {
    const lesson = this.lessons[this.lessonIdx];
    if (!lesson.demo) return;
    const next = this.demoIdx + dir;
    if (next < 0 || next > lesson.demo.moves.length) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
      $('learn-demo-play').textContent = '▷';
      return;
    }
    this.demoIdx = next;
    this.renderDemoStep();
    if (this.demoIdx === lesson.demo.moves.length) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
      $('learn-demo-play').textContent = '▷';
    }
  },

  demoTogglePlay() {
    if (this.demoTimer) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
      $('learn-demo-play').textContent = '▷';
      return;
    }
    $('learn-demo-play').textContent = '❚❚';
    this.demoTimer = setInterval(() => this.demoStep(1), 900);
  },

  startPractice() {
    const lesson = this.lessons[this.lessonIdx];
    if (!lesson.practice) return;
    clearInterval(this.demoTimer);
    this.demoTimer = null;
    this.walker.stop();
    this.practicing = true;
    this.sayLesson();
    this.practiceFen = lesson.practice.fen || lesson.fen;
    this.board.setShapes({ squares: [], arrows: [] });
    $('learn-practice-status').classList.remove('hidden');
    $('learn-practice-status').classList.remove('good', 'bad');
    if (lesson.practice.vsEngine) {
      this.vsEngine = true;
      this.chess = new Chess(this.practiceFen);
      this.thinking = false;
      this.progressEvals = [];
      this.hintCooldown = 0;
      this.board.setOrientation(this.practiceFen.split(' ')[1]);
      this.board.setPosition(this.chess.fen());
      this.board.interactive = true;
      $('learn-practice-status').textContent = t('learn_practice_prompt');
      return;
    }
    this.vsEngine = false;
    this.board.setPosition(this.practiceFen);
    this.board.interactive = true;
    $('learn-practice-status').textContent = t('learn_practice_prompt');
  },

  checkPracticeMove(mv) {
    if (this.walker.active) { this.walker.checkMove(mv); return; }
    if (!this.practicing) return;
    if (this.vsEngine) { this.checkVsEngineMove(mv); return; }
    const lesson = this.lessons[this.lessonIdx];
    const p = lesson.practice;
    const chess = new Chess(this.practiceFen);
    let result;
    try { result = chess.move(mv); } catch { return; }
    let ok = true;
    if (p.from && result.from !== p.from) ok = false;
    if (p.to && result.to !== p.to) ok = false;
    if (p.requireCapture && !result.captured) ok = false;
    if (p.requireCastle && result.san !== 'O-O' && result.san !== 'O-O-O') ok = false;
    if (p.requireCheckmate && !chess.isCheckmate()) ok = false;
    const statusEl = $('learn-practice-status');
    statusEl.classList.remove('good', 'bad');
    if (ok) {
      this.board.setPosition(chess.fen(), { from: result.from, to: result.to });
      this.board.interactive = false;
      this.practicing = false;
      Sound.play('puzzle-correct');
      statusEl.textContent = t('learn_correct');
      statusEl.classList.add('good');
      // Lessons never counted for the streak before. Only the ones that carry
      // a practice section can — a demo-only lesson has nothing to finish.
      Streak.recordActivity(); WeekPlan.note('endgame');
    } else {
      Sound.play('puzzle-wrong');
      this.board.setPosition(this.practiceFen);
      statusEl.textContent = t('learn_try_again');
      statusEl.classList.add('bad');
      $('learn-board').classList.add('shake');
      setTimeout(() => $('learn-board').classList.remove('shake'), 500);
    }
  },

  async checkVsEngineMove(mv) {
    if (this.thinking) return;
    const playerColor = this.practiceFen.split(' ')[1];
    if (this.chess.turn() !== playerColor) return;
    let result;
    try { result = this.chess.move(mv); } catch { return; }
    const statusEl = $('learn-practice-status');
    statusEl.classList.remove('good', 'bad');
    this.board.setPosition(this.chess.fen(), { from: result.from, to: result.to });
    if (this.chess.isCheckmate()) {
      this.board.interactive = false;
      this.practicing = false;
      Sound.play('puzzle-correct');
      statusEl.textContent = t('learn_correct');
      statusEl.classList.add('good');
      Streak.recordActivity(); WeekPlan.note('endgame');
      return;
    }
    if (this.chess.isDraw() || this.chess.isStalemate()) {
      Sound.play('puzzle-wrong');
      this.chess = new Chess(this.practiceFen);
      this.board.setPosition(this.chess.fen());
      statusEl.textContent = t('learn_try_again');
      statusEl.classList.add('bad');
      $('learn-board').classList.add('shake');
      setTimeout(() => $('learn-board').classList.remove('shake'), 500);
      return;
    }
    await this.checkProgress(playerColor);
    this.engineReply();
  },

  // Tracks whether the player's own evaluation (from their side) is
  // actually improving over a longer stretch of their own moves. Endgame
  // technique naturally has quiet/waiting moves and more than one correct
  // path, so this only speaks up when progress has been flat for a while —
  // and never once the position is already close to winning outright,
  // since cp scores saturate near mate even while the technique is being
  // executed perfectly (that false "no progress" reading was the bug
  // behind Kael nagging about the two-bishop barrier when it was already
  // being applied correctly).
  async checkProgress(playerColor) {
    if (this.thinking) return;
    const lesson = this.lessons[this.lessonIdx];
    if (!lesson.hint) return;
    const sign = playerColor === 'w' ? 1 : -1;
    let raw;
    try { raw = await engine.evaluate(this.chess.fen(), 200); } catch { return; }
    const evalForPlayer = sign * raw;
    this.progressEvals.push(evalForPlayer);
    if (this.hintCooldown > 0) { this.hintCooldown--; return; }
    const WINDOW = 8;
    if (this.progressEvals.length < WINDOW) return;
    const recent = this.progressEvals.slice(-WINDOW);
    if (recent.some(v => v >= 700)) return; // already clearly winning — nothing useful to say
    const delta = recent[WINDOW - 1] - recent[0];
    if (delta < 15) {
      KaelQuotes.show({ text: lesson.hint[getLang()], author: null, mood: 'idea' }, 5500);
      this.hintCooldown = 8;
    }
  },

  async engineReply() {
    this.thinking = true;
    this.board.interactive = false;
    const statusEl = $('learn-practice-status');
    statusEl.textContent = t('thinking');
    try {
      const uci = await engine.bestMove(this.chess.fen(), { movetime: THINK_MS.lesson });
      if (!this.practicing || !uci) return;
      const m = this.chess.move(uciToMove(uci));
      this.board.setPosition(this.chess.fen(), { from: m.from, to: m.to });
      if (this.chess.isCheckmate() || this.chess.isDraw() || this.chess.isStalemate()) {
        Sound.play('puzzle-wrong');
        this.chess = new Chess(this.practiceFen);
        this.board.setPosition(this.chess.fen());
        statusEl.textContent = t('learn_try_again');
        statusEl.classList.add('bad');
        return;
      }
      statusEl.textContent = t('learn_practice_prompt');
    } finally {
      this.thinking = false;
      // Only hand the board back if we are still in vs-engine practice. The
      // engine can return after the player has left the lesson or switched to
      // the walkthrough, and re-enabling the board there is not ours to do.
      if (this.practicing) this.board.interactive = true;
    }
  },
};

// ═════════════════════ POSITION SETUP ═════════════════════

export const Setup = {
  board: null,
  grid: {},            // sq -> {color,type}
  palettePiece: null,  // {color,type} | 'trash' | null

  init() {
    this.board = new Board($('setup-board'), {
      onEditorTap: sq => this.tap(sq),
    });
    this.board.editorMode = true;
    this.buildPalette();
    segInit($('setup-turn'));
    $('setup-start').onclick = () => { this.scanDoubt = null; this.load(START_FEN); };
    $('setup-flip').onclick = () => this.flip();
    $('setup-clear').onclick = () => { this.scanDoubt = null; this.grid = {}; this.sync(); };
    $('setup-cancel').onclick = () => {
      if (this.forHw) Students.hwPositionBack(this.forHw, null);
      else showScreen('analysis');
    };
    $('setup-analyze').onclick = () => this.done('analyze');
    $('setup-play').onclick = () => this.done('play');
    $('setup-homework').onclick = () => this.done('homework');
  },

  buildPalette() {
    const pal = $('setup-palette');
    pal.innerHTML = '';
    for (const color of ['w', 'b']) {
      for (const type of ['k', 'q', 'r', 'b', 'n', 'p']) {
        const b = document.createElement('button');
        b.className = 'pal-btn';
        b.dataset.piece = color + type;
        b.innerHTML = `<img src="${getPieceSet()}/${color}${type.toUpperCase()}.svg" alt="">`;
        b.onclick = () => this.pick(b, { color, type });
        pal.appendChild(b);
      }
    }
  },

  pick(btn, piece) {
    const was = btn.classList.contains('on');
    document.querySelectorAll('.pal-btn').forEach(b => b.classList.remove('on'));
    if (was) { this.palettePiece = null; return; }
    btn.classList.add('on');
    this.palettePiece = piece;
  },

  // `forHw` is the student (uid) a teacher is setting a 'position' homework up
  // for (js/students.js): the editor then has one exit, back to that sheet.
  forHw: null,
  // v383/v385: opts.scan = { photo, w, h, outline: [[x,y] x4], marks: {e4: [x,y]},
  // doubt: ['e4', …] } — opened from a Scan (js/scan-ui.js): the original
  // photo above the board with the board outlined on it, and the squares the
  // reader is unsure of ringed in gold on the board AND on the photo until
  // touched.
  open(fen = START_FEN, forHw = null, opts = {}) {
    this.scanDoubt = new Set(opts.scan?.doubt || []);
    this.scan = opts.scan || null;
    $('setup-scan').classList.toggle('hidden', !opts.scan);
    $('screen-setup').classList.toggle('scanning', !!opts.scan);
    if (opts.scan) {
      $('setup-scan-img').src = opts.scan.photo;
      $('scan-full-img').src = opts.scan.photo;
      $('setup-scan-title').textContent = t('scan_review_title');
      $('setup-scan-pic').onclick = () => this.openScanPhoto();
      $('scan-full-close').onclick = () => $('scan-full').classList.add('hidden');
    }
    this.forHw = forHw;
    $('setup-homework').classList.toggle('hidden', !forHw);
    $('setup-analyze').classList.toggle('hidden', !!forHw);
    $('setup-play').classList.toggle('hidden', !!forHw);
    this.load(fen);
    showScreen('setup');
  },

  load(fen) {
    this.grid = parsePlacement(fen.split(' ')[0]);
    const parts = fen.split(' ');
    const turn = parts[1] ?? 'w';
    $('setup-turn').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === turn));
    const cast = parts[2] ?? 'KQkq';
    for (const c of ['K', 'Q', 'k', 'q']) $('cast-' + c).checked = cast.includes(c);
    this.sync();
  },

  tap(sq) {
    this.scanDoubt?.delete(sq);
    // Two gestures already delete a piece: tap an occupied square with nothing
    // selected in the palette, or tap a square holding the piece you have
    // selected. A dedicated trash button was a third route to the same thing.
    if (!this.palettePiece) {
      delete this.grid[sq];
    } else {
      const p = this.palettePiece;
      const same = this.grid[sq] && this.grid[sq].color === p.color && this.grid[sq].type === p.type;
      if (same) delete this.grid[sq];
      else {
        if (p.type === 'k') { // only one king per side
          for (const [s, gp] of Object.entries(this.grid)) if (gp.type === 'k' && gp.color === p.color) delete this.grid[s];
        }
        this.grid[sq] = { color: p.color, type: p.type };
      }
    }
    this.sync();
  },

  // Rotate the placement 180° (mirror files and ranks). A diagram read from a
  // book printed with Black at the bottom lands here upside-down; one tap turns
  // it the right way up instead of re-placing every piece by hand. Castling
  // rights and side-to-move are unaffected, so they are left as they are.
  flip() {
    const FILES = 'abcdefgh';
    const next = {};
    for (const [sq, p] of Object.entries(this.grid)) {
      const f = FILES.indexOf(sq[0]), r = +sq.slice(1);
      next[FILES[7 - f] + (9 - r)] = p;
    }
    this.grid = next;
    // after a Scan the gold doubts turn with the board, and so do the names
    // of the photo's marks (the marks stay where they are on the photo)
    const turn = sq => FILES[7 - FILES.indexOf(sq[0])] + (9 - +sq.slice(1));
    if (this.scanDoubt) this.scanDoubt = new Set([...this.scanDoubt].map(turn));
    if (this.scan) this.scan.marks = Object.fromEntries(Object.entries(this.scan.marks).map(([sq, p]) => [turn(sq), p]));
    this.sync();
  },

  sync() {
    this.board.setPosition(this.buildFen());
    const doubt = this.scanDoubt || new Set();
    for (const [name, el] of Object.entries(this.board.squares)) el.classList.toggle('scan-doubt', doubt.has(name));
    if (this.scan) this.paintScanMarks();
  },

  // v385: the board's outline and the doubtful squares, drawn on the photo
  // in the photo's own pixels (the svg's viewBox), so they follow any size.
  paintScanMarks() {
    const sc = this.scan, doubt = this.scanDoubt || new Set();
    const svg = `<polygon points="${sc.outline.map(p => p.join(',')).join(' ')}" class="out"/>` +
      Object.entries(sc.marks).filter(([sq]) => doubt.has(sq)).map(([sq, [x, y]]) =>
        `<circle cx="${x}" cy="${y}" r="${sc.r}" class="dot"/><text x="${x}" y="${y - sc.r * 1.35}" class="lbl" font-size="${sc.r * 1.1}">${sq}</text>`).join('');
    for (const id of ['setup-scan-marks', 'scan-full-marks']) {
      const el = $(id); el.setAttribute('viewBox', `0 0 ${sc.w} ${sc.h}`); el.innerHTML = svg;
    }
    const n = doubt.size;
    $('setup-scan-line').textContent = n ? t(n === 1 ? 'scan_review_doubt1' : 'scan_review_doubt').replace('{n}', n) : t('scan_review_ok');
  },

  // The photo full screen: a tap zooms in 2.5x where it lands (or back out),
  // and the zoomed photo scrolls with a finger.
  openScanPhoto() {
    const box = $('scan-full'), pane = $('scan-full-pane'), frame = $('scan-full-frame');
    box.classList.remove('hidden'); frame.classList.remove('zoom');
    pane.onclick = e => {
      const r = frame.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      const on = frame.classList.toggle('zoom');
      if (on) requestAnimationFrame(() => {
        pane.scrollLeft = fx * frame.offsetWidth - pane.clientWidth / 2;
        pane.scrollTop = fy * frame.offsetHeight - pane.clientHeight / 2;
      });
    };
  },

  buildFen() {
    const FILES = 'abcdefgh';
    let rows = [];
    for (let r = 8; r >= 1; r--) {
      let row = '', empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.grid[FILES[f] + r];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    const turn = segValue($('setup-turn')) ?? 'w';
    let cast = '';
    for (const c of ['K', 'Q', 'k', 'q']) if ($('cast-' + c).checked) cast += c;
    return `${rows.join('/')} ${turn} ${cast || '-'} - 0 1`;
  },

  async done(mode) {
    const fen = this.buildFen();
    const pieces = Object.values(this.grid);
    const bothKings = pieces.some(p => p.type === 'k' && p.color === 'w')
                   && pieces.some(p => p.type === 'k' && p.color === 'b');
    const v = validateFen(fen);

    // Without two kings there is no position at all — nothing downstream can
    // work, so this stays a hard stop.
    if (!bothKings) { toast(t('invalid_position') + '♔+♚'); return; }

    // Everything else (a side already in check on the move, too many pawns,
    // impossible castling rights) is unusual but analysable. Studies and
    // composed positions land here routinely, so ask instead of refusing.
    if (!v.ok) {
      // askConfirm renders its argument as HTML, so escape the validator's
      // message rather than passing it through raw.
      const why = v.error ? `<br><span class="hint">${esc(v.error)}</span>` : '';
      const go = await askConfirm(esc(t('illegal_position_confirm')) + why);
      if (!go) return;
    }

    if (mode === 'homework') {
      // A game has to be possible from it: not already mate or a dead draw.
      let over = true;
      try { over = new Chess(fen).isGameOver(); } catch (e) { /* not a position chess.js takes */ }
      if (over) { toast(t('hw_pos_over')); return; }
      Students.hwPositionBack(this.forHw, fen);
    } else if (mode === 'analyze') Analysis.loadTree(new GameTree(fen));
    else Play.startFromFen(fen);
  },
};

// ═════════════════════ SETTINGS ═════════════════════

export function openSettings() {
  modal(async (box, close) => {
    box.innerHTML = `<h3>${t('settings')}</h3>`;
    // appearance
    const l0 = document.createElement('label'); l0.className = 'fld-label'; l0.textContent = t('appearance');
    const seg0 = document.createElement('div'); seg0.className = 'seg';
    for (const [v, key] of [['light', 'mode_light'], ['dark', 'mode_dark'], ['system', 'mode_system']]) {
      const b = document.createElement('button');
      b.textContent = t(key); b.dataset.v = v;
      if (ColorMode.mode === v) b.classList.add('on');
      seg0.appendChild(b);
    }
    segInit(seg0, v => ColorMode.set(v));
    // sound
    const lSound = document.createElement('label'); lSound.className = 'fld-label'; lSound.textContent = t('sound_setting');
    const segSound = document.createElement('div'); segSound.className = 'seg';
    for (const [v, key] of [['on', 'sound_on'], ['off', 'sound_off']]) {
      const b = document.createElement('button');
      b.textContent = t(key); b.dataset.v = v;
      if ((Sound.enabled ? 'on' : 'off') === v) b.classList.add('on');
      segSound.appendChild(b);
    }
    segInit(segSound, v => Sound.setEnabled(v === 'on'));
    // ask before skipping an unsolved puzzle (Puzzles.askSkip)
    const lSkip = document.createElement('label'); lSkip.className = 'fld-label'; lSkip.textContent = t('skip_setting');
    const segSkip = document.createElement('div'); segSkip.className = 'seg'; segSkip.id = 'set-skip-confirm';
    const skipOn = await db.kvGet('puzzleSkipConfirm', true);
    for (const [v, key] of [['on', 'sound_on'], ['off', 'sound_off']]) {
      const b = document.createElement('button');
      b.textContent = t(key); b.dataset.v = v;
      if ((skipOn ? 'on' : 'off') === v) b.classList.add('on');
      segSkip.appendChild(b);
    }
    segInit(segSkip, v => db.kvSet('puzzleSkipConfirm', v === 'on'));
    // language
    const l1 = document.createElement('label'); l1.className = 'fld-label'; l1.textContent = t('language');
    const seg = document.createElement('div'); seg.className = 'seg';
    for (const [v, name] of [['es', 'Español'], ['en', 'English']]) {
      const b = document.createElement('button');
      b.textContent = name; b.dataset.v = v;
      if (getLang() === v) b.classList.add('on');
      seg.appendChild(b);
    }
    segInit(seg, v => { setLang(v); relabel(); });
    // engine lines
    const l2 = document.createElement('label'); l2.className = 'fld-label'; l2.textContent = t('engine_lines');
    const seg2 = document.createElement('div'); seg2.className = 'seg';
    const cur = Math.min(MAX_ENGINE_LINES, +(await db.kvGet('engineLines', 2)));
    for (let n = 1; n <= MAX_ENGINE_LINES; n++) {
      const b = document.createElement('button');
      b.textContent = n; b.dataset.v = n;
      if (cur === n) b.classList.add('on');
      seg2.appendChild(b);
    }
    segInit(seg2, async v => {
      await db.kvSet('engineLines', +v);
      Analysis.setLinesCount(+v);
    });
    // board color theme
    const l3 = document.createElement('label'); l3.className = 'fld-label'; l3.textContent = t('board_theme');
    const seg3 = document.createElement('div'); seg3.className = 'seg';
    const curBoardTheme = await db.kvGet('boardTheme', 'wood');
    for (const [v, key] of [['wood', 'theme_wood'], ['green', 'theme_green'], ['blue', 'theme_blue'], ['navy', 'theme_navy'], ['stone', 'theme_stone'], ['coral', 'theme_coral']]) {
      const b = document.createElement('button');
      b.textContent = t(key); b.dataset.v = v;
      if (curBoardTheme === v) b.classList.add('on');
      seg3.appendChild(b);
    }
    segInit(seg3, v => Themes.setBoardTheme(v));
    // variation colour in the move list
    const lVar = document.createElement('label'); lVar.className = 'fld-label'; lVar.textContent = t('var_color');
    const segVar = document.createElement('div'); segVar.className = 'seg';
    const curVarColor = await db.kvGet('variationColor', 'grey');
    for (const [v, key] of [['grey', 'var_grey'], ['blue', 'theme_blue'], ['gold', 'var_gold']]) {
      const b = document.createElement('button');
      b.textContent = t(key); b.dataset.v = v;
      if (curVarColor === v) b.classList.add('on');
      segVar.appendChild(b);
    }
    segInit(segVar, v => Themes.setVariationColor(v));
    // piece style
    const l4 = document.createElement('label'); l4.className = 'fld-label'; l4.textContent = t('piece_style');
    const seg4 = document.createElement('div'); seg4.className = 'seg';
    const curPieceSet = await db.kvGet('pieceSet', 'pieces');
    for (const [v, key] of [['pieces', 'piece_classic'], ['pieces2', 'piece_alt'], ['pieces3', 'piece_papercut'], ['pieces4', 'piece_celtic']]) {
      const b = document.createElement('button');
      b.textContent = t(key); b.dataset.v = v;
      if (curPieceSet === v) b.classList.add('on');
      seg4.appendChild(b);
    }
    segInit(seg4, v => { Themes.setPieceSetChoice(v); OpeningLib.refresh(); Home.drawBoards(); });
    // guided tour — the only way back into it once the first launch is over
    const lTour = document.createElement('label'); lTour.className = 'fld-label'; lTour.textContent = t('tour_prompt_title');
    const tourBtn = document.createElement('button'); tourBtn.className = 'btn'; tourBtn.style.width = '100%';
    tourBtn.textContent = t('tour2_hub_btn');
    // Close the settings sheet first: the tour dims the whole screen and the
    // first steps are on the Analysis board behind this modal.
    tourBtn.onclick = () => { close(null); setTimeout(() => Tour.hub(tourCtx()), 120); };   // v318: the chapters
    // privacy — what other players see when they open your profile from the
    // leaderboard. Same seg control as every setting above, so the sheet's
    // spacing and its light/dark styling come for free. Applies on tap: the
    // kvSet republishes the public doc immediately, like the rest of this sheet.
    const lPriv = document.createElement('label'); lPriv.className = 'fld-label'; lPriv.textContent = t('privacy_section');
    const segPriv = document.createElement('div'); segPriv.className = 'seg';
    const curVis = await db.kvGet('profileVisibility', 'public');
    for (const [v, key] of [['public', 'privacy_public'], ['private', 'privacy_private']]) {
      const b = document.createElement('button');
      b.textContent = t(key); b.dataset.v = v;
      if (curVis === v) b.classList.add('on');
      segPriv.appendChild(b);
    }
    segInit(segPriv, async v => {
      await db.kvSet('profileVisibility', v);
      toast(t(v === 'private' ? 'privacy_now_private' : 'privacy_now_public'));
    });
    const privHint = document.createElement('p'); privHint.className = 'hint'; privHint.textContent = t('privacy_hint');
    // daily reminder — the block comes from js/notifications.js
    const remindEls = Notifications.section(segInit);

    // Lichess link — optional, only the Analysis tab's Internet search uses it.
    const lLi = document.createElement('label'); lLi.className = 'fld-label'; lLi.textContent = 'Lichess';
    const liBtn = document.createElement('button'); liBtn.className = 'btn small';
    const liLabel = () => { liBtn.textContent = t(Lichess.token() ? 'lichess_disconnect' : 'lichess_connect'); };
    liLabel();
    liBtn.onclick = async () => {
      if (Lichess.token()) { await Lichess.disconnect(); liLabel(); }
      else Lichess.connect();
    };

    // legal
    const lLegal = document.createElement('label'); lLegal.className = 'fld-label'; lLegal.textContent = t('legal_section');
    const termsBtn = document.createElement('button'); termsBtn.className = 'btn'; termsBtn.textContent = t('view_terms');
    termsBtn.onclick = () => openLegalModal(LEGAL_TERMS);
    const privacyBtn = document.createElement('button'); privacyBtn.className = 'btn'; privacyBtn.textContent = t('view_privacy');
    privacyBtn.onclick = () => openLegalModal(LEGAL_PRIVACY);
    const legalRow = document.createElement('div'); legalRow.className = 'row wrap';
    legalRow.append(termsBtn, privacyBtn);

    // account — Sign out and Delete account were relocated here from the Profile
    // tab. Only shown when signed in (there is no account otherwise).
    const accountEls = [];
    if (Auth.user) {
      const lAccount = document.createElement('label'); lAccount.className = 'fld-label'; lAccount.textContent = t('account_section');
      const outBtn = document.createElement('button'); outBtn.className = 'btn'; outBtn.style.width = '100%'; outBtn.style.marginBottom = '8px';
      outBtn.textContent = t('sign_out');
      outBtn.onclick = () => { close(null); setTimeout(() => Auth.signOut(), 120); };
      // v285: deleting the account sits folded away under "More account
      // options", as a quiet link, not a red button.
      const more = document.createElement('details'); more.className = 'set-more';
      more.innerHTML = `<summary>${esc(t('account_more'))}</summary>`;
      const delBtn = document.createElement('button'); delBtn.className = 'set-del-link'; delBtn.type = 'button';
      delBtn.textContent = t('delete_account_btn');
      // Close this sheet first: deleteAccountFlow opens its own steps + reauth
      // dialogs, which must not stack on top of the settings modal.
      delBtn.onclick = () => { close(null); setTimeout(() => Profile.deleteAccountFlow(), 120); };
      more.appendChild(delBtn);
      accountEls.push(lAccount, outBtn, more);
    }

    const about = document.createElement('p'); about.className = 'hint'; about.textContent = t('about');
    // v371: the version this phone is running (the service worker's cache
    // name), so Adrian can tell whether an update has arrived.
    if (self.caches) caches.keys().then(ks => {
      const v = ks.map(k => /^chess-training-center-(v\d+)$/.exec(k)?.[1]).filter(Boolean).sort((a, b) => b.slice(1) - a.slice(1))[0];
      if (v) about.textContent = t('about') + ' · ' + v;
    }).catch(() => {});
    const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('close');
    ok.onclick = () => close(null);

    // ── v280, design audit round 5 "A": the same controls, in six cards ──
    // Two-way choices become switches (sound, asking before a skip, a public
    // profile); the board and variation colours show their colour.
    const sw = (on, onChange) => {
      const l = document.createElement('label'); l.className = 'set-switch';
      l.innerHTML = '<input type="checkbox"><i aria-hidden="true"></i>';
      const inp = l.querySelector('input'); inp.checked = on;
      inp.onchange = () => onChange(inp.checked);
      return l;
    };
    const SWATCH = { wood: ['#ecd9b4', '#b58863'], green: ['#eeeed2', '#769656'], blue: ['#dee3e6', '#8ca2ad'], navy: ['#eadfc8', '#3e5a80'], stone: ['#e6e3dc', '#9a958c'], coral: ['#f6e4d6', '#d08a6c'] };
    for (const b of seg3.querySelectorAll('button')) {
      const [a, c] = SWATCH[b.dataset.v]; b.setAttribute('aria-label', b.textContent); b.title = b.textContent;
      b.innerHTML = `<i class="set-sw" style="background:linear-gradient(135deg, ${a} 50%, ${c} 50%)"></i>`;
    }
    const VAR = { grey: '#8a94a6', blue: '#4a7dff', gold: '#d9a43b' };
    for (const b of segVar.querySelectorAll('button')) {
      b.setAttribute('aria-label', b.textContent); b.title = b.textContent;
      b.innerHTML = `<i class="set-sw" style="background:${VAR[b.dataset.v]}"></i>`;
    }
    // v411: each piece design shows its own knight, on the board's light square
    for (const b of seg4.querySelectorAll('button')) {
      b.setAttribute('aria-label', b.textContent); b.title = b.textContent;
      b.innerHTML = `<img class="set-sw set-pc" src="${b.dataset.v}/wN.svg" alt="">`;
    }
    seg3.classList.add('set-swatches', 'set-one-line'); segVar.classList.add('set-swatches'); seg4.classList.add('set-swatches');
    const pcCred = Object.assign(document.createElement('p'), { className: 'hint set-credits', textContent: t('piece_credits') });
    const row = (label, ctl) => {
      const r = document.createElement('div'); r.className = 'set-row';
      const s = document.createElement('span'); s.textContent = label;
      r.append(s, ctl);
      return r;
    };
    const card = (icon, tint, title, ...els) => {
      const c = document.createElement('div'); c.className = 'set-card';
      const h = document.createElement('div'); h.className = 'set-card-head';
      h.innerHTML = `<i style="--tint:${tint}" aria-hidden="true">${icon}</i><b>${esc(title)}</b>`;
      c.append(h, ...els.filter(Boolean));
      return c;
    };
    const head = document.createElement('div'); head.className = 'set-head';
    head.innerHTML = `<h3>⚙️ ${esc(t('settings'))}</h3>`;
    const x = document.createElement('button'); x.className = 'btn small'; x.textContent = t('close'); x.onclick = () => close(null);
    head.appendChild(x);
    box.innerHTML = '';
    box.classList.add('set-sheet');
    box.append(head,
      card('🎨', '#efe9ff', t('appearance'), row(t('set_theme'), seg0), row(t('language'), seg)),
      card('♟', '#fff4dc', t('set_board'), row(t('board_theme'), seg3), row(t('piece_style'), seg4), pcCred, row(t('var_color'), segVar)),
      card('🧩', '#f3e6cc', t('set_game'),
        row(t('sound_setting'), sw(Sound.enabled, v => Sound.setEnabled(v))),
        // v401: training mode (js/awake.js)
        ...(Awake.supported() ? [row(t('awake_setting'), Object.assign(sw(Awake.on, v => Awake.set(v)), { id: 'set-awake' })),
          Object.assign(document.createElement('p'), { className: 'hint', textContent: t('awake_hint') })] : []),
        row(t('skip_setting'), sw(skipOn, v => db.kvSet('puzzleSkipConfirm', v))),
        row(t('engine_lines'), seg2),
        row(t('kael_silent'), sw(KaelQuotes.silent, v => KaelQuotes.setSilent(v))),
        (() => { const h = document.createElement('p'); h.className = 'hint'; h.textContent = t('kael_silent_hint'); return h; })()),
      card('🔒', '#e8f7f0', t('set_account'),
        row(t('set_public'), sw(curVis !== 'private', async v => {
          await db.kvSet('profileVisibility', v ? 'public' : 'private');
          toast(t(v ? 'privacy_now_public' : 'privacy_now_private'));
        })), privHint, row('Lichess', liBtn), ...accountEls),
      card('⏰', '#fdecec', t('remind_section'), ...remindEls.filter(e => e.id !== 'remind-label')),
      card('❓', '#f1f3f7', t('set_help'), tourBtn, legalRow, about),
      ok);
  });
}

function relabel() {
  applyStatic();
  updateTabMenu();
  buildLevelSeg($('play-level'), +(segValue($('play-level')) ?? 2), true);
  buildLevelSeg($('trainer-level'), +(segValue($('trainer-level')) ?? 2));
  Puzzles.updateProgress?.();
  DailyMissions.render();   // Home's card and Kael's line, in the new language
  Home.drawNext();
  Home.drawBoards();
  if (activeScreen === 'profile') Profile.refresh();
  if (activeScreen === 'endgame') Endgame.refreshLists();
  CoordUI.render();
  if (activeScreen === 'read') Read.refresh();
  if (activeScreen === 'students') Students.render();
  SimulUI.sync();
  if (activeScreen === 'calc') CalcUI.render();
  OpeningLib.refresh();
  Scan.paintLobby();
}

// `hist` is [{date: 'YYYY-MM-DD', value}] — my own from kv (Profile), or a
// student's from their summary (js/students.js, share: false: the share card
// says "my record", which is not the teacher's to post).
export function openEloHistoryModal(hist, titleKey, { share = true } = {}) {
  return modal(async (box, close) => {
    hist = Array.isArray(hist) ? hist.filter(h => h && typeof h.value === 'number' && typeof h.date === 'string') : [];
    box.innerHTML = `<h3>${t(titleKey)}</h3>`;
    if (hist.length < 2) {
      const p = document.createElement('p'); p.className = 'hint'; p.textContent = t('no_history_yet');
      const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('close');
      ok.onclick = () => close(null);
      box.append(p, ok);
      return;
    }
    const peak = Math.max(...hist.map(h => h.value));
    const tf = document.createElement('div'); tf.className = 'elo-history-timeframe';
    const options = [['7', 'timeframe_7d'], ['30', 'timeframe_30d'], ['90', 'timeframe_90d'], ['all', 'timeframe_all']];
    for (const [v, key] of options) {
      const b = document.createElement('button'); b.className = 'btn'; b.dataset.v = v; b.textContent = t(key);
      if (v === '30') b.classList.add('on');
      tf.appendChild(b);
    }
    const chartWrap = document.createElement('div'); chartWrap.className = 'elo-history-wrap';
    const canvas = document.createElement('canvas'); chartWrap.appendChild(canvas);
    const peakEl = document.createElement('div'); peakEl.className = 'elo-peak';
    peakEl.innerHTML = `${t('elo_peak')}: <b>${peak}</b>`;
    const shareBtn = document.createElement('button'); shareBtn.className = 'btn big'; shareBtn.textContent = t('share');
    shareBtn.onclick = () => shareStatCard({
      emoji: '📈',
      title: t('card_elo_title'),
      subtitle: `${t(titleKey)}: ${peak}`,
    }, 'record-elo.png');
    const closeBtn = document.createElement('button'); closeBtn.className = 'btn big'; closeBtn.textContent = t('close');
    closeBtn.onclick = () => close(null);
    box.append(tf, chartWrap, peakEl);
    if (share) box.append(shareBtn);
    box.append(closeBtn);

    let chart = null;
    function render(days) {
      let points = hist;
      if (days !== 'all') {
        const cutoff = Date.now() - (+days) * 86400000;
        points = hist.filter(h => new Date(h.date + 'T00:00:00').getTime() >= cutoff);
        if (points.length < 2) points = hist.slice(-2);
      }
      const light = ColorMode.effective() === 'light';
      const labelColor = light ? '#2a2521' : '#f0ece6';
      const gridColor = light ? 'rgba(42,37,33,0.12)' : 'rgba(240,236,230,0.12)';
      if (chart) chart.destroy();
      chart = new Chart(canvas, {
        type: 'line',
        data: {
          labels: points.map(h => h.date.slice(5)),
          datasets: [{
            data: points.map(h => h.value),
            borderColor: '#7fa650', backgroundColor: 'rgba(127,166,80,0.15)',
            fill: true, tension: .25, pointRadius: 2,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: labelColor, maxTicksLimit: 6 }, grid: { color: gridColor } },
            y: { ticks: { color: labelColor }, grid: { color: gridColor } },
          },
        },
      });
    }
    segInit(tf, v => render(v));
    render('30');
  });
}

export const RADAR_MIN = 800, RADAR_MAX = 2200;


// Every tracked theme earns a rating, but a radar with 28 spokes is unreadable
// on a phone, so the chart shows at most 13 at a time. Defaults to the original
// thirteen; openRadarPicker() writes a different set here.
const MAX_RADAR_THEMES = 13;
export let radarSelection = null;
// js/profile.js reads the saved set at start-up; an imported `let` is read-only
// there, so it sets it through this.
export function setRadarSelection(v) { radarSelection = v; }
export function radarThemes() {
  const picked = (radarSelection ?? []).filter(th => PUZZLE_THEMES.includes(th));
  return picked.length ? picked.slice(0, MAX_RADAR_THEMES)
                       : PUZZLE_THEMES.slice(0, MAX_RADAR_THEMES);
}

// Lets the player choose which of the 28 radar-eligible themes to plot.
// Mating patterns are deliberately absent: they are shapes, not skills, and
// they would crowd out the motifs the chart exists to compare. One selection
// serves every puzzle radar — mine and anyone else's — so a caller that draws
// its own chart (the public profile) passes onSave to redraw it in place.
export function openRadarPicker(onSave) {
  modal((box, close) => {
    const chosen = new Set(radarThemes());
    box.innerHTML = `<h3>${t('radar_pick_title')}</h3>
      <p class="hint">${esc(t('radar_pick_hint'))}</p>`;

    const counter = document.createElement('p');
    counter.className = 'hint';
    box.appendChild(counter);

    const rows = PUZZLE_THEMES.map(th => {
      const row = document.createElement('label');
      row.className = 'theme-pick-row';
      row.innerHTML = `<input type="checkbox" data-th="${th}"><span>${t('theme_' + th)}</span>`;
      box.appendChild(row);
      return row;
    });

    const sync = () => {
      counter.textContent = t('radar_pick_count').replace('{n}', chosen.size);
      const full = chosen.size >= MAX_RADAR_THEMES;
      for (const row of rows) {
        const cb = row.querySelector('input');
        cb.checked = chosen.has(cb.dataset.th);
        // Block the 14th rather than silently dropping it on save.
        cb.disabled = full && !cb.checked;
        row.classList.toggle('disabled', cb.disabled);
      }
    };
    sync();

    for (const row of rows) {
      const cb = row.querySelector('input');
      cb.onchange = () => {
        if (cb.checked) {
          if (chosen.size >= MAX_RADAR_THEMES) { cb.checked = false; toast(t('radar_pick_full')); return; }
          chosen.add(cb.dataset.th);
        } else {
          chosen.delete(cb.dataset.th);
        }
        sync();
      };
    }

    const apply = document.createElement('button');
    apply.className = 'btn primary big';
    apply.textContent = t('apply');
    apply.onclick = async () => {
      // An empty pick means "use the default set", not "plot nothing".
      const list = chosen.size ? PUZZLE_THEMES.filter(th => chosen.has(th)) : null;
      radarSelection = list;
      await db.kvSet('radarThemes', list);
      close(null);
      Profile.refresh();
      onSave?.();
    };

    const reset = document.createElement('button');
    reset.className = 'btn';
    reset.style.marginTop = '8px';
    reset.textContent = t('radar_reset');
    reset.onclick = () => { chosen.clear(); PUZZLE_THEMES.slice(0, MAX_RADAR_THEMES).forEach(th => chosen.add(th)); sync(); };

    box.append(apply, reset);
  });
}

// ═════════════════════ init ═════════════════════

// A PDF or PGN arrived from another app — route it: a PDF joins the Read shelf, a
// PGN becomes a new games collection named after the file, a picture is scanned. Shared by both the
// share-sheet path (handleSharedFile) and the "open with" path (launchQueue).
async function routeIncomingFile(file) {
  if (!file) return;
  if (await isBackupFile(file).catch(() => false)) { bringIn(file); return; }
  const name = file.name || 'shared';
  // Decide by CONTENT, not by name/MIME: many apps send a .pgn as
  // application/octet-stream (the share target accepts that), and a name or
  // label can lie. Only a real PDF header or real PGN text gets in — anything
  // else is refused, never silently swallowed.
  let isPdf = false, isPgn = false, isImage = false;
  try {
    const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
    isPdf = new TextDecoder('latin1').decode(head.subarray(0, 1024)).includes('%PDF-');
    // v383: a picture (PNG, JPEG, WebP by their first bytes) goes to Scan
    isImage = (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) ||
      (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) ||
      (head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50);
    if (!isPdf && !head.includes(0)) {
      const text = new TextDecoder().decode(head);
      isPgn = /\[\s*[A-Za-z]\w*\s+"[^"\n]*"\s*\]/.test(text) || /(^|\s)1\.\s*(\.\.\.)?\s*[a-hKQRBNO]/.test(text);
    }
  } catch (e) { console.error('[share] sniff failed', e); }
  try {
    if (isImage) {
      showScreen('scan');
      await Scan.fromFile(file);
    } else if (isPdf) {
      showScreen('read');
      await Read.importFile(file);
    } else if (isPgn) {
      showScreen('base');
      const id = await db.createBase(name.replace(/\.[^.]+$/, '') || t('my_games'));
      await Base.openBase(id);
      await Base.importFile(file);
    } else {
      toast(t('share_unsupported'));
    }
  } catch (e) { console.error('[share] import failed', e); toast(t('import_failed')); }
}

// "3. Bb5 a6 4. Ba4 …" — a PGN's main line from `ply` on (0 = White's first
// move), a dozen moves at most; the list cuts it to the width with an ellipsis.
function pgnLineFrom(pgn, ply) {
  const sans = pgn.replace(/^\[.*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').split(/\s+/)
    .map(x => x.replace(/^\d+\.+/, '')).filter(x => x && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(x));
  let out = '';
  for (let i = ply; i < sans.length && i < ply + 24; i++) {
    out += (i % 2 === 0 ? `${i / 2 + 1}. ` : i === ply ? `${(i + 1) / 2}… ` : '') + sans[i] + ' ';
  }
  return out.trim();
}

// Optional Lichess link, only for the Analysis tab's Internet search. Sign-in
// with Lichess = OAuth authorization code + PKCE (S256), public client, no
// secret, NO scopes: the explorer wants a token, not a permission. The password
// is typed on lichess.org only. The token lives in this device's localStorage
// and nowhere else — never Firestore, never a URL we keep.
const Lichess = {
  HOST: 'https://lichess.org',
  CLIENT_ID: 'chesstrainingcenter.app',
  TOKEN_KEY: 'ctc-lichess-token',
  PENDING_KEY: 'ctc-lichess-pending',   // { verifier, state, at } while the user is away on lichess.org

  token() { try { return localStorage.getItem(this.TOKEN_KEY); } catch { return null; } },
  clear() { try { localStorage.removeItem(this.TOKEN_KEY); } catch { } },
  redirectUri() { return location.origin + location.pathname; },

  async connect() {
    if (!navigator.onLine) { toast(t('lichess_offline'), 4000); return; }
    try {
      const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const rnd = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
      const verifier = rnd(48), state = rnd(16);
      const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      // localStorage, not sessionStorage: a TWA may bring the user back in
      // another tab. Read once on return, and refused after ten minutes.
      localStorage.setItem(this.PENDING_KEY, JSON.stringify({ verifier, state, at: Date.now() }));
      const q = new URLSearchParams({
        response_type: 'code', client_id: this.CLIENT_ID, redirect_uri: this.redirectUri(),
        code_challenge_method: 'S256', code_challenge: challenge, state,
      });
      location.assign(`${this.HOST}/oauth?${q}`);
    } catch (e) { console.error('[lichess] connect', e); toast(t('lichess_connect_failed'), 5000); }
  },

  // Back from lichess.org with ?code=…&state=… (or ?error=…). Run once on boot.
  async finishConnect() {
    const p = new URLSearchParams(location.search);
    if (!p.has('state') || !(p.has('code') || p.has('error'))) return;
    history.replaceState(null, '', location.pathname + location.hash);
    let pending = null;
    try { pending = JSON.parse(localStorage.getItem(this.PENDING_KEY)); localStorage.removeItem(this.PENDING_KEY); } catch { }
    if (!pending || pending.state !== p.get('state') || Date.now() - pending.at > 600000) { toast(t('lichess_connect_failed'), 5000); return; }
    if (p.has('error')) { toast(t('lichess_connect_cancelled'), 4000); return; }
    try {
      const res = await fetch(`${this.HOST}/api/token`, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code', code: p.get('code'), code_verifier: pending.verifier,
          redirect_uri: this.redirectUri(), client_id: this.CLIENT_ID,
        }),
      });
      const data = res.ok ? await res.json() : null;
      if (!data || !data.access_token) throw new Error('token ' + res.status);
      localStorage.setItem(this.TOKEN_KEY, data.access_token);
      toast(t('lichess_connected'), 6000);
    } catch (e) { console.error('[lichess] token', e.message); toast(t('lichess_connect_failed'), 5000); }
  },

  // Forget the token here, and ask Lichess to revoke it too (best effort —
  // offline, only the local copy goes; it then just expires unused).
  async disconnect() {
    const token = this.token();
    this.clear();
    if (token) fetch(`${this.HOST}/api/token`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } }).catch(() => { });
    toast(t('lichess_disconnected'), 4000);
  },
};

// Share Target: the service worker stashed a shared file and reloaded us with
// ?shared=1. Open with / Set as default: the File Handling API hands us the file
// through launchQueue instead. Both feed routeIncomingFile. Run once on boot.
async function handleIncomingFiles() {
  // The Android app (2.0): a file shared or opened with CTC waits in the app;
  // it says so on boot and whenever another arrives (one window, no reload).
  if (NATIVE) {
    const take = async () => {
      let f = null;
      try { f = nativeIncomingFile(); } catch (e) { console.error('[share] native', e); }
      if (!f) return;
      toast(t('share_receiving'));
      try { await routeIncomingFile(f); } catch (e) { console.error('[share] native', e); toast(t('import_failed')); }
    };
    window.addEventListener('ctc-incoming', take);
    take();
  }
  const params = new URLSearchParams(location.search);
  const openWith = params.has('open-file');   // launched via the file handler (?open-file=1)
  let gotFile = false;

  // "Open with" / Set as default → the File Handling API delivers the file via
  // launchQueue. Route it (PDF → Read shelf, PGN → new collection).
  if ('launchQueue' in window && window.launchQueue && 'setConsumer' in window.launchQueue) {
    window.launchQueue.setConsumer(async (lp) => {
      if (!lp || !lp.files || !lp.files.length) return;
      gotFile = true;
      try { await routeIncomingFile(await lp.files[0].getFile()); }
      catch (e) { console.error('[share] launch', e); toast(t('import_failed')); }
    });
  }

  // Launched as a file handler. Do NOT jump to a screen yet: we don't know the
  // file type until it arrives, and routeIncomingFile picks the screen (PDF →
  // Read, PGN → Games). In a TWA launchQueue never delivers the file, so if
  // nothing arrives, say so and leave the user where boot put them — never on
  // an empty Read shelf.
  if (openWith) {
    history.replaceState(null, '', location.pathname + location.hash);
    toast(t('share_receiving'));
    setTimeout(() => { if (!gotFile) toast(t('share_open_failed'), 6000); }, 2500);
  }

  // Share sheet — the service worker stashed the file and reloaded us. Reaching
  // here at all proves the SW intercepted the share POST (so it's the current
  // version); a visible toast makes that observable on a device we can't inspect.
  if (params.has('shared')) {
    history.replaceState(null, '', location.pathname + location.hash);
    toast(t('share_receiving'));
    try {
      const c = await caches.open('ctc-shared-inbox');
      const res = await c.match('/__ctc-shared');
      if (res) {
        await c.delete('/__ctc-shared');
        const name = decodeURIComponent(res.headers.get('x-file-name') || 'shared');
        const type = res.headers.get('content-type') || '';
        await routeIncomingFile(new File([await res.blob()], name, { type }));
      } else {
        toast(t('share_open_failed'));   // SW redirected but no file was stashed
      }
    } catch (e) { console.error('[share] stash', e); toast(t('import_failed')); }
  }
}

export async function main() {
  const splashStart = Date.now();
  initIcons();   // v363: CTC's own gold icons in place of emoji on buttons
  await ColorMode.init();
  await Sound.init();
  await Fav.load();   // v361: before any list draws its stars
  applyStatic();
  Analysis.init();
  Base.init();
  Play.init();
  History.init();
  Read.init();
  Trainer.init();
  OpeningLib.init();
  Puzzles.init();
  Rush.init();
  Survival.init();
  Blind.init();
  Endgame.init();
  KaelQuotes.init();
  // The badge card waits out a timed Rush run (it must never cover that board)
  // and the streak celebration (one celebration at a time).
  BadgeCard.init({
    isBusy: () => Rush.running || CoordUI.running || PulsoMatch.holds() || Date.now() < Streak.celebratingUntil,
    open: () => {
      showScreen('profile');
      // Profile.refresh() redraws the page first; scroll once it has.
      Profile.setTab('trophy');
      setTimeout(() => $('trophy-case')?.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' }), 400);
    },
  });
  Profile.init();
  Leaderboard.init();
  Wall.init();
  PublicProfile.init();
  Friends.init();
  PulsoUI.init();
  CalcUI.init(engine);
  PzHub.init();
  Report.init();
  WeekPlan.init();
  PlanNotes.paintHome();
  Challenges.init();
  setTimeout(() => Torneos.probe(), 3000);
  Guess.init();
  CoordUI.init();
  MiniGames.init();
  Scan.init();
  StagesUI.init();
  Masterclass.init();
  Students.init();
  SimulUI.init();
  Activity.init(() => activeScreen);
  Awake.init().catch(e => console.error('[awake]', e));
  BoardFocus.init();   // v415: board screens keep the board whole; the bar tucks away
  Setup.init();
  await Themes.init();
  await Streak.init();
  await Notifications.init();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      // Back at the front: the day may have moved, and a book or a game may
      // have been left half-way meanwhile. Home is drawn again either way.
      Streak.checkDay().then(() => { if (activeScreen === 'home') Home.refresh(); });
      Notifications.refresh().catch(() => {});
    }
  });
  // Midnight with the app open and nobody touching it: one string compare a
  // minute, and checkDay() does the rest only when the day really moved.
  setInterval(() => Streak.checkDay(), 60000);
  Home.init();
  await DailyMissions.init();
  setTimeout(() => DailyMissions.remindIfIncomplete(), 45000);
  const afterAuth = async () => {
    // remote data may have just replaced local kv values (sign-in) — refresh live views
    await Streak.init();
    DailyMissions.best = +(await db.kvGet('bestDailyMissionStreak', 0)) || 0;
    StagesUI.load();   // v399: the Learn stars follow the account
    // Home: the line, the chip, the puzzle board (the rating may have moved to
    // another band) and "Continuar". Its homework row has its own signal too
    // (Students.onHomework), because Students reads its saved lists after this.
    if (activeScreen === 'home') Home.refresh();
    Notifications.on = !!(await db.kvGet('remindOn', false));
    Notifications.profileRow();
    Notifications.refresh().catch(() => {});
    if (Puzzles.loaded) {
      Puzzles.elo = await db.kvGet('puzzleElo', 1200);
      Puzzles.themeElo = await db.kvGet('puzzleThemeElo', {});
      Puzzles.solved = await db.kvGet('puzzlesSolved', {});
      Puzzles.attemptCount = await db.kvGet('puzzleAttemptCount', 0);
      Puzzles.hwRated = await db.kvGet('puzzleHwRated', {});
      Puzzles.mistakes = await db.kvGet('puzzleMistakes', []);
      Puzzles.difficulty = await db.kvGet('puzzleDifficulty', 0);
      Puzzles.autoNext = await db.kvGet('puzzleAutoNext', false);
      Puzzles.updateEloBadge();
      Puzzles.updateProgress();
      // Signing in can move the rating by hundreds of points. The band loaded
      // for the pre-sign-in rating is now the wrong one, so pull the right one
      // in — otherwise the next puzzle is drawn from a pool the player has
      // long outgrown.
      ensureForRating(Puzzles.targetRating()).catch(() => {});
    }
    await CalcUI.reload();
    await CoordUI.reload();
    await MiniGames.reload();
    await Scan.reload();
    await Fav.load();   // the account's starred endgames and openings
    if (OpeningLib.lib && activeScreen === 'trainer') OpeningLib.renderList();
    Endgame.elo = await db.kvGet('endgameElo', {});
    await Endgame.loadSolved();
    if (Blind.loaded) {
      Blind.elo = await db.kvGet('blindfoldElo', 1200);
      await Blind.loadTimeSettings();
      Blind.updateEloBadge();
    }
    if (activeScreen === 'endgame') Endgame.refreshLists();
    if (activeScreen === 'profile') Profile.refresh();
    else Avatars.paintTopbar();
    if (Auth.user && Auth.needsProfileCompletion) openCompleteProfileModal();
    else if (Auth.user && Auth.needsRename) openRenameModal();
    // A sign-in can make a tester (an account older than the launch).
    else setTimeout(() => Avatars.thankTester().catch(e => console.error('[tester]', e)), 800);
    // The account's best streak can bring icons this phone never congratulated.
    setTimeout(() => Avatars.catchUpCelebrations(), 2500);
    setTimeout(() => Challenges.check(), 3500);
    // A run that missed one day: offer a restore (js/rescue.js), once a day.
    setTimeout(() => Rescue.offer().catch(e => console.error('[rescue]', e)), 2000);
    // A message the team left on this account (js/account-notice.js), once.
    setTimeout(() => showAccountNotice().catch(e => console.error('[notice]', e)), 1500);
  };
  Auth.onChange(afterAuth);
  // The account can be pulled in before boot gets here (a fast connection, a
  // slow phone): its one notice has then gone out to nobody. Catch it up, or
  // the streak shown is the phone's old one and a broken one is never zeroed.
  if (Auth.settled) afterAuth().catch(e => console.error('[auth]', e));
  Avatars.paintTopbar();
  // The app always opens on Home. What opens it for a reason runs after this
  // and wins: a shared file (handleIncomingFiles), a Pulso link (PulsoUI.boot),
  // a simul link (SimulUI.boot).
  showScreen('home');
  PulsoUI.boot();
  SimulUI.boot();
  // make sure at least one base exists so saving is one tap
  const bases = await db.listBases();
  if (!bases.length) await db.createBase(t('my_games'));
  // register service worker for offline use
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
    // v404: the pictures that did not fit in the install (sw.js) are stored now.
    navigator.serviceWorker.ready.then(reg => setTimeout(() => reg.active?.postMessage('stock-art'), 8000)).catch(() => { });
  }
  handleIncomingFiles().catch(e => console.error('[share]', e));
  Lichess.finishConnect().catch(e => console.error('[lichess]', e));
  // Offline mark in the header: there only while there is no connection.
  // v282: the phone's own "online" is not enough — joined to a Wi-Fi with no
  // internet (Adrian, airplane mode + Wi-Fi) it says online and the mark never
  // showed. So the app also asks its own server for a tiny file (the service
  // worker lets ?netcheck through to the network): no answer = offline.
  const offIco = $('offline-ico');
  let reachable = true;
  const offSync = () => offIco.classList.toggle('hidden', navigator.onLine && reachable);
  const netCheck = async () => {
    if (!navigator.onLine) { reachable = false; offSync(); return; }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    try {
      const res = await fetch(`icons/icon-192.png?netcheck=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: ctl.signal });
      reachable = res.ok;
    } catch { reachable = false; }
    clearTimeout(timer);
    offSync();
  };
  offIco.onclick = () => toast(t('offline_mode_hint'), 4000);
  addEventListener('online', netCheck); addEventListener('offline', netCheck);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) netCheck(); });
  setInterval(() => { if (!document.hidden) netCheck(); }, 60000);
  offSync();
  netCheck();
  const elapsed = Date.now() - splashStart;
  setTimeout(async () => {
    $('splash').classList.add('hide');
    window.__bootDone?.();   // the boot guard in index.html stands down
    const moving = Transfer.boot();   // ?backup=1 / ?restore=1 (js/transfer.js)
    const onboarded = moving || await Onboarding.maybeShow();
    if (!onboarded) setTimeout(() => Awake.offer().catch(e => console.error('[awake]', e)), 5000);
    await applyStartLevel().catch(e => console.error('[start level]', e));
    // The beta testers' thank-you card, once (js/avatars.js), after Home has settled.
    setTimeout(() => Avatars.thankTester().catch(e => console.error('[tester]', e)), 1500);
    // The icon cards owed to players who held streak or mission icons before
    // the cards existed, one after another (js/avatars.js).
    setTimeout(() => Avatars.catchUpCelebrations(), 3000);
    // Kael's quote on opening is not said on Home (Adrian, 2026-10-12): his
    // line at the top of that screen is the greeting.
    if (!onboarded) setTimeout(() => { if (activeScreen !== 'home') KaelQuotes.showRandom(); }, 900);
  }, Math.max(0, 1500 - elapsed));
}

// A main() that rejects leaves the splash up for good: hand it to the boot guard
// in index.html (one reload, then a "could not start" panel).
main().catch(e => { window.__mainError = (e && e.stack) || String(e); console.error('MAIN FAILED', e); window.__bootFail?.('main', e); });
