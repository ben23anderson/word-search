// Tries to break the sharing limits. Needs the emulators, like rules.js.
import test, { after, before, beforeEach } from 'node:test';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

let env;
const guest = id => env.authenticatedContext(id, { firebase: { sign_in_provider: 'anonymous', identities: {} } }).firestore();
const member = id => env.authenticatedContext(id, { email: `${id}@example.com`, firebase: { sign_in_provider: 'google.com', identities: { 'google.com': [id] } } }).firestore();
const DAY = 86400000, day = (shift = 0) => Timestamp.fromMillis(Math.floor((Date.now() - 8 * 3600000) / DAY + shift) * DAY);
const words = Array.from({ length: 18 }, () => ({ text: 'cat', letters: 'CAT', from: 0, to: 2 }));
const room = (host, extra = {}) => ({ host, mode: 'team', title: 'Cats', difficulty: 'easy', cols: 3, rows: 3, letters: 'CATAAAAAA', words, created_at: serverTimestamp(), started_at: serverTimestamp(), next_room: null, ...extra });

/** @private One share: the puzzle and the count go together. */
function share(db, host, id, count, { counts = {}, extra = {}, finds = 0, previous } = {}) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'share_counts', host), { day: day(), count, last_share: id, ...counts });
  batch.set(doc(db, 'shares', id), room(host, extra));
  if (previous) batch.update(doc(db, 'shares', previous), { next_room: id });
  if (finds) batch.set(doc(db, `shares/${id}/players/0`), { uid: host, name: host });
  for (let i = 0; i < finds; i++) batch.set(doc(db, `shares/${id}/finds/${i}`), { seat: '0', from: 0, to: 2, at: serverTimestamp() });
  return batch.commit();
}
const setAsAdmin = (path, data) => env.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), path), data));

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-shares', firestore: { host: 'localhost', port: 8080, rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
});
beforeEach(() => env.clearFirestore());
after(() => env.cleanup());

test('guests can share without a limit, and play', async () => {
  const gus = guest('gus'), host = (id, extra) => setDoc(doc(gus, 'shares', id), room('gus', extra));
  for (let i = 1; i <= 7; i++) await assertSucceeds(host(`g${i}`));
  await assertFails(setDoc(doc(gus, 'shares/g8'), room('ann')));          // in someone else's name
  await assertFails(host('g8', { letters: 'CAT' }));
  await assertFails(share(gus, 'gus', 'g8', 1));                          // counts are for accounts
  await assertFails(host('g1'));                                          // changing one already shared
  const batch = writeBatch(gus);
  batch.set(doc(gus, 'shares/g9'), room('gus'));
  batch.update(doc(gus, 'shares/g1'), { next_room: 'g9' });
  await assertSucceeds(batch.commit());
  await assertFails(updateDoc(doc(guest('pat'), 'shares/g2'), { next_room: 'g9' }));

  await assertSucceeds(share(member('ann'), 'ann', 's1', 1));
  await assertSucceeds(getDoc(doc(gus, 'shares/s1')));
  await assertFails(getDocs(collection(gus, 'shares')));
  await assertFails(deleteDoc(doc(gus, 'shares/g3')));
  await assertSucceeds(setDoc(doc(gus, 'shares/s1/players/1'), { uid: 'gus', name: 'Gus' }));
  await assertSucceeds(setDoc(doc(gus, 'shares/s1/finds/0'), { seat: '1', from: 0, to: 2, at: serverTimestamp() }));
});

test('a free account gets five a day', async () => {
  const ann = member('ann');
  for (let i = 1; i <= 5; i++) await assertSucceeds(share(ann, 'ann', `s${i}`, i));
  await assertFails(share(ann, 'ann', 's6', 6));
  await assertFails(share(ann, 'ann', 's6', 1));                                  // pretending to start over
  await assertFails(share(ann, 'ann', 's6', 1, { counts: { day: day(1) } }));     // pretending it is tomorrow
  await assertFails(deleteDoc(doc(ann, 'share_counts/ann')));
  await assertFails(setDoc(doc(ann, 'shares/s6'), room('ann')));                  // skipping the count
  await assertFails(share(ann, 'bob', 's6', 1));
});

test('a share must be a real puzzle', async () => {
  for (const extra of [{ letters: 'CAT' }, { extra: 1 }, { words: [] }, { mode: 'race' }]) await assertFails(share(member('ann'), 'ann', 's1', 1, { extra }));
});

test('a new day starts again at one', async () => {
  await setAsAdmin('share_counts/ann', { day: day(-1), count: 5, last_share: 'old' });
  await assertFails(share(member('ann'), 'ann', 's1', 6));
  await assertSucceeds(share(member('ann'), 'ann', 's1', 1));
});

test('plus gets a hundred, pro has no limit, and nobody can promote themselves', async () => {
  const ann = member('ann'), account = doc(ann, 'accounts/ann');
  await assertFails(setDoc(account, { plan: 'pro', email: 'ann@example.com' }));
  await assertFails(setDoc(account, { plan: 'free', email: 'someone@example.com' }));
  await assertSucceeds(setDoc(account, { plan: 'free', email: 'ann@example.com' }));
  await assertFails(updateDoc(account, { plan: 'pro' }));
  await assertFails(getDoc(doc(member('bob'), 'accounts/ann')));
  await setAsAdmin('share_counts/ann', { day: day(), count: 99, last_share: 'old' });
  await assertFails(share(ann, 'ann', 's100', 100));
  await setAsAdmin('accounts/ann', { plan: 'plus', email: 'ann@example.com' });
  await assertSucceeds(share(ann, 'ann', 's100', 100));
  await assertFails(share(ann, 'ann', 's101', 101));
  await setAsAdmin('accounts/ann', { plan: 'pro', email: 'ann@example.com' });
  await assertSucceeds(share(ann, 'ann', 's101', 101));
});

test('only the host picks the next puzzle, and it counts', async () => {
  const ann = member('ann');
  await share(ann, 'ann', 's1', 1);
  await assertFails(updateDoc(doc(guest('gus'), 'shares/s1'), { next_room: 's2' }));
  await assertFails(share(member('bob'), 'bob', 's2', 1, { previous: 's1' }));
  await assertFails(updateDoc(doc(ann, 'shares/s1'), { next_room: 'missing' }));
  await assertSucceeds(share(ann, 'ann', 's2', 2, { previous: 's1' }));
  await assertFails(share(ann, 'ann', 's3', 3, { previous: 's1' }));
});

test('a puzzle shared halfway brings its found words along', async () => {
  await assertSucceeds(share(member('ann'), 'ann', 's1', 1, { finds: 17 }));
  await assertFails(share(member('ann'), 'ann', 's2', 2, { finds: 2, extra: { mode: 'race', started_at: null } }));
});

test('saved progress is private', async () => {
  await assertSucceeds(setDoc(doc(member('ann'), 'campaigns/ann'), { levels_done: { 1: 40 } }));
  await assertFails(getDoc(doc(member('bob'), 'campaigns/ann')));
  await assertFails(setDoc(doc(guest('ann'), 'campaigns/ann'), {}));
});
