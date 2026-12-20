// Google sign-in and the database. Who is allowed in is decided by the Firestore rules.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-auth.js';
import {
  getFirestore, doc, collection, getDoc, onSnapshot, runTransaction, serverTimestamp, Bytes,
} from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-firestore.js';
import { refNumber, GENERAL } from './lib.js';

const app = initializeApp({apiKey:"AIzaSyAr8tI19zSbBlhdfgcJLm8bDU98gqhZ9Fc",authDomain:"obsidian-logistics.firebaseapp.com",projectId:"obsidian-logistics",storageBucket:"obsidian-logistics.firebasestorage.app",messagingSenderId:"542831379880",appId:"1:542831379880:web:b06c096be4ac526f89099d"});
const auth = getAuth(app);
const db = getFirestore(app);

// Everything for the new dashboard lives under v2/data. The old record is never touched.
const counter = doc(db, 'v2', 'data', 'settings', 'counter');
const shipments = collection(db, 'v2', 'data', 'shipments');
const shipment = (ref) => doc(db, 'v2', 'data', 'shipments', ref);
const expenses = collection(db, 'v2', 'data', 'expenses');
const expense = (id) => doc(db, 'v2', 'data', 'expenses', id);
const file = (id) => doc(db, 'v2', 'data', 'files', id);
const debts = collection(db, 'v2', 'data', 'debts');
const renewals = collection(db, 'v2', 'data', 'renewals');
const renewal = (id) => doc(db, 'v2', 'data', 'renewals', id);
const momo = collection(db, 'v2', 'data', 'momo');
const momoLine = (key) => doc(db, 'v2', 'data', 'momo', key);
const debt = (id) => doc(db, 'v2', 'data', 'debts', id);

// Only this account can change anything. The Firestore rules enforce it; this only decides which buttons show.
const OWNER = 'alvasadick@gmail.com';
export const canEdit = () => who().toLowerCase() === OWNER;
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

// Every change below runs as a transaction: it needs a connection and either saves fully or not at all.
const stop = (code) => { throw Object.assign(new Error(code), { code }); };
const stamp = () => ({ updatedAt: serverTimestamp(), updatedBy: who() });

async function openLoad(t, ref) {
  if (ref === GENERAL) return;
  const snap = await t.get(shipment(ref));
  if (!snap.exists()) stop('gone');
  if (snap.data().status !== 'road') stop('closed');
}

// A finished trip keeps its place: pass its finishedOn along and only the details change.
export const saveShipment = (ref, load) => runTransaction(db, async (t) => {
  if (load.finishedOn) {
    const snap = await t.get(shipment(ref));
    if (!snap.exists()) stop('gone');
    if (snap.data().status !== 'done') stop('reopened');
  } else await openLoad(t, ref);
  t.update(shipment(ref), { ...load, ...stamp() });
});

export const removeShipment = (ref, itsExpenses) => runTransaction(db, async (t) => {
  await openLoad(t, ref);
  itsExpenses.forEach((x) => { t.delete(expense(x.id)); if (x.receipt) t.delete(file(x.receipt.id)); });
  t.delete(shipment(ref));
});

export const finishTrip = (ref, finishedOn, distance) => runTransaction(db, async (t) => {
  await openLoad(t, ref);
  t.update(shipment(ref), { status: 'done', finishedOn, distance, ...stamp() });
});

export const reopenTrip = (ref) => runTransaction(db, async (t) => {
  const snap = await t.get(shipment(ref));
  if (!snap.exists()) stop('gone');
  t.update(shipment(ref), { status: 'road', finishedOn: null, lastFinishedOn: snap.data().finishedOn || snap.data().lastFinishedOn || null, ...stamp() });
});

export function watchExpenses(cb, onError) {
  return onSnapshot(expenses, (snap) => cb(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), onError);
}

// old: the expense being edited, or null. photo: a new receipt, or null. keep: keep the old receipt.
export function saveExpense({ load, values, old, photo, keep }) {
  const id = old ? old.id : doc(expenses).id;
  const photoId = photo ? doc(collection(db, 'v2', 'data', 'files')).id : null;
  return runTransaction(db, async (t) => {
    await openLoad(t, load);
    if (old && !(await t.get(expense(id))).exists()) stop('gone');
    const had = (old && old.receipt) || null;
    const receipt = photo ? { id: photoId, type: photo.type, name: photo.name } : keep ? had : null;
    if (photo) t.set(file(photoId), { bytes: Bytes.fromUint8Array(photo.bytes), type: photo.type, name: photo.name, expense: id, createdAt: serverTimestamp(), createdBy: who() });
    if (had && (!receipt || receipt.id !== had.id)) t.delete(file(had.id));
    if (old) t.update(expense(id), { ...values, receipt, ...stamp() });
    else t.set(expense(id), { ...values, load, receipt, createdAt: serverTimestamp(), createdBy: who(), ...stamp() });
  });
}

export const removeExpense = (x) => runTransaction(db, async (t) => {
  await openLoad(t, x.load);
  t.delete(expense(x.id));
  if (x.receipt) t.delete(file(x.receipt.id));
});

export function watchMomo(cb, onError) {
  return onSnapshot(momo, (snap) => cb(snap.docs.map((d) => ({ ...d.data(), key: d.id }))), onError);
}

