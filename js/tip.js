// A small bubble next to what was tapped (v301, Adrian): how to unlock a
// trophy, a challenge, a banner or an icon. One at a time; any tap, a scroll
// or Escape closes it, and it closes itself after a while.
let open = null;

export function closeTip() {
  if (!open) return;
  open.el.remove();
  document.removeEventListener('pointerdown', open.away, true);
  document.removeEventListener('keydown', open.key);
  document.querySelector('main')?.removeEventListener('scroll', open.away);
  clearTimeout(open.timer);
  open = null;
}

// `title` and `text` are plain text; `img` an optional picture beside them.
// v357: `action` { label, run } adds a gold button at the bottom (closes the bubble, then runs).
export function showTip(anchor, { title, text, img = null, kicker = null, progress = null, action = null }) {
  const same = open?.anchor === anchor;
  closeTip();
  if (same || !anchor) return;          // a second tap on the same thing closes it
  const el = document.createElement('div');
  el.className = 'tip-pop';
  el.setAttribute('role', 'tooltip');
  el.innerHTML = (img ? `<img src="${img}" alt="">` : '') + '<div></div>';
  const box = el.querySelector('div');
  if (kicker) { const k = document.createElement('span'); k.textContent = kicker; box.appendChild(k); }
  const b = document.createElement('b'); b.textContent = title; box.appendChild(b);
  const p = document.createElement('p'); p.textContent = text; box.appendChild(p);
  // v316: how far along — a gold bar that fills in, the count and what is left.
  // progress = { pct 0-100, count ('12 / 50' or ''), note ('38 to go'), done }.
  if (progress) {
    const g = document.createElement('div');
    g.className = 'tip-prog' + (progress.done ? ' done' : '');
    g.innerHTML = '<div class="tip-bar"><i></i></div><div class="tip-prog-row"><em></em><small></small></div>';
    g.querySelector('i').style.setProperty('--p', Math.max(0, Math.min(100, progress.pct)) + '%');
    g.querySelector('em').textContent = progress.count || '';
    g.querySelector('small').textContent = progress.note || '';
    box.appendChild(g);
  }
  if (action) {
    const go = document.createElement('button');
    go.type = 'button'; go.className = 'tip-go';
    go.textContent = action.label + ' →';
    go.onclick = e => { e.stopPropagation(); closeTip(); action.run(); };
    box.appendChild(go);
  }
  document.body.appendChild(el);
  // Below the thing when there is room, else above; kept inside the screen.
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, m = 10;
  const below = r.bottom + h + m < window.innerHeight;
  const left = Math.max(m, Math.min(window.innerWidth - w - m, r.left + r.width / 2 - w / 2));
  el.style.left = `${left}px`;
  el.style.top = `${below ? r.bottom + 8 : r.top - h - 8}px`;
  el.style.setProperty('--arrow', `${Math.max(14, Math.min(w - 14, r.left + r.width / 2 - left))}px`);
  el.classList.add(below ? 'below' : 'above');
  const away = e => { if (e.type === 'scroll' || !el.contains(e.target)) { if (e.type !== 'scroll' && anchor.contains(e.target)) return; closeTip(); } };
  const key = e => { if (e.key === 'Escape') closeTip(); };
  setTimeout(() => {
    if (open?.el !== el) return;
    document.addEventListener('pointerdown', away, true);
    document.querySelector('main')?.addEventListener('scroll', away, { passive: true });
  }, 0);
  document.addEventListener('keydown', key);
  open = { el, anchor, away, key, timer: setTimeout(closeTip, action ? 12000 : progress ? 9000 : 7000) };
}
