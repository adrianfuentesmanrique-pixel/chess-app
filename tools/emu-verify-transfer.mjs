// Moving everything from Chrome (Android app 1.x) to the app's own storage
// (2.x), and the season's days through the account (v399, js/transfer.js).
// Dev tool, not shipped.
//
//   node tools/emu-verify-transfer.mjs <outDir>     about 1 minute
//
// Two origins stand for the two storages: http://localhost is "Chrome" with the
// old data, http://127.0.0.1 is "the app" (a stand-in window.CTCNative), empty.
// Firestore emulator, stand-in auth (?uid=). Nothing touches the real project.
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv.find((a, i) => i >= 2 && !a.startsWith('--'));
if (!OUT) { console.error('usage: node tools/emu-verify-transfer.mjs <outDir>'); process.exit(1); }

// ── Outer half: start the emulator and run this same file inside it ───────
if (!process.argv.includes('--inner')) {
  const dirs = ['C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java', 'C:\\Program Files\\Microsoft'];
  let jdk = process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', 'java.exe')) ? process.env.JAVA_HOME : null;
  if (!jdk) {
    const found = [];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        const m = /^jdk-(\d+)/.exec(name);
        if (m && Number(m[1]) >= 11 && fs.existsSync(path.join(dir, name, 'bin', 'java.exe'))) found.push([Number(m[1]), path.join(dir, name)]);
      }
    }
    found.sort((a, b) => b[0] - a[0]);
    jdk = found[0]?.[1] ?? null;
  }
  if (!jdk) { console.error('No Java 11+ found; the Firestore emulator needs it (see tests/run-rules-tests.mjs).'); process.exit(1); }
  const res = spawnSync('npx',
    ['firebase', 'emulators:exec', '--only', 'firestore', '--project', 'chess-training-center',
      `"node tools/emu-verify-transfer.mjs ${JSON.stringify(path.resolve(OUT)).slice(1, -1).replace(/\\\\/g, '/')} --inner"`],
    { cwd: ROOT, stdio: 'inherit', shell: true, env: { ...process.env, JAVA_HOME: jdk, PATH: `${path.join(jdk, 'bin')};${process.env.PATH}` } });
  process.exit(res.status ?? 1);
}

// ── Inner half ────────────────────────────────────────────────────────────
const EMU = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const [EMU_HOST, EMU_PORT] = EMU.split(':');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 600);
const WEB = 9900 + Math.floor(Math.random() * 90);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-transfer-'));
fs.mkdirSync(OUT, { recursive: true });
setTimeout(() => { console.error('VERIFY TIMEOUT'); process.exit(2); }, 300000).unref();

const SDK = '/vendor/firebase-10.14.1/';
const UID = `new URLSearchParams(location.search).get('uid')`;
const SHIMS = {
  [SDK + 'firebase-firestore.js']: `
    export * from './firebase-firestore.real.js';
    import { getFirestore as real, connectFirestoreEmulator } from './firebase-firestore.real.js';
    export function getFirestore(app) {
      const f = real(app);
      const uid = ${UID};
      connectFirestoreEmulator(f, '${EMU_HOST}', ${EMU_PORT}, uid ? { mockUserToken: { sub: uid } } : {});
      return f;
    }`,
  [SDK + 'firebase-auth.js']: `
    const no = () => { throw new Error('auth is a stand-in here'); };
    const uid = ${UID};
    const user = uid => ({ uid, email: uid + '@example.test', displayName: uid, providerData: [{ providerId: 'password' }] });
    const auth = { currentUser: uid ? user(uid) : null };
    const cbs = [];
    export function getAuth() { return auth; }
    export function onAuthStateChanged(a, cb) { cbs.push(cb); setTimeout(() => cb(auth.currentUser), 0); return () => {}; }
    export async function signOut() { auth.currentUser = null; window.__signedOut = (window.__signedOut || 0) + 1; for (const cb of cbs) cb(null); }
    export class GoogleAuthProvider {}
    export function connectAuthEmulator() {}
    export const EmailAuthProvider = { credential: no };
    export const signInWithPopup = no, signInWithCredential = no, createUserWithEmailAndPassword = no,
      signInWithEmailAndPassword = no, updateProfile = no, deleteUser = no,
      reauthenticateWithPopup = no, reauthenticateWithCredential = no;`,
  [SDK + 'firebase-app-check.js']: `
    export function initializeAppCheck() {}
    export class ReCaptchaV3Provider {}`,
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  if (SHIMS[p]) { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' }); res.end(SHIMS[p]); return; }
  if (p === '/sw.js') { res.writeHead(404).end(); return; }
  if (p === SDK + 'firebase-firestore.real.js') p = SDK + 'firebase-firestore.js';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
});
await new Promise(r => server.listen(WEB, '127.0.0.1', r));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const req = (url, method = 'GET') => new Promise((res, rej) => {
  http.request(url, { method }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))); }).on('error', rej).end();
});

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });
for (let i = 0; i < 40; i++) { try { await req(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(250); } }

const errors = [];
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  ok ? pass++ : fail++;
  console.log((ok ? '  PASS ' : '  FAIL ') + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : ''));
};

