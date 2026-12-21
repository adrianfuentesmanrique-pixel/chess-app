// Rules tests for /usernames/{name} (unique usernames, 2026-12-21) and the
// nameEmoji field on /leaderboard.
//
// Run with:  npm run test:rules
// Local emulator only. Nothing here touches the real project.

import { before, after, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

const ALICE = 'alice_uid';
const BOB = 'bob_uid';
let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'chess-training-center',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await testEnv?.cleanup(); });
beforeEach(async () => { await testEnv.clearFirestore(); });

const as = uid => testEnv.authenticatedContext(uid).firestore();
const anon = () => testEnv.unauthenticatedContext().firestore();
const claim = (db, name, uid) => setDoc(doc(db, 'usernames', name), { uid, at: serverTimestamp() });

describe('/usernames', () => {
  it('a signed-in player claims a free name for themselves', async () => {
    await assertSucceeds(claim(as(ALICE), 'zugzwang', ALICE));
  });
  it('a name already held cannot be claimed again, not even by its owner', async () => {
    await claim(as(ALICE), 'zugzwang', ALICE);
    await assertFails(claim(as(BOB), 'zugzwang', BOB));
    await assertFails(claim(as(ALICE), 'zugzwang', ALICE));
  });
  it('nobody claims a name for someone else', async () => {
    await assertFails(claim(as(BOB), 'zugzwang', ALICE));
  });
  it('signed out, nothing can be claimed', async () => {
    await assertFails(claim(anon(), 'zugzwang', ALICE));
  });
  it('the id must be lower case, 3 to 20 characters', async () => {
    await assertFails(claim(as(ALICE), 'Zugzwang', ALICE));
    await assertFails(claim(as(ALICE), 'ab', ALICE));
    await assertFails(claim(as(ALICE), 'a'.repeat(21), ALICE));
    await assertSucceeds(claim(as(ALICE), 'peón_ñandú', ALICE));
  });
  it('no extra fields and a server time', async () => {
    await assertFails(setDoc(doc(as(ALICE), 'usernames', 'zugzwang'), { uid: ALICE, at: serverTimestamp(), x: 1 }));
    await assertFails(setDoc(doc(as(ALICE), 'usernames', 'zugzwang'), { uid: ALICE, at: new Date(0) }));
  });
  it('anyone can look a name up, nobody can list them', async () => {
    await claim(as(ALICE), 'zugzwang', ALICE);
    await assertSucceeds(getDoc(doc(anon(), 'usernames', 'zugzwang')));
    await assertFails(getDocs(collection(anon(), 'usernames')));
    await assertFails(getDocs(collection(as(BOB), 'usernames')));
  });
  it('only the owner releases a name', async () => {
    await claim(as(ALICE), 'zugzwang', ALICE);
    await assertFails(deleteDoc(doc(as(BOB), 'usernames', 'zugzwang')));
    await assertSucceeds(deleteDoc(doc(as(ALICE), 'usernames', 'zugzwang')));
  });
});

describe('/leaderboard nameEmoji', () => {
  it('one emoji or a ctc: picture is accepted', async () => {
    await assertSucceeds(setDoc(doc(as(ALICE), 'leaderboard', ALICE), { username: 'Zugzwang', nameEmoji: '🇵🇪' }));
    await assertSucceeds(setDoc(doc(as(ALICE), 'leaderboard', ALICE), { username: 'Zugzwang', nameEmoji: 'ctc:wN' }));
  });
  it('not empty, not long, not a number', async () => {
    await assertFails(setDoc(doc(as(ALICE), 'leaderboard', ALICE), { nameEmoji: '' }));
    await assertFails(setDoc(doc(as(ALICE), 'leaderboard', ALICE), { nameEmoji: 'x'.repeat(33) }));
    await assertFails(setDoc(doc(as(ALICE), 'leaderboard', ALICE), { nameEmoji: 5 }));
  });
});
