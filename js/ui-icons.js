// CTC's own button icons (v363): small gold line drawings in place of emoji.
// Adrian chose them from a preview on 2026-12-15 (flip C, steps C; "clear
// arrows" C in dark mode and B in light mode, his pick). The same drawing and
// the same gold in both colour modes; only the page behind them changes.
//
// Rather than edit every screen by hand, a watcher swaps a known emoji for its
// drawing wherever it appears, so labels from js/i18n.js ('📤 Compartir'),
// toasts and tips ("pulsa 💡") change too and match the buttons. v364 widened
// it from buttons only to the whole page (Adrian still saw emoji in activity,
// missions and challenges) and added 13 more drawings, then the last 31 from the full list he
// approved ("All ok", 2026-12-15). Emoji with no drawing
// (season icons, 🎉, 👏) stay as they are.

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
 "moon": "<path d=\"M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z\"/>",
 "target": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1.2\" fill=\"currentColor\"/>",
 "calendar": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M3 10h18M8 3v4M16 3v4M7.5 14h2M11 14h2M14.5 14h2M7.5 17.5h2M11 17.5h2\"/>",
 "cap": "<path d=\"M2 9l10-5 10 5-10 5-10-5z\"/><path d=\"M6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6\"/>",
 "trend": "<path d=\"M3 20h18\"/><path d=\"M5 16l5-5 3 3 6-7\"/><path d=\"M15 7h4v4\"/>",
 "puzzle": "<path d=\"M5.5 5h4a2.5 2.5 0 1 1 5 0h4v4a2.5 2.5 0 1 1 0 5v4h-4a2.5 2.5 0 1 0-5 0h-4v-4a2.5 2.5 0 1 0 0-5V5z\"/>",
 "bolt": "<path d=\"M13 2L5 13h6l-1 9 8-11h-6l1-9z\"/>",
 "finish": "<path d=\"M5 21V3\"/><rect x=\"5.5\" y=\"4.5\" width=\"13\" height=\"8.5\" stroke-width=\"1\"/><rect x=\"5.5\" y=\"4.5\" width=\"3.25\" height=\"2.84\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"12.0\" y=\"4.5\" width=\"3.25\" height=\"2.84\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"8.75\" y=\"7.33\" width=\"3.25\" height=\"2.84\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"15.25\" y=\"7.33\" width=\"3.25\" height=\"2.84\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"5.5\" y=\"10.16\" width=\"3.25\" height=\"2.84\" fill=\"currentColor\" stroke=\"none\"/><rect x=\"12.0\" y=\"10.16\" width=\"3.25\" height=\"2.84\" fill=\"currentColor\" stroke=\"none\"/>",
 "book": "<path d=\"M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5z\"/><path d=\"M12 6v14\"/>",
 "trophy": "<path d=\"M7 4h10v5a5 5 0 0 1-10 0V4z\"/><path d=\"M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 21h8M9 18h6\"/>",
 "search": "<circle cx=\"10.5\" cy=\"10.5\" r=\"6.5\"/><path d=\"M15.5 15.5L21 21\"/>",
 "crown": "<path d=\"M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z\"/><path d=\"M5 19h14\"/>",
 "first": "<path d=\"M6 5v14\"/><path d=\"M19 5l-9 7 9 7V5z\"/>",
 "last": "<path d=\"M18 5v14\"/><path d=\"M5 5l9 7-9 7V5z\"/>",
 "streak": "<path d=\"M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.6.2 1.6 1 2.6 2.3 3.1C11 9 11 6 12 3z\"/>",
 "survival": "<path d=\"M2 20l7-11 4 6 3-4 6 9H2z\"/><path d=\"M9 9V3l4 1.5L9 6\"/>",
 "duel": "<path d=\"M4 4l12 12M20 4L8 16\"/><path d=\"M14 18l4-4M6 14l4 4M16 16l3 3M8 16l-3 3\"/><circle cx=\"20\" cy=\"20\" r=\".9\"/><circle cx=\"4\" cy=\"20\" r=\".9\"/>",
 "live": "<circle cx=\"12\" cy=\"12\" r=\"3.5\" fill=\"#e04848\" stroke=\"#e04848\"/><path d=\"M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10\"/>",
 "homework": "<path d=\"M5 4h11a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2V4z\"/><path d=\"M5 18a2 2 0 0 1 2-2h11M9 8h5\"/>",
 "review": "<path d=\"M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3\"/><path d=\"M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3\"/>",
 "clapper": "<rect x=\"3\" y=\"9\" width=\"18\" height=\"11\" rx=\"1.5\"/><path d=\"M3 9l1-4 17-0.5-1 4.5M8 5l1.5 4M13 4.6l1.5 4.4\"/>",
 "picture": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><circle cx=\"9\" cy=\"9.5\" r=\"1.8\"/><path d=\"M3 17l5-5 4 4 3-3 6 6\"/>",
 "student": "<circle cx=\"10\" cy=\"7\" r=\"3.2\"/><path d=\"M4 21v-2a6 6 0 0 1 12 0v2M17 11l2-7\"/>",
 "people": "<circle cx=\"9\" cy=\"8\" r=\"3.2\"/><path d=\"M3 20v-1.5a6 6 0 0 1 12 0V20\"/><path d=\"M15.5 4.8a3.2 3.2 0 0 1 0 6.4M17.5 13.5A6 6 0 0 1 21 19v1\"/>",
 "tree": "<circle cx=\"12\" cy=\"4.5\" r=\"2\"/><circle cx=\"6\" cy=\"19.5\" r=\"2\"/><circle cx=\"12\" cy=\"19.5\" r=\"2\"/><circle cx=\"18\" cy=\"19.5\" r=\"2\"/><path d=\"M12 6.5V17.5M12 11c-6 0-6 3-6 6.5M12 11c6 0 6 3 6 6.5\"/>",
 "gift": "<rect x=\"3\" y=\"8\" width=\"18\" height=\"5\" rx=\"1\"/><path d=\"M5 13v8h14v-8M12 8v13\"/><path d=\"M12 8c-1-4-6-5-6-2s4 2 6 2zM12 8c1-4 6-5 6-2s-4 2-6 2z\"/>",
 "dice": "<rect x=\"3.5\" y=\"3.5\" width=\"17\" height=\"17\" rx=\"3\"/><circle cx=\"8.2\" cy=\"8.2\" r=\"1.3\" fill=\"currentColor\"/><circle cx=\"15.8\" cy=\"8.2\" r=\"1.3\" fill=\"currentColor\"/><circle cx=\"12\" cy=\"12\" r=\"1.3\" fill=\"currentColor\"/><circle cx=\"8.2\" cy=\"15.8\" r=\"1.3\" fill=\"currentColor\"/><circle cx=\"15.8\" cy=\"15.8\" r=\"1.3\" fill=\"currentColor\"/>",
 "history": "<path d=\"M3.5 12a8.5 8.5 0 1 0 2.5-6M3 3v4h4\"/><path d=\"M12 7.5V12l3 2\"/>",
 "bell": "<path d=\"M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2z\"/><path d=\"M10 20.5a2 2 0 0 0 4 0\"/>",
 "draw": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><text x=\"12\" y=\"16.3\" text-anchor=\"middle\" font-size=\"12\" font-weight=\"800\" fill=\"currentColor\" stroke=\"none\" font-family=\"system-ui,sans-serif\">½</text>",
 "scales": "<path d=\"M12 3v18M7 21h10M4 7h16\"/><path d=\"M6.5 7L3.5 14a3 3 0 0 0 6 0L6.5 7zM17.5 7l-3 7a3 3 0 0 0 6 0l-3-7z\"/>",
 "alarm": "<circle cx=\"12\" cy=\"13\" r=\"7.5\"/><path d=\"M12 9v4l2.5 2M4 5l3-2.5M20 5l-3-2.5\"/>",
 "sealed": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"M3 7l9 6 9-6\"/><circle cx=\"12\" cy=\"15.5\" r=\"2\" fill=\"currentColor\"/>",
 "down": "<path d=\"M12 4v13M6 11l6 6 6-6M5 21h14\"/>",
 "up": "<path d=\"M12 20V7M6 13l6-6 6 6M5 3h14\"/>",
 "bars": "<path d=\"M3 21h18\"/><rect x=\"5\" y=\"11\" width=\"3.5\" height=\"7\" rx=\".5\"/><rect x=\"10.25\" y=\"6\" width=\"3.5\" height=\"12\" rx=\".5\"/><rect x=\"15.5\" y=\"13\" width=\"3.5\" height=\"5\" rx=\".5\"/>",
 "page": "<path d=\"M6 3h8l4 4v14H6V3z\"/><path d=\"M14 3v4h4M9 12h6M9 16h6\"/>",
 "tap": "<path d=\"M9 13V5a1.5 1.5 0 0 1 3 0v6l4.5.8a2 2 0 0 1 1.6 2.3L17 20H9.5L6 15.5a1.6 1.6 0 0 1 2.4-2.1L9 14\"/>",
 "good": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 12.5l2.7 2.7L16 9.5\"/>",
 "wrong": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9 9l6 6M15 9l-6 6\"/>",
 "help": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6M12 17v.01\"/>",
 "white": "<circle cx=\"12\" cy=\"12\" r=\"7\"/>",
 "black": "<circle cx=\"12\" cy=\"12\" r=\"7\" fill=\"currentColor\"/>",
 "gold1": "<path d=\"M8 3l2.5 6M16 3l-2.5 6\"/><circle cx=\"12\" cy=\"15\" r=\"6\" fill=\"#e2b13c\" stroke=\"#e2b13c\"/><text x=\"12\" y=\"18.6\" text-anchor=\"middle\" font-size=\"8.5\" font-weight=\"800\" fill=\"#fff\" stroke=\"none\" font-family=\"system-ui,sans-serif\">1</text>",
 "silver2": "<path d=\"M8 3l2.5 6M16 3l-2.5 6\"/><circle cx=\"12\" cy=\"15\" r=\"6\" fill=\"#a9b3bf\" stroke=\"#a9b3bf\"/><text x=\"12\" y=\"18.6\" text-anchor=\"middle\" font-size=\"8.5\" font-weight=\"800\" fill=\"#fff\" stroke=\"none\" font-family=\"system-ui,sans-serif\">2</text>",
 "bronze3": "<path d=\"M8 3l2.5 6M16 3l-2.5 6\"/><circle cx=\"12\" cy=\"15\" r=\"6\" fill=\"#c07a45\" stroke=\"#c07a45\"/><text x=\"12\" y=\"18.6\" text-anchor=\"middle\" font-size=\"8.5\" font-weight=\"800\" fill=\"#fff\" stroke=\"none\" font-family=\"system-ui,sans-serif\">3</text>",
 // v441: one drawing per thing (Adrian: Progress and Guess the move shared the target).
 "guess": "<circle cx=\"8\" cy=\"7.5\" r=\"2.5\"/><path d=\"M6.2 10.5h3.6l1 7H5.2zM4 20.5h8\"/><path d=\"M15 8.6a2.6 2.6 0 1 1 3.7 2.4c-.9.4-1.4 1-1.4 1.9v.8M17.3 17.2v.01\"/>",
 "coords": "<path d=\"M8 4v16M4 16h16\"/><path d=\"M12 8h4v4h-4z\"/>",
 "tag": "<path d=\"M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9z\"/><circle cx=\"7.5\" cy=\"7.5\" r=\"1.5\"/>",
 "podium": "<path d=\"M3 21h18M4 21v-6h5v6M9.5 21V10h5v11M15 21v-8h5v8\"/><path d=\"M12 2.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z\"/>",
 "rosette": "<circle cx=\"12\" cy=\"9\" r=\"6\"/><circle cx=\"12\" cy=\"9\" r=\"2.5\"/><path d=\"M8.5 13.8 7 22l5-3 5 3-1.5-8.2\"/>",
 "plan": "<rect x=\"5\" y=\"4\" width=\"14\" height=\"17\" rx=\"2\"/><path d=\"M9 4V2.8h6V4M8.5 10l1.5 1.5 3-3M8.5 16l1.5 1.5 3-3\"/>",
 "setup": "<rect x=\"3\" y=\"3\" width=\"13\" height=\"13\" rx=\"1.5\"/><path d=\"M3 9.5h13M9.5 3v13\"/><path d=\"M19 14v7M15.5 17.5h7\"/>",
 "invite": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20a6.5 6.5 0 0 1 13 0\"/><path d=\"M19 8v6M16 11h6\"/>",
};
const CLEAR_DARK = "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M7 16l6-6M9.5 10H13v3.5\"/><path d=\"M15 15l4 4M19 15l-4 4\" stroke-width=\"2.4\"/>";
const CLEAR_LIGHT = "<path d=\"M3 13L11 5M6 5h5v5\"/><path d=\"M13 21l-4-4 7-7 5 5-4 6z\"/><path d=\"M12 14l5 5M9 21h12\"/>";

