// Google sign-in and the database. Who is allowed in is decided by the Firestore rules.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, onSnapshot, runTransaction, updateDoc, deleteDoc, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-firestore.js';
import { refNumber } from './lib.js';

const app = initializeApp({apiKey:"AIzaSyAr8tI19zSbBlhdfgcJLm8bDU98gqhZ9Fc",authDomain:"obsidian-logistics.firebaseapp.com",projectId:"obsidian-logistics",storageBucket:"obsidian-logistics.firebasestorage.app",messagingSenderId:"542831379880",appId:"1:542831379880:web:b06c096be4ac526f89099d"});
const auth = getAuth(app);
const db = getFirestore(app);

// Everything for the new dashboard lives under v2/data. The old record is never touched.
const counter = doc(db, 'v2', 'data', 'settings', 'counter');
const shipments = collection(db, 'v2', 'data', 'shipments');
const shipment = (ref) => doc(db, 'v2', 'data', 'shipments', ref);
const who = () => (auth.currentUser && auth.currentUser.email) || '';

export function watchUser(cb) {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) return cb({ user: null });
    cb({ checking: true });
    try {
      await getDoc(counter);
      cb({ user: { email: user.email, name: user.displayName || user.email } });
    } catch (e) {
      const denied = e && e.code === 'permission-denied';
      if (!denied) console.error('Access check failed:', e);
      await fbSignOut(auth).catch(() => {});
      cb({
        user: null,
        error: denied
          ? user.email + ' does not have access. Sign in with your admin email, or ask the owner to add you.'
          : 'Could not reach the database. Check your connection and try again.',
      });
    }
  });
}

export async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
    return '';
  } catch (e) {
    const code = (e && e.code) || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
    if (code === 'auth/popup-blocked') return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
    if (code === 'auth/network-request-failed') return 'No connection to Google. Check your internet and try again.';
    console.error('Sign-in failed:', e);
    return 'Sign-in did not work. Please try again.';
  }
}

export const signOut = () => fbSignOut(auth);

export function watchShipments(cb, onError) {
  return onSnapshot(shipments, (snap) => cb(snap.docs.map((d) => ({ ...d.data(), ref: d.id }))), onError);
}

// The number and the load are saved together, so two people can never get the same number
export function addShipment(load) {
  return runTransaction(db, async (t) => {
    const snap = await t.get(counter);
    const next = ((snap.exists() && snap.data().shipments) || 0) + 1;
    const ref = refNumber(next);
    t.set(counter, { shipments: next }, { merge: true });
    t.set(shipment(ref), {
      ...load, status: 'road', finishedOn: null,
      createdAt: serverTimestamp(), createdBy: who(), updatedAt: serverTimestamp(), updatedBy: who(),
    });
    return ref;
  });
}

export const saveShipment = (ref, load) => updateDoc(shipment(ref), { ...load, updatedAt: serverTimestamp(), updatedBy: who() });
export const removeShipment = (ref) => deleteDoc(shipment(ref));

export function problem(e) {
  console.error(e);
  if (e && e.code === 'permission-denied') return 'Your account is not allowed to change this. Sign out and sign in again.';
  return 'That was not saved. Check your connection and try again.';
}
