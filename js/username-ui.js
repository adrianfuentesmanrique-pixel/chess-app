// The username field with a live "already exists / available" check
// (Adrian, 2026-12-21: two players were both "?"). Used by sign-up, the
// complete-profile dialog and the rename dialog in js/app.js.
//
// As the player types (after a short pause) it asks js/firebase.js
// usernameStatus(): a red ✕ and "already exists" with three free suggestions
// to tap, or a green ✓ "available". The rules (3-20 letters, numbers, _ or -)
// are checked on the phone first, so a bad name never costs a lookup.
import { t } from './i18n.js';
import { usernameStatus, usernameValid } from './firebase.js';

const WAIT = 450;   // ms after the last key before asking

function suggestionsFor(base) {
  const clean = (base.match(/[\p{L}\p{N}_-]/gu) || []).join('').slice(0, 14) || 'Jugador';
  const n = () => String(Math.floor(10 + Math.random() * 90));
  const out = [clean + n(), clean + '_' + t('username_sugg_word'), clean + '-' + n() + n().slice(1)];
  return [...new Set(out.map(s => s.slice(0, 20)))].filter(usernameValid);
}

// { wrap, input, ready() } — ready() resolves true only when the name may be
// saved (free, or already this account's).
export function usernameField({ initial = '', labelKey = 'username_field', hintKey = 'username_rules_hint' } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'un-field';
  const label = document.createElement('label'); label.className = 'fld-label'; label.textContent = t(labelKey);
  const box = document.createElement('div'); box.className = 'un-box';
  const input = document.createElement('input');
  input.className = 'input'; input.type = 'text'; input.maxLength = 20; input.value = initial;
  input.autocomplete = 'off'; input.autocapitalize = 'off'; input.spellcheck = false;
  const mark = document.createElement('b'); mark.className = 'un-mark'; mark.setAttribute('aria-hidden', 'true');
  box.append(input, mark);
  const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = t(hintKey);
  const msg = document.createElement('div'); msg.className = 'un-msg'; msg.setAttribute('aria-live', 'polite');
  const chips = document.createElement('div'); chips.className = 'un-chips';
  wrap.append(label, box, hint, msg, chips);

  let timer = null, last = null, pending = null;

  function paint(state) {
    wrap.dataset.state = state;
    mark.textContent = state === 'free' || state === 'mine' ? '✓' : state === 'taken' || state === 'invalid' ? '✕' : '';
    msg.textContent = state === 'free' || state === 'mine' ? t('username_free')
      : state === 'taken' ? t('username_taken')
      : state === 'invalid' && input.value.trim() ? t('username_invalid')
      : state === 'offline' ? t('username_offline') : '';
    chips.innerHTML = '';
  }

  async function offer(base) {
    const mine = input.value;
    const free = [];
    for (const s of suggestionsFor(base)) {
      if (await usernameStatus(s) === 'free') free.push(s);
      if (input.value !== mine) return;   // typing again: these are stale
    }
    chips.innerHTML = '';
    for (const s of free) {
      const c = document.createElement('button');
      c.type = 'button'; c.className = 'un-chip'; c.textContent = s;
      c.onclick = () => { input.value = s; check(); };
      chips.append(c);
    }
  }

  function check() {
    clearTimeout(timer);
    const v = input.value.trim();
    if (!v) { last = null; paint(''); return Promise.resolve(''); }
    if (!usernameValid(v)) { last = { v, st: 'invalid' }; paint('invalid'); return Promise.resolve('invalid'); }
    paint('checking');
    pending = usernameStatus(v).then(st => {
      if (input.value.trim() !== v) return st;
      last = { v, st };
      paint(st);
      if (st === 'taken') offer(v);
      return st;
    });
    return pending;
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    wrap.dataset.state = '';
    mark.textContent = ''; msg.textContent = ''; chips.innerHTML = '';
    timer = setTimeout(check, WAIT);
  });
  if (initial) check();

  return {
    wrap, input,
    async ready() {
      const v = input.value.trim();
      const st = last && last.v === v ? last.st : await check();
      if (st === 'free' || st === 'mine') return true;
      if (!v) msg.textContent = t('username_required');
      else if (st === 'offline') msg.textContent = t('username_offline');
      return false;
    },
  };
}
