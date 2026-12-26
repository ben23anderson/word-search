// Tries to break firestore.rules. Needs the emulators: npm run emulators, then npm run test:rules
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';

let env;
const ROOM = 'shares/aaaaaaaaaaaaaaaaaaaa';
const setAsAdmin = (path, data) => env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), path), data));
const guest = id => env.authenticatedContext(id, { firebase: { sign_in_provider: 'anonymous', identities: {} } }).firestore();
const member = id => env.authenticatedContext(id, { firebase: { sign_in_provider: 'google.com', identities: { 'google.com': [id] } } }).firestore();
const room = (host, extra = {}) => ({
  host, mode: 'team', title: 'Cats', difficulty: 'easy', cols: 3, rows: 3, letters: 'CATAAAAAA',
  words: [{ text: 'cat', letters: 'CAT', from: 0, to: 2 }], created_at: serverTimestamp(), started_at: serverTimestamp(), next_room: null, ...extra,
});
const find = (seat, extra = {}) => ({ seat, from: 0, to: 2, at: serverTimestamp(), ...extra });
const sit = (id, seat) => setDoc(doc(guest(id), `${ROOM}/players/${seat}`), { uid: id, name: id });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { host: 'localhost', port: 8080, rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(() => env.clearFirestore());
after(() => env.cleanup());

test('saves from before levels are private, and only read', async () => {
  await setAsAdmin('users/ann/games/g', { id: 'g', updated_at: 1 });
  await assertSucceeds(getDocs(collection(member('ann'), 'users/ann/games')));
  await assertFails(getDoc(doc(member('bob'), 'users/ann/games/g')));
  await assertFails(getDoc(doc(guest('ann'), 'users/ann/games/g')));
  await assertFails(setDoc(doc(member('ann'), 'users/ann/games/g'), {}));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/ann')));
});

test('rooms open by link only, and the puzzle never changes', async () => {
  await setAsAdmin(ROOM, room('ann'));
  await assertSucceeds(getDoc(doc(guest('bob'), ROOM)));
  await assertFails(getDocs(collection(guest('bob'), 'shares')));
  await assertFails(getDocs(collection(member('bob'), 'shares')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), ROOM)));
  await assertFails(updateDoc(doc(guest('ann'), ROOM), { letters: 'DOGAAAAAA' }));
  await assertFails(deleteDoc(doc(guest('ann'), ROOM)));
});

test('six seats and no more', async () => {
  await setAsAdmin(ROOM, room('ann'));
  for (let seat = 0; seat < 6; seat++) await assertSucceeds(sit(`p${seat}`, seat));
  await assertFails(sit('late', 0));
  await assertFails(sit('late', 6));
  await assertFails(setDoc(doc(guest('late'), `${ROOM}/players/5`), { uid: 'p5', name: 'x' }));
});

test('the first to mark a word keeps it', async () => {
  await setAsAdmin(ROOM, room('ann'));
  await sit('ann', 0);
  await sit('bob', 1);
  await assertFails(setDoc(doc(guest('bob'), `${ROOM}/finds/0`), find('0')));   // someone else's seat
  await assertFails(setDoc(doc(guest('eve'), `${ROOM}/finds/0`), find('2')));   // no seat
  await assertFails(setDoc(doc(guest('bob'), `${ROOM}/finds/1`), find('1')));   // no such word
  await assertFails(setDoc(doc(guest('bob'), `${ROOM}/finds/0`), find('1', { at: new Date(0) })));
  await assertSucceeds(setDoc(doc(guest('bob'), `${ROOM}/finds/0`), find('1')));
  await assertFails(setDoc(doc(guest('ann'), `${ROOM}/finds/0`), find('0')));
  await assertFails(deleteDoc(doc(guest('bob'), `${ROOM}/finds/0`)));
});

test('only the host starts a race, once, and nobody marks before it', async () => {
  const start = { started_at: serverTimestamp() };
  await setAsAdmin(ROOM, room('ann', { mode: 'race', started_at: null }));
  await sit('bob', 1);
  await assertFails(setDoc(doc(guest('bob'), `${ROOM}/finds/0`), find('1')));
  await assertFails(updateDoc(doc(guest('bob'), ROOM), start));
  await assertSucceeds(updateDoc(doc(guest('ann'), ROOM), start));
  await assertFails(updateDoc(doc(guest('ann'), ROOM), start));
  await assertSucceeds(setDoc(doc(guest('bob'), `${ROOM}/finds/0`), find('1')));
});

test('rooms can be cleared away after a day, and not before', async () => {
  const ann = member('ann'), hours = n => Timestamp.fromMillis(Date.now() - n * 3600000);
  const old = db => query(collection(db, 'shares'), where('created_at', '<', hours(24.1)), limit(20));
  for (const name of ['shares', 'rooms']) {
    await setAsAdmin(`${name}/old`, room('eve', { created_at: hours(25) }));
    await setAsAdmin(`${name}/old/players/0`, { uid: 'eve', name: 'Eve' });
    await setAsAdmin(`${name}/old/finds/0`, { seat: '0' });
    await setAsAdmin(`${name}/new`, room('ann', { created_at: hours(23) }));
    await setAsAdmin(`${name}/new/finds/0`, { seat: '0' });
    await assertFails(deleteDoc(doc(ann, `${name}/new`)));
    await assertFails(deleteDoc(doc(ann, `${name}/new/finds/0`)));
    await assertFails(getDocs(query(collection(ann, name), where('created_at', '<', hours(1)))));
  }
  await assertFails(getDocs(old(guest('gus'))));
  await assertFails(deleteDoc(doc(guest('gus'), 'shares/old')));
  assert.deepEqual((await assertSucceeds(getDocs(old(ann)))).docs.map(item => item.id), ['old']);
  for (const name of ['shares', 'rooms']) {
    const batch = writeBatch(ann);
    ['old/players/0', 'old/finds/0', 'old'].forEach(path => batch.delete(doc(ann, `${name}/${path}`)));
    await assertSucceeds(batch.commit());
  }
  await assertFails(setDoc(doc(guest('gus'), 'shares/old/players/1'), { uid: 'gus', name: 'Gus' }));  // nothing left behind
});
