// Teacher schedules (v296, Adrian): a teacher prepares the training week of a
// student, sends it to them (and to others, or a whole group), and follows
// their progress on the student's page in the Class tab.
// The student's side is in js/week-plan-ui.js (syncTeacher, follow, leave,
// pushProgress). Data: schedules/{teacher}_{student}, js/firebase.js.
// The editor is Mi horario's own (Schedule.paintEditor), on a full panel.
// Imports from js/app.js (cycle): used inside functions only.
import { t, tn } from './i18n.js';
import * as db from './db.js';
import { $, esc, toast } from './app.js';
import { fetchScheduleFor, saveScheduleFor, deleteScheduleFor, fetchGroupLinks } from './firebase.js';
import { Schedule } from './week-schedule-ui.js';
import { cleanSchedule, weekStart, dayIndex, dayMinutes, fmtDur, sortBlocks, pctOf } from './week-plan.js';
import { dayStr } from './review-schedule.js';

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const totalOf = sch => DAYS.reduce((a, i) => a + dayMinutes(sch[i]), 0);
const shortDate = k => { const [, m, d] = k.split('-'); return `${+d}/${+m}`; };

export const TeacherSchedule = {
  // The section of the student's page: the card, or "Crear horario".
  section(p, ctx) {
    const box = document.createElement('div');
    box.className = 'ts-sec-body';
    box.innerHTML = `<p class="stu-card-foot">${esc(t('loading'))}</p>`;
    const paint = async () => {
      let doc = null;
      try { doc = await fetchScheduleFor(p.uid); } catch { box.innerHTML = `<p class="stu-card-foot">${esc(t('ts_offline'))}</p>`; return; }
      box.innerHTML = doc && Object.keys(cleanSchedule(doc.blocks)).length ? this.card(doc, p) : this.empty(p);
      box.querySelector('#ts-make')?.addEventListener('click', () => this.edit(p, doc, ctx, paint));
      box.querySelector('#ts-edit')?.addEventListener('click', () => this.edit(p, doc, ctx, paint));
    };
    paint();
    return box;
  },

  empty(p) {
    return `<div class="ts-empty"><span aria-hidden="true">🗓️</span><div><b>${esc(t('ts_none').replace('{n}', p.profileName))}</b><small>${esc(t('ts_none_sub'))}</small></div></div>`
      + `<button class="btn primary ts-wide" id="ts-make">＋ ${esc(t('ts_make'))}</button>`;
  },

  // This week at a glance: %, hours, the 7 days, the last 4 weeks, today.
  card(doc, p) {
    const sch = cleanSchedule(doc.blocks);
    const today = dayStr(), monday = weekStart(today), now = dayIndex(today);
    const prog = doc.progress || {};
    const e = doc.following ? prog[monday] : null;
    const total = totalOf(sch), done = e ? Math.min(e.done, total) : 0;
    const pct = total ? Math.round(done / total * 100) : 0;
    const head = doc.following
      ? `<div class="ts-top"><span class="ts-big">${pct}%</span><div><b>${esc(t('ts_hours').replace('{a}', fmtDur(done)).replace('{b}', fmtDur(total)))}</b>`
        + `<small>${esc(doc.followSince ? t('ts_since').replace('{d}', shortDate(doc.followSince)) : t('ts_following_now'))}</small></div></div>`
      : `<div class="ts-top"><span class="ts-big ts-wait" aria-hidden="true">⏳</span><div><b>${esc(t('ts_not_yet').replace('{n}', p.profileName))}</b><small>${esc(t('ts_not_yet_sub').replace('{h}', fmtDur(total)))}</small></div></div>`;
    const days = `<div class="ts-week">${DAYS.map(i => {
      const tot = dayMinutes(sch[i]), got = e ? Math.min(e.days?.[i] || 0, tot) : 0;
      const share = tot ? Math.round(got / tot * 100) : 0;
      const cls = !tot ? 'rest' : i === now ? 'now' : '';
      return `<div class="ts-d ${cls}"><span>${esc(t('plan_d_' + i))}</span><i style="--p:${share}%" aria-label="${esc(t('plan_day_' + i))}: ${tot ? `${share}%` : esc(t('sch_free'))}"><b>${tot ? esc(fmtDur(tot).replace(' min', '′').replace(' h ', 'h').replace(' h', 'h')) : '·'}</b></i></div>`;
    }).join('')}</div>`;
    // The last 4 weeks, this one included (an empty week shows as 0).
    const weeks = Object.keys(prog).filter(k => k <= monday).sort().slice(-4);
    const bars = doc.following && weeks.length > 1 ? `<div class="ts-bars" aria-label="${esc(t('ts_weeks'))}">${weeks.map(k => {
      const v = k === monday ? pct : pctOf(prog[k]);
      return `<div><em>${v}%</em><i style="height:${Math.max(3, v * 0.34)}px"></i>${esc(k === monday ? t('ts_this_week') : shortDate(k))}</div>`;
    }).join('')}</div>` : '';
    const list = sortBlocks(sch[now] || []);
    const rows = list.length ? list.map(b => {
      const got = e?.m?.[`${now}|${b.id}`] || 0;
      const mark = got >= b.min ? `<span class="ts-ok" aria-label="${esc(t('ts_done'))}">✓</span>` : got > 0 ? `<span class="ts-part">${esc(fmtDur(got))}</span>` : '';
      return Schedule.blockHtml(b).replace(/<\/div>$/, `${mark}</div>`);
    }).join('') : `<p class="cs-empty">${esc(t('plan_rest_today'))}</p>`;
    return `<div class="ts-card">${head}${days}${bars}</div>`
      + `<div class="cs-dayhead"><b>${esc(t('plan_today').replace('{d}', t('plan_day_' + now)))}</b><span>${list.length ? esc(fmtDur(dayMinutes(list))) : ''}</span></div>${rows}`
      + `<button class="btn ts-wide" id="ts-edit">✏️ ${esc(t('ts_edit'))}</button>`;
  },

  // The editor, on a panel over the page. `doc` = the one there is, or null.
  async edit(p, doc, ctx, after) {
    const draft = { schedule: doc ? cleanSchedule(doc.blocks) : {}, sel: dayIndex(dayStr()) };
    const also = new Set();               // other students' uids
    const groups = new Set();             // group codes
    const others = (ctx?.asTeacher || []).filter(l => l.status === 'active' && l.studentUid !== p.uid).map(l => ctx.who(l.studentUid));
    const grps = (ctx?.groups || []).filter(g => g.id !== ctx.groupSel);
    const root = document.createElement('div');
    root.className = 'ts-full';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'ts-full-h');
    document.body.appendChild(root);
    const close = () => { root.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.cs-layer')) close(); };
    document.addEventListener('keydown', onKey);
    const wp = { forStudent: true, draft, paintSetup: () => paint() };
    const paint = () => {
      const n = 1 + also.size, any = Object.values(draft.schedule).some(l => l?.length);
      const chip = (on, attr, face, label) => `<button type="button" class="ts-chip${on ? ' on' : ''}" ${attr} aria-pressed="${on}">${face}<span>${esc(label)}</span></button>`;
      root.innerHTML = `<div class="ts-full-in"><div class="ts-full-head"><button type="button" class="ts-x" id="ts-close" aria-label="${esc(t('close'))}">✕</button>`
        + `<h2 id="ts-full-h">${esc(t(doc ? 'ts_edit_h' : 'ts_make_h'))}</h2></div>`
        + `<div class="ts-for">${ctx?.nameHtml ? ctx.nameHtml(p, t('ts_for_sub')) : esc(p.profileName)}</div>`
        + `<div id="ts-editor"></div>`
        + (others.length || grps.length ? `<div class="cs-lbl">${esc(t('ts_also'))}</div><div class="ts-sendto" id="ts-also">`
          + others.map(o => chip(also.has(o.uid), `data-u="${esc(o.uid)}"`, `<span class="ts-face">${esc((o.profileName || '?').slice(0, 1).toUpperCase())}</span>`, o.profileName)).join('')
          + grps.map(g => chip(groups.has(g.id), `data-g="${esc(g.id)}"`, '<span class="ts-face">👥</span>', g.name)).join('') + `</div>` : '')
        + `<div class="row pl-btns">${doc ? `<button type="button" class="btn danger-text" id="ts-del">${esc(t('ts_delete'))}</button>` : ''}`
        + `<button type="button" class="btn primary big" id="ts-send" ${any ? '' : 'disabled'}>${esc(groups.size ? t('ts_send_groups') : n > 1 ? t('ts_send_n').replace('{n}', n) : t(doc ? 'ts_send_update' : 'ts_send'))}</button></div></div>`;
      Schedule.paintEditor(root.querySelector('#ts-editor'), wp);
      $('ts-close').onclick = close;
      root.querySelector('#ts-also')?.addEventListener('click', e => {
        const b = e.target.closest('[data-u],[data-g]'); if (!b) return;
        const set = b.dataset.u ? also : groups, k = b.dataset.u || b.dataset.g;
        set.has(k) ? set.delete(k) : set.add(k);
        paint();
      });
      $('ts-del')?.addEventListener('click', async () => {
        try { await deleteScheduleFor(p.uid); } catch { toast(t('ts_failed'), 3000); return; }
        close(); toast(t('ts_deleted'), 2500); after?.();
      });
      $('ts-send').onclick = async () => {
        const btn = $('ts-send'); btn.disabled = true; btn.textContent = t('ts_sending');
        const name = (await db.kvGet('profileName', '')) || '';
        const uids = new Set([p.uid, ...also]);
        for (const g of groups) {
          try { (await fetchGroupLinks(g)).filter(l => l.status === 'active').forEach(l => uids.add(l.studentUid)); } catch { /* counted below */ }
        }
        let ok = 0, bad = 0;
        for (const u of uids) {
          try { await saveScheduleFor(u, draft.schedule, name); ok++; } catch { bad++; }
        }
        close();
        toast(bad ? t('ts_sent_some').replace('{n}', ok).replace('{f}', bad) : tn('ts_sent', ok), 3500);
        after?.();
        ctx?.refreshScheds?.();
      };
    };
    paint();
    root.querySelector('#ts-close').focus();
  },
};
