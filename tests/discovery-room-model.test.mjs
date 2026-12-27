import assert from "node:assert/strict";
import test from "node:test";
import {
  DISCOVERY_INITIAL_LEDGE_COUNT,
  DISCOVERY_LEDGE_BATCH_COUNT,
  getDiscoveryBatchSize,
  getDiscoveryBooksPerLedge,
  filterDiscoveryBooks,
  getDiscoverySpineMetrics,
  groupDiscoveryBooks,
  toPersonalLibraryRecord,
} from "../discovery-room.mjs";

const books = count => Array.from({ length: count }, (_, index) => ({
  id: `fictional-${index}`,
  title: `Fictional Volume ${index}`,
  author: "Fictional Author",
}));

test("responsive ledge capacity keeps real book spines legible", () => {
  for (const [width, capacity] of [[230, 4], [320, 6], [390, 7], [780, 15]]) {
    assert.equal(getDiscoveryBooksPerLedge(width), capacity);
  }
  assert.throws(() => getDiscoveryBooksPerLedge(0), RangeError);
  assert.throws(() => groupDiscoveryBooks(books(1), 0), RangeError);
});

test("collections expand into complete ledges without a display cap", () => {
  const perLedge = getDiscoveryBooksPerLedge(320);
  for (const count of [0, 1, 5, 25, 100, 250]) {
    const ledges = groupDiscoveryBooks(books(count), perLedge);
    assert.equal(ledges.length, Math.ceil(count / perLedge), `${count} saved books`);
    assert.deepEqual(ledges.flat(), books(count));
    assert.ok(ledges.every(ledge => ledge.length <= perLedge));
  }
});

test("progressive rendering batches do not cap access to saved books", () => {
  const perLedge = getDiscoveryBooksPerLedge(320);
  assert.equal(DISCOVERY_INITIAL_LEDGE_COUNT, 2);
  assert.equal(DISCOVERY_LEDGE_BATCH_COUNT, 3);
  assert.equal(getDiscoveryBatchSize(perLedge), perLedge * 3);
  assert.throws(() => getDiscoveryBatchSize(0), RangeError);
});

test("spine dimensions remain fixed and vary without shrinking as the count grows", () => {
  const metrics = Array.from({ length: 40 }, (_, index) => getDiscoverySpineMetrics(index));
  assert.equal(Math.min(...metrics.map(item => item.width)), 43);
  assert.equal(Math.max(...metrics.map(item => item.width)), 49);
  assert.equal(Math.min(...metrics.map(item => item.height)), 138);
  assert.equal(Math.max(...metrics.map(item => item.height)), 166);
});

test("search and status filtering keep the saved records unchanged", () => {
  const saved = [
    { title: "The Lantern at Fenwick", author: "Mara Vale", status: "Want to Read" },
    { title: "A Map of Quiet Rooms", author: "Nell Arbour", status: "Completed" },
    { title: "Garden after Rain", author: "Mara Vale" },
  ];
  const before = structuredClone(saved);
  assert.deepEqual(filterDiscoveryBooks(saved, "mara"), [saved[0], saved[2]]);
  assert.deepEqual(filterDiscoveryBooks(saved, "", "Completed"), [saved[1]]);
  assert.deepEqual(filterDiscoveryBooks(saved, "", "Want to Read"), [saved[0], saved[2]]);
  assert.deepEqual(filterDiscoveryBooks(saved, "missing"), []);
  assert.deepEqual(saved, before);
});

test("adding a discovery creates only a personal-library copy", () => {
  const record = toPersonalLibraryRecord({
    title: "The Lantern at Fenwick",
    author: "Mara Vale",
    category: "Literary Fiction",
    lengthType: "pages",
    lengthCount: 286,
    sourceReaderName: "Fictional Source Reader",
    note: "This remains source data, not personal library metadata.",
  }, 6);
  assert.deepEqual(record, {
    title: "The Lantern at Fenwick",
    author: "Mara Vale",
    image: "",
    category: "Literary Fiction",
    lengthType: "pages",
    lengthCount: 286,
    status: "Want to Read",
    shelfOrder: 6,
  });
  assert.equal("sourceReaderName" in record, false);
  assert.throws(() => toPersonalLibraryRecord({ title: "" }, 0), TypeError);
});
