// v390 (Adrian's design A + B): after an Endgame Rush, every endgame of the
// run with ✓ / ✕ (a miss shows your move and the book's), each one a shortcut
// to its study in Learn; and "Historial de finales" in Learn → Endings: what
// was played day by day, from the Rush and from practice, with the ones still
// to review on top. The rules are in js/eg-history.js.
import { t, getLang } from './i18n.js';
import * as db from './db.js';
import { miniBoardHtml } from './board.js';
import { ENDGAMES } from './endgames-data.js';
import { EGH_KEY, addEntries, toReview, weekStats, filterEntries, byDay } from './eg-history.js';
import { $, esc, practiceColor, showScreen } from './app.js';

const L = o => o?.[getLang()] ?? o?.en ?? '';
const posOf = id => ENDGAMES.find(e => e.id === id);
const pad = n => String(n).padStart(2, '0');
const dayOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export async function recordEndgames(entries) {
  if (!entries.length) return;
  await db.kvSet(EGH_KEY, addEntries(await db.kvGet(EGH_KEY, []), entries));
}

// Opens one study in Learn, as if picked from its list.
export async function openStudy(id) {
  const pos = posOf(id);
  if (!pos) return;
  const { Endgame } = await import('./endgame.js');
  showScreen('endgame');
  await Endgame.ensureLoaded();
  Endgame.category = pos.category;
  Endgame.openPosition(pos);
}

function goal(pos) {
  return t(practiceColor(pos) === 'w' ? 'white' : 'black') + ' ' + t(pos.result === 'win' ? 'egr_to_win' : 'egr_to_draw');
}

// One row. `mode` 'run' (the rush just played) or 'hist' (the history).
function item(e, mode, n) {
  const pos = posOf(e.id);
  if (!pos) return '';
  const time = new Date(e.at).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'es-ES', { hour: '2-digit', minute: '2-digit' });
  const sub = mode === 'run'
    ? esc(goal(pos))
    : `<span class="egh-tag${e.src === 'learn' ? '' : ' r'}">${esc(t('egh_src_' + e.src))}</span>${esc(t(e.ok ? 'egh_ok' : 'egh_miss'))} · ${time}`;
  const mv = !e.ok && e.my && e.best && mode === 'run'
    ? `<span class="egh-mv">${esc(t('egh_my'))} <em>${esc(e.my)}?</em> · ${esc(t('egh_book'))} <strong>${esc(e.best)}</strong></span>` : '';
  const go = mode === 'run' ? `<span class="egh-go">${esc(t(e.ok ? 'egh_go_ok' : 'egh_go_miss'))}</span>` : '';
  return `<button type="button" class="egh-item ${e.ok ? 'ok' : 'bad'}" data-id="${esc(e.id)}">`
    + (n ? `<span class="egh-n">#${n}</span>` : '')
    + `<span class="mini-board egh-mb">${miniBoardHtml(pos.fen.split(' ')[0], { flipped: practiceColor(pos) === 'b' })}</span>`
    + `<span class="egh-tx"><b>${esc(L(pos.name))}</b><small>${sub}</small>${mv}${go}</span>`
    + `<span class="egh-st" aria-label="${esc(t(e.ok ? 'egh_ok' : 'egh_miss'))}">${e.ok ? '✓' : '✕'}</span></button>`;
}

const wire = root => root.querySelectorAll('.egh-item').forEach(b => { b.onclick = () => openStudy(b.dataset.id); });

