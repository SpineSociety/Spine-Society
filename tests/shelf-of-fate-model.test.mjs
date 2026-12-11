import assert from "node:assert/strict";
import test from "node:test";
import {
  bookGenreValue,
  bookReadingShelf,
  centeredTrackTranslation,
  eligibleLibraryBooks,
  pickUniformBook,
  settleTrackWindow,
  SPINE_GAP,
  spineWidth,
  uniqueLibraryBooks,
  visualBookCycle,
  visualTrack,
} from "../shelf-of-fate-model.mjs";

const book = (id, extra = {}) => ({ id: `reader-book-${id}`, title: `Book ${id}`, ...extra });

test("filters by reading shelf and recorded genre, while defaulting missing status as My Library does", () => {
  const books = [
    book(1, { genre: "Mystery", status: "In Progress" }),
    book(2, { category: "Mystery", status: "Want to Read" }),
    book(3, { genre: "Romance", status: "Completed" }),
    book(4, { title: "No genre recorded" }),
  ];
  assert.deepEqual(eligibleLibraryBooks(books, "In Progress", "Mystery").map(item => item.id), ["reader-book-1"]);
  assert.deepEqual(eligibleLibraryBooks(books, "All Shelves", "Mystery").map(item => item.id),
    ["reader-book-1", "reader-book-2"]);
  assert.equal(bookReadingShelf(books[3]), "Want to Read");
  assert.equal(bookGenreValue(books[3]), "");
});

test("deduplicates by persistent book identity and excludes unusable records", () => {
  const first = book(1);
  const duplicate = book(1, { title: "Duplicate copy" });
  assert.deepEqual(uniqueLibraryBooks([first, duplicate, null, { id: "no-title" }]), [first]);
});

test("every unique record has an equal selection interval, regardless of visual-strip size", () => {
  for (const count of [1, 8, 1000, 100000]) {
    const books = uniqueLibraryBooks(Array.from({ length: count }, (_, index) => book(index)));
    for (let index = 0; index < count; index++) {
      for (const part of [.001, .5, .999]) {
        assert.equal(pickUniformBook(books, () => (index + part) / count).book.id, books[index].id);
      }
    }
    assert.equal(visualBookCycle(books).length, count);
    assert.equal(pickUniformBook([], () => 0), null);
  }
});

test("the animation track cycles every unique eligible book for mobile preview sizes", () => {
  for (const count of [4, 20, 40]) {
    const books = Array.from({ length: count }, (_, index) => book(index));
    const cycle = visualBookCycle(books);
    const track = visualTrack(cycle);
    assert.equal(cycle.length, count);
    assert.equal(track.length, count * 7);
    assert.deepEqual(cycle.map(item => item.id), books.map(item => item.id));
  }
});

test("a large collection winner is centered and survives the invisible loop wrap", () => {
  const books = Array.from({ length: 100000 }, (_, index) => book(index));
  const cycle = visualBookCycle(books);
  const slots = visualTrack(cycle);
  const chosen = pickUniformBook(books, () => 0.876543);
  const visualIndex = chosen.index % cycle.length;
  const source = cycle.length * 4 + visualIndex;
  const destination = cycle.length * 2 + visualIndex;
  const overrides = { [source]: chosen.book };
  const before = centeredTrackTranslation(slots, overrides, source, 390);
  const settled = settleTrackWindow(slots, overrides, source, destination);
  const after = centeredTrackTranslation(slots, settled, destination, 390);
  const xAtCenter = (index, map, translation) => {
    let x = translation;
    for (let cursor = 0; cursor < index; cursor++) x += spineWidth(map[cursor] ?? slots[cursor]) + SPINE_GAP;
    return x + (spineWidth(map[index] ?? slots[index]) + SPINE_GAP) / 2;
  };
  assert.equal(xAtCenter(source, overrides, before), 195);
  assert.equal(xAtCenter(destination, settled, after), 195);
  assert.equal(settled[destination], chosen.book);
  for (let delta = -4; delta <= 4; delta++) {
    assert.equal(settled[destination + delta], overrides[source + delta] ?? slots[source + delta]);
  }
  assert.deepEqual(
    Array.from({ length: 25 }, (_, offset) => settled[destination + offset - 12]?.id),
    Array.from({ length: 25 }, (_, offset) => (overrides[source + offset - 12] ?? slots[source + offset - 12])?.id),
    "The invisible loop wrap must preserve the complete visible neighborhood."
  );
});

test("page counts affect only binding width; unavailable book metadata stays absent", () => {
  assert.ok(spineWidth(book(1, { lengthType: "pages", lengthCount: "900" })) > spineWidth(book(1)));
  assert.equal(book(9).genre, undefined);
  assert.equal(book(9).author, undefined);
  assert.equal(book(9).description, undefined);
});
