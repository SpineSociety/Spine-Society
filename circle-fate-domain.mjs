export const DEFAULT_PERMISSIONS = Object.freeze({
  nominateBooks: "allMembers",
  shuffleBooks: "allMembers",
  confirmNextRead: "ownerOnly",
  reserveBooks: "ownerOnly",
});

export const PERMISSION_ACTIONS = Object.freeze(Object.keys(DEFAULT_PERMISSIONS));
const ALLOWED_VALUES = new Set(["allMembers", "ownerOnly"]);

export function getPermission(settings, action) {
  if (!Object.hasOwn(DEFAULT_PERMISSIONS, action)) {
    throw new TypeError(`Unknown Circle of Fate action: ${action}`);
  }
  const configured = settings?.[action];
  if (configured === undefined || configured === null) return DEFAULT_PERMISSIONS[action];
  if (!ALLOWED_VALUES.has(configured)) throw new TypeError(`Invalid permission for ${action}`);
  return configured;
}

export function mayPerform({ uid, role, ownerUid, settings }, action) {
  if (!uid || !["owner", "member"].includes(role)) return false;
  if (uid === ownerUid && role === "owner") return true;
  if (role !== "member") return false;
  try {
    return getPermission(settings, action) === "allMembers";
  } catch {
    return false;
  }
}

export function normalizeSettings(settings) {
  const normalized = {};
  for (const action of PERMISSION_ACTIONS) normalized[action] = getPermission(settings, action);
  return normalized;
}

export function isAvailableCollectionBook(bookId, {
  collection = {},
  booksRead = {},
  currentRead = null,
  queuedRead = null,
  reservations = {},
} = {}) {
  const id = String(bookId || "");
  const book = collection?.[id];
  if (!id || !book || String(book.status || "").toLowerCase() === "finished" ||
      Object.hasOwn(reservations || {}, id)) return false;
  if (String(currentRead?.sourceCollectionBookId || currentRead?.bookId || "") === id ||
      String(queuedRead?.sourceCollectionBookId || queuedRead?.bookId || "") === id) return false;
  return !Object.entries(booksRead || {}).some(([entryId, record]) => {
    const sourceId = record?.sourceCollectionBookId ||
      (entryId.startsWith("fate_") ? entryId.slice("fate_".length) : entryId);
    return String(sourceId) === id;
  });
}

export function uniqueEligibleBooks({
  collection = {},
  nominations = {},
  booksRead = {},
  currentRead = null,
  queuedRead = null,
  reservations = {},
} = {}) {
  const nominationRows = Array.isArray(nominations)
    ? nominations
    : Object.values(nominations || {});
  const nominatedIds = new Set(nominationRows
    .map((row) => String(row?.bookId || ""))
    .filter(Boolean));
  const books = [];
  const seen = new Set();
  for (const [rawId, record] of Object.entries(collection || {})) {
    const id = String(rawId);
    if (!id || seen.has(id) || !nominatedIds.has(id) || !record ||
        typeof record !== "object" || !isAvailableCollectionBook(id, {
          collection, booksRead, currentRead, queuedRead, reservations,
        })) continue;
    seen.add(id);
    const nomination = nominationRows.find((row) => String(row?.bookId || "") === id);
    books.push({
      ...record,
      id,
      genre: record.genre || record.category || "Literary Fiction",
      shelf: record.shelf || record.status || "Want to Read",
      pages: Number.isInteger(Number(record.pages)) && Number(record.pages) > 0
        ? Number(record.pages) : 280,
      nominee: nomination?.nominatedByName || "The Circle",
      nominatedByUid: nomination?.nominatedByUid || "",
      nominatedByName: nomination?.nominatedByName || "",
      synopsis: record.synopsis || "A story chosen from this circle’s own collection.",
      color: record.color || "#58313a",
    });
  }
  return books;
}

export function unbiasedIndex(size, getUint32 = defaultUint32) {
  if (!Number.isSafeInteger(size) || size < 1 || size > 0x100000000) {
    throw new RangeError("The candidate set must contain between 1 and 2^32 books.");
  }
  const range = 0x100000000;
  const limit = Math.floor(range / size) * size;
  for (;;) {
    const word = getUint32() >>> 0;
    if (word < limit) return word % size;
  }
}

function defaultUint32() {
  const word = new Uint32Array(1);
  globalThis.crypto.getRandomValues(word);
  return word[0];
}

export function buildSelectionRecord({ drawId, book, uid, now }) {
  if (!drawId || !book?.id || !uid || !Number.isFinite(now)) {
    throw new TypeError("A draw requires an eligible book, account, identifier, and timestamp.");
  }
  return {
    bookId: String(book.id),
    title: String(book.title || ""),
    author: String(book.author || ""),
    addedBy: String(book.addedBy || ""),
    sourceCircleFateNominationBookId: String(book.id),
    nominatedByUid: String(book.nominatedByUid || ""),
    nominatedByName: String(book.nominatedByName || ""),
    selectedBy: uid,
    selectedAt: now,
  };
}

export function buildNextReadRecord({ book, drawId, uid, now }) {
  if (!book?.id || !drawId || !uid || !Number.isFinite(now)) {
    throw new TypeError("A next-read confirmation requires a saved Circle of Fate draw.");
  }
  return {
    sourceCollectionBookId: String(book.id),
    sourceCircleOfFateDrawId: drawId,
    sourceCircleFateNominationBookId: String(book.id),
    title: String(book.title || ""),
    author: String(book.author || ""),
    addedBy: String(book.addedBy || ""),
    nominatedByUid: String(book.nominatedByUid || ""),
    nominatedByName: String(book.nominatedByName || ""),
    setBy: uid,
    setAt: now,
  };
}

export function buildFinishedReadRecord({ book, drawId, uid, now }) {
  if (!book?.id || !drawId || !uid || !Number.isFinite(now)) {
    throw new TypeError("A finished-read record requires its Circle of Fate source.");
  }
  return {
    title: String(book.title || ""),
    author: String(book.author || ""),
    addedBy: String(book.addedBy || ""),
    sourceCollectionBookId: String(book.id),
    sourceCircleOfFateDrawId: drawId,
    sourceCircleFateNominationBookId: String(book.id),
    nominatedByUid: String(book.nominatedByUid || ""),
    nominatedByName: String(book.nominatedByName || ""),
    finishedAt: now,
    finishedBy: uid,
  };
}
