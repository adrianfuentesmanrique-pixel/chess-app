// Rules tests for /deletionFeedback (v285): why someone deleted their account.
// Written once by the person leaving, with no uid; nobody can read it back
// from the app, change it or delete it.
//
// Run with:  npm run test:rules
// Local emulator only. Nothing here touches the real project.

import { before, after, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, addDoc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

let testEnv;
before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'chess-training-center',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await testEnv?.cleanup(); });
beforeEach(async () => { await testEnv.clearFirestore(); });

const asAlice = () => testEnv.authenticatedContext('alice_uid').firestore();
const asNobody = () => testEnv.unauthenticatedContext().firestore();
const fb = (over = {}) => ({ reason: 'not_using', lang: 'es', createdAt: serverTimestamp(), ...over });

describe('/deletionFeedback — why an account was deleted', () => {
  it('a signed-in user CAN send a reason, with or without a note', async () => {
    await assertSucceeds(addDoc(collection(asAlice(), 'deletionFeedback'), fb()));
    await assertSucceeds(addDoc(collection(asAlice(), 'deletionFeedback'), fb({ reason: 'other', note: 'x'.repeat(500), lang: 'en' })));
  });
  it('CANNOT send while signed out, an unknown reason, a long note, another language or a client clock', async () => {
    await assertFails(addDoc(collection(asNobody(), 'deletionFeedback'), fb()));
    await assertFails(addDoc(collection(asAlice(), 'deletionFeedback'), fb({ reason: 'hate' })));
    await assertFails(addDoc(collection(asAlice(), 'deletionFeedback'), fb({ note: 'x'.repeat(501) })));
    await assertFails(addDoc(collection(asAlice(), 'deletionFeedback'), fb({ lang: 'fr' })));
    await assertFails(addDoc(collection(asAlice(), 'deletionFeedback'), fb({ createdAt: new Date() })));
  });
  it('CANNOT add anything that says who (no uid, no other field)', async () => {
    await assertFails(addDoc(collection(asAlice(), 'deletionFeedback'), fb({ uid: 'alice_uid' })));
    await assertFails(addDoc(collection(asAlice(), 'deletionFeedback'), fb({ email: 'a@b.c' })));
  });
  it('nobody can read, list, change or delete one', async () => {
    await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), 'deletionFeedback/f1'), { reason: 'other', lang: 'es', createdAt: 1 }); });
    await assertFails(getDoc(doc(asAlice(), 'deletionFeedback/f1')));
    await assertFails(getDocs(collection(asAlice(), 'deletionFeedback')));
    await assertFails(updateDoc(doc(asAlice(), 'deletionFeedback/f1'), { reason: 'privacy' }));
    await assertFails(deleteDoc(doc(asAlice(), 'deletionFeedback/f1')));
  });
});