export function ico(name) {
  if (name === 'clear') return svg(CLEAR_DARK, ' ico-d') + svg(CLEAR_LIGHT, ' ico-l');
  return BODY[name] ? svg(BODY[name]) : '';
}

// Emoji (without the U+FE0F variation mark) -> icon name.
const EMOJI = {"📤": "share", "🗑": "delete", "✏": "edit", "📋": "copy", "💾": "save", "📥": "import", "🔄": "flip", "⏱": "timer", "⏳": "wait", "⚠": "warn", "💡": "hint", "👁": "show", "🙈": "hide", "💬": "comment", "📂": "folder", "📁": "move", "🌐": "web", "🏳": "resign", "🧹": "clear", "➡": "next", "👣": "steps", "➕": "add", "⚙": "settings", "🔒": "lock", "🔓": "unlock", "🖥": "engine", "🔬": "analyse", "🤖": "playfrom", "📚": "explore", "📝": "details", "🎨": "look", "☀": "sun", "🌙": "moon", "🎯": "target", "🗓": "calendar", "📅": "calendar", "🎓": "cap", "📈": "trend", "🧩": "puzzle", "⚡": "bolt", "🏁": "finish", "📖": "book", "🏆": "trophy", "🔍": "search", "👑": "crown", "⏮": "first", "⏭": "last", "🔥": "streak", "🧗": "survival", "⚔": "duel", "🔴": "live", "📘": "homework", "🔁": "review", "🎬": "clapper", "🖼": "picture", "🙋": "student", "👥": "people", "🌳": "tree", "🎁": "gift", "🎲": "dice", "📜": "history", "🔔": "bell", "🤝": "draw", "⚖": "scales", "⏰": "alarm", "✉": "sealed", "⬇": "down", "⬆": "up", "📊": "bars", "📄": "page", "👆": "tap", "👍": "good", "❌": "wrong", "❓": "help", "⚪": "white", "⚫": "black", "🥇": "gold1", "🥈": "silver2", "🥉": "bronze3", "🔎": "search", "🧠": "engine", "🔮": "guess", "🔠": "coords", "🏷": "tag", "🏅": "podium", "🎖": "rosette", "🗒": "plan", "👤": "invite"};
const RE = new RegExp('(' + Object.keys(EMOJI).join('|') + ')\\uFE0F?', 'gu');

function swapText(node) {
  const s = node.data;
  RE.lastIndex = 0;
  if (!RE.test(s)) return;
  const host = node.parentElement;
  if (!host || host.closest('svg, textarea, option, select, script, style, title')) return;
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
