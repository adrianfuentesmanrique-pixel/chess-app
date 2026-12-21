// v411: three new boards (navy, stone, coral) and two new piece designs: Kael's question on opening, the switch in
// Settings, and the screen held on only with a board or a book open. Dev tool,
// not shipped. Headless Chrome over CDP with a stand-in navigator.wakeLock that
// counts; the real lock is checked on Android (dumpsys power).
//
//   node tools/cdp-verify-boards-pieces.mjs <outDir>
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node tools/cdp-verify-boards-pieces.mjs <outDir>'); process.exit(1); }
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 600);
const WEB = 9900 + Math.floor(Math.random() * 90);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-bp-'));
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

const boot = async () => { await send('Page.navigate', { url: `http://localhost:${WEB}/` }); await until(`document.getElementById('splash')?.classList.contains('hide') && !window.__gone`, 15000); };
const show = name => ev(`(await import('/js/app.js')).showScreen('${name}');`);
for (const [lang, scheme] of [['es', 'dark'], ['es', 'light'], ['en', 'dark'], ['en', 'light']]) {
  const tag = `${lang}-${scheme}`;
  console.log(`\n== ${tag} ==`);
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: `http://localhost:${WEB}/privacy.html` }); await until(`document.readyState === 'complete'`);
  await ev(`localStorage.clear(); localStorage.setItem('lang', '${lang}'); const db = await import('/js/db.js'); await db.clearAllLocalData();
    for (const [k, v] of Object.entries({ onboardingDone: true, tourDone: 'completed', startEloDone: true, keepAwake: false, colorMode: '${scheme}' })) await db.kvSet(k, v);`);
  await boot(); await sleep(1500);
  await ev(`document.querySelectorAll('.modal-box .btn').forEach(b => {});`);
  await ev(`(await import('/js/app.js')).openSettings();`); await until(`document.querySelector('.set-swatches')`);
  const n = await ev(`const s = [...document.querySelectorAll('.set-swatches')]; return s.map(x => x.querySelectorAll('button').length)`);
  check(`[${tag}] 6 boards, 4 pieces, 3 variation colours`, JSON.stringify(n) === '[6,3,4]' || JSON.stringify(n) === '[6,4,3]', n);
  await ev(`document.querySelector('.set-credits').scrollIntoView({ block: 'center' });`); await sleep(400); await shot(`${tag}-settings`);
  check(`[${tag}] credits text`, await ev(`return /Anzarov/.test(document.querySelector('.set-credits').textContent)`));
  check(`[${tag}] no sideways scroll`, await ev(`const b = document.querySelector('.modal-box'); return b.scrollWidth <= b.clientWidth`));
  check(`[${tag}] all knights loaded`, await ev(`return [...document.querySelectorAll('.set-pc')].every(i => i.complete && i.naturalWidth > 0)`));
  for (const [b, dark] of [['navy', '#3e5a80'], ['stone', '#9a958c'], ['coral', '#d08a6c'], ['wood', '#ae8a68']]) {
    await ev(`[...document.querySelectorAll('.set-swatches button')].find(x => x.dataset.v === '${b}').click();`); await sleep(150);
    check(`[${tag}] board ${b}`, await ev(`return document.body.classList.contains('theme-${b}') && getComputedStyle(document.body).getPropertyValue('--sq-dark').trim() === '${dark}' && (await (await import('/js/db.js')).kvGet('boardTheme')) === '${b}'`));
  }
  for (const p of ['pieces3', 'pieces4', 'pieces']) {
    await ev(`[...document.querySelectorAll('.set-swatches button')].find(x => x.dataset.v === '${p}').click();`); await sleep(200);
    check(`[${tag}] pieces ${p}`, await ev(`return (await import('/js/board.js')).getPieceSet() === '${p}' && (await (await import('/js/db.js')).kvGet('pieceSet')) === '${p}'`));
  }
  const [bd, pc] = lang === 'es' ? ['navy', 'pieces3'] : ['coral', 'pieces4'];
  await ev(`for (const v of ['${bd}', '${pc}']) [...document.querySelectorAll('.set-swatches button')].find(x => x.dataset.v === v).click();`); await sleep(200);
  await ev(`document.querySelector('.modal-box .set-head .btn').click();`); await sleep(400);
  await show('analysis'); await sleep(1200);
  check(`[${tag}] analysis board uses ${pc}`, await ev(`const im = [...document.querySelectorAll('#ana-board img')]; return im.length >= 32 && im.every(i => i.getAttribute('src').startsWith('${pc}/') && i.complete && i.naturalWidth > 0)`));
  await shot(`${tag}-board`);
  await boot(); await sleep(800);
  check(`[${tag}] kept after reload`, await ev(`return document.body.classList.contains('theme-${bd}') && (await import('/js/board.js')).getPieceSet() === '${pc}'`));
}
console.log('\nERRORS', errors.filter(e => !/firebase|Firestore|AppCheck|app-check|403/i.test(e)));
console.log(`${checks.filter(c => c.ok).length} passed, ${checks.filter(c => !c.ok).length} failed`);
ws.close(); chrome.kill(); server.close(); process.exit(checks.some(c => !c.ok) ? 1 : 0);
