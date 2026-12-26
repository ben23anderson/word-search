// Playing one puzzle on several phones.
//   rooms/{id}                 the puzzle, which never changes
//   rooms/{id}/players/{seat}  six seats, one per pen color
//   rooms/{id}/finds/{word}    one per found word; the first to arrive keeps it
import { connectPlayer, withTimeout } from './cloud.js';

export const SEATS = 6;

/** @private A link nobody could guess. */
function newRoomId() {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), n => letters[n % letters.length]).join('');
}

/** Creates a room for a puzzle. Returns its id. */
export async function createRoom(puzzle, mode) {
  const { firebase, db, uid } = await withTimeout(connectPlayer());
  const id = newRoomId();
  const { title, difficulty, cols, rows, letters } = puzzle;
  await withTimeout(firebase.setDoc(firebase.doc(db, 'rooms', id), {
    host: uid, mode, title, difficulty, cols, rows, letters,
    words: puzzle.words.map(({ text, letters, from, to }) => ({ text, letters, from, to })),
    created_at: firebase.serverTimestamp(),
    started_at: mode === 'team' ? firebase.serverTimestamp() : null,
    next_room: null,
  }));
  return id;
}

/**
 * Takes a seat, or finds the one this player already has.
 * Returns { room, seat, is_host }, or { problem: 'missing' | 'full' }.
 */
export async function joinRoom(id, name, preferred_seat) {
  const { firebase, db, uid } = await withTimeout(connectPlayer());
  const seatDoc = seat => firebase.doc(db, 'rooms', id, 'players', String(seat));

  // A transaction runs again if someone takes the same seat at the same moment.
  // It also avoids brief watches, after which Firestore can go quiet for half a minute.
  return withTimeout(firebase.runTransaction(db, async transaction => {
    const [room, ...seats] = await Promise.all([firebase.doc(db, 'rooms', id), ...[...Array(SEATS).keys()].map(seatDoc)].map(ref => transaction.get(ref)));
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

/** Follows a group from the game in their link to the one they are on now. */
export async function latestRoom(id) {
  const { firebase, db } = await withTimeout(connectPlayer());
  return withTimeout(firebase.runTransaction(db, async transaction => {
    const seen = new Set();
    while (!seen.has(id)) {
      seen.add(id);
      const next_room = (await transaction.get(firebase.doc(db, 'rooms', id))).data()?.next_room;
      if (next_room) id = next_room;
    }
    return id;
  }));
}

/**
 * Calls changed({ started_at, next_room, players, finds }) on every change, with
 * only the parts that have loaded. Returns a function that stops watching.
 */
export function watchRoom(id, changed, failed) {
  let stopped = false, stops = [], retry, word_count, wait = 1000;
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
      const millis = time => time?.toMillis?.() ?? null;
      stops = [
        firebase.onSnapshot(firebase.doc(db, 'rooms', id), room => {
          const { started_at, next_room, words } = room.data({ serverTimestamps: 'estimate' }) ?? {};
          word_count = words?.length;
          update({ started_at: millis(started_at), next_room });
        }, again),
        firebase.onSnapshot(firebase.collection(db, 'rooms', id, 'players'), players => {
          update({ players: players.docs.map(player => ({ seat: Number(player.id), name: player.data().name })) });
        }, again),
        firebase.onSnapshot(firebase.collection(db, 'rooms', id, 'finds'), finds => {
          update({ finds: finds.docs.map(find => {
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
    if (document.hidden || !state.finds || retry) return;
    try {
      const { firebase, db } = await connectPlayer();
      let behind;
      if (state.started_at && state.finds.length < word_count) {
        const { count } = (await firebase.getCountFromServer(firebase.collection(db, 'rooms', id, 'finds'))).data();
        behind = () => state.finds.length < count;
      } else {
        const room = await firebase.runTransaction(db, transaction => transaction.get(firebase.doc(db, 'rooms', id)));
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
    await firebase.setDoc(firebase.doc(db, 'rooms', id, 'finds', String(word)), { seat: String(seat), from, to, at: firebase.serverTimestamp() });
    return true;
  } catch (error) {
    if (error.code === 'permission-denied') return false;
    throw error;
  }
}

export async function startRace(id) {
  const { firebase, db } = await connectPlayer();
  await withTimeout(firebase.updateDoc(firebase.doc(db, 'rooms', id), { started_at: firebase.serverTimestamp() }));
}

/** Links the follow-up game. Returns the one everyone should use, even if a friend linked theirs first. */
export async function linkNextRoom(id, next_room) {
  const { firebase, db } = await connectPlayer();
  const room = firebase.doc(db, 'rooms', id);
  try {
    await withTimeout(firebase.updateDoc(room, { next_room }));
    return next_room;
  } catch (error) {
    if (error.code !== 'permission-denied') throw error;
    return (await withTimeout(firebase.getDocFromServer(room))).data().next_room;
  }
}
