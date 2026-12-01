export const DISCOVERY_BOOKS_PER_LEDGE = 8;

export function filterDiscoveryBooks(books, query = "", status = "all") {
  const normalizedQuery = String(query).trim().toLowerCase();
  return books.filter(book => {
    const searchableText = `${book.title || ""} ${book.author || ""}`.toLowerCase();
    const matchesQuery = !normalizedQuery || searchableText.includes(normalizedQuery);
    const normalizedStatus = book.status || "Want to Read";
    return matchesQuery && (status === "all" || normalizedStatus === status);
  });
}

export function groupDiscoveryBooks(books, perLedge = DISCOVERY_BOOKS_PER_LEDGE) {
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
    width: 30 + (index % 3) * 3,
    height: 126 + ((index * 17) % 34)
  };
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
