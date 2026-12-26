// Playing one puzzle on several phones.
//   shares/{id}                 the puzzle, which never changes
//   shares/{id}/players/{seat}  six seats, one per pen color
//   shares/{id}/finds/{word}    one per found word; the first to arrive keeps it
import { connectPlayer, withTimeout } from './cloud.js';

export const SEATS = 6;

/** @private A link nobody could guess. */
function newRoomId() {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), n => letters[n % letters.length]).join('');
}

// Puzzles an account may share each day. Guests have no limit for now. firestore.rules enforces the same.
const LIMITS = { free: 5, plus: 100, pro: Infinity };
const DAY = 86400000;

/** @private Sharing days turn over at midnight Pacific standard time. */
const shareDay = () => Math.floor((Date.now() - 8 * 3600000) / DAY) * DAY;

/** @private Reads the account's plan and how much it has shared today. */
async function readAllowance({ firebase, db, uid }, transaction) {
  const [account, counted] = await Promise.all([
    transaction.get(firebase.doc(db, 'accounts', uid)), transaction.get(firebase.doc(db, 'share_counts', uid))]);
  const plan = account.data()?.plan ?? 'free';
  const used = counted.data()?.day.toMillis() === shareDay() ? counted.data().count : 0;
  return { plan, used, limit: LIMITS[plan] ?? LIMITS.free, has_account: account.exists() };
}

/** What the signed-in account may still share today: { plan, used, limit }. */
export async function allowance() {
  const cloud = await withTimeout(connectPlayer());
  return withTimeout(cloud.firebase.runTransaction(cloud.db, transaction => readAllowance(cloud, transaction)));
}

/**
 * Shares a puzzle, along with any words already found. With last_room, that
 * game's players are sent on to this one. Returns { id, seat, used, limit },
 * or { problem: 'limit', limit }. A guest has nothing counted, so no limit.
 */
export async function createShare(puzzle, mode, name, preferred_seat, last_room) {
  const cloud = await withTimeout(connectPlayer());
  const { firebase, db, uid } = cloud;
  const is_guest = cloud.auth.currentUser.isAnonymous;
  const id = newRoomId(), seat = String(Math.max(0, preferred_seat));
  const { title, difficulty, cols, rows, letters } = puzzle;
  const last_doc = last_room && firebase.doc(db, 'shares', last_room.id);
  return withTimeout(firebase.runTransaction(db, async transaction => {
    const { used, limit, has_account } = is_guest ? { used: 0, limit: Infinity, has_account: true } : await readAllowance(cloud, transaction);
    if (used >= limit) return { problem: 'limit', limit };
    const last_here = last_doc && (await transaction.get(last_doc)).exists();  // it may have been cleaned up

    // Listed by email in the console, where the plan can be changed.
    if (!has_account) transaction.set(firebase.doc(db, 'accounts', uid), { plan: 'free', email: cloud.auth.currentUser.email });
    if (!is_guest) transaction.set(firebase.doc(db, 'share_counts', uid), { day: firebase.Timestamp.fromMillis(shareDay()), count: used + 1, last_share: id });
    transaction.set(firebase.doc(db, 'shares', id), {
      host: uid, mode, title, difficulty, cols, rows, letters,
      words: puzzle.words.map(({ text, letters, from, to }) => ({ text, letters, from, to })),
      created_at: firebase.serverTimestamp(),
      started_at: mode === 'team' ? firebase.serverTimestamp() : null,
      next_room: null,
    });
    transaction.set(firebase.doc(db, 'shares', id, 'players', seat), { uid, name: name || 'Host' });
    puzzle.words.forEach((word, i) => {
      if (word.found) transaction.set(firebase.doc(db, 'shares', id, 'finds', String(i)), { seat, from: word.marked_from ?? word.from, to: word.marked_to ?? word.to, at: firebase.serverTimestamp() });
    });
    if (last_here) transaction.update(last_doc, { next_room: id });
    return { id, seat: Number(seat), used: used + 1, limit };
  }));
}

/**
 * Takes a seat, or finds the one this player already has.
 * Returns { room, seat, is_host }, or { problem: 'missing' | 'full' }.
 */
export async function joinRoom(id, name, preferred_seat) {
  const { firebase, db, uid } = await withTimeout(connectPlayer());
  const seatDoc = seat => firebase.doc(db, 'shares', id, 'players', String(seat));

  // A transaction runs again if someone takes the same seat at the same moment.
  // It also avoids brief watches, after which Firestore can go quiet for half a minute.
  return withTimeout(firebase.runTransaction(db, async transaction => {
    const [room, ...seats] = await Promise.all([firebase.doc(db, 'shares', id), ...[...Array(SEATS).keys()].map(seatDoc)].map(ref => transaction.get(ref)));
    if (!room.exists()) return { problem: 'missing' };
    const found = { room: room.data(), is_host: room.data().host === uid };

    const mine = seats.findIndex(seat => seat.data()?.uid === uid);
    if (mine >= 0) return { ...found, seat: mine };
    const seat = seats[preferred_seat]?.exists() === false ? preferred_seat : seats.findIndex(other => !other.exists());
    if (seat < 0) return { problem: 'full' };
    transaction.set(seatDoc(seat), { uid, name: name || `Player ${seat + 1}` });
    return { ...found, seat };
  }));
}

/**
 * Calls changed({ started_at, next_room, players, finds, complete, ended }) on every change,
 * with only the parts that have loaded. Rooms are deleted after a day: that is ended, and a
 * list of finds only counts as complete while the room is known to be there. Returns a function that stops watching.
 */
