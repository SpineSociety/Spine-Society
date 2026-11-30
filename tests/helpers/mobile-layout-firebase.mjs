// Local browser-test adapter only. No Firebase SDK or network connection.
const uid = "fictional-mobile-layout-reader";
const count = Number(new URL(location.href).searchParams.get("books") || 3);
const titles = [
  "The Lantern at Fenwick", "A Map of Quiet Rooms", "The Orchard Clock",
  "Letters from Alder House", "The Blue Thread Almanac", "Winter at Bellweather",
  "A Garden for the Rain", "The Walnut Staircase", "Notes from the Quiet Coast",
  "The Last Chapter at Home", "The Amber Window", "The Bookbinder's Journal",
  "Moss and Moonlight", "A Very Long Book Title Kept Entirely Inside Its Cover",
];
const library = Object.fromEntries(titles.slice(0, count).map((title, i) => [
  `fictional-book-${i}`,
  { title, author: "Fictional Author", category: "Fiction", status: "In Progress",
    shelfOrder: i, shelfX: i * 78, lengthType: "Pages", lengthCount: 240 + i * 35 },
]));
const records = {
  users: {
    [uid]: {
      username: "FictionalReader", displayName: "Reader", avatar: "📚",
      readerProfile: { biography: "", currentlyReadingBookId: count ? "fictional-book-0" : "" },
      library,
      bookmarks: Object.fromEntries(Object.entries(library).slice(0, 2)),
      clubs: {},
    },
  },
};
export const auth = {
  currentUser: { uid, email: "fictional@example.invalid", emailVerified: true },
};
window.__mobileLayoutTest = { uid, count, writes: [], authReady: false };
const subscriptions = new Set();
let authCallback;
const storageKey = `living-nook-local-only-${count}`;
try {
  const stored = JSON.parse(sessionStorage.getItem(storageKey) || "null");
  if (stored?.schemaVersion === 2) records.users[uid].shelfArrangementV2 = stored;
  else records.users[uid].shelfArrangementV1 = stored;
} catch { /* An empty local test session has no arrangement. */ }
function valueAt(path) {
  return path.split("/").filter(Boolean).reduce((value, key) => value?.[key], records) ?? null;
}
function snapshot(value) {
  return {
    val: () => value, exists: () => value !== null,
    child: key => snapshot(value?.[key] ?? null),
    forEach: callback => Object.entries(value || {}).some(([key, child]) =>
      callback({ key, ...snapshot(child) }) === true),
  };
}
export const initializeApp = () => ({ localTestOnly: true });
export const getAuth = () => auth;
export class GoogleAuthProvider {}
export const getDatabase = () => ({ localTestOnly: true });
export const ref = (_database, path) => ({ path });
export const get = async reference => snapshot(valueAt(reference.path));
export function onValue(reference, callback) {
  let active = true;
  const subscription = { path: reference.path, callback };
  subscriptions.add(subscription);
  queueMicrotask(() => { if (active) callback(snapshot(valueAt(reference.path))); });
  return () => { active = false; subscriptions.delete(subscription); };
}
export function onAuthStateChanged(_auth, callback) {
  authCallback = callback;
  setTimeout(async () => {
    await callback(auth.currentUser);
    window.__mobileLayoutTest.authReady = true;
  }, 50);
  return () => {};
}
export async function update(reference, patch) {
  window.__mobileLayoutTest.writes.push({ path: reference.path, patch });
  // Auth boot only updates its in-memory email/timestamp. No account data is written.
  if (reference.path !== `users/${uid}` ||
      Object.keys(patch).some(key => !["email", "updatedAt"].includes(key))) {
    throw new Error("Unexpected write during layout-only test");
  }
}
export async function signOut() {
  auth.currentUser = null;
  await authCallback?.(null);
}
export const browserLocalPersistence = {};
export const setPersistence = async () => {};
function forbidden() { throw new Error("Mutation/auth action is outside this local layout test"); }
export const set = forbidden;
export const push = forbidden;
export const remove = forbidden;
export async function runTransaction(reference, updater) {
  if (reference.path !== `users/${uid}/shelfArrangementV2` || auth.currentUser?.uid !== uid) {
    return forbidden();
  }
  const next = updater(valueAt(reference.path));
  if (next === undefined) return { committed: false, snapshot: snapshot(valueAt(reference.path)) };
  records.users[uid].shelfArrangementV2 = structuredClone(next);
  sessionStorage.setItem(storageKey, JSON.stringify(next));
  window.__mobileLayoutTest.writes.push({ path: reference.path, value: structuredClone(next) });
  for (const subscription of subscriptions) {
    if (subscription.path === reference.path) subscription.callback(snapshot(next));
  }
  return { committed: true, snapshot: snapshot(next) };
}
export const createUserWithEmailAndPassword = forbidden;
export const signInWithEmailAndPassword = forbidden;
export const signInWithPopup = forbidden;
export const sendEmailVerification = forbidden;
export const sendPasswordResetEmail = forbidden;
