// Scan, scoresheet (js/sheet-ui.js): a real scoresheet photo read in the
// page, the review screen, the arrows, the bottom panel, confirming a move
// and opening the game. Dev tool, not shipped. Headless Chrome over CDP, no
// service worker; it serves the app itself.
//
//   node tools/cdp-verify-sheet-scan.mjs <outDir> [sheet-18]
//
// The photo comes from tools/scoresheets/samples/ (git-ignored: real names
// and signatures; it is only served to this local Chrome). At 375 x 667, ES
// dark and EN light. REALLY TAPPED (CDP touch, topmost-element check): the
// gold cells, the arrows, a candidate, Confirm, "Another move…", zoom, Open
// game. CALLED, not tapped: Scan.fromFile() with the photo (no camera here).
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2];
const SHEET = process.argv[3] || 'sheet-18';
if (!OUT) { console.error('usage: node tools/cdp-verify-sheet-scan.mjs <outDir> [sheet-NN]'); process.exit(1); }
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 600);
const WEB = 9900 + Math.floor(Math.random() * 90);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-ss-'));
fs.mkdirSync(OUT, { recursive: true });
setTimeout(() => { console.error('VERIFY TIMEOUT'); process.exit(2); }, 420000).unref();

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  if (p === '/sw.js') { res.writeHead(404).end(); return; }
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
});
await new Promise(r => server.listen(WEB, '127.0.0.1', r));
const getJSON = url => new Promise((res, rej) => {
  http.get(url, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

let ws, msgId = 0;
const pending = new Map(), errors = [];
const send = (method, params = {}) => { const id = ++msgId; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej })); };
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: `(async()=>{ ${expr} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 900));
  return r.result.value;
};
for (let i = 0; i < 40; i++) {
  try { const page = (await getJSON(`http://127.0.0.1:${PORT}/json`)).find(t => t.type === 'page'); if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; } } catch {}
  await sleep(250);
}
await new Promise(r => ws.on('open', r));
ws.on('message', m => {
  const msg = JSON.parse(m);
  if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result); }
  else if (msg.method === 'Runtime.exceptionThrown') errors.push('EXC ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('ERR ' + msg.params.args.map(a => a.value || a.description).join(' '));
});
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok: !!ok }); console.log((ok ? '  PASS ' : '  FAIL ') + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); };
const shot = async name => fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const until = async (expr, ms = 6000) => { for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (await ev(`return !!(${expr});`)) return true; await sleep(80); } return false; };
const touch = (type, p) => send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: Math.round(p.x), y: Math.round(p.y), id: 1 }] : [] });
const tap = async (sel, ms = 350) => {
  const pt = await ev(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null;
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    return { x, y, onTop: !!hit && (hit === e || e.contains(hit)) };`);
  if (!pt || !pt.onTop) return false;
  await touch('touchStart', pt); await sleep(40); await touch('touchEnd'); await sleep(ms);
  return true;
};
const st = () => ev(`const S = (await import('/js/sheet-ui.js')).SheetReview.S; if (!S) return null;
  return { n: S.plies.length, view: S.view, sel: S.sel, doubts: document.querySelectorAll('.ss-c.u').length, forced: Object.keys(S.forced).length,
    line: S.plies.map(p => p.san), board: document.querySelector('.ss-board').innerHTML.length, now: document.querySelector('.ss-now b')?.textContent };`);
const truth = fs.readFileSync(path.join(ROOT, 'tools/scoresheets/truth', SHEET + '.txt'), 'utf8').replace(/\d+\./g, ' ').trim().split(/\s+/);

for (const [lang, scheme] of [['es', 'dark'], ['en', 'light']]) {
  const tag = `${lang}-${scheme}`;
  console.log(`\n== ${tag} ==`);
  errors.length = 0;
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.navigate', { url: `http://localhost:${WEB}/` });
  await sleep(1200);
  await ev(`localStorage.setItem('lang', '${lang}'); const db = await import('/js/db.js');
    await db.kvSet('tourDone', 'completed'); await db.kvSet('remindInvite', { never: true });`);
  await send('Page.reload', {});
  await until(`!document.getElementById('splash')?.offsetParent`, 12000);
  await sleep(1200);
  await ev(`document.querySelectorAll('.modal-back').forEach(e => e.remove()); (await import('/js/app.js')).showScreen('scan');`);
  await sleep(400);
  // the lobby: Scoresheet is no longer "soon"
  await tap('.scan-seg button[data-kind="sheet"]');
  const lobby = await ev(`return { soon: !!document.querySelector('.scan-seg button[data-kind="sheet"] small'), viewSoon: document.querySelector('.scan-view').classList.contains('soon') }`);
  check(`[${tag}] Scoresheet is offered in the lobby (no "soon")`, !lobby.soon && !lobby.viewSoon, lobby);
  const t0 = Date.now();
  await ev(`const b = await (await fetch('/tools/scoresheets/samples/${SHEET}.jpg')).blob();
    const { Scan } = await import('/js/scan-ui.js'); Scan.fromFile(new File([b], 'p.jpg', { type: 'image/jpeg' }), 'sheet'); return 1;`);
  await until(`document.querySelector('#scan-busy:not(.hidden) b')`, 4000);
  await sleep(1500);
  const busy = await ev(`return document.querySelector('#scan-busy b').textContent`);
  check(`[${tag}] the busy screen counts the reading`, /…/.test(busy), busy);
  await shot(`${tag}-0-busy`);
  const opened = await until(`!document.getElementById('scan-sheet').classList.contains('hidden')`, 90000);
  check(`[${tag}] the review opens`, opened, { seconds: ((Date.now() - t0) / 1000).toFixed(1) });
  await sleep(500);
  let s = await st();
  const same = s.line.filter((m, i) => m === truth[i]).length;
  // Read as one whole game, an early misread piece throws the line off until
  // it is fixed, so: the opening right, and the game the right length.
  check(`[${tag}] the opening is read right and the game has its length`, s.line.slice(0, 8).every((m, i) => m === truth[i]) && Math.abs(s.n - truth.length) <= 2,
    { plies: s.n, truth: truth.length, right: `${same}/${truth.length}`, doubts: s.doubts, lang: await ev(`return (await import('/js/sheet-ui.js')).SheetReview.S.lang`) });
  const lay = await ev(`return { over: document.documentElement.scrollWidth - innerWidth, ss: document.getElementById('scan-sheet').scrollWidth - innerWidth,
    list: document.querySelector('.ss-list').getBoundingClientRect().height, nav: document.querySelector('.ss-nav').getBoundingClientRect().bottom, foot: document.querySelector('.ss-open').getBoundingClientRect().bottom }`);
  check(`[${tag}] fits 375 px (no sideways scroll), list gets room, button on screen`, lay.over <= 0 && lay.ss <= 0 && lay.list > 150 && lay.foot <= 667, lay);
  await shot(`${tag}-1-review`);

  // the arrows walk the game on the board and on the sheet
  const b0 = s.board;
  await tap('.ss-nav [data-go="next"]'); await tap('.ss-nav [data-go="next"]'); await tap('.ss-nav [data-go="next"]');
  s = await st();
  check(`[${tag}] three taps on ▶ reach move 2 (White)`, s.view === 2, { view: s.view, now: s.now });
  const curOk = await ev(`const c = document.querySelector('.ss-c.cur'); return c && +c.dataset.i === 2`);
  check(`[${tag}] the move on the board is framed on the sheet`, curOk);
  check(`[${tag}] the board moved`, s.board !== b0);
  await tap('.ss-nav [data-go="last"]'); s = await st();
  check(`[${tag}] ⏭ goes to the last move`, s.view === s.n - 1, s.view);
  await tap('.ss-nav [data-go="first"]'); s = await st();
  check(`[${tag}] ⏮ goes back to the start`, s.view === -1, s.now);
  await shot(`${tag}-2-start`);

  // a gold cell opens the panel
  if (s.doubts) {
    await tap('.ss-c.u');
    s = await st();
    check(`[${tag}] a gold move opens the panel`, s.sel != null && await ev(`return !!document.querySelector('.ss-panel')`), s.sel);
    const strip = await ev(`const w = document.querySelector('.ss-strip'), c = w.querySelector('canvas'); return { cw: c.getBoundingClientRect().width, ww: w.clientWidth, sl: w.scrollLeft, sel: !!document.querySelector('.ss-c.sel') }`);
    check(`[${tag}] the photo strip is wider than the screen and scrolled to the box`, strip.cw > strip.ww && strip.sl > 0 && strip.sel, strip);
    await shot(`${tag}-3-panel`);
    await tap('.ss-zoom [data-z="1"]');
    const z = await ev(`return document.querySelector('.ss-strip canvas').getBoundingClientRect().width`);
    check(`[${tag}] + zooms in`, z > strip.cw, { before: strip.cw, after: z });
    await tap('.ss-other');
    const all = await ev(`return document.querySelectorAll('.ss-all button').length`);
    check(`[${tag}] "Another move…" lists the legal moves`, all >= 5, all);
    await shot(`${tag}-4-others`);
    // pick the true move if it is offered, else the first candidate; confirm
    const want = truth[s.sel];
    const has = await ev(`return !!document.querySelector('.ss-all [data-san="${want}"]')`);
    await tap(has ? `.ss-all [data-san="${want}"]` : '.ss-cands button');
    const before = await st();
    await tap('.ss-ok', 600);
    s = await st();
    check(`[${tag}] Confirm fixes the move and goes on`, s.forced === 1 && s.line[before.sel] === (has ? want : s.line[before.sel]), { forced: s.forced, sel: s.sel, doubts: s.doubts });
    await shot(`${tag}-5-after`);
    if (s.sel != null) { await ev(`document.querySelector('.ss-dim').click()`); await sleep(300); }
  }
  // open the game
  const n = (await st()).n;
  await tap('.ss-open', 1200);
  const ana = await ev(`const app = await import('/js/app.js'); return { screen: app.activeScreen, gone: document.getElementById('scan-sheet').classList.contains('hidden'), plies: app.Analysis.tree.mainline ? app.Analysis.tree.mainline().length : document.querySelectorAll('#ana-moves .mv, .movelist .mv').length }`);
  check(`[${tag}] Open game goes to Analysis with the game`, ana.screen === 'analysis' && ana.gone, { ...ana, n });
  await shot(`${tag}-6-analysis`);
  check(`[${tag}] no page errors`, !errors.length, errors.slice(0, 5));
}

const bad = checks.filter(c => !c.ok);
console.log(`\n${checks.length - bad.length}/${checks.length} passed`);
chrome.kill(); server.close();
process.exit(bad.length ? 1 : 0);
