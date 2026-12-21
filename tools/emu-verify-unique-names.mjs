// Unique usernames and the emoji after the name (2026-12-21). Dev tool, not
// shipped.
//
//   node tools/emu-verify-unique-names.mjs <outDir>     about 3 minutes
//
// Same set-up as tools/emu-verify-username.mjs (Firestore emulator with the
// real rules, stand-in auth signing in as ?uid=). Seeds:
//   old  "Zugzwang", reserved in /usernames  -> not asked
//   dup  "zugzwang" too, registered later    -> asked to rename; typing
//        "ZUGZWANG" says it exists and offers free names; a new name is
//        claimed, the old one stays the other player's
//   q    "?"                                 -> asked (the not-valid wording)
//   new  no name                              -> the complete-profile dialog,
//        with the live check
// Then, as old: the emoji picker (CTC, emoji, flags), a flag chosen, shown in
// Profile, on the public leaderboard doc and in the leaderboard list.
// Local emulator only. Nothing here touches the real project.
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv.find((a, i) => i >= 2 && !a.startsWith('--'));
if (!OUT) { console.error('usage: node tools/emu-verify-unique-names.mjs <outDir>'); process.exit(1); }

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
      `"node tools/emu-verify-unique-names.mjs ${JSON.stringify(path.resolve(OUT)).slice(1, -1).replace(/\\\\/g, '/')} --inner"`],
    { cwd: ROOT, stdio: 'inherit', shell: true, env: { ...process.env, JAVA_HOME: jdk, PATH: `${path.join(jdk, 'bin')};${process.env.PATH}` } });
  process.exit(res.status ?? 1);
}

// ── Inner half ────────────────────────────────────────────────────────────
const EMU = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const [EMU_HOST, EMU_PORT] = EMU.split(':');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 600);
const WEB = 9900 + Math.floor(Math.random() * 90);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-uniq-'));
fs.mkdirSync(OUT, { recursive: true });
setTimeout(() => { console.error('VERIFY TIMEOUT'); process.exit(2); }, 900000).unref();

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
    export const signInWithPopup = no, createUserWithEmailAndPassword = no,
      signInWithEmailAndPassword = no, updateProfile = no, deleteUser = no,
      reauthenticateWithPopup = no, reauthenticateWithCredential = no, signInWithCredential = no;`,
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


const num = (k, v) => ({ [k]: { integerValue: String(v) } });
async function seed() {
  for (const p of ['usernames/zugzwang', 'usernames/nuevo_rey', 'usernames/peon_dorado', 'users/old', 'users/dup', 'users/q', 'users/new',
    'leaderboard/old', 'leaderboard/dup', 'leaderboard/q', 'leaderboard/new']) await rest(p, 'DELETE');
  await put('usernames/zugzwang', { uid: 'old' });
  await put('users/old', { username: 'Zugzwang', profileName: 'Zugzwang' });
  await rest('leaderboard/old', 'PATCH', { fields: { username: { stringValue: 'Zugzwang' }, profileName: { stringValue: 'Zugzwang' },
    usernameLower: { stringValue: 'zugzwang' }, ...num('puzzleElo', 1650) } });
  await put('users/dup', { username: 'zugzwang', profileName: 'zugzwang' });
  await rest('leaderboard/dup', 'PATCH', { fields: { username: { stringValue: 'zugzwang' }, profileName: { stringValue: 'zugzwang' },
    usernameLower: { stringValue: 'zugzwang' }, ...num('puzzleElo', 1500) } });
  await put('users/q', { username: '?', profileName: '?' });
  await put('users/new', { firstName: 'Nina' });
}

async function open(uid, lang, scheme) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB}/` });
  await sleep(1200);
  await ev(`localStorage.setItem('lang', '${lang}'); localStorage.setItem('tourDone', '1');
    const db = await import('/js/db.js'); await db.clearSyncedProfileData(); await db.kvSet('onboardingDone', true);
    await db.kvSet('colorMode', '${scheme}');`);
  await send('Page.navigate', { url: `http://127.0.0.1:${WEB}/?uid=${uid}` });
  for (let i = 0; i < 60 && await ev(`return document.readyState`) !== 'complete'; i++) await sleep(100);
  await sleep(4000);
  return ev(`const { t } = await import('/js/i18n.js');
    const hs = [...document.querySelectorAll('.modal-box h3')].map(h => h.textContent);
    return { complete: hs.includes(t('complete_profile_title')), rename: hs.includes(t('rename_title')),
      hint: document.querySelector('.modal-box .hint')?.textContent || '',
      dbg: await (async () => { const F = await import('/js/firebase.js'); const db = await import('/js/db.js');
        return { nr: F.Auth.needsRename, kv: await db.kvGet('username', null), st: await F.usernameStatus(await db.kvGet('username', '') || 'x') }; })() };`);
}
const typeName = async v => { await ev(`const i = document.querySelector('.un-field input'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input'));`); await sleep(2600); };
const fieldState = () => ev(`const w = document.querySelector('.un-field'); return { st: w.dataset.state, msg: w.querySelector('.un-msg').textContent, chips: [...w.querySelectorAll('.un-chip')].map(c => c.textContent) };`);

