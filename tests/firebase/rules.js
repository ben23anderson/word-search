// Tries to break firestore.rules. Needs the emulators: npm run emulators, then npm run test:rules
import test, { after, before, beforeEach } from 'node:test';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let env;
const ROOM = 'rooms/aaaaaaaaaaaaaaaaaaaa';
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

test('backups are private and need a real account', async () => {
  const game = { id: 'g', updated_at: 1 };
  await assertSucceeds(setDoc(doc(member('ann'), 'users/ann/games/g'), game));
  await assertSucceeds(getDocs(collection(member('ann'), 'users/ann/games')));
  await assertFails(getDoc(doc(member('bob'), 'users/ann/games/g')));
  await assertFails(setDoc(doc(member('bob'), 'users/ann/games/g'), game));
  await assertFails(setDoc(doc(guest('ann'), 'users/ann/games/g'), game));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/ann')));
});

test('rooms open by link only, and the puzzle never changes', async () => {
  await assertSucceeds(setDoc(doc(guest('ann'), ROOM), room('ann')));
  await assertSucceeds(getDoc(doc(guest('bob'), ROOM)));
  await assertFails(getDocs(collection(guest('bob'), 'rooms')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), ROOM)));
  await assertFails(updateDoc(doc(guest('ann'), ROOM), { letters: 'DOGAAAAAA' }));
  await assertFails(deleteDoc(doc(guest('ann'), ROOM)));
  await assertFails(setDoc(doc(guest('bob'), 'rooms/x'), room('ann')));
  await assertFails(setDoc(doc(guest('bob'), 'rooms/x'), room('bob', { letters: 'CAT' })));
  await assertFails(setDoc(doc(guest('bob'), 'rooms/x'), room('bob', { extra: 1 })));
});

test('six seats and no more', async () => {
  await setDoc(doc(guest('ann'), ROOM), room('ann'));
  for (let seat = 0; seat < 6; seat++) await assertSucceeds(sit(`p${seat}`, seat));
  await assertFails(sit('late', 0));
  await assertFails(sit('late', 6));
  await assertFails(setDoc(doc(guest('late'), `${ROOM}/players/5`), { uid: 'p5', name: 'x' }));
});

test('the first to mark a word keeps it', async () => {
  await setDoc(doc(guest('ann'), ROOM), room('ann'));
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
  await assertFails(setDoc(doc(guest('ann'), ROOM), room('ann', { mode: 'race' })));
  await assertSucceeds(setDoc(doc(guest('ann'), ROOM), room('ann', { mode: 'race', started_at: null })));
  await sit('bob', 1);
  await assertFails(setDoc(doc(guest('bob'), `${ROOM}/finds/0`), find('1')));
  await assertFails(updateDoc(doc(guest('bob'), ROOM), start));
  await assertSucceeds(updateDoc(doc(guest('ann'), ROOM), start));
  await assertFails(updateDoc(doc(guest('ann'), ROOM), start));
  await assertSucceeds(setDoc(doc(guest('bob'), `${ROOM}/finds/0`), find('1')));
});

test('one follow-up game per room', async () => {
  await setDoc(doc(guest('ann'), ROOM), room('ann'));
  await assertFails(updateDoc(doc(guest('bob'), ROOM), { next_room: '../evil' }));
  await assertSucceeds(updateDoc(doc(guest('bob'), ROOM), { next_room: 'b'.repeat(20) }));
  await assertFails(updateDoc(doc(guest('ann'), ROOM), { next_room: 'c'.repeat(20) }));
});
