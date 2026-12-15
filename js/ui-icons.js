// CTC's own button icons (v363): small gold line drawings in place of emoji.
// Adrian chose them from a preview on 2026-12-15 (flip C, steps C; "clear
// arrows" C in dark mode and B in light mode, his pick). The same drawing and
// the same gold in both colour modes; only the page behind them changes.
//
// Rather than edit every button by hand, a watcher swaps a known emoji for its
// drawing wherever it appears inside a button, so labels that come from
// js/i18n.js ('📤 Compartir') change too. Text outside buttons (toasts, tips,
// the guided tour) keeps its emoji, so "pulsa 💡" still reads.

const A = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const svg = (body, cls = '') => `<svg class="ui-ico${cls}" viewBox="0 0 24 24" ${A} aria-hidden="true" focusable="false">${body}</svg>`;

const BODY = {
 "share": "<path d=\"M12 15V3M7 8l5-5 5 5\"/><path d=\"M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7\"/>",
 "delete": "<path d=\"M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6\"/>",
 "edit": "<path d=\"M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4\"/>",
 "copy": "<rect x=\"8\" y=\"8\" width=\"12\" height=\"12\" rx=\"2\"/><path d=\"M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3\"/>",
 "save": "<path d=\"M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4z\"/><path d=\"M8 4v5h7V4M8 20v-6h8v6\"/>",
 "import": "<path d=\"M12 3v11M7 9l5 5 5-5\"/><path d=\"M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4\"/>",
 "flip": "<path d=\"M10.35 2.64A9.5 9.5 0 0 0 8.75 20.93M4.87 22.24L8.75 20.93L6.62 17.43\"/><path d=\"M13.65 21.36A9.5 9.5 0 0 0 15.25 3.07M19.13 1.76L15.25 3.07L17.38 6.57\"/><rect x=\"8.5\" y=\"8.5\" width=\"7.0\" height=\"7.0\" rx=\"1\"/><rect x=\"8.5\" y=\"8.5\" width=\"3.5\" height=\"3.5\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"12\" y=\"12\" width=\"3.5\" height=\"3.5\" fill=\"currentColor\" stroke=\"none\"/>",
 "timer": "<circle cx=\"12\" cy=\"13\" r=\"8\"/><path d=\"M12 9v4l2.5 2M9.5 2h5M12 2v3\"/>",
 "wait": "<path d=\"M7 3h10M7 21h10M8 3v3a4 4 0 0 0 1.6 3.2L12 12l2.4-2.8A4 4 0 0 0 16 6V3M8 21v-3a4 4 0 0 1 1.6-3.2L12 12l2.4 2.8A4 4 0 0 1 16 18v3\"/>",
 "warn": "<path d=\"M12 3 2 20h20L12 3z\"/><path d=\"M12 10v4M12 17.5v.01\"/>",
 "hint": "<path d=\"M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z\"/>",
 "show": "<path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
 "hide": "<path d=\"M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2\"/>",
 "comment": "<path d=\"M4 5h16v11H9l-5 4V5z\"/><path d=\"M8 9h8M8 12h5\"/>",
 "folder": "<path d=\"M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6z\"/>",
 "move": "<path d=\"M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6z\"/><path d=\"M9 13h7M13 10l3 3-3 3\"/>",
 "web": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18\"/>",
 "resign": "<path d=\"M5 21V4M5 4h11l-2 4 2 4H5\"/>",
 "clear": null,
 "next": "<path d=\"M4 12h15M13 6l6 6-6 6\"/>",
 "steps": "<path d=\"M7 4c-2 0-3 2-3 5s1 5 3 5 3-2 3-5-1-5-3-5zM5 16.5h4M5 18.5c0 1.5 1 2.5 2 2.5s2-1 2-2.5\"/><path d=\"M17 3c-2 0-3 2-3 5s1 5 3 5 3-2 3-5-1-5-3-5zM15 15.5h4M15 17.5c0 1.5 1 2.5 2 2.5s2-1 2-2.5\"/>",
 "add": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 8v8M8 12h8\"/>",
 "settings": "<path d=\"M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1\"/><circle cx=\"15\" cy=\"6\" r=\"2\"/><circle cx=\"9\" cy=\"12\" r=\"2\"/><circle cx=\"17\" cy=\"18\" r=\"2\"/>",
 "lock": "<rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 11V8a4 4 0 0 1 8 0v3\"/>",
 "unlock": "<rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 11V8a4 4 0 0 1 7.7-1.5\"/>",
 "engine": "<rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"2\"/><path d=\"M10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4\"/>",
 "analyse": "<path d=\"M4 20h16M6 16l4-5 3 3 5-7\"/>",
 "playfrom": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M10 8.5v7l6-3.5-6-3.5z\"/>",
 "explore": "<path d=\"M4 4h4v16H4zM10 4h4v16h-4z\"/><path d=\"M16 5l3.5-1 3 15.5-3.5 1z\"/>",
 "details": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v6M12 7.5v.01\"/>",
 "look": "<path d=\"M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z\"/><circle cx=\"7.5\" cy=\"11\" r=\"1\"/><circle cx=\"10\" cy=\"7\" r=\"1\"/><circle cx=\"15\" cy=\"7\" r=\"1\"/>",
 "sun": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/>",
 "moon": "<path d=\"M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z\"/>"
};
const CLEAR_DARK = "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M7 16l6-6M9.5 10H13v3.5\"/><path d=\"M15 15l4 4M19 15l-4 4\" stroke-width=\"2.4\"/>";
const CLEAR_LIGHT = "<path d=\"M3 13L11 5M6 5h5v5\"/><path d=\"M13 21l-4-4 7-7 5 5-4 6z\"/><path d=\"M12 14l5 5M9 21h12\"/>";

