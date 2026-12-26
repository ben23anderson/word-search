// Connects to Firebase, and only when it is needed: playing alone never loads it.
import { firebase_config } from './firebase-config.js';

// For testing: http://localhost:8000/?emulator uses the local Firebase emulator.
const emulator = location.hostname === 'localhost' && location.search.includes('emulator');
const config = emulator ? { apiKey: 'demo', projectId: 'demo-word-search', authDomain: 'localhost' } : firebase_config;

export const cloud_ready = Boolean(config);

let connection;

/** Loads Firebase once. Returns { firebase, auth, db }. */
export function connect() {
  connection ??= (async () => {
    const firebase = await import('./vendor/firebase.js');
    const app = firebase.initializeApp(config);
    const auth = firebase.initializeAuth(app, {
      persistence: [firebase.indexedDBLocalPersistence, firebase.browserLocalPersistence],
      popupRedirectResolver: firebase.browserPopupRedirectResolver,
    });
    // Keeps unsent changes on the phone, so finds made offline are sent later.
    const db = firebase.initializeFirestore(app, {
      localCache: firebase.persistentLocalCache({ tabManager: firebase.persistentMultipleTabManager() }),
    });
    if (emulator) {
      firebase.connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
      firebase.connectFirestoreEmulator(db, 'localhost', 8080);
    }
    await auth.authStateReady();
    return { firebase, auth, db };
  })().catch(error => {
    connection = null;  // let the next try start fresh
    throw error;
  });
  return connection;
}

/** Connects with an account, making an anonymous one if needed. */
export async function connectPlayer() {
  const cloud = await connect();
  if (!cloud.auth.currentUser) await cloud.firebase.signInAnonymously(cloud.auth);
  return { ...cloud, uid: cloud.auth.currentUser.uid };
}

/** Gives up on a request that the network leaves hanging. */
export function withTimeout(promise, seconds = 12) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), seconds * 1000))]);
}
