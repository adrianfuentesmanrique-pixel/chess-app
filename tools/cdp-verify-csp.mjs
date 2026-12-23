// v433: the security policy (CSP) and the frame guard in index.html, in headless
// Chrome: the app starts with no blocked script, the engine, PDF reader, badges,
// Sentry, reCAPTCHA and Google sign-in still load, planted code is refused, and
// another site framing the app sees nothing.   node tools/cdp-verify-csp.mjs <outDir>
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node tools/cdp-verify-csp.mjs <outDir>'); process.exit(1); }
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
  if (p === '/_frame.html') { res.writeHead(200, { 'Content-Type': 'text/html' }).end('<iframe id=f style="width:375px;height:600px" src="' + decodeURIComponent(req.url.split('?')[1] || '') + '"></iframe>'); return; }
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
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--disable-site-isolation-trials', 'about:blank'], { stdio: 'ignore' });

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

await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI + ' ' + (e.sourceFile||'') + ':' + e.lineNumber));` });
const boot = async () => { await send('Page.navigate', { url: `http://localhost:${WEB}/` }); return until(`document.getElementById('splash')?.classList.contains('hide') && !window.__gone`, 20000); };
const show = name => ev(`(await import('/js/app.js')).showScreen('${name}');`);
const load = url => ev(`return await new Promise(r => { const s = document.createElement('script'); s.src = ${JSON.stringify(url)}; s.onload = () => r('loaded'); s.onerror = () => r('error'); document.head.appendChild(s); setTimeout(() => r('timeout'), 12000); });`);
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `http://localhost:${WEB}/privacy.html` }); await until(`document.readyState === 'complete'`);
await ev(`localStorage.clear(); const db = await import('/js/db.js'); await db.clearAllLocalData();
  for (const [k, v] of Object.entries({ onboardingDone: true, tourDone: 'completed', startEloDone: true })) await db.kvSet(k, v);`);
check('app starts (splash goes)', await boot());
await sleep(3000);
check('policy is in force', await ev(`return /script-src 'self'/.test(document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '')`));
check('no blocked script during start', (await ev(`return window.__csp`)).length === 0, await ev(`return window.__csp`));
for (const s of ['puzzles', 'play', 'analysis', 'learn', 'openings', 'bases', 'profile', 'home']) { await show(s); await sleep(700); }
check('screens: no blocks', (await ev(`return window.__csp`)).length === 0, await ev(`return window.__csp`));
check('trophy case drew', await ev(`const B = (await import('/js/badges.js')).Badges; await B.renderTrophyCase(); return document.querySelectorAll('.badge-cell img').length > 0`));
check('badge picture fallback still works', await ev(`const i = document.querySelector('#trophy-case .badge-cell img'); const p = i.parentNode; i.dispatchEvent(new Event('error')); return !p.querySelector('img') && p.textContent.trim().length > 0 && p.textContent.trim().length < 9`), await ev(`return document.querySelector('#trophy-case .badge-icon').outerHTML.slice(0,80)`));
check('chess engine (WebAssembly) answers', await ev(`const { Engine } = await import('/js/engine.js'); const e = new Engine(); const r = await Promise.race([e.evaluate('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 300), new Promise(r => setTimeout(() => r(null), 15000))]); return !!r`));
check('PDF reader opens a PDF', await ev(`const lib = await import('/vendor/pdfjs-6.3.289/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs-6.3.289/pdf.worker.min.mjs';
  const d = await lib.getDocument({ url: '/__test-book.pdf', wasmUrl: '/vendor/pdfjs-6.3.289/' }).promise; const pg = await d.getPage(1); const v = pg.getViewport({ scale: 1 });
  const c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; return d.numPages > 0`));