// A · under the score of an Endgame Rush. `played`: this run's entries.
export function paintRunReview(el, played) {
  if (!played.length) { el.innerHTML = ''; el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const miss = played.filter(e => !e.ok).length;
  let f = miss ? 'miss' : 'all';
  const draw = () => {
    const list = played.map((e, i) => ({ ...e, n: i + 1 })).filter(e => f === 'all' || (f === 'miss' ? !e.ok : e.ok)).reverse();
    const seg = [['all', played.length], ['miss', miss], ['ok', played.length - miss]]
      .map(([k, n]) => `<button type="button" data-f="${k}" class="${k === f ? 'on' : ''}">${esc(t('egh_f_' + k))} ${n}</button>`).join('');
    el.innerHTML = `<div class="egh-sec"><b>${esc(t('egh_run'))}</b><small>${played.length}</small></div>`
      + `<p class="egh-hint">${esc(t('egh_hint'))}</p>`
      + `<div class="egh-seg">${seg}</div>`
      + `<div class="egh-list">${list.map(e => item(e, 'run', e.n)).join('') || `<p class="egh-none">${esc(t('egh_none'))}</p>`}</div>`;
    el.querySelectorAll('.egh-seg button').forEach(b => { b.onclick = () => { f = b.dataset.f; draw(); }; });
    wire(el);
  };
  draw();
}

// B · Learn → Endings → Historial de finales.
export const EgHistory = {
  filter: 'all',

  // The entry under "Rush de finales" in the Endings list: how many to review.
  async paintEntry() {
    const el = $('eg-history-sub');
    if (!el) return;
    const n = toReview(await db.kvGet(EGH_KEY, [])).length;
    el.textContent = n ? t('egh_entry_sub').replace('{n}', n) : t('egh_entry_sub0');
    $('eg-history-entry').classList.toggle('has-dot', n > 0);
  },

  async open() {
    const { Endgame } = await import('./endgame.js');
    showScreen('endgame');
    Endgame.showView('eg-history-view');
    $('egh-back').onclick = () => Endgame.showCategories();
    await this.paint();
  },

  async paint() {
    const list = await db.kvGet(EGH_KEY, []), body = $('egh-body');
    if (!list.length) {
      body.innerHTML = `<div class="egh-empty"><img src="icons/kael/kael-bust.png" alt=""><p>${esc(t('egh_empty'))}</p>`
        + `<button type="button" class="btn primary" id="egh-empty-go">${esc(t('egr_entry_title'))}</button></div>`;
      $('egh-empty-go').onclick = async () => { const { Rush } = await import('./rush.js'); Rush.openIntro('endgames'); };
      return;
    }
    const wk = weekStats(list), rev = toReview(list);
    const today = dayOf(Date.now()), yest = dayOf(Date.now() - 864e5);
    const dayName = d => d === today ? t('egh_today') : d === yest ? t('egh_yesterday')
      : new Date(d + 'T12:00').toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    const chips = ['all', 'miss', 'rush', 'learn'].map(k => `<button type="button" data-f="${k}" class="${k === this.filter ? 'on' : ''}">${esc(t('egh_f_' + k))}</button>`).join('');
    const days = byDay(filterEntries(list, this.filter), dayOf).slice(0, 30);
    body.innerHTML = `<div class="egh-stats"><div><b>${wk.played}</b><small>${esc(t('egh_week'))}</small></div>`
      + `<div><b>${wk.pct}%</b><small>${esc(t('egh_pct'))}</small></div><div><b>${rev.length}</b><small>${esc(t('egh_review_n'))}</small></div></div>`
      + (rev.length ? `<div class="egh-pend"><b>${esc(t('egh_review_t'))}</b><small>${esc(t('egh_review_b'))}</small>`
        + `<div class="egh-pend-row">${rev.slice(0, 12).map(e => posOf(e.id) ? `<button type="button" class="mini-board egh-pmb" data-id="${esc(e.id)}" aria-label="${esc(L(posOf(e.id).name))}">${miniBoardHtml(posOf(e.id).fen.split(' ')[0], { flipped: practiceColor(posOf(e.id)) === 'b' })}</button>` : '').join('')}</div>`
        + `<button type="button" class="btn primary egh-pend-go" data-id="${esc(rev[0].id)}">${esc(t('egh_review_go'))}</button></div>` : '')
      + `<div class="egh-sec"><b>${esc(t('egh_all'))}</b></div><div class="egh-chips">${chips}</div>`
      + (days.map(d => `<div class="egh-day">${esc(dayName(d.day))}</div><div class="egh-list">${d.items.map(e => item(e, 'hist')).join('')}</div>`).join('')
        || `<p class="egh-none">${esc(t('egh_none'))}</p>`);
    body.querySelectorAll('.egh-chips button').forEach(b => { b.onclick = () => { this.filter = b.dataset.f; this.paint(); }; });
    body.querySelectorAll('.egh-pmb, .egh-pend-go').forEach(b => { b.onclick = () => openStudy(b.dataset.id); });
    wire(body);
  },
};
