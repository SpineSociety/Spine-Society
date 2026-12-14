// The same literal replacements are used by the candidate RTDB rules.
// Spaces do not create extra lottery entries; punctuation and Unicode are retained.
export function bookIdentity(title, author) {
  const normalize = value => String(value || "").toLowerCase()
    .replace(/[ \t\r\n]/g, "")
    .replace(/[%.$#[\]/|]/g, ch => `%${ch.charCodeAt(0).toString(16)}`);
  const key = `${normalize(title)}|${normalize(author)}`;
  if (new TextEncoder().encode(key).length > 768) {
    throw new Error("This title and author exceed Firebase’s book identity limit. Shorten them before nominating.");
  }
  return key;
}

export function unifiedNominees({ societyNominations = {}, collection = {}, nominations = {} } = {}) {
  const rows = Object.entries(societyNominations || {}).map(([id, book]) => ({
    ...book, id: `shared_${id}`, sourceNominationId: id,
    nominatedByUid: book.nominatedBy, nominatedByName: book.nominatedByName,
  }));
  for (const [id, nomination] of Object.entries(nominations || {})) {
    const book = collection?.[nomination.bookId || id];
    if (book) rows.push({
      ...book, ...nomination, id: nomination.bookId || id,
      sourceCollectionBookId: nomination.bookId || id,
      sourceCircleFateNominationBookId: nomination.bookId || id,
    });
  }
  // Keep the earliest original nomination credit, without rewriting either source.
  rows.sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0) ||
    a.id.localeCompare(b.id));
  const seen = new Set();
  return rows.filter(book => {
    if (!book.title || !book.author) return false;
    const key = bookIdentity(book.title, book.author);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(book => ({
    ...book, bookKey: bookIdentity(book.title, book.author),
    genre: book.genre || "Unspecified", shelf: book.shelf || "Want to Read",
    pages: Number(book.pages) > 0 ? Number(book.pages) : 280,
    nominee: book.nominatedByName || "The Circle",
    synopsis: book.synopsis || book.note || "A possibility nominated for this Circle’s shared shelf.",
    color: book.color || "#58313a",
  }));
}

export function unifiedEligibleBooks(state = {}) {
  const blocked = new Set();
  const block = book => {
    if (book?.title && book?.author) blocked.add(bookIdentity(book.title, book.author));
  };
  block(state.currentRead);
  block(state.queuedRead);
  Object.values(state.booksRead || {}).forEach(block);
  Object.values(state.reservations || {}).forEach(block);
  Object.values(state.claims || {}).forEach(block);
  Object.values(state.collection || {}).filter(book =>
    String(book.status || "").toLowerCase() === "finished").forEach(block);
  for (const id of Object.keys(state.selections || {})) block(state.societyNominations?.[id]);
  return unifiedNominees(state).filter(book => !blocked.has(book.bookKey));
}

export function sourceFields(book) {
  return book.sourceNominationId
    ? { sourceNominationId: book.sourceNominationId }
    : {
      sourceCollectionBookId: book.sourceCollectionBookId || book.id,
      sourceCircleFateNominationBookId: book.sourceCircleFateNominationBookId || book.id,
      addedBy: book.addedBy || "",
    };
}