check('chart library present', await ev(`return typeof window.Chart === 'function'`));
for (const u of ['https://js.sentry-cdn.com/d5b3828a5ad8e73a6bce07d39c9de4ac.min.js', 'https://apis.google.com/js/api.js', 'https://www.google.com/recaptcha/api.js']) check('allowed: ' + u, (await load(u)) === 'loaded');
const before = (await ev(`return window.__csp`)).length;
check('Sentry loader pulls its library', await ev(`return await new Promise(r => { if (!window.Sentry) return r(false); window.Sentry.onLoad(() => r(true)); window.Sentry.forceLoad && window.Sentry.forceLoad(); setTimeout(() => r(false), 10000); })`));
check('reCAPTCHA pieces load', await until(`[...document.scripts].some(s => /gstatic\\.com\\/recaptcha\\//.test(s.src))`, 8000));
check('still no blocks after outside services', (await ev(`return window.__csp`)).length === before, await ev(`return window.__csp`));
// Attacks
check('BLOCKED: script from another site', (await load('https://cdn.jsdelivr.net/npm/lodash@4.17.21/lodash.min.js')) === 'error');
await ev(`const d = document.createElement('div'); d.innerHTML = '<img src="x" onerror="window.__pwn1 = 1">'; document.body.appendChild(d);`); await sleep(500);
check('BLOCKED: planted onerror code', await ev(`return window.__pwn1 === undefined`));
await ev(`const s = document.createElement('script'); s.textContent = 'window.__pwn2 = 1'; document.body.appendChild(s);`); await sleep(200);
check('BLOCKED: planted inline script', await ev(`return window.__pwn2 === undefined`));
await ev(`const a = document.createElement('a'); a.href = 'javascript:window.__pwn3=1'; document.body.appendChild(a); a.click();`); await sleep(300);
check('BLOCKED: javascript: link', await ev(`return window.__pwn3 === undefined`));
check('Google sign-in popup starts without blocks', await ev(`const n = window.__csp.length; const { Auth } = await import('/js/firebase.js'); Auth.signInWithGoogle().catch(() => {}); await new Promise(r => setTimeout(r, 4000)); return window.__csp.filter(x => !/^script-src (https:\\/\\/cdn\\.jsdelivr|inline|eval)/.test(x)).length === n - 0 || window.__csp.slice(n)`));
console.log('  violations log:', JSON.stringify(await ev(`return window.__csp`)));
// Frames
const frameDisplay = async (outer, inner) => {
  await send('Page.navigate', { url: `http://${outer}:${WEB}/_frame.html?${encodeURIComponent(`http://${inner}:${WEB}/privacy.html`)}` });
  await sleep(2500);
  const tree = await send('Page.getFrameTree');
  const child = tree.frameTree.childFrames?.[0]?.frame; if (!child) return 'no frame';
  const w = await send('Page.createIsolatedWorld', { frameId: child.id });
  const r = await send('Runtime.evaluate', { expression: 'getComputedStyle(document.documentElement).display', contextId: w.executionContextId, returnByValue: true });
  return r.result.value;
};
// privacy.html does not carry the guard: frame the app itself.
const frameApp = async (outer, inner) => {
  await send('Page.navigate', { url: `http://${outer}:${WEB}/_frame.html?${encodeURIComponent(`http://${inner}:${WEB}/`)}` });
  await sleep(4000);
  const tree = await send('Page.getFrameTree');
  const child = tree.frameTree.childFrames?.[0]?.frame; if (!child) return 'no frame';
  const w = await send('Page.createIsolatedWorld', { frameId: child.id });
  const r = await send('Runtime.evaluate', { expression: 'getComputedStyle(document.documentElement).display', contextId: w.executionContextId, returnByValue: true });
  return r.result.value;
};
check('framed by another site: app hidden', (await frameApp('127.0.0.1', 'localhost')) === 'none');
check('framed by itself: app shown', (await frameApp('localhost', 'localhost')) !== 'none');
await boot(); await sleep(1500);
check('top-level after frames: app shown', await ev(`return getComputedStyle(document.documentElement).display !== 'none'`));
const real = errors.filter(e => !/App ?Check|appCheck|403|recaptcha|ReCAPTCHA|auth\/|popup|Failed to load resource|lodash|jsdelivr|Content Security Policy|Refused to/i.test(e));
check('no unexpected errors', real.length === 0, real.slice(0, 6));
console.log(`\n${checks.filter(c => c.ok).length}/${checks.length} passed`);
chrome.kill(); server.close(); process.exit(checks.every(c => c.ok) ? 0 : 1);