export function ico(name) {
  if (name === 'clear') return svg(CLEAR_DARK, ' ico-d') + svg(CLEAR_LIGHT, ' ico-l');
  return BODY[name] ? svg(BODY[name]) : '';
}

// Emoji (without the U+FE0F variation mark) -> icon name.
const EMOJI = {"📤": "share", "🗑": "delete", "✏": "edit", "📋": "copy", "💾": "save", "📥": "import", "🔄": "flip", "⏱": "timer", "⏳": "wait", "⚠": "warn", "💡": "hint", "👁": "show", "🙈": "hide", "💬": "comment", "📂": "folder", "📁": "move", "🌐": "web", "🏳": "resign", "🧹": "clear", "➡": "next", "👣": "steps", "➕": "add", "⚙": "settings", "🔒": "lock", "🔓": "unlock", "🖥": "engine", "🔬": "analyse", "🤖": "playfrom", "📚": "explore", "📝": "details", "🎨": "look", "☀": "sun", "🌙": "moon"};
const RE = new RegExp('(' + Object.keys(EMOJI).join('|') + ')\\uFE0F?', 'gu');
const IN = 'button, .btn, [role="button"]';

function swapText(node) {
  const s = node.data;
  RE.lastIndex = 0;
  if (!RE.test(s)) return;
  const host = node.parentElement;
  if (!host || !host.closest(IN) || host.closest('svg, textarea, option, select')) return;
  RE.lastIndex = 0;
  const frag = document.createDocumentFragment();
  let at = 0;
  for (const m of s.matchAll(RE)) {
    if (m.index > at) frag.append(s.slice(at, m.index));
    const t = document.createElement('template');
    t.innerHTML = ico(EMOJI[m[1]]);
    frag.append(t.content);
    at = m.index + m[0].length;
  }
  if (at < s.length) frag.append(s.slice(at));
  node.replaceWith(frag);
}

function scan(root) {
  if (root.nodeType === 3) return swapText(root);
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) { RE.lastIndex = 0; if (RE.test(n.data)) hits.push(n); }
  hits.forEach(swapText);
}

// Run once on what is there, then on everything added later.
export function initIcons() {
  scan(document.body);
  new MutationObserver(list => {
    for (const r of list) {
      if (r.type === 'characterData') swapText(r.target);
      else r.addedNodes.forEach(scan);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
