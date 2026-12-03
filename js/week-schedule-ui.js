// "Mi horario" (v295, Adrian): the player's own week, inside the screen `plan`
// (js/week-plan-ui.js). The editor (a strip of the 7 days, the blocks of the
// day picked, "+ Añadir bloque"), the bottom sheet to add or change a block,
// the week as it goes (renderWeek) and where "Empezar" leads (go).
// Rules (pure): js/week-plan.js — TOPICS, buildCustomPlan, addMinutes, …
// Imports from js/app.js (cycle): used inside functions only.
import { t, tn, getLang } from './i18n.js';
import * as db from './db.js';
import { $, esc, toast, showScreen, Puzzles, activeScreen } from './app.js';
import * as Read from './read.js';
import { Guess } from './guess-move-ui.js';
import { OpeningLib } from './opening-lib-ui.js';
import { Report } from './report-ui.js';
import { openingNameEs } from './opening-names-es.js';
import { fold, fullName } from './opening-lib.js';
import { PUZZLE_THEMES } from './puzzles.js';
import { TOPICS, topicOf, DURATIONS, minutesBetween, endOf, fmtDur, sortBlocks, dayMinutes, hours, nowOrNext, isDone, progress } from './week-plan.js';

const DAYS = [0, 1, 2, 3, 4, 5, 6];
const shownName = n => (getLang() === 'es' ? openingNameEs(n) : n);
const hhmm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const uid = () => Math.random().toString(36).slice(2, 9);

// What a block is about, in a line: "Siciliana Najdorf", "Horquilla", the book, the note.
export function detailOf(b) {
  const parts = [];
  if (b.kind === 'puzzles') parts.push(b.theme ? t('theme_' + b.theme) : t('sch_mix'));
  if (b.line) parts.push(shownName(b.line.name));
  if (b.book) parts.push(b.book.title);
  if (b.note) parts.push(b.note);
  return parts.join(' · ');
}
export const topicName = kind => t('sch_k_' + kind);
const timeOf = b => (b.start ? `${b.start}–${endOf(b.start, b.min)}` : '');

// Which kind of study the screen on view is, for the time count (null: none).
export function kindOnScreen(screen) {
  if (screen === 'puzzles') return Puzzles.review ? 'review' : 'puzzles';
  if (screen === 'rush' || screen === 'survival') return 'puzzles';
  if (screen === 'trainer') return document.getElementById('screen-trainer')?.dataset.view === 'tree' ? 'tree' : 'opening';
  return { endgame: 'endgame', read: 'book', blind: 'blind', calc: 'calc', play: 'play', guess: 'classic', analysis: 'games', report: 'games', base: 'games' }[screen] || null;
}
export const currentKind = () => kindOnScreen(activeScreen);

