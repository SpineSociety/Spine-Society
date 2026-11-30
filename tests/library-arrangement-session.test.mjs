import assert from "node:assert/strict";
import test from "node:test";
import {
  createInitialArrangement,
  hydrateArrangement,
  moveObject,
} from "../library-arrangement-model.mjs";
import { createLibraryArrangementSession } from "../library-arrangement-session.mjs";
import { hydrateArrangementV2 } from "../library-arrangement-v2.mjs";

const dimensions = book => ({ width: book.width || 60, height: book.height || 180 });
const books = [
  { id: "volume-a", shelfX: 0, width: 60, height: 180 },
  { id: "volume-b", shelfX: 80, width: 60, height: 180 },
];
const copy = value => value === null ? null : structuredClone(value);

function makeDatabase() {
  let v2 = null;
  let v1 = null;
  const listeners = new Set();
  const current = () => ({ v2: copy(v2), v1: copy(v1) });
  return {
    read: current,
    subscribe(_uid, callback) {
      const listener = () => callback({ val: current });
      listeners.add(listener);
      listener();
      return () => listeners.delete(listener);
    },
    async transact(_uid, updater) {
      const next = updater(copy(v2));
      if (next === undefined) return { committed: false, snapshot: { val: () => copy(v2) } };
      v2 = copy(next);
      for (const listener of [...listeners]) listener();
      return { committed: true, snapshot: { val: () => copy(v2) } };
    },
    setExternal(next) { v2 = copy(next); for (const listener of [...listeners]) listener(); },
    setLegacy(next) { v1 = copy(next); for (const listener of [...listeners]) listener(); },
  };
}

test("arrangements save and reload without changing legacy library book records", async () => {
  const database = makeDatabase();
  let uid = "reader-one";
  let received = null;
  const session = createLibraryArrangementSession({
    getAuthUid: () => uid,
    subscribe: database.subscribe,
    onSnapshot: value => { received = value; },
  });
  const token = session.begin(uid);
  session.listen(token);
  const first = createInitialArrangement(books, dimensions);
  const moved = moveObject(first, "volume-b", "shelf-2", 35);
  const saved = await session.save(token, moved.scene, database.transact);
  assert.equal(saved.v2.revision, 1);
  assert.equal(hydrateArrangementV2(books, dimensions, saved.v2, saved.v1).positions["volume-b"].shelfId, "shelf-2");
  assert.deepEqual(books.map(book => book.shelfX), [0, 80]);
  assert.deepEqual(received, saved);

  const reopened = hydrateArrangementV2(books, dimensions, database.read().v2, database.read().v1);
  assert.equal(reopened.revision, 1);
  assert.equal(reopened.positions["volume-b"].x, 35);
  assert.equal(reopened.positions["volume-b"].shelfId, "shelf-2");
});

test("stale revisions and changed auth sessions cannot overwrite the saved layout", async () => {
  const database = makeDatabase();
  let uid = "reader-one";
  const session = createLibraryArrangementSession({
    getAuthUid: () => uid,
    subscribe: database.subscribe,
  });
  const token = session.begin(uid);
  session.listen(token);
  const initial = createInitialArrangement(books, dimensions);
  await session.save(token, initial, database.transact);

  const stale = moveObject(initial, "volume-b", "shelf-2", 45);
  await assert.rejects(session.save(token, stale.scene, database.transact), /changed this bookshelf/);
  assert.equal(hydrateArrangementV2(books, dimensions, database.read().v2, database.read().v1).positions["volume-b"].x, 80);

  const next = moveObject(hydrateArrangementV2(books, dimensions, database.read().v2, database.read().v1), "volume-b", "shelf-2", 45);
  uid = "reader-two";
  await assert.rejects(session.save(token, next.scene, database.transact), /reader changed/);
  assert.equal(hydrateArrangementV2(books, dimensions, database.read().v2, database.read().v1).positions["volume-b"].x, 80);
});

