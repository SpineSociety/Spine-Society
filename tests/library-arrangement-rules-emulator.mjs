import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

const dependencies = [
  "../../../artifacts/",
  "../../../../artifacts/",
].map(prefix => new URL(
  `${prefix}spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json`,
  import.meta.url,
)).find(existsSync);
if (!dependencies) throw new Error("The local rules-test dependencies are not installed in this workspace.");
const require = createRequire(dependencies);
const { initializeTestEnvironment, assertFails, assertSucceeds } =
  require("@firebase/rules-unit-testing");
const { ref, set, get, remove, runTransaction } = require("firebase/database");
const rules = await readFile(new URL("../rules/reader-release-1-1-2-rtdb-rules.json", import.meta.url), "utf8");
const environment = await initializeTestEnvironment({
  projectId: "demo-spine-society-library-arrangement",
  database: { host: "127.0.0.1", port: 9125, rules },
});
const ownerUid = "fictional-owner";
const otherUid = "fictional-other-reader";
const freshUid = "fictional-new-reader";
const arrangementPath = `users/${ownerUid}/shelfArrangementV1`;
const arrangementV2Path = `users/${ownerUid}/shelfArrangementV2`;
const databaseFor = (uid, verified = true) =>
  environment.authenticatedContext(uid, { email_verified: verified }).database();
const position = (bookId, index, overrides = {}) => [
  `slot-${String(index).padStart(3, "0")}`,
  { bookId, shelfId: "shelf-1", x: index * 80, orientation: "upright", ...overrides },
];
const recordFor = (bookId = "book-0") => {
  const [slot, value] = position(bookId, 1);
  return {
    schemaVersion: 1,
    revision: 1,
    shelfWidth: 520,
    bookSlots: { [bookId]: slot },
    positions: { [slot]: value },
  };
};
const version2Record = (overrides = {}) => ({
  schemaVersion: 2,
  revision: 1,
  sourceLegacyRevision: 1,
  shelfWidth: 520,
  shelves: { "shelf-1": "Reading List", "shelf-2": "Favorites" },
  bookSlots: { "book-0": "slot-001" },
  positions: {
    "slot-001": {
      bookId: "book-0",
      shelfId: "shelf-1",
      x: 0,
      orientation: "upright",
    },
  },
  ...overrides,
});

