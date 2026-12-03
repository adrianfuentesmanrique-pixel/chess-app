// Rules tests for training schedules: /schedules/{teacherUid}_{studentUid} (v296).
// The teacher writes the week; the student's app writes only whether they
// follow it and their progress. Every allow and deny in the rules comment.
// Run with:  npm run test:rules   (local emulator only)
import { before, after, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, writeBatch, collection, query, where } from 'firebase/firestore';

const TEACH = 'alice_uid'.replace('_', ''), STU = 'bobuid', OTHER = 'caroluid';
const PAIR = `${TEACH}_${STU}`;
const block = (id = 'a') => ({ id, kind: 'endgame', min: 120, start: '08:00' });
const fresh = (extra = {}) => ({
  teacherUid: TEACH, studentUid: STU, teacherName: 'Adrián', blocks: { 0: [block()], 5: [block('b')] },
  updatedAt: serverTimestamp(), following: false, progress: {}, ...extra,
});
const stored = (extra = {}) => ({ ...fresh(), updatedAt: 1755000000000, ...extra });
const link = status => ({ teacherUid: TEACH, studentUid: STU, status, createdAt: 1755000000000 });

let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'chess-training-center', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } }); });
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });
const seed = (path, data) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), path), data));
const as = uid => env.authenticatedContext(uid).firestore();
const active = () => seed(`coaching/${PAIR}`, link('active'));

describe('/schedules — the teacher prepares the week', () => {
  it('CAN create it for a student with an ACTIVE link', async () => {
    await active();
    await assertSucceeds(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh()));
  });
  it('CANNOT without an active link (pending, or none)', async () => {
    await assertFails(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh()));
    await seed(`coaching/${PAIR}`, link('pending'));
    await assertFails(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh()));
  });
  it('CANNOT create it under another id, for someone else, or already followed / with progress', async () => {
    await active();
    await assertFails(setDoc(doc(as(TEACH), `schedules/${TEACH}_${OTHER}`), fresh()));
    await assertFails(setDoc(doc(as(OTHER), `schedules/${PAIR}`), fresh({ teacherUid: OTHER })));
    await assertFails(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh({ following: true })));
    await assertFails(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh({ progress: { '2026-11-30': {} } })));
    await assertFails(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh({ extra: 1 })));
  });
  it('CANNOT send more than 12 blocks a day, or a day that is not 0–6', async () => {
    await active();
    await assertFails(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh({ blocks: { 0: Array.from({ length: 13 }, (_, i) => block('x' + i)) } })));
    await assertFails(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh({ blocks: { 7: [block()] } })));
    await assertSucceeds(setDoc(doc(as(TEACH), `schedules/${PAIR}`), fresh({ blocks: { 0: Array.from({ length: 12 }, (_, i) => block('x' + i)) } })));
  });
  it('CAN change the week later, but never the student’s fields', async () => {
    await active(); await seed(`schedules/${PAIR}`, stored({ following: true }));
    await assertSucceeds(updateDoc(doc(as(TEACH), `schedules/${PAIR}`), { blocks: { 1: [block('z')] }, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(TEACH), `schedules/${PAIR}`), { following: false, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(TEACH), `schedules/${PAIR}`), { progress: { '2026-11-30': { done: 999 } }, updatedAt: serverTimestamp() }));
  });
});

describe('/schedules — the student follows it', () => {
  it('CAN read it, follow it and report progress', async () => {
    await active(); await seed(`schedules/${PAIR}`, stored());
    await assertSucceeds(getDoc(doc(as(STU), `schedules/${PAIR}`)));
    await assertSucceeds(getDocs(query(collection(as(STU), 'schedules'), where('studentUid', '==', STU))));
    await assertSucceeds(updateDoc(doc(as(STU), `schedules/${PAIR}`), { following: true, followSince: '2026-12-02', progress: {}, progressAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as(STU), `schedules/${PAIR}`), { progress: { '2026-11-30': { done: 90, total: 720, m: { '2|a': 90 } } }, progressAt: serverTimestamp() }));
  });
  it('CANNOT change the week, keep more than 6 weeks, or write while the link is not active', async () => {
    await active(); await seed(`schedules/${PAIR}`, stored());
    await assertFails(updateDoc(doc(as(STU), `schedules/${PAIR}`), { blocks: {}, progressAt: serverTimestamp() }));
    const seven = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`2026-10-0${i + 1}`, { done: 0, total: 0 }]));
    await assertFails(updateDoc(doc(as(STU), `schedules/${PAIR}`), { progress: seven, progressAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(STU), `schedules/${PAIR}`), { following: 'yes', progressAt: serverTimestamp() }));
    await seed(`coaching/${PAIR}`, link('declined'));
    await assertFails(updateDoc(doc(as(STU), `schedules/${PAIR}`), { following: true, progressAt: serverTimestamp() }));
  });
  it('a stranger CANNOT read it; anyone may look up a MISSING one of their own pair only', async () => {
    await active(); await seed(`schedules/${PAIR}`, stored());
    await assertFails(getDoc(doc(as(OTHER), `schedules/${PAIR}`)));
    await assertSucceeds(getDoc(doc(as(TEACH), `schedules/${TEACH}_${OTHER}`)));
    await assertFails(getDoc(doc(as(OTHER), `schedules/${TEACH}_${STU}x`)));
  });
});

describe('/schedules — delete', () => {
  it('the teacher CAN, always; the student only in the batch that ends the link', async () => {
    await active(); await seed(`schedules/${PAIR}`, stored());
    await assertFails(deleteDoc(doc(as(STU), `schedules/${PAIR}`)));
    const fs = as(STU), b = writeBatch(fs);
    b.delete(doc(fs, `coaching/${PAIR}`)); b.delete(doc(fs, `schedules/${PAIR}`));
    await assertSucceeds(b.commit());
    await seed(`schedules/${PAIR}`, stored());
    await assertSucceeds(deleteDoc(doc(as(TEACH), `schedules/${PAIR}`)));
  });
  it('a MISSING one of my pair may be deleted (batches need not look first); not someone else’s', async () => {
    await active();
    const fs = as(TEACH), b = writeBatch(fs);
    b.delete(doc(fs, `coaching/${PAIR}`)); b.delete(doc(fs, `schedules/${PAIR}`));
    await assertSucceeds(b.commit());
    await assertFails(deleteDoc(doc(as(OTHER), `schedules/${PAIR}`)));
  });
});
