import assert from "node:assert/strict";
import test from "node:test";
import {
  DISCOVERY_BOOKS_PER_LEDGE,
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

test("Discovery Room ledges expand at the approved collection sizes", () => {
  assert.equal(DISCOVERY_BOOKS_PER_LEDGE, 8);
  for (const [count, ledgeCount] of [[0, 0], [1, 1], [8, 1], [9, 2], [16, 2], [24, 3], [40, 5]]) {
    const ledges = groupDiscoveryBooks(books(count));
    assert.equal(ledges.length, ledgeCount, `${count} saved books`);
    assert.deepEqual(ledges.flat(), books(count));
    assert.ok(ledges.every(ledge => ledge.length <= 8));
  }
});

test("spine dimensions remain fixed and vary without shrinking as the count grows", () => {
  const metrics = Array.from({ length: 40 }, (_, index) => getDiscoverySpineMetrics(index));
  assert.equal(Math.min(...metrics.map(item => item.width)), 30);
  assert.equal(Math.max(...metrics.map(item => item.width)), 36);
  assert.equal(Math.min(...metrics.map(item => item.height)), 126);
  assert.equal(Math.max(...metrics.map(item => item.height)), 143);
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
