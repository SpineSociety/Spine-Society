import { DEFAULT_PERMISSIONS } from "./circle-fate-domain.mjs";
import { bookIdentity, unifiedEligibleBooks, sourceFields } from "./circle-fate-unified.mjs";

export function createCircleFateRtdb({
  database, ref, get, onValue, set, remove, runTransaction, update,
  routePath = path => path, uid, clubId, now = () => Date.now(),
  makeId = () => globalThis.crypto.randomUUID().replaceAll("-", ""),
}) {
  if (!database || !uid || !clubId) throw new TypeError("An authenticated Circle session is required.");
  const dbRef = (tail = "") => ref(database, routePath(`clubs/${clubId}${tail ? `/${tail}` : ""}`));
  const value = async tail => (await get(dbRef(tail))).val();
  const fatePath = "societyRoom/circleOfFate";
  async function load() {
    const paths = ["collection", `${fatePath}/nominations`, `${fatePath}/draws`,
      `${fatePath}/reservations`, `${fatePath}/permissions`, "booksRead", "nextRead",
      "societyRoom/nextSharedRead", "societyRoom/nominations", "societyRoom/selections", `${fatePath}/bookClaims`];
    const [collection, nominations, draws, reservations, permissions, booksRead, currentRead,
      queuedRead, societyNominations, selections, claims] = await Promise.all(paths.map(value));
    return {
      collection: collection || {}, nominations: nominations || {},
      societyNominations: societyNominations || {}, selections: selections || {}, claims: claims || {},
      reservations: reservations || {}, booksRead: booksRead || {},
      currentRead, queuedRead,
      fate: { nominations: nominations || {}, draws: draws || {}, reservations: reservations || {},
        permissions: permissions || {} },
    };
  }
  async function eligible(id) {
    const state = await load();
    const book = unifiedEligibleBooks(state).find(book => book.id === id);
    if (!book) throw new Error("That book is no longer eligible in this Circle.");
    return { book, state };
  }
  function attribution(book) {
    return { bookId: book.id, bookKey: book.bookKey, title: book.title, author: book.author,
      nominatedByUid: book.nominatedByUid || "", nominatedByName: book.nominatedByName || "",
      ...sourceFields(book) };
  }
  function claim(book, state, at, drawId) {
    return { bookId: book.id, bookKey: book.bookKey, title: book.title, author: book.author,
      ...sourceFields(book), state, by: uid, at, ...(drawId ? { drawId } : {}) };
  }
  async function save(changes) {
    try {
      // A single multi-location update is accepted or rejected atomically.
      // Per-record rules inspect both the stored and proposed sibling state.
      await update(dbRef(), changes);
    } catch (error) {
      throw new Error("The Circle changed or your permissions no longer allow this action. Nothing was overwritten.",
        { cause: error });
    }
  }
  async function confirm(drawId, id, { voting = false } = {}) {
    const { book, state } = await eligible(id);
    if (state.queuedRead) throw new Error("A queued read is already set. Nothing was overwritten.");
    if (!voting) {
      const draw = state.fate.draws[drawId];
      if (!draw || draw.bookId !== book.id) throw new Error("A saved matching Fate draw is required.");
    }
    const at = now();
    const record = {
      ...attribution(book), setBy: uid, setAt: at,
      ...(voting ? { selectionMethod: "voting" } : { sourceCircleOfFateDrawId: drawId }),
    };
    // Voting retains the existing queue-first behavior; Fate fills an empty current slot.
    const target = voting || state.currentRead ? "societyRoom/nextSharedRead" : "nextRead";
    if (target !== "nextRead") Object.assign(record, { selectedBy: uid, selectedAt: at });
    const changes = {
      [target]: record,
      [`${fatePath}/bookClaims/${book.bookKey}`]: claim(book, "selected", at, drawId),
    };
    if (book.sourceNominationId) changes[`societyRoom/selections/${book.sourceNominationId}`] =
      { selectedBy: uid, selectedAt: at };
    await save(changes);
    return { target: target === "nextRead" ? "current" : "queued", book };
  }
  return {
    load,
    async initializeDefaultPermissions() {
      if (await value("access/ownerUid") !== uid || await value(`access/members/${uid}/role`) !== "owner") {
        throw new Error("Only the Circle Owner can initialize these settings.");
      }
      // A transaction preserves custom settings saved by another owner session.
      const result = await runTransaction(dbRef(`${fatePath}/permissions`), current =>
        current === null ? { ...DEFAULT_PERMISSIONS } : undefined);
      return result.snapshot.val();
    },
    // Kept for old integrations; the application only exposes the Society Shelf form.
    nominate(bookId, book, nominatedByName = "Circle member") {
      return set(dbRef(`${fatePath}/nominations/${bookId}`), {
        bookId, title: book.title, author: book.author, nominatedByUid: uid, nominatedByName, createdAt: now(),
      });
    },
    async draw(id, drawId = makeId()) {
      const { book } = await eligible(id);
      await set(dbRef(`${fatePath}/draws/${drawId}`), {
        ...attribution(book), selectedBy: uid, selectedAt: now(),
      });
      return { drawId, book };
    },
    confirm,
    async confirmNomination(nominationId) {
      const state = await load();
      const nomination = state.societyNominations[nominationId];
      if (!nomination) throw new Error("This nomination is no longer available.");
      const key = bookIdentity(nomination.title, nomination.author);
      const book = unifiedEligibleBooks(state).find(book => book.bookKey === key);
      if (!book) throw new Error("This book has already been chosen, reserved, or completed.");
      return confirm(null, book.id, { voting: true });
    },
    async beginQueuedRead() {
      const queued = await value("societyRoom/nextSharedRead");
      if (!queued) throw new Error("There is no shared read waiting to begin.");
      if (await value("nextRead")) throw new Error("A current read is already active. Nothing was overwritten.");
      const current = { ...queued, setBy: uid, setAt: now() };
      await save({ nextRead: current, "societyRoom/nextSharedRead": null });
      return current;
    },
    async finishCurrentRead() {
      const current = await value("nextRead");
      if (!current?.bookKey || !current?.bookId) {
        // Legacy saved Fate reads retain their source; no migration is performed.
        if (!current?.sourceCircleOfFateDrawId || !current?.sourceCollectionBookId) {
          throw new Error("The current read has no Circle of Fate source.");
        }
        const entryId = `fate_${current.sourceCollectionBookId}`;
        await save({
          [`booksRead/${entryId}`]: { ...current, finishedAt: now(), finishedBy: uid },
          nextRead: null,
        });
        return { entryId };
      }
      const at = now();
      const entryId = `unified_${current.bookId}`;
      const record = { ...current, finishedAt: at, finishedBy: uid };
      await save({
        [`booksRead/${entryId}`]: record, nextRead: null,
        [`${fatePath}/bookClaims/${current.bookKey}`]: {
          ...(await value(`${fatePath}/bookClaims/${current.bookKey}`)),
          state: "finished", by: uid, at,
        },
      });
      return { entryId, record };
    },
    async reserve(id) {
      const { book } = await eligible(id);
      const at = now();
      const reservation = { ...attribution(book), reservedBy: uid, reservedAt: at };
      await save({
        [`${fatePath}/reservations/${id}`]: reservation,
        [`${fatePath}/bookClaims/${book.bookKey}`]: claim(book, "reserved", at),
      });
      return reservation;
    },
    async unreserve(id) {
      const reservation = await value(`${fatePath}/reservations/${id}`);
      if (!reservation) throw new Error("This reservation is no longer present.");
      const changes = { [`${fatePath}/reservations/${id}`]: null };
      if (reservation.bookKey) changes[`${fatePath}/bookClaims/${reservation.bookKey}`] = null;
      await save(changes);
    },
    setPermissions: permissions => set(dbRef(`${fatePath}/permissions`), permissions),
  };
}
