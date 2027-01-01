// Local browser-test adapter only. No Firebase SDK or network connection.
const uid = "fictional-mobile-layout-reader";
const params = new URL(location.href).searchParams;
const signedOut = params.get("signedOut") === "1";
const count = Number(params.get("books") || 3);
const loungeCircleCount = params.has("loungeCircles")
  ? Math.max(0, Math.min(20, Math.floor(Number(params.get("loungeCircles")) || 0)))
  : params.get("circles") === "1" ? 1 : 0;
const spacedShelves = params.get("spacedShelves") === "1";
const addBookTest = params.get("addBook") === "1";
const shelfFateTest = params.get("shelfFate") === "1";
const circleJoinTest = params.get("circleJoin") === "1";
const selfIndexTest = params.get("selfIndex") === "1";
const denyCircleMemberList = params.get("denyCircleMemberList") === "1";
const missingRosterTest = params.get("missingRoster") === "1";
const conflictingRosterTest = params.get("conflictingRoster") === "1";
const denyRosterCreate = params.get("denyRosterCreate") === "1";
const allowRosterCreate = params.get("allowRosterCreate") === "1";
const bookmarkCount = Math.max(0, Number(params.get("bookmarks") ?? 2));
const titles = [
  "The Lantern at Fenwick", "A Map of Quiet Rooms", "The Orchard Clock",
  "Letters from Alder House", "The Blue Thread Almanac", "Winter at Bellweather",
  "A Garden for the Rain", "The Walnut Staircase", "Notes from the Quiet Coast",
  "The Last Chapter at Home", "The Amber Window", "The Bookbinder's Journal",
  "Moss and Moonlight", "A Very Long Book Title Kept Entirely Inside Its Cover",
];
const defaultLibrary = Object.fromEntries(titles.slice(0, count).map((title, i) => [
  `fictional-book-${i}`,
  { title, author: "Fictional Author", category: "Fiction", status: "In Progress",
    shelfOrder: i, shelfX: i * (spacedShelves ? 112 : 78), lengthType: "Pages", lengthCount: 240 + i * 35 },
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
const records = {
  users: {
    [uid]: {
      username: "FictionalReader", displayName: "Reader", avatar: "📚",
      readerProfile: { biography: "", currentlyReadingBookId: count ? "fictional-book-0" : "" },
      library: structuredClone(library),
      bookmarks,
    },
  },
};
const existingCircleId = "v2_fictional_lounge_circle";
const legacyCircleId = "legacy_fictional_lounge_circle";
if (loungeCircleCount > 0) {
  records.circleMembershipsV2 = { [uid]: {} };
  records.readerCirclesV2 = {};
  records.circleAliases = { [legacyCircleId]: existingCircleId };
  records.users[uid].clubs = { [legacyCircleId]: true };
  for (let index = 0; index < loungeCircleCount; index += 1) {
    const circleId = index === 0 ? existingCircleId : `v2_fictional_lounge_circle_${index + 1}`;
    records.users[uid].clubs[circleId] = true;
    const circle = {
      schemaVersion: 2,
      name: index === 0 ? "The Fictional Reading Circle" : `Fictional Reading Circle ${index + 1}`,
      createdAt: 1,
      creationRequestId: `fictional-create-${index + 1}`,
      authority: {
        ownerUid: uid,
        creationRequestId: `fictional-create-${index + 1}`,
      },
      access: {
        ownerUid: params.get("oldClientRoom") === "1" ? "fictional-circle-owner" : uid,
        members: {
          ...(params.get("oldClientRoom") === "1"
            ? {
              "fictional-circle-owner": { role: "owner", joinedAt: 1 },
              [uid]: { role: "member", joinedAt: 2 },
            }
            : {
              [uid]: { role: "owner", joinedAt: 1 },
              "fictional-second-reader": { role: "member", joinedAt: 2 },
            }),
        },
        roster: {
          ...(params.get("oldClientRoom") === "1"
            ? {
              "fictional-circle-owner": { role: "owner", joinedAt: 1 },
              [uid]: { role: "member", joinedAt: 2 },
            }
            : {
              [uid]: { role: "owner", joinedAt: 1 },
              "fictional-second-reader": { role: "member", joinedAt: 2 },
            }),
        },
      },
    };
    if (missingRosterTest) delete circle.access.roster[uid];
    if (conflictingRosterTest) {
      circle.access.roster[uid] = { role: "member", joinedAt: 1 };
    }
    if (params.get("oldClientRoom") === "1") {
      circle.authority.ownerUid = "fictional-circle-owner";
      records.users["fictional-circle-owner"] = {
        username: "FictionalOwner",
        avatar: "📚",
      };
    }
    records.circleMembershipsV2[uid][circleId] = {
      role: params.get("oldClientRoom") === "1" ? "member" : "owner",
      status: "active",
      joinedAt: params.get("oldClientRoom") === "1" ? 2 : 1,
    };
    records.readerCirclesV2[circleId] = circle;
  }
  records.circleInvitations = {
    [uid]: {
      [existingCircleId]: {
        "fictional-invite-001": {
          clubId: existingCircleId,
          issuedBy: "fictional-second-reader",
          issuedAt: 3,
          status: "offered",
        },
        "fictional-invite-002": {
          clubId: existingCircleId,
          issuedBy: "fictional-second-reader",
          issuedAt: 4,
          status: "declined",
        },
      },
      [legacyCircleId]: {
        "fictional-invite-001": {
          clubId: legacyCircleId,
          issuedBy: "fictional-second-reader",
          issuedAt: 3,
          status: "offered",
        },
      },
    },
  };
  if (selfIndexTest) {
    delete records.circleMembershipsV2[uid][existingCircleId];
  }
}
if (params.get("staleCircle") === "1") {
  records.users[uid].clubs = {
    ...(records.users[uid].clubs || {}),
    legacy_unmapped_fictional_circle: true,
  };
}
if (circleJoinTest) {
  const invitedCircleId = "v2_fictional_invited_circle";
  const invitedLegacyId = "legacy_fictional_invited_circle";
  const inviteId = "fictional_invitation_001";
  records.users[uid].clubs = {};
  records.circleMembershipsV2 = { [uid]: {} };
  records.circleAliases = { [invitedLegacyId]: invitedCircleId };
  records.readerCirclesV2 = {
    [invitedCircleId]: {
      schemaVersion: 2,
      name: "The Fictional Invite Circle",
      createdAt: 1,
      authority: { ownerUid: "fictional-circle-owner" },
      access: {
        ownerUid: "fictional-circle-owner",
        members: {
          "fictional-circle-owner": { role: "owner", joinedAt: 1 },
        },
        roster: {
          "fictional-circle-owner": { role: "owner", joinedAt: 1 },
        },
        requests: {
          [uid]: { status: "approved", invitationId: inviteId },
        },
      },
    },
  };
  records.circleInvitations = {
    [uid]: {
      [invitedCircleId]: {
        [inviteId]: {
          clubId: invitedCircleId,
          issuedBy: "fictional-circle-owner",
          issuedAt: 2,
          status: "offered",
        },
      },
      [invitedLegacyId]: {
        [inviteId]: {
          clubId: invitedLegacyId,
          issuedBy: "fictional-circle-owner",
          issuedAt: 2,
          status: "offered",
        },
      },
    },
  };
}
if (shelfFateTest) {
  try {
    const persistedProfile = JSON.parse(sessionStorage.getItem(shelfFateProfileKey) || "null");
    if (persistedProfile && typeof persistedProfile === "object") {
      records.users[uid].readerProfile = persistedProfile;
    }
  } catch { /* A clean local test session starts with a fictional default profile. */ }
}
export const auth = {
  currentUser: signedOut ? null : {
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
  loungeCircleCount,
  writes: [],
  deniedReads: [],
  authReady: false,
  async signInAgain() {
    auth.currentUser = {
      uid,
      email: "fictional@example.invalid",
      emailVerified: true,
      async reload() {},
      async getIdToken() { return "fictional-mobile-layout-token"; },
    };
    await authCallback?.(auth.currentUser);
  },
  setVerified: value => { auth.currentUser.emailVerified = value === true; },
};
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
export const ref = (_database, path) => ({
  path: path.replace(/^clubs\/(v2_[A-Za-z0-9_-]+)(?=\/|$)/, "readerCirclesV2/$1"),
});
function deniedMemberCollection(path) {
  return denyCircleMemberList &&
    /^readerCirclesV2\/v2_[A-Za-z0-9_-]+\/access\/members$/.test(path);
}
function permissionDenied(path) {
  window.__mobileLayoutTest.deniedReads.push(path);
  const error = new Error("Permission denied by the fictional compatibility rules fixture.");
  error.code = "PERMISSION_DENIED";
  return error;
}
export const get = async reference => {
  if (deniedMemberCollection(reference.path)) throw permissionDenied(reference.path);
  return snapshot(valueAt(reference.path));
};
let addedBookSequence = 0;
export const push = reference => {
  if (!addBookTest || reference.path !== `users/${uid}/library`) return forbidden();
  addedBookSequence += 1;
  return { path: `${reference.path}/fictional-added-${addedBookSequence}` };
};
export async function set(reference, value) {
  const rosterMatch = reference.path.match(
    /^readerCirclesV2\/(v2_[A-Za-z0-9_-]+)\/access\/roster\/([A-Za-z0-9_-]+)$/
  );
  if (rosterMatch && rosterMatch[2] === uid && allowRosterCreate) {
    const [, circleId] = rosterMatch;
    const circle = records.readerCirclesV2?.[circleId];
    const canonical = circle?.access?.members?.[uid];
    const index = records.circleMembershipsV2?.[uid]?.[circleId];
    const expected = canonical && {
      role: canonical.role,
      ...(Number.isFinite(canonical.joinedAt) ? { joinedAt: canonical.joinedAt } : {}),
    };
    if (denyRosterCreate || valueAt(reference.path) !== null ||
        index?.status !== "active" || value?.role !== expected?.role ||
        value?.joinedAt !== expected?.joinedAt ||
        Object.keys(value || {}).some(key => !["role", "joinedAt"].includes(key))) {
      return forbidden();
    }
    writeAt(reference.path, value);
    window.__mobileLayoutTest.writes.push({ path: reference.path, value: structuredClone(value) });
    notify(reference.path);
    return;
  }
  if (reference.path === `users/${uid}/clubs/${legacyCircleId}` && value === null &&
      records.users[uid]?.clubs?.[legacyCircleId] === true) {
    const canonicalId = records.circleAliases?.[legacyCircleId];
    const membership = records.circleMembershipsV2?.[uid]?.[canonicalId];
    const canonicalRole =
      records.readerCirclesV2?.[canonicalId]?.access?.members?.[uid]?.role;
    if (membership?.status === "active" &&
        membership.role === canonicalRole &&
        ["owner", "member"].includes(canonicalRole)) {
      writeAt(reference.path, null, true);
      window.__mobileLayoutTest.writes.push({ path: reference.path, value: null });
      notify(reference.path);
      return;
    }
  }
  if (selfIndexTest &&
      reference.path === `circleMembershipsV2/${uid}/v2_fictional_lounge_circle` &&
      value?.role === "owner" &&
      value?.status === "active" &&
      value?.joinedAt === 1 &&
      Object.keys(value).every(key => ["role", "status", "joinedAt"].includes(key))) {
    writeAt(reference.path, value);
    window.__mobileLayoutTest.writes.push({
      path: reference.path,
      value: structuredClone(value),
    });
    notify(reference.path);
    return;
  }
  if (circleJoinTest) {
    const allowedCircleJoinPath =
      reference.path === `circleInvitations/${uid}/v2_fictional_invited_circle/fictional_invitation_001/status` &&
        ["accepted", "consumed"].includes(value) ||
      reference.path === `readerCirclesV2/v2_fictional_invited_circle/access/members/${uid}` &&
        value?.role === "member" &&
        value?.invitationId === "fictional_invitation_001" &&
        Number.isFinite(value?.joinedAt) ||
      reference.path === `circleMembershipsV2/${uid}/v2_fictional_invited_circle` &&
        value?.role === "member" &&
        value?.status === "active" &&
        value?.invitationId === "fictional_invitation_001" &&
        Number.isFinite(value?.joinedAt) &&
        Object.keys(value).every(key => ["role", "status", "joinedAt", "invitationId"].includes(key)) ||
      reference.path === `readerCirclesV2/v2_fictional_invited_circle/access/roster/${uid}` &&
        value?.role === "member" &&
        Object.keys(value).every(key => ["role", "joinedAt"].includes(key)) ||
      reference.path === `users/${uid}/clubs/v2_fictional_invited_circle` && value === true;
    if (allowedCircleJoinPath) {
      writeAt(reference.path, value, value === null);
      window.__mobileLayoutTest.writes.push({
        path: reference.path,
        value: structuredClone(value),
      });
      notify(reference.path);
      return;
    }
  }
  if (!addBookTest ||
      !new RegExp(`^users/${uid}/library/fictional-added-[0-9]+$`).test(reference.path) ||
      typeof value?.title !== "string" || !value.title.trim()) return forbidden();
  writeAt(reference.path, value);
  window.__mobileLayoutTest.writes.push({ path: reference.path, value: structuredClone(value) });
  notify(`users/${uid}/library`);
}
function notify(path) {
  for (const subscription of subscriptions) {
    if (subscription.path === path ||
        path.startsWith(`${subscription.path}/`) ||
        subscription.path.startsWith(`${path}/`)) {
      subscription.callback(snapshot(valueAt(subscription.path)));
    }
  }
}
export function onValue(reference, callback, onError) {
  let active = true;
  const subscription = { path: reference.path, callback, onError };
  subscriptions.add(subscription);
  queueMicrotask(() => {
    if (!active) return;
    if (deniedMemberCollection(reference.path)) onError?.(permissionDenied(reference.path));
    else callback(snapshot(valueAt(reference.path)));
  });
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
