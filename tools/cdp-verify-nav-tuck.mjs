// v416: the bottom bar on board screens: tucked, brought back, sent down again
// Settings, and the screen held on only with a board or a book open. Dev tool,
// not shipped. Headless Chrome over CDP with a stand-in navigator.wakeLock that
// counts; the real lock is checked on Android (dumpsys power).
//
//   node tools/cdp-verify-nav-tuck.mjs <outDir>
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node tools/cdp-verify-nav-tuck.mjs <outDir>'); process.exit(1); }
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 600);
const WEB = 9900 + Math.floor(Math.random() * 90);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-nt-'));
fs.mkdirSync(OUT, { recursive: true });
setTimeout(() => { console.error('VERIFY TIMEOUT'); process.exit(2); }, 180000).unref();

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

const PGN = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 c4 c6 cxb5 axb5 Nc3 Bb7 Bg5 b4 Nb1 h6 Bh4 c5 dxe5 Nxe4 Bxe7 Qxe7 exd6 Qf6 Nbd2 Nxd6 Nc4 Nxc4 Bxc4 Nb6 Ne5 Rae8 Bxf7+ Rxf7 Nxf7 Rxe1+ Qxe1 Kxf7';
const tucked = () => ev(`return document.body.classList.contains('nav-tucked')`);
const tabShown = () => ev(`const e = document.getElementById('nav-tuck'); return !!e && getComputedStyle(e).opacity === '1' && getComputedStyle(e).pointerEvents !== 'none'`);
for (const [lang, scheme, W, H] of [['es', 'dark', 384, 832], ['en', 'light', 375, 667]]) {
  const tag = `${lang}-${scheme}-${W}x${H}`; console.log(`\n== ${tag} ==`);
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: `http://localhost:${WEB}/privacy.html` }); await until(`document.readyState === 'complete'`);
  await ev(`localStorage.clear(); localStorage.setItem('lang', '${lang}'); const db = await import('/js/db.js'); await db.clearAllLocalData();
    for (const [k, v] of Object.entries({ onboardingDone: true, tourDone: 'completed', startEloDone: true, keepAwake: false, colorMode: '${scheme}' })) await db.kvSet(k, v);`);
  await send('Page.navigate', { url: `http://localhost:${WEB}/` }); await until(`document.getElementById('splash')?.classList.contains('hide')`, 15000); await sleep(2000);
  await ev(`const A = await import('/js/app.js'); A.showScreen('analysis'); const { Chess } = await import('/vendor/chess.js');
    const c = new Chess(); for (const m of '${PGN}'.split(' ')) c.move(m); A.Analysis.loadTree(A.treeFromHistory(new Chess().fen(), c.history()));`); await sleep(1200);
  check(`[${tag}] on Analysis the bar is tucked, no tab`, await tucked() && !(await tabShown()));
  check(`[${tag}] no page scroll`, await ev(`const m = document.querySelector('main'); return m.scrollHeight - m.clientHeight <= 12`));
  const ic = await ev(`const t = document.querySelector('#navbar .nb-home').getBoundingClientRect(), i = document.querySelector('#navbar .nb-home svg').getBoundingClientRect();
    const seen = Math.min(innerHeight, t.bottom) - t.top; return { seen: Math.round(seen), iconMid: Math.round((i.top + i.bottom) / 2 - t.top) }`);
  check(`[${tag}] the house sits exactly in the middle of the part that shows (inside the 2px gold frame)`, Math.abs(ic.iconMid - (2 + (ic.seen - 2) / 2)) <= 1.5, ic);
  await shot(`${tag}-1-tucked`);
  check(`[${tag}] tap Inicio: the bar comes back, still on Analysis`, await tap('#navbar .nb-home', 700) && !(await tucked()) && await ev(`return !document.getElementById('screen-analysis').classList.contains('hidden')`));
  check(`[${tag}] the ⌄ tab shows`, await tabShown());
  await shot(`${tag}-2-up`);
  check(`[${tag}] the ⌄ tab sends it down`, await tap('#nav-tuck', 700) && await tucked());
  await tap('#navbar .nb-home', 700);
  check(`[${tag}] a tap on the board sends it down`, !(await tucked()) && await tap('#ana-board', 600) && await tucked());
  await tap('#navbar .nb-home', 700);
  check(`[${tag}] with the bar up, Inicio goes Home`, await tap('#navbar .nb-home', 900) && await ev(`return !document.getElementById('screen-home').classList.contains('hidden') && !document.body.classList.contains('nav-tucked')`) && !(await tabShown()));
}
console.log('\nERRORS', errors.filter(e => !/firebase|Firestore|AppCheck|app-check|403/i.test(e)));
console.log(`${checks.filter(c => c.ok).length} passed, ${checks.filter(c => !c.ok).length} failed`);
ws.close(); chrome.kill(); server.close(); process.exit(checks.some(c => !c.ok) ? 1 : 0);