const target = await req(`http://127.0.0.1:${PORT}/json/new?about:blank`, 'PUT');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.on('open', r));
let n = 0;
const pending = new Map();
ws.on('message', raw => {
  const msg = JSON.parse(raw);
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    errors.push('EXC ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push('CON ' + msg.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  }
});
const send = (method, params = {}) => { const id = ++n; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { res, rej })); };
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: `(async()=>{ ${expr} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 900));
  return r.result.value;
};
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
};

// The emulator's REST API with the owner token: seeds and reads past the rules.
const DOCS = `http://${EMU}/v1/projects/chess-training-center/databases/(default)/documents/`;
const rest = (p, method = 'GET', body) => new Promise((res, rej) => {
  const r = http.request(DOCS + p, { method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } }, x => {
    let d = ''; x.on('data', c => d += c); x.on('end', () => res(d ? JSON.parse(d) : {}));
  });
  r.on('error', rej); if (body) r.write(JSON.stringify(body)); r.end();
});
const put = (p, obj) => rest(p, 'PATCH', { fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, { stringValue: v }])) });
const field = async (p, k) => (await rest(p)).fields?.[k]?.stringValue ?? null;


const OLD = `http://localhost:${WEB}/`, APP = `http://127.0.0.1:${WEB}/`;
const until = async (expr, ms = 15000) => { for (const t0 = Date.now(); Date.now() - t0 < ms;) { try { if (await ev(`return !!(${expr});`)) return true; } catch {} await sleep(100); } return false; };
const tap = async sel => {
  const pt = await ev(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    return { x, y, w: r.width, h: r.height, top: hit === e || e.contains(hit) };`);
  if (!pt?.top) return false;
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await sleep(350); return pt;
};
// The last button-like thing with this label (i18n key) gets a class to tap by.
const mark = (key, cls) => ev(`const { t } = await import('/js/i18n.js'); const e = [...document.querySelectorAll('.modal-box button')].find(b => b.textContent.includes(t('${key}'))); document.querySelectorAll('.${cls}').forEach(x => x.classList.remove('${cls}')); e?.classList.add('${cls}'); return !!e;`);
const tapKey = async key => await mark(key, 'zz-tap') && tap('.zz-tap');
const go = async url => { await send('Page.navigate', { url }); await until(`document.readyState === 'complete' && document.getElementById('splash')?.classList.contains('hide')`); };
const today = new Date(), dstr = n => { const d = new Date(today); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const day = ok => ({ puzzle: { n: ok, ok, miss: 0, draw: 0 } });
const oldLog = { [dstr(3)]: day(20), [dstr(2)]: day(22), [dstr(1)]: day(25), [dstr(0)]: day(9) };
const accountLog = async uid => { const f = (await rest('users/' + uid)).fields?.activityLog?.mapValue?.fields || {}; return Object.fromEntries(Object.entries(f).map(([d, v]) => [d, +v.mapValue.fields.puzzle.mapValue.fields.ok.integerValue])); };
const dl = path.join(OUT, 'dl'); fs.rmSync(dl, { recursive: true, force: true }); fs.mkdirSync(dl, { recursive: true });
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: path.resolve(dl) }).catch(() => send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: path.resolve(dl) }));
await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.hostname === '127.0.0.1') { window.__opened = [];
  window.CTCNative = new Proxy({ openExternal: u => window.__opened.push(u), takeIncomingFile: () => '',
    saveBegin: n => { window.__big = { n, p: [], end: null }; return true; },
    saveChunk: b => { if (window.__full && window.__big.p.length) return false; window.__big.p.push(Uint8Array.from(atob(b), c => c.charCodeAt(0))); return true; },
    saveEnd: ok => { window.__big.end = ok; return ok; }, shareSaved: () => { window.__shared = true; return true; }, notifyPermission: () => 'denied', info: () => '{}' }, { get: (o, k) => o[k] || (() => {}) }); }` });