export function watchRoom(id, changed, failed) {
  let stopped = false, stops = [], retry, word_count, wait = 1000, finds_loaded = false, room_here = false;
  const state = {};
  const stopAll = () => { stops.forEach(stop => stop()); stops = []; };

  // Firebase drops a watch for good once it is refused, so start all of them again.
  const again = error => {
    if (stopped || retry) return;
    console.warn('Together:', error.code ?? error.message);
    stopAll();
    retry = setTimeout(() => { retry = null; watch(); }, wait);
    wait = Math.min(wait * 2, 15000);
    failed();
  };

  async function watch() {
    try {
      const { firebase, db } = await connectPlayer();
      if (stopped) return;
      const update = part => { if (!stopped) changed(Object.assign(state, part)); };
      let saved_finds = false;
      const millis = time => time?.toMillis?.() ?? null;
      stops = [
        firebase.onSnapshot(firebase.doc(db, 'shares', id), { includeMetadataChanges: true }, room => {
          if (!room.metadata.fromCache) room_here = room.exists();
          if (!room.exists()) {
            if (!room.metadata.fromCache) update({ ended: true, complete: false });
            return;
          }
          const { started_at, next_room, words, host } = room.data({ serverTimestamps: 'estimate' });
          word_count = words?.length;
          update({ started_at: millis(started_at), next_room, host, complete: finds_loaded && room_here });
        }, again),
        firebase.onSnapshot(firebase.collection(db, 'shares', id, 'players'), players => {
          update({ players: players.docs.map(player => ({ seat: Number(player.id), name: player.data().name, uid: player.data().uid })) });
        }, again),
        firebase.onSnapshot(firebase.collection(db, 'shares', id, 'finds'), { includeMetadataChanges: true }, finds => {
          // Offline, this can be an empty list that says nothing about what was found.
          // Finds are only ever removed along with their room, so an emptied list means that.
          if (finds.empty && saved_finds) return;
          saved_finds = finds.docs.some(find => !find.metadata.hasPendingWrites);
          finds_loaded = !finds.metadata.fromCache;
          update({ complete: finds_loaded && room_here, finds: finds.docs.map(find => {
            const { seat, from, to, at } = find.data({ serverTimestamps: 'estimate' });
            return { word: Number(find.id), seat: Number(seat), from, to, at: millis(at) };
          }) });
        }, again),
      ];
    } catch (error) {
      again(error);
    }
  }
  watch();

  // Firestore can stop sending changes without an error, so look for anything missed.
  // Each look costs one read: the number of finds during a game, or the room itself
  // while waiting for a race to start or for the next puzzle.
  const check = setInterval(async () => {
    if (document.hidden || retry) return;
    try {
      const { firebase, db } = await connectPlayer();
      let behind;
      if (!state.finds || (state.started_at && state.finds.length < word_count)) {
        const { count } = (await firebase.getCountFromServer(firebase.collection(db, 'shares', id, 'finds'))).data();
        behind = () => !state.finds || state.finds.length < count;
      } else {
        const room = await firebase.runTransaction(db, transaction => transaction.get(firebase.doc(db, 'shares', id)));
        const { started_at, next_room } = room.data();
        behind = () => Boolean(started_at) !== Boolean(state.started_at) || next_room !== state.next_room;
      }
      await new Promise(resolve => setTimeout(resolve, 500));  // the change may be on its way
      if (stopped || retry || !behind()) return;
      stopAll();
      watch();
    } catch {
      // Offline: the watches report that themselves.
    }
  }, 4000);
  return () => { stopped = true; clearTimeout(retry); clearInterval(check); stopAll(); };
}

/** Claims a word. Resolves to false if another player got it first. */
export async function claimWord(id, word, seat, from, to) {
  const { firebase, db } = await connectPlayer();
  try {
    await firebase.setDoc(firebase.doc(db, 'shares', id, 'finds', String(word)), { seat: String(seat), from, to, at: firebase.serverTimestamp() });
    return true;
  } catch (error) {
    if (error.code === 'permission-denied') return false;
    throw error;
  }
}

export async function startRace(id) {
  const { firebase, db } = await connectPlayer();
  await withTimeout(firebase.updateDoc(firebase.doc(db, 'shares', id), { started_at: firebase.serverTimestamp() }));
}

const ROOM_LIFE = 24 * 3600000;

/**
 * Deletes rooms older than a day, whoever made them, a few at a time. Runs when
 * someone signed in opens the app, because Firebase's own timed delete isn't
 * free. The rules refuse it for anything newer.
 */
export async function cleanUp() {
  try {
    const { firebase, db } = await connectPlayer();
    const old = firebase.Timestamp.fromMillis(Date.now() - ROOM_LIFE - 60000);  // a minute's grace for clocks that differ
    for (const name of ['shares', 'rooms']) {  // rooms: from before accounts
      const expired = await firebase.getDocsFromServer(firebase.query(firebase.collection(db, name), firebase.where('created_at', '<', old), firebase.limit(20)));
      for (const room of expired.docs) {
        const parts = await Promise.all(['players', 'finds'].map(part => firebase.getDocsFromServer(firebase.collection(room.ref, part))));
        const batch = firebase.writeBatch(db);
        parts.flatMap(part => part.docs).forEach(item => batch.delete(item.ref));
        batch.delete(room.ref);
        await batch.commit().catch(() => {});  // another phone may be clearing it too
      }
    }
  } catch (error) {
    console.warn('Clean up:', error.code ?? error.message);
  }
}
