export const SHELF_FATE_BOOK_LIMIT = 8;
export const SHELF_FATE_LOOPS = 7;
export const READING_SHELVES = ["Want to Read", "In Progress", "Completed"];

export function uniqueLibraryBooks(books) {
  const unique = new Map();
  for (const book of Array.isArray(books) ? books : []) {
    if (!book || typeof book.id !== "string" || !book.id ||
        typeof book.title !== "string" || !book.title.trim()) continue;
    if (!unique.has(book.id)) unique.set(book.id, book);
  }
  return [...unique.values()];
}

export function bookReadingShelf(book) {
  return READING_SHELVES.includes(book?.status) ? book.status : "Want to Read";
}

export function bookGenreValue(book) {
  const genre = typeof book?.genre === "string" ? book.genre.trim() : "";
  const category = typeof book?.category === "string" ? book.category.trim() : "";
  return genre || category;
}

export function eligibleLibraryBooks(books, shelf = "All Shelves", genre = "All Genres") {
  return uniqueLibraryBooks(books).filter(book =>
    (shelf === "All Shelves" || bookReadingShelf(book) === shelf) &&
    (genre === "All Genres" || bookGenreValue(book) === genre)
  );
}

export function pickUniformBook(books, random = Math.random) {
  if (!books.length) return null;
  const raw = Math.floor(random() * books.length);
  const index = Math.min(books.length - 1, Math.max(0, raw));
  return { book: books[index], index };
}

export function visualBookCycle(books) {
  return uniqueLibraryBooks(books).slice(0, SHELF_FATE_BOOK_LIMIT);
}

export function spineWidth(book) {
  const pages = book?.lengthType === "pages" ? Number(book.lengthCount) : NaN;
  if (Number.isFinite(pages) && pages > 0) {
    return Math.max(30, Math.min(56, Math.round(34 + pages * .015)));
  }
  let seed = 0;
  for (const character of String(book?.id || "")) seed = (seed * 31 + character.charCodeAt(0)) >>> 0;
  return 34 + seed % 15;
}

export function centeredTrackTranslation(slots, overrides, targetSlot, viewportWidth) {
  if (!slots.length || targetSlot < 0 || targetSlot >= slots.length) return 0;
  let offset = 0;
  for (let index = 0; index < targetSlot; index++) {
    offset += spineWidth(overrides[index] ?? slots[index]) + 7;
  }
  const target = overrides[targetSlot] ?? slots[targetSlot];
  return viewportWidth / 2 - offset - (spineWidth(target) + 7) / 2;
}

export function settleTrackWindow(slots, overrides, sourceSlot, destinationSlot) {
  const next = { ...overrides };
  for (let delta = -12; delta <= 12; delta++) {
    const from = sourceSlot + delta;
    const to = destinationSlot + delta;
    if (from >= 0 && from < slots.length && to >= 0 && to < slots.length) {
      next[to] = overrides[from] ?? slots[from];
    }
  }
  return next;
}

export function visualTrack(cycle) {
  return Array.from({ length: SHELF_FATE_LOOPS }, () => cycle).flat();
}
