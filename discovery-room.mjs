export const DISCOVERY_SPINE_GAP = 3;
export const DISCOVERY_SPINE_MAX_WIDTH = 49;
export const DISCOVERY_INITIAL_LEDGE_COUNT = 2;
export const DISCOVERY_LEDGE_BATCH_COUNT = 3;

export function getDiscoveryBooksPerLedge(availableWidth) {
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) {
    throw new RangeError("The available ledge width must be a positive number.");
  }
  return Math.max(
    1,
    Math.floor((availableWidth + DISCOVERY_SPINE_GAP) /
      (DISCOVERY_SPINE_MAX_WIDTH + DISCOVERY_SPINE_GAP))
  );
}

export function filterDiscoveryBooks(books, query = "", status = "all") {
  const normalizedQuery = String(query).trim().toLowerCase();
  return books.filter(book => {
    const searchableText = `${book.title || ""} ${book.author || ""}`.toLowerCase();
    const matchesQuery = !normalizedQuery || searchableText.includes(normalizedQuery);
    const normalizedStatus = book.status || "Want to Read";
    return matchesQuery && (status === "all" || normalizedStatus === status);
  });
}

export function groupDiscoveryBooks(books, perLedge) {
  if (!Number.isInteger(perLedge) || perLedge < 1) {
    throw new RangeError("Books per ledge must be a positive integer.");
  }
  return Array.from(
    { length: Math.ceil(books.length / perLedge) },
    (_, index) => books.slice(index * perLedge, (index + 1) * perLedge)
  );
}

export function getDiscoverySpineMetrics(index) {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError("Spine index must be a non-negative integer.");
  }
  return {
    width: 43 + (index % 3) * 3,
    height: 138 + ((index * 13) % 29)
  };
}

export function getDiscoveryBatchSize(booksPerLedge, ledgeCount = DISCOVERY_LEDGE_BATCH_COUNT) {
  if (!Number.isInteger(booksPerLedge) || booksPerLedge < 1 ||
      !Number.isInteger(ledgeCount) || ledgeCount < 1) {
    throw new RangeError("The batch needs positive ledge and book counts.");
  }
  return booksPerLedge * ledgeCount;
}

export function toPersonalLibraryRecord(book, shelfOrder) {
  if (!book || typeof book.title !== "string" || !book.title.trim()) {
    throw new TypeError("A saved book needs a title before it can be added.");
  }
  if (!Number.isInteger(shelfOrder) || shelfOrder < 0) {
    throw new RangeError("The next shelf order must be a non-negative integer.");
  }
  return {
    title: book.title,
    author: book.author || "",
    image: book.image || "",
    category: book.category || "Uncategorized",
    lengthType: book.lengthType || "",
    lengthCount: book.lengthCount || "",
    status: "Want to Read",
    shelfOrder
  };
}