test("arrangement records are isolated to the owner session and never include book metadata", async () => {
  const database = makeDatabase();
  let uid = "reader-one";
  const session = createLibraryArrangementSession({
    getAuthUid: () => uid,
    subscribe: database.subscribe,
  });
  const token = session.begin(uid);
  const scene = createInitialArrangement(books, dimensions);
  await session.save(token, scene, database.transact);
  const saved = database.read().v2;
  assert.deepEqual(Object.keys(saved).sort(), [
    "bookSlots", "positions", "revision", "schemaVersion", "shelfWidth",
    "shelves", "sourceLegacyRevision",
  ]);
  assert.deepEqual(Object.keys(saved.positions["slot-001"]).sort(), [
    "bookId", "orientation", "shelfId", "x",
  ]);
  uid = "reader-two";
  assert.equal(session.isCurrent(token), false);
  session.end();
  assert.equal(session.saved, null);
  assert.equal(hydrateArrangementV2(books, dimensions, database.read().v2, database.read().v1).positions["volume-a"].shelfId, "shelf-1");
});

test("a legacy arrangement remains read-only until the first explicit version 2 save", async () => {
  const database = makeDatabase();
  const legacy = createInitialArrangement(books, dimensions);
  const movedLegacy = moveObject(legacy, "volume-b", "shelf-2", 40);
  const legacyRecord = {
    ...((await import("../library-arrangement-model.mjs")).serializeArrangement(movedLegacy.scene)),
    schemaVersion: 1,
    revision: 7,
  };
  database.setLegacy(legacyRecord);
  const scene = hydrateArrangement(books, dimensions, legacyRecord);
  assert.equal(database.read().v2, null);
  assert.equal(scene.positions["volume-b"].x, 40);
  const session = createLibraryArrangementSession({
    getAuthUid: () => "reader-one",
    subscribe: database.subscribe,
  });
  const token = session.begin("reader-one");
  session.listen(token);
  const current = (await import("../library-arrangement-v2.mjs")).hydrateArrangementV2(
    books, dimensions, null, legacyRecord,
  );
  await session.save(token, current, database.transact);
  assert.equal(database.read().v1.revision, 7);
  assert.equal(database.read().v2.sourceLegacyRevision, 7);
  assert.equal(database.read().v2.revision, 8);
  assert.equal(database.read().v2.positions["slot-002"].x, 40);
});

test("reviewed legacy recovery writes a separate V2 copy and rejects a changed V1 source", async () => {
  const record = {
    ...((await import("../library-arrangement-model.mjs")).serializeArrangement(
      createInitialArrangement(books, dimensions),
    )),
    schemaVersion: 1,
    revision: 7,
  };
  const unchanged = JSON.stringify(record);
  const database = makeDatabase();
  database.setLegacy(record);
  const session = createLibraryArrangementSession({
    getAuthUid: () => "reader-one",
    subscribe: database.subscribe,
  });
  const token = session.begin("reader-one");
  session.listen(token);
  const plan = (await import("../library-arrangement-model.mjs"))
    .prepareLegacyRecovery(books, dimensions, record);
  plan.scene.recoveringLegacy = true;
  plan.scene.recoverySource = JSON.stringify(record);
  const saved = await session.save(token, plan.scene, database.transact);
  assert.equal(JSON.stringify(database.read().v1), unchanged);
  assert.equal(saved.v2.sourceLegacyRevision, 7);
  assert.equal(saved.v2.revision, 8);

  const conflicted = makeDatabase();
  conflicted.setLegacy(record);
  const conflictSession = createLibraryArrangementSession({
    getAuthUid: () => "reader-one",
    subscribe: conflicted.subscribe,
  });
  const conflictToken = conflictSession.begin("reader-one");
  conflictSession.listen(conflictToken);
  const stalePlan = (await import("../library-arrangement-model.mjs"))
    .prepareLegacyRecovery(books, dimensions, record);
  stalePlan.scene.recoveringLegacy = true;
  stalePlan.scene.recoverySource = JSON.stringify(record);
  conflicted.setLegacy({ ...record, revision: 8 });
  await assert.rejects(conflictSession.save(conflictToken, stalePlan.scene, conflicted.transact),
    /source changed/);
  assert.equal(conflicted.read().v2, null);
  assert.equal(conflicted.read().v1.revision, 8);
});
