// Training mode (js/awake.js, v401): Kael's question on opening, the switch in
// Settings, and the screen held on only with a board or a book open. Dev tool,
// not shipped. Headless Chrome over CDP with a stand-in navigator.wakeLock that
// counts; the real lock is checked on Android (dumpsys power).
//
//   node tools/cdp-verify-awake.mjs <outDir>
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node tools/cdp-verify-awake.mjs <outDir>'); process.exit(1); }
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 600);
const WEB = 9900 + Math.floor(Math.random() * 90);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-awake-'));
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

await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__held = 0; window.__asked = 0;
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__asked++; window.__held++;
    const l = new EventTarget(); l.release = async () => { if (!l.gone) { l.gone = true; window.__held--; l.dispatchEvent(new Event('release')); } }; window.__last = l; return l; } } });` });
const boot = async () => { await send('Page.navigate', { url: `http://localhost:${WEB}/` }); await until(`document.getElementById('splash')?.classList.contains('hide') && !window.__gone`, 15000); };
const held = n => until(`window.__held === ${n}`, 7000);
const show = name => ev(`(await import('/js/app.js')).showScreen('${name}');`);
for (const [lang, scheme] of [['es', 'dark'], ['en', 'light']]) {
  const tag = `${lang}-${scheme}`;
  console.log(`\n== ${tag} ==`);
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: `http://localhost:${WEB}/privacy.html` }); await until(`document.readyState === 'complete'`);
  await ev(`localStorage.clear(); localStorage.setItem('lang', '${lang}'); const db = await import('/js/db.js'); await db.clearAllLocalData();
    for (const [k, v] of Object.entries({ onboardingDone: true, tourDone: 'completed', startEloDone: true, colorMode: '${scheme}' })) await db.kvSet(k, v);`);
  await boot();
  check(`[${tag}] Kael asks on opening`, await until(`document.querySelector('.modal-box .kael-portrait')`, 20000), await ev(`return document.querySelector('.modal-box p')?.textContent`));
  await sleep(700); await shot(`${lang}-1-ask`);
  check(`[${tag}] nothing held before the answer`, await ev(`return window.__asked`) === 0);
  check(`[${tag}] Yes, tapped`, await tap('.modal-box .btn.primary', 800));
  check(`[${tag}] on Home nothing is held`, await ev(`return window.__held`) === 0 && await ev(`return (await (await import('/js/db.js')).kvGet('keepAwake'))`) === true);
  for (const s of ['analysis', 'puzzles', 'play', 'blind']) {
    await show(s); check(`[${tag}] held on ${s}`, await held(s === 'play' || s === 'blind' ? (await ev(`return (await import('/js/awake.js')).Awake.watching()`) ? 1 : 0) : 1), await ev(`return [(await import('/js/awake.js')).Awake.watching(), window.__held]`));
  }
  await show('profile'); check(`[${tag}] let go on Profile`, await held(0));
  await show('read');
  check(`[${tag}] the shelf does not hold it`, await held(0));
  await ev(`document.getElementById('read-reader').classList.remove('hidden');`);
  check(`[${tag}] an open book does`, await held(1));
  await ev(`document.getElementById('read-reader').classList.add('hidden');`);
  await show('analysis'); await held(1);
  await ev(`await window.__last.release();`);   // what the phone does when the app leaves the screen
  check(`[${tag}] taken again after the phone took it back`, await held(1));
  await ev(`const A = (await import('/js/awake.js')).Awake; A.touched = Date.now() - 31 * 60000; await A.sync();`);
  check(`[${tag}] let go after 30 minutes without a touch`, await held(0));
  await tap('#ana-board', 600);
  check(`[${tag}] a touch takes it again`, await held(1));
  await ev(`(await import('/js/app.js')).openSettings();`); await until(`document.querySelector('#set-awake')`);
  await ev(`document.querySelector('#set-awake').scrollIntoView({ block: 'center' });`); await sleep(300); await shot(`${lang}-2-settings`);
  check(`[${tag}] the switch is on`, await ev(`return document.querySelector('#set-awake input').checked`));
  check(`[${tag}] switched off, tapped`, await tap('#set-awake') && await held(0) && await ev(`return (await (await import('/js/db.js')).kvGet('keepAwake'))`) === false);
  check(`[${tag}] no sideways scroll`, await ev(`const b = document.querySelector('.modal-box'); return b.scrollWidth <= b.clientWidth`));
  await boot(); await sleep(8500);
  check(`[${tag}] answered: not asked again`, !(await ev(`return !!document.querySelector('.modal-box .kael-portrait')`)));
  await show('analysis'); await sleep(900);
  check(`[${tag}] off: never held`, await ev(`return window.__asked`) === 0);
}
console.log('\nERRORS', errors.filter(e => !/firebase|Firestore|AppCheck|app-check|403/i.test(e)));
console.log(`${checks.filter(c => c.ok).length} passed, ${checks.filter(c => !c.ok).length} failed`);
ws.close(); chrome.kill(); server.close(); process.exit(checks.some(c => !c.ok) ? 1 : 0);
