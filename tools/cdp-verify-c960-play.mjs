// v434: Chess960 in Play — the mode cards, a shuffled game, O-O / O-O-O and
// undo across a castle, the engine's reply, the review, History's "960" mark
// and reopening, the report leaving it out, the mini-game's 6 levels and its
// "Free game" shortcut; 375px, es/en, light/dark.
//   node tools/cdp-verify-c960-play.mjs <outDir>
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node tools/cdp-verify-c960-play.mjs <outDir>'); process.exit(1); }
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9300 + Math.floor(Math.random() * 600);
const WEB = 9900 + Math.floor(Math.random() * 90);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-bp-'));
fs.mkdirSync(OUT, { recursive: true });
setTimeout(() => { console.error('VERIFY TIMEOUT'); process.exit(2); }, 400000).unref();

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

const boot = async () => { await send('Page.navigate', { url: `http://localhost:${WEB}/` }); await until(`document.getElementById('splash')?.classList.contains('hide') && !window.__gone`, 20000); };
const show = name => ev(`(await import('/js/app.js')).showScreen('${name}');`);
const P = `(await import('/js/play.js')).Play`;
const FEN = 'bqnbrkrn/pppppppp/8/8/8/8/PPPPPPPP/BQNBRKRN w - - 0 1';
const idle = () => until(`!${P}.thinking`, 20000);
let first = true;
for (const [lang, scheme] of [['es', 'dark'], ['en', 'light'], ['es', 'light'], ['en', 'dark']]) {
  const tag = `${lang}-${scheme}`; console.log(`\n== ${tag} ==`);
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 740, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: `http://localhost:${WEB}/privacy.html` }); await until(`document.readyState === 'complete'`);
  await ev(`localStorage.clear(); localStorage.setItem('lang', '${lang}'); const db = await import('/js/db.js'); await db.clearAllLocalData();
    for (const [k, v] of Object.entries({ onboardingDone: true, tourDone: 'completed', startEloDone: true, colorMode: '${scheme}' })) await db.kvSet(k, v);`);
  await boot(); await sleep(1200);
  await show('play'); await sleep(500);
  check(`[${tag}] two mode cards, Classic on`, await ev(`const b = document.querySelectorAll('#play-variant button'); return b.length === 2 && b[0].classList.contains('on') && b[1].textContent.includes('960')`));
  check(`[${tag}] no sideways scroll on setup`, await ev(`return document.documentElement.scrollWidth <= innerWidth`));
  await shot(`${tag}-setup`);
  await ev(`document.querySelector('#play-variant [data-v="960"]').click();`);
  check(`[${tag}] summary says 960`, await ev(`return /960/.test(document.getElementById('play-start-sum').textContent)`));
  await shot(`${tag}-setup-960`);
  // A random 960 game from the start button
  await ev(`document.querySelector('#play-level button[data-v="0"]')?.click(); document.getElementById('play-start').click();`); await sleep(600);
  check(`[${tag}] 960 game started, shuffled rank`, await ev(`const p = ${P}; return p.c960 && p.startFen.endsWith(' w - - 0 1') && p.tree.chess960 && /960|O-O/.test(document.getElementById('play-status').textContent)`));
  await idle();
  // The known position with O-O ready
  await ev(`const p = ${P}; p.saved = true; p.begin('w', '${FEN}', null, null, true);`); await sleep(400);
  check(`[${tag}] O-O shown, O-O-O hidden`, await ev(`return !document.getElementById('play-oo').classList.contains('hidden') && document.getElementById('play-ooo').classList.contains('hidden')`));
  await shot(`${tag}-game-castle`);
  await ev(`document.getElementById('play-oo').click();`); await sleep(300);
  check(`[${tag}] castled: Kg1 Rf1, buttons gone`, await ev(`const f = ${P}.tree.root.children[0].fen; return f.split(' ')[0].endsWith('BQNBRRKN') && document.getElementById('play-oo').classList.contains('hidden')`));
  await idle();
  check(`[${tag}] engine answered`, await ev(`return ${P}.sans().length === 2`), await ev(`return ${P}.sans()`));
  check(`[${tag}] move list shows O-O`, await ev(`return /O-O/.test(document.getElementById('play-moves').textContent)`));
  await ev(`${P}.undo();`); await sleep(300);
  check(`[${tag}] undo goes back past the castle`, await ev(`const p = ${P}; return p.sans().length === 0 && p.chess.fen() === '${FEN}' && !document.getElementById('play-oo').classList.contains('hidden')`));
  // A game to finish: castle, then moves, resign
  await ev(`document.getElementById('play-oo').click();`); await idle();
  for (const mv of [['d2', 'd4'], ['c2', 'c4'], ['e2', 'e3']]) { await ev(`await ${P}.userMove({ from: '${mv[0]}', to: '${mv[1]}' });`); await idle(); }
  const plies = await ev(`return ${P}.sans().length`);
  check(`[${tag}] 8 plies played`, plies === 8, await ev(`return ${P}.sans()`));
  await ev(`const { t } = await import('/js/i18n.js'); ${P}.finish(t('you_resigned'));`);
  check(`[${tag}] review opens and finishes`, await until(`document.getElementById('gr-analyze')`, 60000));
  await shot(`${tag}-review`);
  check(`[${tag}] saved as a 960 game`, await until(`(async () => 1)() && true`) && await ev(`const db = await import('/js/db.js'); const r = (await db.pageHistory({ count: 1 })).items[0]; return r && r.variant === 'chess960' && r.moveCount === 4 && r.opening === '' && r.outcome === 'loss'`));
  await ev(`document.getElementById('gr-analyze').click();`); await sleep(800);
  check(`[${tag}] review → Analysis keeps O-O`, await ev(`const { Analysis } = await import('/js/app.js'); const t = Analysis.tree; return t.chess960 && t.root.children[0].san === 'O-O'`));
  // History
  await show('play'); await sleep(300);
  await ev(`if (!document.getElementById('play-game').classList.contains('hidden')) document.getElementById('play-back').click();`); await sleep(400);
  check(`[${tag}] last games show 960`, await until(`document.querySelector('#play-recent .var-tag')`, 3000));
  await shot(`${tag}-recent`);
  await ev(`(await import('/js/history.js')).open();`); await sleep(800);
  check(`[${tag}] History card marked 960`, await ev(`const c = document.querySelector('#hist-list .hist-item'); return !!c && !!c.querySelector('.var-tag') && /960/.test(c.querySelector('.hist-line2').textContent)`));
  await shot(`${tag}-history`);
  check(`[${tag}] History reopens it with castling`, await ev(`const db = await import('/js/db.js'); const r = (await db.pageHistory({ count: 1 })).items[0]; await (await import('/js/history.js')).openGame(r); await new Promise(r => setTimeout(r, 600)); const { Analysis } = await import('/js/app.js'); let n = Analysis.tree.root, s = []; while (n.children[0]) { n = n.children[0]; s.push(n.san); } return Analysis.tree.chess960 && s.length === 8 && s[0] === 'O-O'`));
  check(`[${tag}] report leaves 960 out`, await ev(`const r = await import('/js/report-ui.js'); return (await r.loadPlayGames(10)).length === 0`));
  // Mini-game
  await show('minigames'); await sleep(500);
  await ev(`(await import('/js/minigames.js')).MiniGames.openGame('c960');`); await sleep(500);
  check(`[${tag}] 6 levels, top 2300`, await ev(`const l = document.querySelectorAll('#mg-level-grid .mg-lv'); return l.length === 6 && /2300/.test(l[5].textContent)`));
  check(`[${tag}] free-game shortcut shown`, await ev(`return !document.getElementById('mg-c960-free').classList.contains('hidden')`));
  await ev(`document.getElementById('mg-level-grid').lastElementChild.scrollIntoView({ block: 'center' });`); await sleep(300);
  await shot(`${tag}-mg-levels`);
  await ev(`document.getElementById('mg-c960-free').click();`); await sleep(700);
  console.log('   state:', await ev(`const a = await import('/js/app.js'); return [a.activeScreen, document.getElementById('play-setup').className, document.getElementById('play-game').className, document.querySelector('#play-variant button.on')?.dataset.v]`));
  check(`[${tag}] shortcut opens Play with 960 chosen`, await ev(`const { activeScreen } = await import('/js/app.js'); return activeScreen === 'play' && !document.getElementById('play-setup').classList.contains('hidden') && document.querySelector('#play-variant button.on').dataset.v === '960'`));
  await shot(`${tag}-shortcut`);
  if (first) {
    first = false;
    check('stars: Chess960 needs 18, achievements follow', await ev(`const b = await import('/js/badges.js'); const s = b.mgStarState({}); const c = await import('/js/challenge-rules.js'); return s.games.c960.need === 18 && c.MG_MAX_STARS === s.max`));
    check('other mini-games hide the shortcut', await ev(`await import('/js/app.js').then(a => a.showScreen('minigames')); document.querySelector('.mg-card[data-g="hunt"]').click(); await new Promise(r => setTimeout(r, 400)); return document.getElementById('mg-c960-free').classList.contains('hidden')`));
    check('ordinary game still plays and castles normally', await ev(`const { START_FEN } = await import('/js/tree.js'); const p = ${P}; await (await import('/js/app.js')).showScreen('play'); p.begin('w', START_FEN, null, null, false); for (const m of ['e4','e5','Nf3','Nc6','Bc4','Bc5','O-O']) p.chess.move(m); return !p.c960 && p.sans().length === 7 && p.sans()[6] === 'O-O' && document.getElementById('play-oo').classList.contains('hidden')`));
    await idle(); await ev(`${P}.saved = true; ${P}.over = true;`);
  }
}
const real = errors.filter(e => !/App ?Check|appCheck|403|recaptcha|Failed to load resource|ERR_/i.test(e));
check('no unexpected errors', real.length === 0, real.slice(0, 6));
console.log(`\n${checks.filter(c => c.ok).length}/${checks.length} passed`);
chrome.kill(); server.close(); process.exit(0);