export const Schedule = {
  // ── the editor (inside the setup form) ──
  paintEditor(host, wp) {
    const d = wp.draft, sch = d.schedule;
    const sel = d.sel ?? 0;
    const total = DAYS.reduce((a, i) => a + dayMinutes(sch[i]), 0), used = DAYS.filter(i => sch[i]?.length).length;
    const list = sortBlocks(sch[sel] || []);
    host.innerHTML = `<div class="cs-week" id="cs-week">${DAYS.map(i => {
      const l = sch[i] || [];
      return `<button type="button" class="${i === sel ? 'on' : ''}" data-d="${i}" aria-pressed="${i === sel}" aria-label="${esc(t('plan_day_' + i))}: ${esc(l.length ? fmtDur(dayMinutes(l)) : t('sch_free'))}">${esc(t('plan_d_' + i))}`
        + `<small>${l.length ? esc(fmtDur(dayMinutes(l)).replace(' min', '′')) : '—'}</small><span class="bars">${l.slice(0, 4).map(b => `<i style="background:${topicOf(b.kind).c}"></i>`).join('')}</span></button>`;
    }).join('')}</div>`
      + `<div class="cs-dayhead"><b>${esc(t('plan_day_' + sel))}</b><span>${list.length ? esc(`${fmtDur(dayMinutes(list))} · ${tn('sch_blocks', list.length)}`) : esc(t('sch_free'))}</span></div>`
      + (list.length ? list.map(b => this.blockHtml(b, { edit: true })).join('') : `<p class="cs-empty">${esc(t('sch_empty_day'))}</p>`)
      + `<button type="button" class="cs-add" id="cs-add">＋ ${esc(t('sch_add'))}</button>`
      + (list.length ? `<div class="cs-row"><button type="button" class="btn" id="cs-copy">⧉ ${esc(t('sch_copy').replace('{d}', t('plan_day_' + sel)))}</button><button type="button" class="btn" id="cs-clear">🗑️ ${esc(t('sch_clear'))}</button></div>` : '')
      + (total ? `<p class="cs-sum">${esc(t('sch_week_sum').replace('{h}', fmtDur(total)).replace('{n}', used))}</p>` : '');
    host.querySelector('#cs-week').onclick = e => { const b = e.target.closest('[data-d]'); if (b) { d.sel = +b.dataset.d; wp.paintSetup(); } };
    host.querySelector('#cs-add').onclick = () => this.sheet(wp, sel, null);
    host.querySelectorAll('[data-edit]').forEach(b => { b.onclick = () => this.sheet(wp, sel, (sch[sel] || []).find(x => x.id === b.dataset.edit)); });
    host.querySelector('#cs-copy')?.addEventListener('click', () => this.copySheet(wp, sel));
    host.querySelector('#cs-clear')?.addEventListener('click', () => { sch[sel] = []; wp.paintSetup(); });
  },

  blockHtml(b, { edit = false, live = false, now = false } = {}) {
    const tp = topicOf(b.kind), det = detailOf(b);
    const left = b.start ? `${b.start}<small>${esc(fmtDur(b.min))}</small>` : `<small class="cs-only">${esc(fmtDur(b.min))}</small>`;
    return `<div class="cs-block" style="--c:${tp.c}"><div class="cs-time">${left}</div><span class="cs-ic" aria-hidden="true">${tp.ic}</span>`
      + `<div class="cs-txt"><b>${esc(topicName(b.kind))}${now ? `<span class="cs-now">${esc(t('sch_now'))}</span>` : ''}</b><span>${esc(det || t('sch_k_sub_' + b.kind))}</span></div>`
      + (edit ? `<button type="button" class="cs-more" data-edit="${b.id}" aria-label="${esc(t('sch_edit'))}">⋯</button>` : '') + `</div>`;
  },

  // ── the sheet: add or change a block ──
  async sheet(wp, day, block) {
    const sch = wp.draft.schedule;
    const f = block ? { ...block, days: [day] } : { id: uid(), kind: 'puzzles', min: 60, start: null, days: [day] };
    f.timed = !!f.start;
    if (f.timed) f.end = endOf(f.start, f.min);
    // A teacher's schedule (wp.forStudent): a book is a title typed in.
    const typed = !!wp.forStudent;
    const books = typed ? [] : await db.listBookSummaries().catch(() => []);
    const blocked = () => (f.kind === 'other' && !f.note) || (typed && f.kind === 'book' && !f.book?.title);
    const root = document.createElement('div');
    root.className = 'cs-layer';
    root.innerHTML = `<div class="cs-shade"></div><div class="cs-sheet" role="dialog" aria-modal="true" aria-labelledby="cs-h"><div class="cs-grab"></div><div id="cs-in"></div></div>`;
    document.body.appendChild(root);
    const close = () => { root.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    root.querySelector('.cs-shade').onclick = close;
    const paint = () => {
      const tp = f.kind;
      let detail = '';
      if (tp === 'puzzles') {
        detail = `<div class="cs-lbl">${esc(t('sch_which_theme'))}</div><select class="cs-select" id="cs-theme"><option value="">${esc(t('sch_mix'))}</option>`
          + PUZZLE_THEMES.map(th => `<option value="${th}"${f.theme === th ? ' selected' : ''}>${esc(t('theme_' + th))}</option>`).join('') + `</select>`;
      } else if (tp === 'opening') {
        detail = `<div class="cs-lbl">${esc(t('sch_which_opening'))}</div>`
          + (f.line ? `<div class="cs-pick"><span>📖 ${esc(shownName(f.line.name))}</span><button type="button" class="cs-x" id="cs-line-x" aria-label="${esc(t('sch_remove'))}">✕</button></div>`
            : `<input class="cs-input" id="cs-line-q" type="search" autocomplete="off" placeholder="${esc(t('sch_opening_ph'))}"><div id="cs-line-res" class="cs-res"></div>`);
      } else if (tp === 'book' && typed) {
        detail = `<div class="cs-lbl">${esc(t('ts_which_book'))}</div><input class="cs-input" id="cs-btitle" maxlength="80" value="${esc(f.book?.title || '')}" placeholder="${esc(t('ts_book_ph'))}">`;
      } else if (tp === 'book') {
        detail = `<div class="cs-lbl">${esc(t('sch_which_book'))}</div>` + (books.length
          ? `<select class="cs-select" id="cs-book"><option value="">${esc(t('sch_any_book'))}</option>${books.map(b => `<option value="${b.id}"${f.book?.id === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`
          : `<p class="cs-empty">${esc(t('sch_no_books'))}</p>`);
      }
      const durs = DURATIONS.includes(f.min) ? DURATIONS : [...DURATIONS, f.min].sort((a, b) => a - b);
      $('cs-in').innerHTML = `<h3 id="cs-h">${esc(t(block ? 'sch_edit_h' : 'sch_new_h').replace('{d}', t('plan_day_' + day)))}</h3>`
        + `<div class="cs-lbl">${esc(t('sch_what'))}</div><div class="cs-topics" id="cs-topics">${TOPICS.map(x => `<button type="button" class="cs-topic${x.kind === tp ? ' on' : ''}" data-k="${x.kind}" aria-pressed="${x.kind === tp}"><i aria-hidden="true">${x.ic}</i>${esc(topicName(x.kind))}</button>`).join('')}</div>`
        + detail
        + `<div class="cs-lbl">${esc(t(tp === 'other' ? 'sch_note_req' : 'sch_note'))}</div><input class="cs-input" id="cs-note" maxlength="60" value="${esc(f.note || '')}" placeholder="${esc(t(tp === 'other' ? 'sch_note_ph_other' : 'sch_note_ph'))}">`
        + `<div class="cs-lbl">${esc(t('sch_when'))}</div><div class="cs-seg" id="cs-mode"><button type="button" data-m="dur" class="${f.timed ? '' : 'on'}">${esc(t('sch_only_dur'))}</button><button type="button" data-m="time" class="${f.timed ? 'on' : ''}">${esc(t('sch_at_time'))}</button></div>`
        + (f.timed
          ? `<div class="cs-times"><label><small>${esc(t('sch_from'))}</small><input type="time" id="cs-start" value="${f.start || '08:00'}"></label><span aria-hidden="true">→</span><label><small>${esc(t('sch_to'))}</small><input type="time" id="cs-end" value="${f.end || '09:00'}"></label></div><div class="cs-dur" id="cs-durtxt">${esc(fmtDur(f.min))}</div>`
          : `<div class="cs-chips" id="cs-durs">${durs.map(m => `<button type="button" class="pl-chip${f.min === m ? ' on' : ''}" data-min="${m}">${esc(fmtDur(m))}</button>`).join('')}</div>`
            + `<div class="cs-step"><button type="button" class="pl-chip" data-step="-15" aria-label="−15 min">−</button><b>${esc(fmtDur(f.min))}</b><button type="button" class="pl-chip" data-step="15" aria-label="+15 min">＋</button></div>`)
        + `<div class="cs-lbl">${esc(t(block ? 'sch_move_to' : 'sch_repeat'))}</div><div class="pl-days" id="cs-days">${DAYS.map(i => `<button type="button" class="pl-chip${f.days.includes(i) ? ' on' : ''}" data-v="${i}" aria-pressed="${f.days.includes(i)}" aria-label="${esc(t('plan_day_' + i))}">${esc(t('plan_d_' + i))}</button>`).join('')}</div>`
        + `<div class="row pl-btns">${block ? `<button type="button" class="btn danger-text" id="cs-del">${esc(t('sch_delete'))}</button>` : ''}<button type="button" class="btn" id="cs-cancel">${esc(t('cancel'))}</button><button type="button" class="btn primary big" id="cs-ok">${esc(t(block ? 'plan_save' : 'sch_add_btn'))}</button></div>`;
      const q = s => $(s);
      q('cs-topics').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { f.kind = b.dataset.k; if (f.kind !== 'puzzles') delete f.theme; if (f.kind !== 'opening') delete f.line; if (f.kind !== 'book') delete f.book; paint(); } };
      q('cs-theme')?.addEventListener('change', e => { f.theme = e.target.value || undefined; });
      q('cs-btitle')?.addEventListener('input', e => { const v = e.target.value.trim(); f.book = v ? { title: v } : undefined; q('cs-ok').disabled = blocked(); });
      q('cs-book')?.addEventListener('change', e => { const b = books.find(x => String(x.id) === e.target.value); f.book = b ? { id: b.id, title: b.name } : undefined; });
      q('cs-line-x')?.addEventListener('click', () => { delete f.line; paint(); });
      if (q('cs-line-q')) this.lineSearch(q('cs-line-q'), q('cs-line-res'), line => { f.line = line; paint(); });
      q('cs-note').oninput = e => { f.note = e.target.value.trim() || undefined; q('cs-ok').disabled = blocked(); };
      q('cs-mode').onclick = e => {
        const b = e.target.closest('[data-m]'); if (!b) return;
        f.timed = b.dataset.m === 'time';
        if (f.timed && !f.start) { f.start = '08:00'; f.end = endOf('08:00', f.min); }
        paint();
      };
      q('cs-durs')?.addEventListener('click', e => { const b = e.target.closest('[data-min]'); if (b) { f.min = +b.dataset.min; paint(); } });
      $('cs-in').querySelectorAll('[data-step]').forEach(b => { b.onclick = () => { f.min = Math.max(15, Math.min(16 * 60, f.min + +b.dataset.step)); paint(); }; });
      const times = () => { f.start = q('cs-start').value || '08:00'; f.end = q('cs-end').value || endOf(f.start, 60); f.min = minutesBetween(f.start, f.end); q('cs-durtxt').textContent = fmtDur(f.min); };
      q('cs-start')?.addEventListener('change', () => { const keep = f.min; f.start = q('cs-start').value || '08:00'; f.end = endOf(f.start, keep); q('cs-end').value = f.end; times(); });
      q('cs-end')?.addEventListener('change', times);
      q('cs-days').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; const i = +b.dataset.v; f.days = f.days.includes(i) ? f.days.filter(x => x !== i) : [...f.days, i]; if (!f.days.length) f.days = [i]; paint(); };
      q('cs-cancel').onclick = close;
      q('cs-ok').disabled = blocked();
      q('cs-ok').onclick = () => {
        const out = { id: f.id, kind: f.kind, min: f.min, start: f.timed ? f.start : null };
        for (const k of ['theme', 'line', 'book', 'note']) if (f[k]) out[k] = f[k];
        if (block) sch[day] = (sch[day] || []).filter(x => x.id !== block.id);
        for (const d of f.days) sch[d] = [...(sch[d] || []), { ...out, id: d === f.days[0] ? out.id : uid() }];
        close(); wp.paintSetup();
      };
      q('cs-del')?.addEventListener('click', () => { sch[day] = (sch[day] || []).filter(x => x.id !== block.id); close(); wp.paintSetup(); });
    };
    paint();
    root.querySelector('.cs-topic.on')?.focus();
  },

  // The library, searched in English and Spanish names alike.
  async lineSearch(input, out, pick) {
    await OpeningLib.ensure?.();
    const lib = OpeningLib.lib;
    if (!lib) { out.innerHTML = `<p class="cs-empty">${esc(t('lib_load_failed'))}</p>`; return; }
    if (!this.index) {
      this.index = [];
      lib.forEach((op, o) => op.lines.forEach((line, l) => { const n = fullName(op, line); this.index.push({ o, l, n, text: fold(n) + ' ' + fold(openingNameEs(n)) }); }));
    }
    input.oninput = () => {
      const w = fold(input.value).split(/[^a-z0-9]+/).filter(Boolean);
      // The plain line first: "Najdorf" before "Najdorf, Opocensky".
      const hits = w.length ? this.index.filter(e => w.every(x => e.text.includes(x))).sort((a, b) => a.n.length - b.n.length)
        .filter((e, i, all) => all.findIndex(y => y.n === e.n) === i).slice(0, 8) : [];
      out.innerHTML = hits.map((h, i) => `<button type="button" class="cs-hit" data-i="${i}">${esc(shownName(h.n))}</button>`).join('')
        || (w.length ? `<p class="cs-empty">${esc(t('lib_none'))}</p>` : '');
      out.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => { const h = hits[+b.dataset.i]; pick({ o: h.o, l: h.l, name: h.n }); }; });
    };
    input.focus();
  },

  copySheet(wp, from) {
    const sch = wp.draft.schedule;
    const pickd = new Set();
    const root = document.createElement('div');
    root.className = 'cs-layer';
    root.innerHTML = `<div class="cs-shade"></div><div class="cs-sheet" role="dialog" aria-modal="true" aria-labelledby="cs-ch"><div class="cs-grab"></div>`
      + `<h3 id="cs-ch">${esc(t('sch_copy').replace('{d}', t('plan_day_' + from)))}</h3><p class="cs-empty">${esc(t('sch_copy_sub'))}</p>`
      + `<div class="pl-days" id="cs-cdays">${DAYS.map(i => `<button type="button" class="pl-chip" data-v="${i}" ${i === from ? 'disabled' : ''} aria-label="${esc(t('plan_day_' + i))}">${esc(t('plan_d_' + i))}</button>`).join('')}</div>`
      + `<div class="row pl-btns"><button type="button" class="btn" id="cs-cc">${esc(t('cancel'))}</button><button type="button" class="btn primary big" id="cs-cok" disabled>${esc(t('sch_copy_ok'))}</button></div></div>`;
    document.body.appendChild(root);
    const close = () => root.remove();
    root.querySelector('.cs-shade').onclick = close;
    $('cs-cc').onclick = close;
    $('cs-cdays').onclick = e => {
      const b = e.target.closest('[data-v]'); if (!b || b.disabled) return;
      const i = +b.dataset.v; pickd.has(i) ? pickd.delete(i) : pickd.add(i);
      b.classList.toggle('on', pickd.has(i)); b.setAttribute('aria-pressed', pickd.has(i));
      $('cs-cok').disabled = !pickd.size;
    };
    $('cs-cok').onclick = () => {
      for (const d of pickd) sch[d] = (sch[from] || []).map(b => ({ ...b, id: uid() }));
      close(); wp.paintSetup();
      toast(t('sch_copied'), 2500);
    };
  },

  // ── the week as it goes ──
  renderWeek(wp, plan, now) {
    const h = hours(plan), p = progress(plan);
    const share = h.totalMin ? Math.round(h.doneMin / h.totalMin * 100) : 0;
    const today = plan.tasks[now];
    const [, m, dd] = plan.week.split('-');
    const tch = wp.state?.settings?.mode === 'teacher' ? wp.state.settings.teacher : null;
    let html = (tch ? `<div class="ts-from"><span aria-hidden="true">🎓</span>${esc(t('ts_from').replace('{n}', tch.name))}</div>` : '')
      + `<div class="rp-hero${tch ? ' ts-hero' : ''}"><div class="rp-src"><span>${esc(t('plan_week_of').replace('{d}', `${+dd}/${+m}`))}${tch ? '' : ` · ${esc(t('sch_mine'))}`}</span><button class="rp-link" id="pl-edit">${esc(t(tch ? 'ts_leave' : 'sch_edit_week'))}</button></div>`
      + `<div class="rp-top"><div class="rp-ring pl-ring" style="--w:${share}%;--d:${share}%"><div><b>${p.done}/${p.total}</b><small>${esc(t('sch_blocks_word'))}</small></div></div>`
      + `<div class="rp-tops"><b class="pl-msg">${esc(t('sch_hours_of').replace('{a}', fmtDur(h.doneMin)).replace('{b}', fmtDur(h.totalMin)))}</b>`
      + `<small>${esc(today ? t('sch_today_sum').replace('{h}', fmtDur(dayMinutes(today))).replace('{n}', tn('sch_blocks', today.length)) : t('plan_rest_today'))}</small></div></div>`
      + `<div class="pl-strip">${DAYS.map(i => {
        const l = plan.tasks[i];
        const cls = !l ? 'rest' : l.every(isDone) ? 'ok' : i === now ? 'today' : i < now ? 'missed' : '';
        return `<div class="${cls}${i === now ? ' now' : ''}">${esc(t('plan_d_' + i))}<i>${!l ? '·' : l.every(isDone) ? '✓' : l.filter(x => !isDone(x)).length}</i></div>`;
      }).join('')}</div></div>`;
    if (today) {
      const on = nowOrNext(today, hhmm());
      html += `<h3 class="rp-h">${esc(t('plan_today').replace('{d}', t('plan_day_' + now)))}</h3>` + today.map(x => {
        const done = isDone(x), part = !done && x.done > 0;
        const isNow = on?.now && on.block.id === x.id;
        const tp = topicOf(x.kind), det = detailOf(x);
        return `<div class="pl-task cs-task${done ? ' done' : ''}" style="--c:${tp.c}">`
          + `<button type="button" class="pl-ck" data-tick="${x.id}" aria-pressed="${done}" aria-label="${esc(t(done ? 'sch_untick' : 'sch_tick'))}">${done ? '✓' : ''}</button>`
          + `<div><b>${x.start ? `${esc(timeOf(x))} · ` : ''}${esc(topicName(x.kind))}${isNow ? `<span class="cs-now">${esc(t('sch_now'))}</span>` : ''}</b>`
          + `<span class="pl-sub">${esc([det, fmtDur(x.min)].filter(Boolean).join(' · '))}</span>`
          + (part ? `<span class="cs-prog"><i style="width:${Math.round(x.done / x.n * 100)}%"></i></span><span class="pl-sub">${esc(t('sch_studied').replace('{a}', fmtDur(x.done)).replace('{b}', fmtDur(x.n)))}</span>` : '')
          + `</div>` + (!done && x.kind !== 'other' ? `<button class="btn${isNow || (!on?.now && on?.block.id === x.id) ? ' primary' : ''}" data-go="${x.id}">${esc(t('sch_start'))}</button>` : '') + `</div>`;
      }).join('');
      html += `<div class="tree-tip"><img src="icons/kael/kael-idea.png" alt=""><span><b>Kael:</b> ${esc(t(today.every(isDone) ? 'sch_tip_done' : 'sch_tip'))}</span></div>`;
    } else {
      html += `<div class="rp-card pl-rest"><b>${esc(t('plan_rest_today'))}</b><span>${esc(t('plan_rest_sub'))}</span></div>`;
    }
    const next = DAYS.filter(i => i > now && plan.tasks[i]);
    if (next.length) {
      html += `<h3 class="rp-h">${esc(t('plan_rest_week'))}</h3>` + next.map(i => `<div class="rp-card pl-day"><b>${esc(t('plan_day_' + i))} · ${esc(fmtDur(dayMinutes(plan.tasks[i])))}</b>`
        + `<span>${plan.tasks[i].map(x => esc([x.start, topicName(x.kind), detailOf(x)].filter(Boolean).join(' '))).join(' · ')}</span></div>`).join('');
    }
    const body = $('plan-body');
    body.innerHTML = html;
    $('pl-edit').onclick = () => (tch ? wp.leave() : wp.setup());
    body.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => this.go(today.find(x => x.id === b.dataset.go)); });
    body.querySelectorAll('[data-tick]').forEach(b => { b.onclick = () => wp.tick(now, b.dataset.tick); });
  },

  // A teacher's schedule, read before following it: every day and its blocks.
  preview(o, { follow, later }) {
    const root = document.createElement('div');
    root.className = 'cs-layer';
    const days = DAYS.filter(i => o.blocks[i]?.length);
    root.innerHTML = `<div class="cs-shade"></div><div class="cs-sheet" role="dialog" aria-modal="true" aria-labelledby="ts-ph"><div class="cs-grab"></div>`
      + `<h3 id="ts-ph">${esc(t('ts_offer').replace('{n}', o.name))}</h3>`
      + days.map(i => `<div class="cs-dayhead"><b>${esc(t('plan_day_' + i))}</b><span>${esc(fmtDur(dayMinutes(o.blocks[i])))}</span></div>`
        + sortBlocks(o.blocks[i]).map(b => this.blockHtml(b)).join('')).join('')
      + `<p class="cs-empty">${esc(t('ts_keep'))}</p>`
      + `<div class="row pl-btns"><button type="button" class="btn" id="ts-later">${esc(t('ts_later'))}</button><button type="button" class="btn primary big" id="ts-yes">${esc(t('ts_follow'))}</button></div></div>`;
    document.body.appendChild(root);
    const close = () => root.remove();
    root.querySelector('.cs-shade').onclick = close;
    $('ts-later').onclick = () => { close(); later(); };
    $('ts-yes').onclick = () => { close(); follow(); };
  },

  // "Empezar": straight to the thing.
  async go(x) {
    if (!x) return;
    if (x.kind === 'book') {
      if (x.book) Read.openOnEnter(x.book.id);
      showScreen('read'); return;
    }
    if (x.kind === 'opening' && x.line) {
      await db.kvSet('trainerView', 'library');
      showScreen('trainer'); OpeningLib.setView('library');
      await OpeningLib.ensure();
      OpeningLib.openPreview(x.line.o, x.line.l, 'list'); return;
    }
    if (x.kind === 'calc') { showScreen('calc'); return; }
    if (x.kind === 'games') { Report.openPlay('plan'); return; }
    if (x.kind === 'classic') { Guess.open(); return; }
    if (x.kind === 'puzzles' && !x.theme) {
      if (!Puzzles.loaded) await Puzzles.ensureLoaded();
      if (Puzzles.review) Puzzles.exitReview();
      Puzzles.themeFilter = 'random';
      showScreen('puzzles'); Puzzles.nextPuzzle(); return;
    }
    return 'default';
  },
};

