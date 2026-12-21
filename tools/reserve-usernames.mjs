// One-time: reserve every existing username for the account that registered
// it first (Adrian, 2026-12-21: names become unique; two players were both
// "?"). Dev tool, not shipped. Uses the Firebase CLI login on this PC.
//
//   node tools/reserve-usernames.mjs           dry run: counts and the clashes
//   node tools/reserve-usernames.mjs --write   writes /usernames/{lower case}
//
// For each account: its name from /users (the account's own copy), else from
// /leaderboard. Names are grouped in lower case; the oldest account (Firebase
// Auth creation time) gets the reservation. Names that are not valid (3-20
// letters, numbers, _ or -) are not reserved. Everyone else in a group, and
// every not-valid name, is asked for a new name by the app the next time it
// opens (js/firebase.js checkMyUsername). A reservation that already exists is
// never overwritten. Prints names (public anyway), never uids or emails.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { requireAuth } = require('firebase-tools/lib/requireAuth');
const apiv2 = require('firebase-tools/lib/apiv2');
const { getGlobalDefaultAccount } = require('firebase-tools/lib/auth');

const PROJECT = 'chess-training-center';
const WRITE = process.argv.includes('--write');
const VALID = /^[\p{L}\p{N}_-]{3,20}$/u;
const acct = getGlobalDefaultAccount();
if (!acct) { console.error('Not logged in: npx.cmd firebase login'); process.exit(1); }
await requireAuth({ project: PROJECT, user: acct.user, tokens: acct.tokens });
const token = await apiv2.getAccessToken();
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-goog-user-project': PROJECT };
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

async function call(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: H });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${url.split('?')[0].replace(FS, '')}: ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}
async function names(coll) {
  const out = new Map();
  let page = '';
  do {
    const b = await call(`${FS}/${coll}?pageSize=300&mask.fieldPaths=username${page ? '&pageToken=' + page : ''}`);
    for (const d of b.documents || []) {
      const v = d.fields?.username?.stringValue;
      if (typeof v === 'string' && v.trim()) out.set(d.name.split('/').pop(), v.trim());
    }
    page = b.nextPageToken || '';
  } while (page);
  return out;
}

const fromUsers = await names('users');
const fromBoard = await names('leaderboard');
const name = new Map(fromBoard);
for (const [uid, v] of fromUsers) name.set(uid, v);

// Creation times from Firebase Auth.
const created = new Map();
for (let offset = 0; ; offset += 500) {
  const b = await call(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`,
    { method: 'POST', body: JSON.stringify({ returnUserInfo: true, limit: '500', offset: String(offset) }) });
  const list = b.userInfo || [];
  for (const u of list) created.set(u.localId, +u.createdAt || Infinity);
  if (list.length < 500) break;
}

const groups = new Map();
for (const [uid, v] of name) {
  const k = v.toLowerCase();
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push({ uid, v, at: created.get(uid) ?? Infinity });
}
const invalid = [], clashes = [], reserve = [];
for (const [k, list] of groups) {
  list.sort((a, b) => a.at - b.at);
  if (!VALID.test(list[0].v)) { invalid.push(`${JSON.stringify(list[0].v)} x${list.length}`); continue; }
  reserve.push({ k, uid: list[0].uid });
  if (list.length > 1) clashes.push(`${JSON.stringify(k)}: kept by the oldest of ${list.length} (${list.map(x => JSON.stringify(x.v)).join(', ')})`);
}
console.log(`accounts with a name: ${name.size} (users ${fromUsers.size}, leaderboard ${fromBoard.size}); auth accounts: ${created.size}`);
console.log(`names to reserve: ${reserve.length}`);
console.log(`shared names (the others will be asked): ${clashes.length}`); for (const c of clashes) console.log('  ' + c);
console.log(`not valid (all asked): ${invalid.length}`); for (const c of invalid) console.log('  ' + c);
console.log(`no creation time found: ${[...name.keys()].filter(u => !created.has(u)).length}`);

if (!WRITE) { console.log('\nDry run. Add --write to reserve.'); process.exit(0); }
let made = 0, kept = 0;
for (let i = 0; i < reserve.length; i += 200) {
  const writes = reserve.slice(i, i + 200).map(({ k, uid }) => ({
    update: { name: `projects/${PROJECT}/databases/(default)/documents/usernames/${k}`, fields: { uid: { stringValue: uid } } },
    updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: false },
  }));
  // batchWrite: each write on its own, so one name already taken does not stop the rest.
  const b = await call(`${FS}:batchWrite`, { method: 'POST', body: JSON.stringify({ writes }) });
  for (const s of b.status || []) (s.code ? kept++ : made++);
}
console.log(`\nreserved: ${made}; already there (left alone): ${kept}`);