await send('Page.setInterceptFileChooserDialog', { enabled: true });
let chooser = null;
ws.on('message', raw => { const m = JSON.parse(raw); if (m.method === 'Page.fileChooserOpened') chooser = m.params; });

for (const [lang, mode, uid] of [['es', 'dark', 'ana'], ['en', 'light', null]]) {
  const tag = `${lang}-${mode}${uid ? '' : ' no account'}`, q = uid ? '?uid=' + uid + '&' : '?';
  console.log(`\n── ${tag} ──`);
  if (uid) await put('users/' + uid, { username: 'Ana', profileName: 'Ana' });
  for (const o of [OLD, APP]) {
    await send('Page.navigate', { url: o + 'privacy.html' }); await until(`document.readyState === 'complete'`);
    await ev(`localStorage.clear(); localStorage.setItem('lang', '${lang}'); const db = await import('/js/db.js'); await db.clearAllLocalData();
      for (const [k, v] of Object.entries({ onboardingDone: true, tourDone: 'completed', colorMode: '${mode}', startEloDone: true, keepAwake: false, remindInvite: { never: true } })) await db.kvSet(k, v);`);
  }
  // The old data, in "Chrome". The book is 3 MB of noise after a PDF header.
  await send('Page.navigate', { url: OLD + 'privacy.html' }); await until(`document.readyState === 'complete'`);
  const sum = await ev(`const db = await import('/js/db.js');
    const a = await db.createBase('Mis torneos'), b = await db.createBase('${lang === 'es' ? 'Mis partidas' : 'My games'}');
    await db.addGamesBatch(Array.from({ length: 700 }, (_, i) => ({ baseId: a, white: 'W' + i, black: 'B', event: '', date: '2026.01.01', result: '1-0', pgn: '1. e4 e5 ' + i, updatedAt: 1 })));
    await db.addGame({ baseId: b, white: 'Ñandú', black: 'Z', event: '', date: '', result: '*', pgn: '1. d4', updatedAt: 1 });
    const fav = (await db.listGames(a)).find(g => g.white === 'W42').id;
    await db.kvSet('favGames', [String(fav)]); await db.kvSet('baseLooks', { [a]: { c: '#123456', i: '♞' } });
    await db.kvSet('readFolders', [{ id: 'f1', name: 'Finales', c: '#123', i: '📘' }]);
    const bytes = new Uint8Array(3e6); for (let i = 0; i < bytes.length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536)); bytes.set(new TextEncoder().encode('%PDF-1.4'));
    await db.addBook({ name: 'Silman', blob: new Blob([bytes], { type: 'application/pdf' }), size: bytes.length, cover: null, pageCount: 300, page: 77, addedAt: 1, openedAt: 2, folder: 'f1' });
    await db.addHistoryGame({ playedAt: 5, pgn: '1. c4', outcome: 'win', playerColor: 'w', level: 2, opening: '' });
    await db.kvSet('activityLog', ${JSON.stringify(oldLog)}); await db.kvSet('guessBest', { g1: 80 }); await db.kvSet('puzzleMistakes', [{ id: 'p1' }]);
    localStorage.setItem('ctc-lichess-token', 'SECRET');
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].join();`);

  if (uid) {
    // The app first, as Adrian's phone: it trained today before the old data was found.
    await go(APP + q);
    await ev(`const { logActivity } = await import('/js/activity-log.js'); await logActivity('puzzle', { ok: true });
      const { Auth } = await import('/js/firebase.js'); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); return Auth.user?.uid;`);
    for (let i = 0; i < 50 && !(await accountLog(uid))[dstr(0)]; i++) await sleep(100);
    check(`[${tag}] a day played in the app reaches the account`, (await accountLog(uid))[dstr(0)] === 1, await accountLog(uid));
  }
  await go(OLD + q + 'backup=1');
  check(`[${tag}] Chrome: the sheet says what is there`, await until(`document.querySelector('.tr-found')`), await ev(`return document.querySelector('.tr-found')?.textContent`));
  await shot(`${lang}-1-chrome`);
  check(`[${tag}] Save everything, tapped`, !!(await tapKey('tr_save_btn')));
  let file = null;
  for (let i = 0; i < 100 && !file; i++) { file = fs.readdirSync(dl).find(f => f.endsWith('.ctc')); await sleep(100); }
  await until(`!document.querySelector('.modal-box .big:disabled')`); await shot(`${lang}-2-saved`);
  check(`[${tag}] the file is there`, !!file, file && [file, fs.statSync(path.join(dl, file)).size]);
  const full = path.resolve(dl, `${lang}.ctc`); fs.renameSync(path.join(dl, file), full);
  check(`[${tag}] no Lichess key in the file`, !fs.readFileSync(full).includes('SECRET'));
  if (uid) {
    for (let i = 0; i < 80 && (await accountLog(uid))[dstr(3)] !== 20; i++) await sleep(100);
    const l = await accountLog(uid);
    check(`[${tag}] opening it in Chrome sends the season days to the account`, l[dstr(3)] === 20 && l[dstr(1)] === 25 && l[dstr(0)] === 9, l);
  }

  await go(APP + q);
  if (uid) check(`[${tag}] the app gets those days from the account`, await until(`(await (await import('/js/db.js')).kvGet('activityLog', {}))['${dstr(2)}']?.puzzle.ok === 22`));
  check(`[${tag}] Home shows the card`, await until(`document.querySelector('#home-move:not(.hidden) .btn')`));
  await ev(`document.querySelectorAll('.modal-back,.badge-card').forEach(e => e.remove()); document.getElementById('home-move').scrollIntoView({ block: 'center' });`);
  await shot(`${lang}-3-home`);
  const b = await tap('#home-move .btn');
  check(`[${tag}] its button opens the steps`, b && await until(`document.querySelector('.tr-steps')`), b && [b.w, b.h]);
  await shot(`${lang}-4-steps`);
  await tapKey('tr_open_chrome');
  check(`[${tag}] Open Chrome asks for Chrome`, (await ev(`return window.__opened`))[0] === 'googlechrome://navigate?url=https://chesstrainingcenter.app/?backup=1');
  check(`[${tag}] no sideways scroll`, await ev(`return document.documentElement.scrollWidth <= 375 && document.querySelector('.modal-box').scrollWidth <= document.querySelector('.modal-box').clientWidth`));
  const bring = async () => {
    chooser = null; await tapKey('tr_pick');
    for (let i = 0; i < 40 && !chooser; i++) await sleep(100);
    await send('DOM.setFileInputFiles', { files: [full], backendNodeId: chooser.backendNodeId });
    return until(`[...document.querySelectorAll('.tr-sheet h3')].some(h => h.textContent === (document.documentElement.lang, '${lang === 'es' ? 'Listo' : 'Done'}'))`, 20000);
  };
  check(`[${tag}] the file comes in`, await bring(), await ev(`return document.querySelector('.tr-sheet .tr-found')?.textContent`));
  await shot(`${lang}-5-done`);
  await ev(`window.__old = true`); await tapKey('tr_done_btn');
  check(`[${tag}] the app starts again by itself`, await until(`!window.__old`, 6000));
  await until(`document.readyState === 'complete' && document.getElementById('splash')?.classList.contains('hide')`);
  const got = await ev(`const db = await import('/js/db.js');
    const bases = await db.listBases(), a = bases.find(b => b.name === 'Mis torneos'), s = await db.listBookSummaries(), bk = s[0] && await db.getBook(s[0].id);
    const fav = (await db.kvGet('favGames', [])).map(Number), log = await db.kvGet('activityLog', {});
    return { bases: bases.map(b => b.name + ':' + b.count).sort(), fav: fav.length === 1 && (await db.getGame(fav[0]))?.white, look: (await db.kvGet('baseLooks', {}))[a?.id]?.i,
      page: s[0]?.page, folder: s[0]?.folder, folders: (await db.kvGet('readFolders', [])).length, hist: (await db.allHistoryGames()).length, guess: (await db.kvGet('guessBest', {})).g1, miss: (await db.kvGet('puzzleMistakes', [])).length,
      days: Object.values(log).map(d => d.puzzle?.ok), books: s.length, sha: bk && [...new Uint8Array(await crypto.subtle.digest('SHA-256', await bk.blob.arrayBuffer()))].join(), token: localStorage.getItem('ctc-lichess-token') };`);
  const { sha, ...see } = got;
  check(`[${tag}] everything is back`, JSON.stringify(got.bases) === JSON.stringify(['Mis torneos:700', (lang === 'es' ? 'Mis partidas' : 'My games') + ':1'].sort()) && got.fav === 'W42' && got.look === '♞' && got.page === 77 && got.folder === 'f1'
    && got.folders === 1 && got.hist === 1 && got.guess === 80 && got.miss === 1 && got.days.filter(x => x >= 20).length === 3 && got.token === null, see);
  check(`[${tag}] the book is the same, byte for byte`, sha === sum);
  const season = await ev(`const { Challenges } = await import('/js/challenges.js'); const { CHALLENGES } = await import('/js/challenge-rules.js'); const c = CHALLENGES.find(c => c.id === 'inv_20'); return c && c.val(await Challenges.gather());`).catch(e => String(e).slice(0, 200));
  console.log('  info: "20 puzzles a day" counts', season, '(days inside the winter season only)');
  check(`[${tag}] the card has left Home`, await ev(`return document.getElementById('home-move').classList.contains('hidden')`));
  // 2.0.2: the app itself saves everything, in pieces.
  const openLimits = () => ev(`document.querySelectorAll('.modal-back,.badge-card').forEach(e => e.remove()); document.getElementById('profile-limits-btn').click();`);
  await openLimits(); await sleep(300);
  check(`[${tag}] the app offers Save everything`, await tapKey('tr_save_btn') && await until(`document.querySelector('.tr-sheet .tr-found')`));
  await sleep(300); await ev(`window.__full = true`); await tapKey('tr_save_btn');
  check(`[${tag}] a full phone: told, and the half file is taken away`, await until(`window.__big?.end === false`) && await until(`!document.querySelector('.tr-sheet .big:disabled')`));
  await ev(`window.__full = false`); await tapKey('tr_save_btn');
  check(`[${tag}] saved from the app`, await until(`window.__big?.end === true`, 20000), await ev(`return [window.__big.n, window.__big.p.length]`));
  await sleep(300); await shot(`${lang}-6-app-saved`);
  const inApp = await ev(`const R = await import('/js/transfer-rules.js'); const { parts } = await R.unpackFile(new Blob(window.__big.p)); const b = parts.find(p => p.kind === 'book');
    return { sha: [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.blob.arrayBuffer()))].join(), page: b.meta.page, games: (await Promise.all(parts.filter(p => p.kind === 'base').map(async p => JSON.parse(await p.blob.text()).length))).reduce((a, c) => a + c, 0) };`);
  check(`[${tag}] that file holds it all`, inApp.sha === sum && inApp.page === 77 && inApp.games === 701, inApp.games);
  check(`[${tag}] Send to Drive, tapped`, await tapKey('tr_share') && await ev(`return window.__shared === true`));
  // The same file again brings nothing twice.
  await ev(`document.querySelectorAll('.modal-back,.badge-card').forEach(e => e.remove()); (await import('/js/transfer.js')).openMoveSheet();`);
  await bring();
  const again = await ev(`const db = await import('/js/db.js'); return [(await db.listBases()).reduce((n, b) => n + b.count, 0), (await db.listBookSummaries()).length, (await db.allHistoryGames()).length, document.querySelector('.tr-sheet .tr-found')?.textContent]`);
  check(`[${tag}] the same file twice adds nothing`, again[0] === 701 && again[1] === 1 && again[2] === 1, again);
  fs.writeFileSync(full, fs.readFileSync(full).subarray(0, 100000));
  await ev(`document.querySelectorAll('.modal-back').forEach(e => e.remove()); (await import('/js/transfer.js')).openMoveSheet();`);
  chooser = null; await tapKey('tr_pick'); for (let i = 0; i < 40 && !chooser; i++) await sleep(100);
  await send('DOM.setFileInputFiles', { files: [full], backendNodeId: chooser.backendNodeId });
  check(`[${tag}] a cut file is refused with a reason`, await until(`/incomplet/.test(document.querySelector('.tr-sheet .hint')?.textContent)`));
  await go(APP + q);
  check(`[${tag}] the carousel has no removed card`, await ev(`const { NEWS } = await import('/js/new-features.js'); return NEWS.map(n => n.id).join() === 'season_invierno,rewards,scan,minigames,egrush,torneos';`));
}
console.log('\nERRORS', errors.filter(e => !/transfer\] restore/.test(e)));
console.log(`\n${pass} passed, ${fail} failed`);
ws.close(); chrome.kill(); server.close();
process.exit(fail ? 1 : 0);
