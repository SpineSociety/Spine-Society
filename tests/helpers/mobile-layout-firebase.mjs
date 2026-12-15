// Local browser-test adapter only. No Firebase SDK or network connection.
const uid = "fictional-mobile-layout-reader";
const params = new URL(location.href).searchParams;
const count = Number(params.get("books") || 3);
const shelfFateTest = params.get("shelfFate") === "1";
const bookmarkCount = Math.max(0, Number(params.get("bookmarks") ?? 2));
const completedCount = Math.max(0, Math.min(count, Number(params.get("completed") || 0)));
const circleCount = Math.max(0, Math.min(4, Number(params.get("circles") || 0)));
const invitationCount = Math.max(0, Math.min(4, Number(params.get("invitations") || 0)));
const goalTarget = Number(params.get("goal") || 0);
const previewTime = params.get("time");
const previewWeather = params.get("weather");
const previewAtmosphere = params.get("atmosphere");
const previewDate = params.get("date");
const atmosphereDemo = params.get("demo") === "day-to-night";
const christmasLightingDemo = params.get("demo") === "christmas-sunset-to-night";
if (previewDate && /^\d{4}-\d{2}-\d{2}$/.test(previewDate) &&
    !Number.isNaN(new Date(`${previewDate}T12:00:00`).getTime())) {
  document.documentElement.dataset.nookPreviewDate = previewDate;
}
if (previewAtmosphere === "original") {
  document.documentElement.dataset.nookAtmospherePreview = "original";
}
if (previewTime || previewWeather || previewAtmosphere === "original" || atmosphereDemo ||
    christmasLightingDemo || previewDate || params.has("holidays")) {
  try {
    const allowedTimes = new Set(["morning", "afternoon", "sunset", "night"]);
    const allowedWeathers = new Set(["clear", "partly-cloudy", "overcast", "rain", "snow", "fog"]);
    const existing = JSON.parse(localStorage.getItem("spineSociety.nookAtmosphere.v1") || "{}");
    const next = {
      liveWeather: false,
      dayNight: false,
      holidays: params.get("holidays") !== "off",
      time: previewAtmosphere === "original" || atmosphereDemo
        ? "afternoon"
        : christmasLightingDemo ? "sunset"
        : (allowedTimes.has(previewTime) ? previewTime : (existing.time || "afternoon")),
      weather: allowedWeathers.has(previewWeather) ? previewWeather : (existing.weather || "clear"),
    };
    localStorage.setItem("spineSociety.nookAtmosphere.v1", JSON.stringify(next));
  } catch {}
}
const titles = [
  "The Lantern at Fenwick", "A Map of Quiet Rooms", "The Orchard Clock",
  "Letters from Alder House", "The Blue Thread Almanac", "Winter at Bellweather",
  "A Garden for the Rain", "The Walnut Staircase", "Notes from the Quiet Coast",
  "The Last Chapter at Home", "The Amber Window", "The Bookbinder's Journal",
  "Moss and Moonlight", "A Very Long Book Title Kept Entirely Inside Its Cover",
];
const defaultLibrary = Object.fromEntries(titles.slice(0, count).map((title, i) => [
  `fictional-book-${i}`,
  { title, author: "Fictional Author", category: "Fiction",
    status: i < completedCount ? "Completed" : "In Progress",
    ...(i < completedCount ? { completedAt: Date.now() - (i + 1) * 86400000 } : {}),
    shelfOrder: i, shelfX: i * 78, lengthType: "Pages", lengthCount: 240 + i * 35 },
]));
const shelfFateBooks = [
  { title: "The Lantern at Fenwick", author: "Mara Vale", category: "Mystery",
    genre: "Mystery", status: "In Progress", lengthType: "pages", lengthCount: 308,
    synopsis: "A fictional test synopsis.", image: "tests/fixtures/fictional-book-cover.svg" },
  { title: "The Orchard Clock", author: "Nell Arbour", category: "Romance",
    genre: "Romance", status: "Want to Read", lengthType: "pages", lengthCount: 276 },
  { title: "Letters from Alder House", author: "C. Rowan", category: "Mystery",
    status: "Completed" },
  { title: "A Quiet Staircase", category: "Book Club Pick", status: "Want to Read",
    description: "Fictional description for the browser fixture." },
];
for (let index = shelfFateBooks.length; index < Math.min(count, 40); index++) {
  const number = String(index + 1).padStart(2, "0");
  const genres = ["Mystery", "Romance", "Fantasy", "Historical Fiction"];
  const statuses = ["Want to Read", "In Progress", "Completed"];
  const genre = genres[index % genres.length];
  shelfFateBooks.push({
    title: `Fictional Volume ${number}`,
    author: `Fictional Author ${number}`,
    genre,
    category: genre,
    status: statuses[index % statuses.length],
    lengthType: "pages",
    lengthCount: 180 + index * 11,
    synopsis: `Fictional test synopsis for volume ${number}.`,
  });
}
const shelfFateLibrary = Object.fromEntries(
  shelfFateBooks.slice(0, count).map((record, index) => [`fictional-book-${index}`, record])
);
const storageKey = `living-nook-local-only-${count}`;
const shelfFateLibraryKey = `shelf-fate-local-only-${count}`;
const shelfFateProfileKey = `shelf-fate-profile-local-only-${count}`;
let library = shelfFateTest ? shelfFateLibrary : defaultLibrary;
if (shelfFateTest) {
  try {
    const persisted = JSON.parse(sessionStorage.getItem(shelfFateLibraryKey) || "null");
    if (persisted && typeof persisted === "object") library = persisted;
  } catch { /* A clean local test session starts with fictional seed books. */ }
}
const firstBookmarks = [
  {
    sourceBookId: "fictional-source-book-0",
    title: "The Lantern at Fenwick",
    author: "Mara Vale",
    category: "Literary Fiction",
    status: "Want to Read",
    lengthType: "pages",
    lengthCount: 286,
    savedAt: 10,
    sourceReaderName: "Fictional Source Reader",
  },
  {
    sourceBookId: "fictional-source-book-1",
    title: "A Map of Quiet Rooms",
    author: "Nell Arbour",
    category: "Historical Fiction",
    status: "Completed",
    lengthType: "pages",
    lengthCount: 312,
    savedAt: 11,
  },
];
const statuses = ["Want to Read", "In Progress", "Completed"];
const bookmarks = Object.fromEntries(Array.from({ length: bookmarkCount }, (_, i) => [
  `fictional-bookmark-${i}`,
  firstBookmarks[i] ?? {
    sourceBookId: `fictional-source-book-${i}`,
    title: `An Antiquarian Discovery ${String(i + 1).padStart(2, "0")}`,
    author: `Fictional Author ${String(i + 1).padStart(2, "0")}`,
    category: "Literary Fiction",
    status: statuses[i % statuses.length],
    lengthType: "pages",
    lengthCount: 220 + i * 7,
    savedAt: 10 + i,
    sourceReaderName: `Fictional Reader ${String(i + 1).padStart(2, "0")}`,
  },
]));
const circleSeeds = [
  { id: "v2_fictional-circle-0", name: "The Candlelight Circle",
    nextRead: { title: "The Glass Conservatory", author: "E. Marlowe", lengthType: "Pages", lengthCount: 320 },
    bookmark: { unit: "page", value: 142, total: 320, percent: 44, readKey: "title:the glass conservatory|author:e. marlowe", updatedAt: Date.now() } },
  { id: "v2_fictional-circle-1", name: "Winter Folio Society",
    nextRead: { title: "Chronicles of the Salt Marsh", author: "H. Penn", lengthType: "Chapters", lengthCount: 18 },
    bookmark: null },
  { id: "v2_fictional-circle-2", name: "Midnight Marginalia",
    nextRead: { title: "A Study in Cedar", author: "R. Finch", lengthType: "Pages", lengthCount: 260 },
    bookmark: { unit: "percentage", value: 68, total: 100, percent: 68, readKey: "title:a study in cedar|author:r. finch", updatedAt: Date.now() } },
  { id: "v2_fictional-circle-3", name: "Quiet Hearth Readers",
    nextRead: null, bookmark: null },
];
const seededCircles = circleSeeds.slice(0, circleCount);
const readerCirclesV2 = Object.fromEntries(seededCircles.map(circle => [
  circle.id,
  {
    name: circle.name,
    access: { ownerUid: uid, members: { [uid]: { role: "owner" }, "fictional-peer-1": { role: "member" } } },
    ...(circle.nextRead ? { nextRead: circle.nextRead } : {}),
    societyRoom: {
      bookmarks: circle.bookmark ? { [uid]: circle.bookmark } : {},
    },
  },
]));
const userClubs = Object.fromEntries(seededCircles.map(circle => [circle.id, true]));
const circleInvitations = invitationCount ? {
  [uid]: Object.fromEntries(Array.from({ length: invitationCount }, (_, i) => [
    `v2_invite-circle-${i}`,
    {
      [`fictional_inv_${i}_abcdefgh`]: {
        clubId: `v2_invite-circle-${i}`,
        status: "offered",
        invitedByName: `Fictional Host ${i + 1}`,
        createdAt: Date.now() - i * 60000,
      },
    },
  ])),
} : {};
const firstActiveBookId = Object.entries(library).find(([, b]) => b.status === "In Progress")?.[0]
  || (count ? "fictional-book-0" : "");
