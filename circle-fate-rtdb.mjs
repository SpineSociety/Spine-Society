import {
  DEFAULT_PERMISSIONS,
  buildNextReadRecord,
  buildFinishedReadRecord,
  buildSelectionRecord,
  uniqueEligibleBooks,
  unbiasedIndex,
} from "./circle-fate-domain.mjs";

const circlePath = (clubId, tail = "") =>
  `clubs/${clubId}${tail ? `/${tail}` : ""}`;

export function createCircleFateRtdb({
  database,
  ref,
  get,
  onValue,
  set,
  remove,
  runTransaction,
  update,
  routePath = (path) => path,
  uid,
  clubId,
  now = () => Date.now(),
  makeId = () => globalThis.crypto.randomUUID().replaceAll("-", ""),
}) {
  if (!database || !ref || !get || !onValue || !set || !remove || !runTransaction || !update || !uid || !clubId) {
    throw new TypeError("Circle of Fate requires an authenticated Firebase RTDB session.");
  }
  const dbRef = (tail = "") => ref(database, routePath(circlePath(clubId, tail)));
  const getValue = async (tail) => (await get(dbRef(tail))).val();
  const transactionWithLiveSnapshot = (tail, updateCurrent) => new Promise((resolve, reject) => {
    let unsubscribe;
    let started = false;
    unsubscribe = onValue(
      dbRef(tail),
      async () => {
        if (started) return;
        started = true;
        try {
          const result = await runTransaction(dbRef(tail), updateCurrent);
          unsubscribe?.();
          resolve(result);
        } catch (error) {
          unsubscribe?.();
          reject(error);
        }
      },
      (error) => {
        unsubscribe?.();
        reject(error);
      },
    );
  });
  const requireUniqueEligibleBook = async (bookId) => {
    const [collection, nominations, reservations, booksRead, currentRead, queuedRead] = await Promise.all([
      getValue("collection"),
      getValue("societyRoom/circleOfFate/nominations"),
      getValue("societyRoom/circleOfFate/reservations"),
      getValue("booksRead"),
      getValue("nextRead"),
      getValue("societyRoom/nextSharedRead"),
    ]);
    const pool = uniqueEligibleBooks({
      collection,
      nominations,
      booksRead,
      currentRead,
      queuedRead,
      reservations,
    });
    const book = pool.find((candidate) => candidate.id === String(bookId));
    if (!book) throw new Error("That book is no longer eligible in this Circle.");
    return book;
  };

  return {
    async load() {
      const [collection, nominations, draws, reservations, permissions, booksRead, currentRead, queuedRead] = await Promise.all([
        getValue("collection"),
        getValue("societyRoom/circleOfFate/nominations"),
        getValue("societyRoom/circleOfFate/draws"),
        getValue("societyRoom/circleOfFate/reservations"),
        getValue("societyRoom/circleOfFate/permissions"),
        getValue("booksRead"),
        getValue("nextRead"),
        getValue("societyRoom/nextSharedRead"),
      ]);
      return {
        collection: collection || {},
        fate: {
          nominations: nominations || {},
          draws: draws || {},
          reservations: reservations || {},
          permissions: permissions || {},
        },
        booksRead: booksRead || {},
        currentRead: currentRead || null,
        queuedRead: queuedRead || null,
      };
    },

    async initializeDefaultPermissions() {
      const [ownerUid, role, current] = await Promise.all([
        getValue("access/ownerUid"),
        getValue(`access/members/${uid}/role`),
        getValue("societyRoom/circleOfFate/permissions"),
      ]);
      if (ownerUid !== uid || role !== "owner") {
        if (!current) throw new Error("The Circle owner must initialize Circle of Fate permissions first.");
        return current;
      }
      if (current && Object.keys(current).some((action) => !Object.hasOwn(DEFAULT_PERMISSIONS, action))) {
        throw new Error("Circle of Fate has unsupported permission keys; ask the owner to review its settings.");
      }
      const normalized = { ...DEFAULT_PERMISSIONS, ...(current || {}) };
      for (const [action, value] of Object.entries(normalized)) {
        if (!["allMembers", "ownerOnly"].includes(value)) {
          throw new Error(`Circle of Fate has an invalid ${action} permission.`);
        }
      }
      if (JSON.stringify(current || {}) !== JSON.stringify(normalized)) {
        await set(dbRef("societyRoom/circleOfFate/permissions"), normalized);
      }
      return normalized;
    },

    nominate(bookId, book, nominatedByName = "Circle member") {
      const nomination = {
        bookId: String(bookId),
        title: String(book?.title || ""),
        author: String(book?.author || ""),
        nominatedByUid: uid,
        nominatedByName: String(nominatedByName).slice(0, 80),
        createdAt: now(),
      };
      return set(dbRef(`societyRoom/circleOfFate/nominations/${bookId}`), nomination);
    },

    async draw(bookId, drawId = makeId()) {
      const book = await requireUniqueEligibleBook(bookId);
      const record = buildSelectionRecord({ drawId, book, uid, now: now() });
      await set(dbRef(`societyRoom/circleOfFate/draws/${drawId}`), record);
      return { drawId, book };
    },

    async confirm(drawId, bookId) {
      const book = await requireUniqueEligibleBook(bookId);
      const nextRead = buildNextReadRecord({ book, drawId, uid, now: now() });
      if (await getValue("societyRoom/nextSharedRead")) {
        throw new Error("A queued read is already set. Nothing was overwritten.");
      }
      const currentResult = await transactionWithLiveSnapshot("nextRead", (current) =>
        current === null ? nextRead : undefined);
      if (currentResult.committed) return { target: "current", book };
      const queued = {
        ...nextRead,
        selectedBy: uid,
        selectedAt: now(),
      };
      const queuedResult = await transactionWithLiveSnapshot(
        "societyRoom/nextSharedRead",
        (current) => current === null ? queued : undefined,
      );
      if (!queuedResult.committed) throw new Error("A current or queued read is already set. Nothing was overwritten.");
      return { target: "queued", book };
    },

    async beginQueuedRead() {
      const queued = await getValue("societyRoom/nextSharedRead");
      if (!queued?.sourceCircleOfFateDrawId || !queued?.sourceCollectionBookId) {
        throw new Error("There is no Circle of Fate read waiting to begin.");
      }
      if (await getValue("nextRead")) throw new Error("A current read is already active. Nothing was overwritten.");
      await update(dbRef(), {
        nextRead: { ...queued, setBy: uid, setAt: now() },
        "societyRoom/nextSharedRead": null,
      });
      return { ...queued, setBy: uid };
    },

    async finishCurrentRead() {
      const current = await getValue("nextRead");
      if (!current?.sourceCircleOfFateDrawId || !current?.sourceCollectionBookId) {
        throw new Error("The current read is not a Circle of Fate selection.");
      }
      const [collection, draw, nomination] = await Promise.all([
        getValue(`collection/${current.sourceCollectionBookId}`),
        getValue(`societyRoom/circleOfFate/draws/${current.sourceCircleOfFateDrawId}`),
        getValue(`societyRoom/circleOfFate/nominations/${current.sourceCircleFateNominationBookId}`),
      ]);
      if (!collection || !draw || !nomination) {
        throw new Error("The Circle of Fate source record is missing. Nothing was finished.");
      }
      const book = {
        ...collection,
        ...current,
        id: current.sourceCollectionBookId,
        nominatedByUid: current.nominatedByUid ||
          nomination.nominatedByUid,
        nominatedByName: current.nominatedByName ||
          nomination.nominatedByName,
      };
      const record = buildFinishedReadRecord({
        book,
        drawId: current.sourceCircleOfFateDrawId,
        uid,
        now: now(),
      });
      const entryId = `fate_${book.id}`;
      await set(dbRef(`booksRead/${entryId}`), record);
      await transactionWithLiveSnapshot("nextRead", (value) =>
        value?.sourceCircleOfFateDrawId === current.sourceCircleOfFateDrawId ? null : undefined);
      const currentAfter = await getValue("nextRead");
      if (currentAfter) {
        throw new Error(
          `The current read changed while it was being finished. Its history was preserved. ` +
          `(expected ${current.sourceCircleOfFateDrawId}; found ${currentAfter.sourceCircleOfFateDrawId || "another read"})`,
        );
      }
      return { entryId, record };
    },

    async reserve(bookId, book) {
      const verifiedBook = await requireUniqueEligibleBook(bookId);
      const reservation = {
        bookId: String(bookId),
        title: verifiedBook.title,
        author: verifiedBook.author,
        reservedBy: uid,
        reservedAt: now(),
      };
      await set(dbRef(`societyRoom/circleOfFate/reservations/${bookId}`), reservation);
      return reservation;
    },

    unreserve(bookId) {
      return remove(dbRef(`societyRoom/circleOfFate/reservations/${bookId}`));
    },

    setPermissions(permissions) {
      return set(dbRef("societyRoom/circleOfFate/permissions"), permissions);
    },
  };
}
