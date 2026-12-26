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
  const room = await withTimeout(firebase.getDocFromServer(firebase.doc(db, 'rooms', id)));
  if (!room.exists()) return { problem: 'missing' };
  const is_host = room.data().host === uid;

  const taken = await withTimeout(firebase.getDocsFromServer(firebase.collection(db, 'rooms', id, 'players')));
  const mine = taken.docs.find(player => player.data().uid === uid);
  if (mine) return { room: room.data(), seat: Number(mine.id), is_host };

  // Try the player's own color first. Someone may take a seat at the same moment, so keep trying.
  const full = new Set(taken.docs.map(player => Number(player.id)));
  const order = [preferred_seat, ...Array(SEATS).keys()].filter((seat, i, all) => seat >= 0 && all.indexOf(seat) === i && !full.has(seat));
  for (const seat of order) {
    try {
      await withTimeout(firebase.setDoc(firebase.doc(db, 'rooms', id, 'players', String(seat)), { uid, name: name || `Player ${seat + 1}` }));
      return { room: room.data(), seat, is_host };
    } catch (error) {
      if (error.code !== 'permission-denied') throw error;
    }
  }
  return { problem: 'full' };
}

/**
 * Calls changed({ started_at, next_room, players, finds }) on every change, with
 * only the parts that have loaded. Returns a function that stops watching.
 */
export function watchRoom(id, changed, failed) {
  let stopped = false, stops = [];
  const state = {};
  connectPlayer().then(({ firebase, db }) => {
    if (stopped) return;
    const update = part => { if (!stopped) changed(Object.assign(state, part)); };
    const millis = time => time?.toMillis?.() ?? null;
    stops = [
      firebase.onSnapshot(firebase.doc(db, 'rooms', id), room => {
        const { started_at, next_room } = room.data({ serverTimestamps: 'estimate' }) ?? {};
        update({ started_at: millis(started_at), next_room });
      }, failed),
      firebase.onSnapshot(firebase.collection(db, 'rooms', id, 'players'), players => {
        update({ players: players.docs.map(player => ({ seat: Number(player.id), name: player.data().name })) });
      }, failed),
      firebase.onSnapshot(firebase.collection(db, 'rooms', id, 'finds'), finds => {
        update({ finds: finds.docs.map(find => {
          const { seat, from, to, at } = find.data({ serverTimestamps: 'estimate' });
          return { word: Number(find.id), seat: Number(seat), from, to, at: millis(at) };
        }) });
      }, failed),
    ];
  }).catch(failed);
  return () => { stopped = true; stops.forEach(stop => stop()); };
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