try {
  await environment.withSecurityRulesDisabled(async context => {
    const library = Object.fromEntries(Array.from({ length: 301 }, (_, index) => [
      `book-${index}`,
      { title: `Fictional Book ${index}`, author: "Fictional Reader" },
    ]));
    library["x".repeat(129)] = { title: "Long Fictional ID", author: "Fictional Reader" };
    await set(ref(context.database(), `users/${ownerUid}/library`), library);
    await set(ref(context.database(), `users/${freshUid}/library`), { "book-0": library["book-0"] });
    await set(ref(context.database(), `users/${ownerUid}/bookmarks/saved-fictional`), {
      sourceBookId: "book-1",
      title: "Fictional Saved Book",
      author: "Fictional Author",
      image: "",
      category: "Fiction",
      lengthType: "pages",
      lengthCount: 240,
      savedAt: 1,
    });
  });

  const ownerBookmarks = ref(databaseFor(ownerUid), `users/${ownerUid}/bookmarks`);
  await assertSucceeds(get(ownerBookmarks));
  await assertFails(get(ref(databaseFor(otherUid), `users/${ownerUid}/bookmarks`)));
  await assertFails(get(ref(databaseFor(ownerUid, false), `users/${ownerUid}/bookmarks`)));
  await assertFails(get(ref(environment.unauthenticatedContext().database(), `users/${ownerUid}/bookmarks`)));
  await assertSucceeds(set(ref(databaseFor(ownerUid), `users/${ownerUid}/bookmarks/new-fictional`), {
    title: "Another Fictional Book",
    author: "Fictional Author",
    sourceBookId: "book-2",
    image: "",
    category: "Fiction",
    lengthType: "pages",
    lengthCount: 200,
    savedAt: 2,
  }));
  await assertFails(set(ref(databaseFor(otherUid), `users/${ownerUid}/bookmarks/foreign-write`), {
    title: "Foreign Write",
    author: "Fictional Author",
    savedAt: 3,
  }));
  await assertSucceeds(remove(ref(databaseFor(ownerUid), `users/${ownerUid}/bookmarks/new-fictional`)));
  await assertFails(remove(ref(databaseFor(otherUid), `users/${ownerUid}/bookmarks/saved-fictional`)));

  const ownerNewLibraryBook = ref(databaseFor(ownerUid),
    `users/${ownerUid}/library/discovery_saved-fictional`);
  await assertSucceeds(runTransaction(ownerNewLibraryBook, current =>
    current === null ? {
      title: "Fictional Saved Book",
      author: "Fictional Author",
      image: "",
      category: "Fiction",
      lengthType: "pages",
      lengthCount: 240,
      status: "Want to Read",
      shelfOrder: 302,
    } : undefined));
  await assertFails(runTransaction(ref(databaseFor(otherUid),
    `users/${ownerUid}/library/discovery_foreign`), current =>
      current === null ? { title: "Foreign", author: "Fictional Author" } : undefined));
  await assertFails(runTransaction(ref(databaseFor(ownerUid, false),
    `users/${ownerUid}/library/discovery_unverified`), current =>
      current === null ? { title: "Unverified", author: "Fictional Author" } : undefined));

  const ownerPath = ref(databaseFor(ownerUid), arrangementPath);
  await assertSucceeds(set(ownerPath, recordFor()));
  await assertSucceeds(get(ownerPath));
  await assertFails(get(ref(databaseFor(otherUid), arrangementPath)));
  await assertFails(set(ref(databaseFor(otherUid), arrangementPath), recordFor()));
  await assertFails(get(ref(databaseFor(ownerUid, false), arrangementPath)));
  await assertFails(set(ref(databaseFor(ownerUid, false), arrangementPath), recordFor()));
  await assertFails(get(ref(environment.unauthenticatedContext().database(), arrangementPath)));
  await assertFails(set(ref(environment.unauthenticatedContext().database(), arrangementPath), recordFor()));

  const v2OwnerPath = ref(databaseFor(ownerUid), arrangementV2Path);
  await assertSucceeds(set(v2OwnerPath, version2Record()));
  await assertSucceeds(get(v2OwnerPath));
  await assertFails(remove(v2OwnerPath));
  await assertFails(set(v2OwnerPath, version2Record({ sourceLegacyRevision: 0 })));
  await assertFails(get(ref(databaseFor(otherUid), arrangementV2Path)));
  await assertFails(set(ref(databaseFor(otherUid), arrangementV2Path), version2Record()));
  await assertFails(get(ref(databaseFor(ownerUid, false), arrangementV2Path)));
  await assertFails(set(ref(databaseFor(ownerUid, false), arrangementV2Path), version2Record()));
  await assertFails(get(ref(environment.unauthenticatedContext().database(), arrangementV2Path)));
  await assertFails(set(ref(environment.unauthenticatedContext().database(), arrangementV2Path), version2Record()));
  await assertFails(remove(ref(databaseFor(otherUid), arrangementV2Path)));
  await assertFails(set(v2OwnerPath, version2Record({ unexpected: "field" })));
  const invalidV2Position = version2Record();
  invalidV2Position.positions["slot-001"].x = -1;
  await assertFails(set(v2OwnerPath, invalidV2Position));
  const duplicateV2Position = version2Record();
  duplicateV2Position.positions["slot-002"] = structuredClone(duplicateV2Position.positions["slot-001"]);
  await assertFails(set(v2OwnerPath, duplicateV2Position));
  const foreignV2Book = version2Record({
    bookSlots: { "foreign-book": "slot-001" },
    positions: { "slot-001": { bookId: "foreign-book", shelfId: "shelf-1", x: 0, orientation: "upright" } },
  });
  await assertFails(set(v2OwnerPath, foreignV2Book));
  const overLimitV2 = version2Record({
    bookSlots: { "book-0": "slot-301" },
    positions: { "slot-301": { bookId: "book-0", shelfId: "shelf-1", x: 0, orientation: "upright" } },
  });
  await assertFails(set(v2OwnerPath, overLimitV2));
  await assertFails(set(ref(databaseFor(ownerUid), arrangementV2Path), version2Record({
    schemaVersion: 3,
  })));

  const leaningRecord = version2Record({
    bookSlots: { "book-0": "slot-001", "book-1": "slot-002", "book-2": "slot-003" },
    positions: {
      "slot-001": { bookId: "book-0", shelfId: "shelf-1", x: 0, orientation: "upright" },
      "slot-002": {
        bookId: "book-1",
        shelfId: "shelf-1",
        x: 65,
        orientation: "lean-left",
        support: { kind: "book", id: "book-2" },
      },
      "slot-003": { bookId: "book-2", shelfId: "shelf-1", x: 140, orientation: "upright" },
    },
  });
  await assertSucceeds(set(ref(databaseFor(ownerUid), arrangementV2Path), leaningRecord));
  const missingSupport = structuredClone(leaningRecord);
  missingSupport.revision = 2;
  delete missingSupport.positions["slot-002"].support;
  await assertFails(set(ref(databaseFor(ownerUid), arrangementV2Path), missingSupport));
  const invalidShelfName = version2Record({
    shelves: { "shelf-1": "" },
  });
  await assertFails(set(ref(databaseFor(ownerUid), arrangementV2Path), invalidShelfName));
  await assertSucceeds(set(ref(databaseFor(freshUid), `users/${freshUid}/shelfArrangementV2`),
    version2Record({ sourceLegacyRevision: 0 })));
  const changedLegacy = recordFor();
  changedLegacy.revision = 2;
  await assertSucceeds(set(ownerPath, changedLegacy));
  await assertFails(set(v2OwnerPath, version2Record({ revision: 2, sourceLegacyRevision: 1 })));
  await assertFails(set(ref(databaseFor(ownerUid), arrangementPath), recordFor("not-in-this-library")));

  const duplicate = recordFor();
  duplicate.positions["slot-002"] = structuredClone(duplicate.positions["slot-001"]);
  await assertFails(set(ref(databaseFor(ownerUid), arrangementPath), duplicate));

  const badIndex = recordFor();
  badIndex.bookSlots["book-0"] = "slot-002";
  await assertFails(set(ref(databaseFor(ownerUid), arrangementPath), badIndex));
  await assertFails(set(ref(databaseFor(ownerUid), arrangementPath), recordFor("x".repeat(129))));

  const threeBookIds = ["book-0", "book-1", "book-2"];
  const threeSlots = threeBookIds.map((_, index) => `slot-${String(index + 1).padStart(3, "0")}`);
  const threeBookStack = {
    schemaVersion: 1,
    revision: 2,
    shelfWidth: 520,
    bookSlots: Object.fromEntries(threeBookIds.map((bookId, index) => [bookId, threeSlots[index]])),
    positions: Object.fromEntries(threeBookIds.map((bookId, index) => [threeSlots[index], {
      bookId,
      shelfId: "shelf-300",
      x: 0,
      orientation: "horizontal",
      stackId: "stack-1",
      origin: { shelfId: "shelf-1", x: index * 80, orientation: "upright" },
    }])),
    stacks: {
      "stack-1": {
        id: "stack-1",
        shelfId: "shelf-300",
        x: 0,
        members: Object.fromEntries(threeBookIds.map((bookId, index) => [
          `member-${index + 1}`,
          { bookId, positionSlot: threeSlots[index] },
        ])),
      },
    },
  };
  await assertSucceeds(set(ref(databaseFor(ownerUid), arrangementPath), threeBookStack));
  const fourBookStack = structuredClone(threeBookStack);
  fourBookStack.revision = 3;
  fourBookStack.bookSlots["book-3"] = "slot-004";
  fourBookStack.positions["slot-004"] = {
    bookId: "book-3",
    shelfId: "shelf-300",
    x: 0,
    orientation: "horizontal",
    stackId: "stack-1",
    origin: { shelfId: "shelf-1", x: 240, orientation: "upright" },
  };
  fourBookStack.stacks["stack-1"].members["member-4"] = {
    bookId: "book-3",
    positionSlot: "slot-004",
  };
  await assertFails(set(ref(databaseFor(ownerUid), arrangementPath), fourBookStack));
  const threeBookStackV2 = {
    ...threeBookStack, schemaVersion: 2, sourceLegacyRevision: 2,
    shelves: { "shelf-1": "Source shelf", "shelf-300": "Final shelf" },
  };
  await assertSucceeds(set(v2OwnerPath, threeBookStackV2));
  const fourBookStackV2 = {
    ...fourBookStack, schemaVersion: 2, sourceLegacyRevision: 2,
    shelves: { "shelf-1": "Source shelf", "shelf-300": "Final shelf" },
  };
  await assertFails(set(v2OwnerPath, fourBookStackV2));

  const invalidShelf = recordFor();
  invalidShelf.positions["slot-001"].shelfId = "shelf-301";
  await assertFails(set(ref(databaseFor(ownerUid), arrangementPath), invalidShelf));

  const tooManyPositions = {
    schemaVersion: 1,
    revision: 4,
    shelfWidth: 20000,
    bookSlots: {},
    positions: {},
  };
  for (let index = 0; index < 301; index += 1) {
    const [slot, value] = position(`book-${index}`, index + 1);
    tooManyPositions.bookSlots[value.bookId] = slot;
    tooManyPositions.positions[slot] = value;
  }
  await assertFails(set(ref(databaseFor(ownerUid), arrangementPath), tooManyPositions));
  console.log("PASS: V1 compatibility plus V2 owner isolation, named shelves, explicit lean supports, bounded positions, and stack limits.");
} finally {
  await environment.cleanup();
}
