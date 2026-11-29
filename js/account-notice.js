// A message from the app's team to one account (v263). The team writes
// `accountNotice` (an id, e.g. 'elo-adjust-2026-11') on users/{uid}; it arrives
// on the phone with the other synced keys, and this shows its text once, in the
// player's language, from the i18n keys notice_<id>_title / _text. Seen ids
// are kept in 'accountNoticeSeen' (synced), so another phone does not show it
// again. Only ids listed in NOTICES are shown: an unknown one is ignored.
import { t } from './i18n.js';
import * as db from './db.js';
// Circular by design — js/app.js imports this module too. Used inside functions only.
import { modal } from './app.js';

export const NOTICES = {
  'elo-adjust-2026-11': { icon: '⚖️', title: 'notice_elo_adjust_title', text: 'notice_elo_adjust_text' },
};

let showing = false;

export async function showAccountNotice() {
  if (showing) return;
  const id = await db.kvGet('accountNotice', null);
  const n = NOTICES[id];
  if (!n) return;
  const seen = await db.kvGet('accountNoticeSeen', []);
  if (Array.isArray(seen) && seen.includes(id)) return;
  showing = true;
  await modal((box, close) => {
    box.classList.add('notice-box');
    box.innerHTML = `<div class="notice-icon" aria-hidden="true">${n.icon}</div><h3></h3><p class="notice-text"></p>`;
    box.querySelector('h3').textContent = t(n.title);
    box.querySelector('.notice-text').textContent = t(n.text);
    const ok = document.createElement('button');
    ok.className = 'btn primary';
    ok.textContent = t('notice_ok');
    ok.onclick = () => close(true);
    box.appendChild(ok);
  });
  showing = false;
  await db.kvSet('accountNoticeSeen', [...(Array.isArray(seen) ? seen : []), id]);
}