// A line is stored under its account and MTN's transaction number, so it can never be saved twice
export async function saveMomo(lines) {
  for (let i = 0; i < lines.length; i += 100) {
    const part = lines.slice(i, i + 100);
    await runTransaction(db, async (t) => {
      const snaps = await Promise.all(part.map((m) => t.get(momoLine(m.kind + '-' + m.id))));
      part.forEach((m, n) => { if (!snaps[n].exists()) t.set(momoLine(m.kind + '-' + m.id), { ...m, link: null, createdAt: serverTimestamp(), createdBy: who() }); });
    });
  }
}

export const linkMomo = (key, link) => runTransaction(db, async (t) => {
  if (!(await t.get(momoLine(key))).exists()) stop('gone');
  t.update(momoLine(key), { link, ...stamp() });
});

// The expense and the match are saved together
export const expenseFromMomo = (key, load, values) => {
  const id = doc(expenses).id;
  return runTransaction(db, async (t) => {
    await openLoad(t, load);
    const line = await t.get(momoLine(key));
    if (!line.exists()) stop('gone');
    const link = line.data().link || {};
    if (link.skip || link.load || (link.expense && (await t.get(expense(link.expense))).exists())) stop('matched');
    t.set(expense(id), { ...values, load, receipt: null, createdAt: serverTimestamp(), createdBy: who(), ...stamp() });
    t.update(momoLine(key), { link: { expense: id }, ...stamp() });
  });
};

export const removeMomo = (key) => runTransaction(db, async (t) => { t.delete(momoLine(key)); });

export function watchRenewals(cb, onError) {
  return onSnapshot(renewals, (snap) => cb(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), onError);
}

const newFile = (t, photo, owner) => {
  const id = doc(collection(db, 'v2', 'data', 'files')).id;
  t.set(file(id), { bytes: Bytes.fromUint8Array(photo.bytes), type: photo.type, name: photo.name, ...owner, createdAt: serverTimestamp(), createdBy: who() });
  return { id, type: photo.type, name: photo.name };
};

export const addRenewal = (values, photo) => runTransaction(db, async (t) => {
  const id = doc(renewals).id;
  const paper = photo ? newFile(t, photo, { renewal: id }) : null;
  t.set(renewal(id), { ...values, paper, past: [], createdAt: serverTimestamp(), createdBy: who(), ...stamp() });
});

// renewedOn is set when this is a renewal: the old expiry date is then kept in its history
export const saveRenewal = (id, values, photo, keep, renewedOn) => runTransaction(db, async (t) => {
  const snap = await t.get(renewal(id));
  if (!snap.exists()) stop('gone');
  const now = snap.data();
  const paper = photo ? newFile(t, photo, { renewal: id }) : keep ? now.paper : null;
  if (now.paper && (!paper || paper.id !== now.paper.id)) t.delete(file(now.paper.id));
  t.update(renewal(id), { ...values, paper, past: renewedOn ? [...now.past, { expiresOn: now.expiresOn, renewedOn }] : now.past, ...stamp() });
});

export const removeRenewal = (id) => runTransaction(db, async (t) => {
  const snap = await t.get(renewal(id));
  if (!snap.exists()) return;
  if (snap.data().paper) t.delete(file(snap.data().paper.id));
  t.delete(renewal(id));
});

export function watchDebts(cb, onError) {
  return onSnapshot(debts, (snap) => cb(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), onError);
}

export const addDebt = (values) => runTransaction(db, async (t) => {
  t.set(debt(doc(debts).id), { ...values, payments: [], createdAt: serverTimestamp(), createdBy: who(), ...stamp() });
});

// Always works from the saved record, so two changes at once cannot lose a repayment.
const changeDebt = (id, change) => runTransaction(db, async (t) => {
  const snap = await t.get(debt(id));
  if (!snap.exists()) stop('gone');
  const next = { ...snap.data(), ...change(snap.data()) };
  if (next.payments.reduce((n, p) => n + Math.round(p.amount * 100), 0) > Math.round(next.owed * 100)) stop('toomuch');
  t.update(debt(id), { name: next.name, owed: next.owed, payments: next.payments, ...stamp() });
});
export const saveDebt = (id, values) => changeDebt(id, () => values);
export const addRepayment = (id, p) => changeDebt(id, (d) => ({ payments: [...d.payments, { ...p, id: doc(debts).id }] }));
export const removeRepayment = (id, pid) => changeDebt(id, (d) => ({ payments: d.payments.filter((p) => p.id !== pid) }));
export const removeDebt = (id) => runTransaction(db, async (t) => { t.delete(debt(id)); });

export async function getReceipt(id) {
  const snap = await getDoc(file(id));
  if (!snap.exists()) stop('gone');
  const f = snap.data();
  return { blob: new Blob([f.bytes.toUint8Array()], { type: f.type }), type: f.type, name: f.name };
}

export function problem(e) {
  console.error(e);
  if (e && e.code === 'permission-denied') return 'Your account can view everything but not change it.';
  if (e && e.code === 'closed') return 'This trip is already closed. Reopen it in Payments to change it.';
  if (e && e.code === 'reopened') return 'Someone has just reopened this trip. Cancel, check it and try again.';
  if (e && e.code === 'toomuch') return 'That is more than is still owed. Check the amount and try again.';
  if (e && e.code === 'matched') return 'This payment has already been sorted. Refresh the page to see it.';
  if (e && e.code === 'gone') return 'Someone has already deleted this.';
  return 'That was not saved. Check your connection and try again.';
}
