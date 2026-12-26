// Saves progress to the player's account. Signed in, the phone keeps a copy too,
// so playing offline works; this follows along behind it.
import { cloud_ready, connect } from './cloud.js';
import { cleanUp } from './together.js';
import * as store from './store.js';

const KEPT = 100;  // most recent puzzles to sync

let account = null;  // { firebase, db, uid } while signed in
let stops = [];
let changed = () => {};
export let refused = false;  // the account isn't accepting saves

/** @private */
const isReal = user => Boolean(user && !user.isAnonymous);

/** @private Firestore refuses undefined values; a trip through JSON drops them. */
const plain = value => JSON.parse(JSON.stringify(value));

/** @private A failed write is retried by Firebase itself, except when refused. */
const report = error => {
  console.warn('Backup:', error.code ?? error.message);
  if (error.code !== 'permission-denied' || !account) return;
  refused = true;
  changed();
};

/** @private */
const gameDoc = id => account.firebase.doc(account.db, 'campaigns', account.uid, 'games', id);

/** @private Sends one puzzle, or a marker that it was deleted. */
function send(id, game) {
  account.firebase.setDoc(gameDoc(id), game ? plain(game) : { id, deleted: true, updated_at: Date.now() }).catch(report);
}

/** @private Sends best times and daily finishes. */
function sendProgress(more = {}) {
  const { best_times, daily_done, levels_done } = store.settings;
  account.firebase.setDoc(account.firebase.doc(account.db, 'campaigns', account.uid), plain({ best_times, daily_done, levels_done, ...more }), { merge: true }).catch(report);
}

/**
 * @private
 * Brings over what this account saved before levels, from users/{uid}, once.
 * The old copy stays where it is.
 */
async function bringEarlier() {
  const mine = account, { firebase, db, uid } = account;
  try {
    const [progress, saved] = await Promise.all([
      firebase.getDocFromServer(firebase.doc(db, 'users', uid)), firebase.getDocsFromServer(firebase.collection(db, 'users', uid, 'games'))]);
    if (account !== mine) return;
    const earlier = saved.docs.map(item => item.data()).filter(game => !game.deleted), ids = new Set(earlier.map(game => game.id));
    store.receiveGames(earlier);
    store.receiveProgress(progress.data() ?? {});
    store.games.filter(game => ids.has(game.id)).forEach(game => send(game.id, game));
    sendProgress({ brought_earlier: true });
    changed();
  } catch (error) {
    console.warn('Backup:', error.code ?? error.message);  // tried again next time
  }
}

/** @private Follows the account's data until sign-out. */
function follow(cloud, user) {
  account = { firebase: cloud.firebase, db: cloud.db, uid: user.uid };
  const { firebase, db, uid } = account;
  const games = firebase.query(firebase.collection(db, 'campaigns', uid, 'games'), firebase.orderBy('updated_at', 'desc'), firebase.limit(KEPT));
  let first = true, bringing = false;
  stops = [
    firebase.onSnapshot(games, { includeMetadataChanges: true }, snapshot => {
      const updates = snapshot.docChanges().filter(change => change.type !== 'removed' && !change.doc.metadata.hasPendingWrites).map(change => change.doc.data());
      const newer_here = store.receiveGames(updates);
      newer_here.forEach(game => send(game.id, game));
      if (first && !snapshot.metadata.fromCache) {
        // Puzzles played before signing in, or while offline.
        first = false;
        const known = new Set(snapshot.docs.map(item => item.id));
        store.games.filter(game => !known.has(game.id)).slice(0, KEPT).forEach(game => send(game.id, game));
      }
      if (updates.length) changed();
    }, report),
    firebase.onSnapshot(firebase.doc(db, 'campaigns', uid), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache) return;
      refused = false;
      if (store.receiveProgress(snapshot.data() ?? {})) sendProgress();
      if (!snapshot.data()?.brought_earlier && !bringing) {
        bringing = true;
        bringEarlier();
      }
      changed();
    }, report),
    // The plan is changed in the Firebase console and shows here at once.
    firebase.onSnapshot(firebase.doc(db, 'accounts', uid), snapshot => {
      store.settings.plan = snapshot.data()?.plan ?? 'free';
      store.saveSettings();
      changed();
    }, error => console.warn('Plan:', error.code ?? error.message)),
  ];
  cleanUp();
}

store.onChange(({ game, deleted, progress }) => {
  if (!account) return;
  if (game) send(game.id, game);
  if (deleted) deleted.forEach(id => send(id, null));
  if (progress) sendProgress();
});

/** Starts following if this phone signed in before. redraw runs when anything arrives. */
export async function startBackup(redraw) {
  changed = redraw;
  if (!cloud_ready || !store.settings.signed_in) return;
  try {
    watchAccount(await connect());
  } catch (error) {
    report(error);
  }
}

let watching = false;

/** @private */
function watchAccount(cloud) {
  if (watching) return;
  watching = true;
  cloud.firebase.onAuthStateChanged(cloud.auth, user => {
    stops.forEach(stop => stop());
    stops = [];
    account = null;
    if (isReal(user)) {
      store.becomeMember(user.email || 'your account');
      follow(cloud, user);
    } else if (store.settings.signed_in) {
      store.becomeGuest(store.settings.signed_in);
    }
    changed();
  });
}

/** Loads Firebase ahead of the tap, because Safari only allows a sign-in window straight after one. */
export const prepareSignIn = () => connect().then(watchAccount);

let waiting = null;  // a sign-in held back until the game being played together ends

/** Completes a sign-in that was held back. */
export async function finishSignIn() {
  if (!waiting) return;
  const credential = waiting;
  waiting = null;
  const { firebase, auth } = await connect();
  await firebase.signInWithCredential(auth, credential).catch(report);
}

/**
 * Signs in with Google. Must run directly from a tap.
 * Switching to an account that already exists would give up this player's seat,
 * so with keep_seat it waits for finishSignIn. Returns true if it is waiting.
 */
export async function signIn(keep_seat) {
  const cloud = await connect();
  const { firebase, auth } = cloud;
  const google = new firebase.GoogleAuthProvider();
  watchAccount(cloud);
  if (!auth.currentUser) {
    await firebase.signInWithPopup(auth, google);
    return false;
  }
  try {
    // Upgrades the anonymous account, so games being played together keep their seat.
    await firebase.linkWithPopup(auth.currentUser, google);
    await auth.currentUser.getIdToken(true);
    const user = auth.currentUser;
    store.becomeMember(user.email || user.providerData[0]?.email || 'your account');
    if (!account) follow(cloud, user);
    changed();
  } catch (error) {
    if (error.code !== 'auth/credential-already-in-use') throw error;
    waiting = firebase.GoogleAuthProvider.credentialFromError(error);
    if (keep_seat) return true;
    await finishSignIn();
  }
  return false;
}

export async function leaveAccount() {
  const { firebase, auth } = await connect();
  await firebase.signOut(auth);
}
