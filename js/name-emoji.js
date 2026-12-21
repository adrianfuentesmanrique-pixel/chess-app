// The one emoji a player puts after their name (Adrian, 2026-12-21, "like
// lichess and chess.com"): any emoji, any flag, or one of the app's own CTC
// pictures. Only one at a time; changed or removed whenever they like.
//
// Stored as kv 'nameEmoji' ('' = none), synced with the account and published
// on the public leaderboard doc (js/firebase.js), so every list that shows a
// name can show it: emojiHtml(value) right after the name.
//   - a keyboard emoji / flag: the character itself (one grapheme)
//   - 'ctc:<id>': a picture from CTC_EMOJI below, drawn as an <img>
import { t } from './i18n.js';
import * as db from './db.js';
import { esc } from './app.js';

export const CTC_EMOJI = {
  logo: 'icons/icon-192.png',
  wK: 'pieces/wK.svg', wQ: 'pieces/wQ.svg', wR: 'pieces/wR.svg',
  wB: 'pieces/wB.svg', wN: 'pieces/wN.svg', wP: 'pieces/wP.svg',
  kael: 'icons/kael/kael-happy.png', kaelWink: 'icons/kael/kael-wink.png',
  kaelProud: 'icons/kael/kael-proud.png', kaelThink: 'icons/kael/kael-thinking.png',
  kaelIdea: 'icons/kael/kael-idea.png',
};

const POPULAR = ['♟️', '👑', '🔥', '⚡', '🏆', '🥇', '🎯', '🧠', '💡', '🚀', '⭐', '🌟',
  '💎', '🛡️', '⚔️', '🐉', '🦁', '🦅', '🐺', '🦊', '🐱', '🐶', '🐼', '🦉',
  '🐢', '🍀', '🌙', '☀️', '❄️', '🌊', '🎵', '🎮', '⚽', '🏀', '😎', '🤓',
  '🥷', '🧙', '🤖', '❤️', '💙', '💜'];

// Every country and territory with a flag emoji (ISO 3166-1 alpha-2).
const COUNTRIES = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' ');
const flagOf = cc => String.fromCodePoint(...[...cc].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
// Spanish-speaking countries first: most players are there.
const FIRST = ['PE', 'ES', 'MX', 'AR', 'CO', 'CL', 'VE', 'EC', 'BO', 'UY', 'PY', 'CU', 'DO', 'GT', 'HN', 'SV', 'NI', 'CR', 'PA', 'PR', 'US', 'GB', 'NO', 'IN'];
const FLAGS = [...FIRST, ...COUNTRIES.filter(c => !FIRST.includes(c))].map(flagOf);

const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

// Exactly one emoji (one grapheme that is a picture), or a CTC picture id.
export function emojiValid(v) {
  if (typeof v !== 'string' || !v || v.length > 32) return false;
  if (v.startsWith('ctc:')) return Object.hasOwn(CTC_EMOJI, v.slice(4));
  if (!PICTO.test(v)) return false;
  return seg ? [...seg.segment(v)].length === 1 : [...v].length <= 8;
}

// The HTML for an emoji after a name: '' when there is none or it is not valid.
export function emojiHtml(v, cls = 'name-emo') {
  if (!emojiValid(v)) return '';
  if (v.startsWith('ctc:')) return `<img class="${cls} ${cls}-img" src="${CTC_EMOJI[v.slice(4)]}" alt="" aria-hidden="true">`;
  return `<span class="${cls}" aria-hidden="true">${esc(v)}</span>`;
}

// The chooser, drawn into `host`: the Emoji tab of Profile's edit window
// (the pencil on the icon; Adrian 2026-12-22: "everything in a single place").
// Every choice is saved at once, like the icon and the banner there;
// onChange(value) follows each one ('' = removed).
export async function emojiPickerInto(host, onChange = () => {}) {
  let cur = (await db.kvGet('nameEmoji', '')) || '';
  let tab = cur && !cur.startsWith('ctc:') ? (FLAGS.includes(cur) ? 'flags' : 'emoji') : 'ctc';
  host.innerHTML = `<p class="hint emo-hint">${esc(t('emoji_hint'))}</p>
    <div class="emo-tabs" role="tablist">
      <button type="button" data-tab="ctc">${esc(t('emoji_tab_ctc'))}</button>
      <button type="button" data-tab="emoji">${esc(t('emoji_tab_emoji'))}</button>
      <button type="button" data-tab="flags">${esc(t('emoji_tab_flags'))}</button>
    </div>
    <div class="emo-grid"></div>
    <div class="emo-kb"><input class="input" type="text" maxlength="32" placeholder="${esc(t('emoji_kb_ph'))}">
      <button type="button" class="emo-rm">${esc(t('emoji_remove'))}</button></div>
    <p class="emo-err" aria-live="polite"></p>`;
  const grid = host.querySelector('.emo-grid'), kb = host.querySelector('.emo-kb input'), err = host.querySelector('.emo-err');
  const items = () => tab === 'ctc' ? Object.keys(CTC_EMOJI).map(id => 'ctc:' + id) : tab === 'flags' ? FLAGS : POPULAR;
  function draw() {
    for (const b of host.querySelectorAll('.emo-tabs button')) b.classList.toggle('on', b.dataset.tab === tab);
    grid.innerHTML = items().map(v => `<button type="button" class="emo-cell${v === cur ? ' on' : ''}" data-v="${esc(v)}" aria-pressed="${v === cur}">${emojiHtml(v, 'emo-c')}</button>`).join('');
  }
  async function set(v) {
    err.textContent = '';
    if (v === cur) return;
    cur = v;
    await db.kvSet('nameEmoji', v);
    draw();
    onChange(v);
  }
  host.querySelector('.emo-tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.tab; draw(); grid.scrollTop = 0; } };
  grid.onclick = e => { const b = e.target.closest('.emo-cell'); if (b) { kb.value = ''; set(b.dataset.v); } };
  kb.oninput = () => {
    const v = kb.value.trim();
    if (!v) { err.textContent = ''; return; }
    if (emojiValid(v)) set(v); else err.textContent = t('emoji_one_only');
  };
  host.querySelector('.emo-rm').onclick = () => { kb.value = ''; set(''); };
  draw();
}
