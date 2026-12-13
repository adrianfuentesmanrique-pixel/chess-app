// "Notas para la próxima sesión" (v356): reminders written in the Planner for
// the next training session. kv planNotes {notes: [{id, text, tag, at, done,
// doneAt, pin}], tag}, this phone only (not in SYNCED_KEYS — Adrian's choice).
// One note at most is pinned; the first note written is pinned while none is,
// and the pinned open note shows on Home's "Hoy" card (paintHome).
// Imports from js/app.js (cycle): inside functions.
import { t, tn } from './i18n.js';
import * as db from './db.js';
import { $, esc, showScreen } from './app.js';

const KEY = 'planNotes';
export const NOTE_TAGS = ['tactics', 'endgames', 'openings', 'games', 'other'];
const MAX_LEN = 200;
const DAY = 86400000;

const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7"/></svg>';
const BIN = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
const NOTE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/></svg>';

// "hoy" / "ayer" / "hace N días", by calendar day.
export function noteAge(at, now = Date.now()) {
  const day = ms => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  const n = Math.round((day(now) - day(at)) / DAY);
  return n <= 0 ? t('note_today') : n === 1 ? t('note_yesterday') : t('note_days_ago').replace('{n}', n);
}

export const PlanNotes = {
  state: null,
  showDone: false,

  async load() {
    if (!this.state) {
      const s = await db.kvGet(KEY, null);
      this.state = s && Array.isArray(s.notes) ? s : { notes: [], tag: 'tactics' };
    }
    return this.state;
  },
  save() { return db.kvSet(KEY, this.state); },

  pinned() { return this.state?.notes.find(n => n.pin && !n.done) || null; },

  async add(text, tag) {
    const s = await this.load();
    text = String(text || '').trim().slice(0, MAX_LEN);
    if (!text) return null;
    if (!NOTE_TAGS.includes(tag)) tag = 'other';
    const note = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, tag, at: Date.now(), done: false, pin: !this.pinned() };
    s.notes.unshift(note);
    s.tag = tag;
    await this.save();
    return note;
  },
  async toggle(id) {
    const n = this.state.notes.find(x => x.id === id);
    if (!n) return;
    n.done = !n.done; n.doneAt = n.done ? Date.now() : null;
    if (n.done && n.pin) {
      // The reminder moves on to the next open note.
      n.pin = false;
      const next = this.state.notes.find(x => !x.done);
      if (next) next.pin = true;
    }
    await this.save();
  },
  async pin(id) {
    this.state.notes.forEach(x => { x.pin = x.id === id ? !x.pin : false; });
    await this.save();
  },
  async remove(id) {
    const n = this.state.notes.find(x => x.id === id);
    this.state.notes = this.state.notes.filter(x => x.id !== id);
    if (n?.pin) { const next = this.state.notes.find(x => !x.done); if (next) next.pin = true; }
    await this.save();
  },

  // ── the Planner card ──
  async paint() {
    const el = $('plan-notes');
    if (!el) return;
    const s = await this.load();
    const open = s.notes.filter(n => !n.done), done = s.notes.filter(n => n.done);
    const item = n => `<div class="pn-note${n.done ? ' done' : ''}${n.pin && !n.done ? ' pin' : ''}" data-id="${esc(n.id)}">`
      + `<button class="pn-ck" type="button" data-act="ck" aria-label="${esc(t(n.done ? 'note_undo' : 'note_done'))}">${n.done ? '✓' : ''}</button>`
      + `<div class="pn-body"><b>${esc(n.text)}</b><span><i class="pn-tag pn-t-${esc(n.tag)}">${esc(t('note_tag_' + n.tag))}</i>`
      + `${esc(n.done ? t('note_done_on').replace('{d}', noteAge(n.doneAt || n.at)) : noteAge(n.at))}</span></div>`
      + (n.done ? '' : `<button class="pn-act pn-pin${n.pin ? ' on' : ''}" type="button" data-act="pin" aria-pressed="${n.pin}" aria-label="${esc(t('note_pin'))}" title="${esc(t('note_pin'))}">${PIN}</button>`)
      + `<button class="pn-act pn-del" type="button" data-act="del" aria-label="${esc(t('note_delete'))}" title="${esc(t('note_delete'))}">${BIN}</button></div>`;
    el.innerHTML = `<h3 class="rp-h pn-h">${esc(t('notes_head'))}</h3><div class="pn-card">`
      + `<div class="pn-top"><span class="pn-ic">${NOTE}</span><div><b>${esc(t('notes_title'))}</b><small>${esc(t('notes_sub'))}</small></div></div>`
      + `<form class="pn-add" id="pn-form"><input id="pn-input" type="text" maxlength="${MAX_LEN}" autocomplete="off" placeholder="${esc(t('notes_ph'))}" aria-label="${esc(t('notes_title'))}">`
      + `<button class="pn-plus" type="submit" aria-label="${esc(t('note_add'))}">+</button></form>`
      + `<div class="pn-tags" role="radiogroup" aria-label="${esc(t('note_tag_label'))}">${NOTE_TAGS.map(k => `<button type="button" role="radio" class="pn-chip${k === s.tag ? ' on' : ''}" aria-checked="${k === s.tag}" data-tag="${k}">${esc(t('note_tag_' + k))}</button>`).join('')}</div>`
      + (open.length ? `<div class="pn-list">${open.map(item).join('')}</div>` : `<p class="pn-empty">${esc(t('notes_empty'))}</p>`)
      + (done.length ? `<button class="pn-more" type="button" id="pn-more">${esc(tn(this.showDone ? 'notes_hide_done' : 'notes_show_done', done.length))} <span aria-hidden="true">${this.showDone ? '‹' : '›'}</span></button>` : '')
      + (done.length && this.showDone ? `<div class="pn-list">${done.map(item).join('')}</div>` : '')
      + `</div>`;
    $('pn-form').onsubmit = async e => {
      e.preventDefault();
      const input = $('pn-input');
      if (await this.add(input.value, s.tag)) { await this.paint(); $('pn-input')?.focus(); }
    };
    el.querySelectorAll('.pn-chip').forEach(b => { b.onclick = () => {
      s.tag = b.dataset.tag;
      el.querySelectorAll('.pn-chip').forEach(c => { const on = c === b; c.classList.toggle('on', on); c.setAttribute('aria-checked', on); });
      this.save();
    }; });
    el.querySelectorAll('.pn-note [data-act]').forEach(b => { b.onclick = async () => {
      const id = b.closest('.pn-note').dataset.id, act = b.dataset.act;
      if (act === 'ck') await this.toggle(id);
      else if (act === 'pin') await this.pin(id);
      else if (act === 'del') await this.remove(id);
      await this.paint();
    }; });
    const more = $('pn-more');
    if (more) more.onclick = () => { this.showDone = !this.showDone; this.paint(); };
  },

  // ── Home's "Hoy" card: the pinned note, as a reminder ──
  async paintHome() {
    const el = $('home-note');
    if (!el) return;
    await this.load();
    const n = this.pinned();
    el.classList.toggle('hidden', !n);
    if (!n) { el.innerHTML = ''; return; }
    el.innerHTML = `<span class="hn-pin">${PIN}</span><span><b>${esc(t('note_home').replace('{x}', n.text))}</b>`
      + `<small>${esc(t('note_home_sub').replace('{d}', noteAge(n.at)))}</small></span>`;
    el.onclick = () => showScreen('plan');
  },
};