const records = {
  users: {
    [uid]: {
      username: "FictionalReader", displayName: "Reader", avatar: "📚",
      readerProfile: {
        biography: "",
        currentlyReadingBookId: firstActiveBookId,
        ...(Number.isInteger(goalTarget) && goalTarget >= 1 && goalTarget <= 500
          ? { annualGoal: { year: new Date().getFullYear(), target: goalTarget, updatedAt: Date.now() } }
          : {}),
      },
      library: structuredClone(library),
      bookmarks,
      clubs: userClubs,
    },
  },
  readerCirclesV2,
  circleInvitations,
};
if (shelfFateTest) {
  try {
    const persistedProfile = JSON.parse(sessionStorage.getItem(shelfFateProfileKey) || "null");
    if (persistedProfile && typeof persistedProfile === "object") {
      records.users[uid].readerProfile = persistedProfile;
    }
  } catch { /* A clean local test session starts with a fictional default profile. */ }
}
export const auth = {
  currentUser: {
    uid,
    email: "fictional@example.invalid",
    emailVerified: true,
    async reload() {},
    async getIdToken() { return "fictional-mobile-layout-token"; },
  },
};
window.__mobileLayoutTest = {
  uid,
  count,
  bookmarkCount,
  writes: [],
  authReady: false,
  setVerified: value => { auth.currentUser.emailVerified = value === true; },
  setAtmospherePreview(time, weather = "clear") {
    if (!new Set(["morning", "afternoon", "sunset", "night"]).has(time) ||
        !new Set(["clear", "partly-cloudy", "overcast", "rain", "snow", "fog"]).has(weather)) return false;
    const dayNight = document.querySelector("#nookDayNight");
    if (dayNight?.checked) {
      dayNight.checked = false;
      dayNight.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const weatherSelect = document.querySelector("#nookManualWeather");
    const timeSelect = document.querySelector("#nookManualTime");
    if (!weatherSelect || !timeSelect) return false;
    weatherSelect.value = weather;
    weatherSelect.dispatchEvent(new Event("change", { bubbles: true }));
    timeSelect.value = time;
    timeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  },
  setPreviewDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(new Date(`${value}T12:00:00`).getTime())) return false;
    document.documentElement.dataset.nookPreviewDate = value;
    document.dispatchEvent(new Event("visibilitychange"));
    return true;
  },
};
if (atmosphereDemo || christmasLightingDemo) {
  const startDemo = () => {
    if (!document.querySelector("#nookScreen.active")) return false;
    let phase = 0;
    let timer;
    const advance = () => {
      if (!document.querySelector("#nookScreen.active")) return;
      if (document.visibilityState === "hidden") {
        timer = setTimeout(advance, 1000);
        return;
      }
       const time = christmasLightingDemo
         ? (phase === 0 ? "sunset" : "night")
         : (phase === 0 ? "afternoon" : "night");
       window.__mobileLayoutTest.setAtmospherePreview(time, "clear");
      phase = (phase + 1) % 2;
      timer = setTimeout(advance, 6500);
    };
    advance();
    return true;
  };
  if (!startDemo()) {
    const nook = document.querySelector("#nookScreen");
    if (nook) {
      const observer = new MutationObserver(() => {
        if (startDemo()) observer.disconnect();
      });
      observer.observe(nook, { attributes: true, attributeFilter: ["class"] });
      setTimeout(() => observer.disconnect(), 120000);
    }
  }
}
const subscriptions = new Set();
let authCallback;
try {
  const stored = JSON.parse(sessionStorage.getItem(storageKey) || "null");
  if (stored?.schemaVersion === 2) records.users[uid].shelfArrangementV2 = stored;
  else records.users[uid].shelfArrangementV1 = stored;
} catch { /* An empty local test session has no arrangement. */ }
function valueAt(path) {
  return path.split("/").filter(Boolean).reduce((value, key) => value?.[key], records) ?? null;
}
window.__mobileLayoutTest.read = path => structuredClone(valueAt(path));
function writeAt(path, value, deleting = false) {
  const keys = path.split("/").filter(Boolean);
  const leaf = keys.pop();
  const parent = keys.reduce((node, key) => node?.[key], records);
  if (!parent || !leaf) return;
  if (deleting) delete parent[leaf];
  else parent[leaf] = structuredClone(value);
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
export const connectAuthEmulator = () => {};
export class GoogleAuthProvider {}
export const getDatabase = () => ({ localTestOnly: true });
export const connectDatabaseEmulator = () => {};
export const ref = (_database, path) => ({ path });
export const get = async reference => snapshot(valueAt(reference.path));
function notify(path) {
  for (const subscription of subscriptions) {
    if (subscription.path === path ||
        path.startsWith(`${subscription.path}/`) ||
        subscription.path.startsWith(`${path}/`)) {
      subscription.callback(snapshot(valueAt(subscription.path)));
    }
  }
}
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
  const keys = Object.keys(patch);
  if (reference.path === `users/${uid}` &&
      keys.every(key => ["email", "updatedAt"].includes(key))) return;
  const currentBookUpdate = shelfFateTest &&
    reference.path === `users/${uid}/readerProfile` &&
    keys.length === 1 && keys[0] === "currentlyReadingBookId" &&
    (patch.currentlyReadingBookId === "" ||
      Object.hasOwn(records.users[uid].library, patch.currentlyReadingBookId));
  const personalProgressMatch = reference.path.match(new RegExp(`^users/${uid}/library/([A-Za-z0-9_-]+)$`));
  const personalProgressUpdate = Boolean(personalProgressMatch) &&
    Object.hasOwn(records.users[uid].library, personalProgressMatch[1]) &&
    keys.every(key => ["currentPage", "totalPages", "lengthCount", "lengthType", "progressUpdatedAt"].includes(key));
  if (personalProgressUpdate && auth.currentUser?.uid === uid && auth.currentUser?.emailVerified === true) {
    Object.assign(records.users[uid].library[personalProgressMatch[1]], structuredClone(patch));
    notify(reference.path);
    return;
  }
  if (!currentBookUpdate || auth.currentUser?.uid !== uid ||
      auth.currentUser?.emailVerified !== true) {
    throw new Error("Unexpected write during local Shelf of Fate test");
  }
  records.users[uid].readerProfile = {
    ...(records.users[uid].readerProfile || {}),
    ...structuredClone(patch),
  };
  sessionStorage.setItem(shelfFateProfileKey, JSON.stringify(records.users[uid].readerProfile));
  notify(reference.path);
}
export async function signOut() {
  auth.currentUser = null;
  await authCallback?.(null);
}
export const browserLocalPersistence = {};
export const setPersistence = async () => {};
function forbidden() { throw new Error("Mutation/auth action is outside this local layout test"); }
export async function set(reference, value) {
  if (reference.path !== `users/${uid}/readerProfile/annualGoal` ||
      auth.currentUser?.uid !== uid || auth.currentUser?.emailVerified !== true) {
    return forbidden();
  }
  if (value === null) {
    writeAt(reference.path, null, true);
  } else {
    if (!value || typeof value !== "object" ||
        !Number.isInteger(value.year) || value.year < 2000 || value.year > 2100 ||
        !Number.isInteger(value.target) || value.target < 1 || value.target > 500 ||
        typeof value.updatedAt !== "number" || value.updatedAt < 0) {
      throw new Error("Invalid annualGoal payload");
    }
    writeAt(reference.path, value);
  }
  window.__mobileLayoutTest.writes.push({ path: reference.path, operation: "set", value: structuredClone(value) });
  notify(reference.path);
}
export const push = forbidden;
export async function remove(reference) {
  if (!new RegExp(`^users/${uid}/bookmarks/[A-Za-z0-9_-]+$`).test(reference.path)) {
    throw new Error("Unexpected write during local layout test");
  }
  writeAt(reference.path, null, true);
  window.__mobileLayoutTest.writes.push({ path: reference.path, operation: "remove" });
  notify(reference.path);
}
export async function runTransaction(reference, updater) {
  if (auth.currentUser?.uid !== uid) {
    return forbidden();
  }
  const arrangementPath = `users/${uid}/shelfArrangementV2`;
  const discoveryBookPath = new RegExp(`^users/${uid}/library/discovery_[A-Za-z0-9_-]+$`);
  if (reference.path !== arrangementPath && !discoveryBookPath.test(reference.path)) {
    const bookPath = new RegExp(`^users/${uid}/library/fictional-book-[0-9]+$`);
    if (!shelfFateTest || !bookPath.test(reference.path)) return forbidden();
    const current = valueAt(reference.path);
    const next = updater(structuredClone(current));
    if (!next || !["Want to Read", "In Progress", "Completed"].includes(next.status) ||
        next.title !== current?.title) {
      return { committed: false, snapshot: snapshot(current) };
    }
    writeAt(reference.path, next);
    records.users[uid].library = Object.fromEntries(
      Object.entries(records.users[uid].library).filter(([id]) => id !== reference.path.split("/").at(-1))
        .concat([[reference.path.split("/").at(-1), next]])
    );
    sessionStorage.setItem(shelfFateLibraryKey, JSON.stringify(records.users[uid].library));
    window.__mobileLayoutTest.writes.push({ path: reference.path, value: structuredClone(next) });
    notify(reference.path);
    return { committed: true, snapshot: snapshot(next) };
  }
  const next = updater(valueAt(reference.path));
  if (next === undefined) return { committed: false, snapshot: snapshot(valueAt(reference.path)) };
  writeAt(reference.path, next);
  if (reference.path === arrangementPath) {
    sessionStorage.setItem(storageKey, JSON.stringify(next));
  }
  window.__mobileLayoutTest.writes.push({ path: reference.path, value: structuredClone(next) });
  notify(reference.path);
  return { committed: true, snapshot: snapshot(valueAt(reference.path)) };
}
export const createUserWithEmailAndPassword = forbidden;
export const signInWithEmailAndPassword = forbidden;
export const signInWithPopup = forbidden;
export const sendEmailVerification = forbidden;
export const sendPasswordResetEmail = forbidden;
