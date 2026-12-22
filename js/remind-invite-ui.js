// Reminder invitation: Kael asks once whether to switch the daily reminder on (rules in js/remind-invite.js).
// Moved verbatim out of js/app.js (v420+ split, 2026-12-22). Imports from
// js/app.js (cycle): used inside functions only.
import { $, KaelQuotes, esc, modal, toast } from './app.js';
import { Rush } from './rush.js';
import { CoordUI } from './coord-ui.js';
import { PulsoMatch } from './pulso-match.js';
import { Streak } from './streak.js';
import { BadgeCard } from './badge-card.js';
import * as db from './db.js';
import { shouldInvite, MAX_ASKS } from './remind-invite.js';
import { Notifications } from './notifications.js';
import { hourLabel } from './remind-time.js';
import { t } from './i18n.js';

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