const COMBOS = [['es', 'light'], ['en', 'dark'], ['es', 'dark'], ['en', 'light']];
for (const [lang, scheme] of COMBOS) {
  const tag = `${lang}-${scheme}`;
  console.log(`\n── ${tag} ──`);
  await seed();
  const o = await open('old', lang, scheme);
  check(`[${tag}] old: first holder of the name -> not asked`, !o.complete && !o.rename, o);

  const d = await open('dup', lang, scheme);
  check(`[${tag}] dup: same name, later -> asked to rename`, d.rename && /zugzwang/i.test(d.hint), d);
  await shot(`rename-${tag}`);
  await typeName('ZUGZWANG');
  const tk = await fieldState();
  check(`[${tag}] dup: "ZUGZWANG" -> already exists, free suggestions`, tk.st === 'taken' && tk.chips.length >= 1, tk);
  await shot(`rename-taken-${tag}`);
  await typeName('a b');
  const iv = await fieldState();
  check(`[${tag}] dup: "a b" -> not valid`, iv.st === 'invalid', iv);
  await typeName('Nuevo_Rey');
  const fr = await fieldState();
  check(`[${tag}] dup: "Nuevo_Rey" -> available`, fr.st === 'free', fr);
  await shot(`rename-free-${tag}`);
  await ev(`[...document.querySelectorAll('.modal-box .btn.primary')].pop().click();`);
  await sleep(3000);
  const gone = await ev(`return !document.querySelector('.un-field');`);
  check(`[${tag}] dup: saved, dialog closed`, gone);
  check(`[${tag}] dup: /usernames/nuevo_rey is dup's`, await field('usernames/nuevo_rey', 'uid') === 'dup');
  check(`[${tag}] dup: account and leaderboard carry the new name`, await field('users/dup', 'username') === 'Nuevo_Rey'
    && await field('leaderboard/dup', 'usernameLower') === 'nuevo_rey' && await field('leaderboard/dup', 'profileName') === 'Nuevo_Rey');
  check(`[${tag}] dup: "zugzwang" still old's`, await field('usernames/zugzwang', 'uid') === 'old');
  const d2 = await open('dup', lang, scheme);
  check(`[${tag}] dup: next open -> not asked again`, !d2.rename && !d2.complete, d2);

  const q = await open('q', lang, scheme);
  check(`[${tag}] q: "?" -> asked, the not-valid wording`, q.rename && q.hint.includes('3'), q);
  await shot(`rename-invalid-${tag}`);

  const nw = await open('new', lang, scheme);
  check(`[${tag}] new: no name -> complete-profile dialog`, nw.complete, nw);
  await typeName('zugzwang');
  const nt = await fieldState();
  check(`[${tag}] new: "zugzwang" -> already exists`, nt.st === 'taken', nt);
  await shot(`complete-taken-${tag}`);
  await typeName('Peon_Dorado');
  await ev(`[...document.querySelectorAll('.modal-box .btn.primary')].pop().click();`);
  await sleep(3000);
  check(`[${tag}] new: claimed "peon_dorado"`, await field('usernames/peon_dorado', 'uid') === 'new' && await field('users/new', 'username') === 'Peon_Dorado');

  // The emoji, as old: the third tab of the edit window (the pencil on the icon).
  const openEmoTab = async () => {
    await ev(`document.getElementById('profile-edit-btn').click();`); await sleep(900);
    await ev(`document.querySelector('.pe-seg [data-p="2"]').click();`); await sleep(900);
  };
  const closeEdit = async () => { await ev(`document.querySelector('.pe-done').click();`); await sleep(1500); };
  await open('old', lang, scheme);
  await ev(`const app = await import('/js/app.js'); app.showScreen('profile');`);
  await sleep(1500);
  await openEmoTab();
  const tabOn = await ev(`return document.querySelector('.pe-seg [data-p="2"]').classList.contains('on') && !!document.querySelector('.pe-emo .emo-cell')`);
  check(`[${tag}] edit window: the Emoji tab opens with the chooser`, tabOn);
  await shot(`emoji-ctc-${tag}`);
  await ev(`document.querySelector('.emo-tabs [data-tab=emoji]').click();`); await sleep(300);
  await shot(`emoji-emoji-${tag}`);
  await ev(`document.querySelector('.emo-tabs [data-tab=flags]').click();`); await sleep(300);
  const nflags = await ev(`return document.querySelectorAll('.pe-emo .emo-cell').length`);
  check(`[${tag}] picker: every flag (>= 240)`, nflags >= 240, nflags);
  await ev(`document.querySelector('.emo-cell[data-v="🇵🇪"]').click();`); await sleep(1200);
  const now = await ev(`return document.querySelector('.pe-emo-name').textContent`);
  check(`[${tag}] edit window: the preview shows the flag at once`, now.endsWith('🇵🇪'), now);
  await shot(`emoji-flags-${tag}`);
  await ev(`const k = document.querySelector('.emo-kb input'); k.value = '🔥🔥'; k.dispatchEvent(new Event('input'));`); await sleep(300);
  const still = await ev(`return [document.querySelector('.emo-cell.on')?.dataset.v, document.querySelector('.emo-err').textContent]`);
  check(`[${tag}] picker: two emoji typed -> not taken, says why`, still[0] === '🇵🇪' && !!still[1], still);
  await ev(`const k = document.querySelector('.emo-kb input'); k.value = '';`);
  await closeEdit();
  const shown = await ev(`return document.getElementById('profile-name-emo').textContent`);
  check(`[${tag}] profile: the flag after the name`, shown === '🇵🇪', shown);
  check(`[${tag}] no separate emoji button any more`, await ev(`return !document.getElementById('profile-emoji-btn')`));
  check(`[${tag}] leaderboard doc: nameEmoji published`, await field('leaderboard/old', 'nameEmoji') === '🇵🇪');
  await shot(`profile-after-${tag}`);
  await ev(`const { Leaderboard } = await import('/js/leaderboard.js'); await Leaderboard.open();`);
  await sleep(2500);
  const row = await ev(`return [...document.querySelectorAll('.lb-pod-name, .lb-name')].map(e => e.textContent).join(' | ')`);
  check(`[${tag}] leaderboard: the flag next to the name`, row.includes('Zugzwang🇵🇪'), row);
  await shot(`leaderboard-${tag}`);
  // a CTC picture, then removed
  const pic = scheme === 'dark' ? 'logo' : 'wN', picSrc = pic === 'logo' ? 'icons/icon-192.png' : 'pieces/wN.svg';
  await ev(`const app = await import('/js/app.js'); app.showScreen('profile');`); await sleep(800);
  await openEmoTab();
  await ev(`document.querySelector('.emo-tabs [data-tab=ctc]').click(); document.querySelector('.emo-cell[data-v="ctc:${pic}"]').click();`);
  await sleep(1000);
  await shot(`emoji-picked-${tag}`);
  await closeEdit();
  const img = await ev(`return document.querySelector('#profile-name-emo img')?.getAttribute('src')`);
  check(`[${tag}] profile: a CTC picture shows as an image`, img === picSrc, img);
  await shot(`profile-ctc-${tag}`);
  check(`[${tag}] leaderboard doc: ctc:${pic}`, await field('leaderboard/old', 'nameEmoji') === 'ctc:' + pic);
  await openEmoTab();
  await ev(`document.querySelector('.emo-rm').click();`); await sleep(800);
  await closeEdit();
  check(`[${tag}] removed: gone from Profile and the public doc`, await ev(`return document.getElementById('profile-name-emo').innerHTML === ''`)
    && await field('leaderboard/old', 'nameEmoji') === null);
}
const real = errors.filter(e => !/App Check|appCheck|403|permission|Missing or insufficient/i.test(e));
console.log('\nerrors:', real.length ? real : 'none');
const perm = errors.filter(e => /permission|Missing or insufficient/i.test(e));
console.log('permission errors:', perm.length ? perm : 'none');
console.log(fail ? `\n${fail} FAILED, ${pass} passed` : `\nALL ${pass} PASS`);
chrome.kill(); server.close(); process.exit(fail ? 1 : 0);
