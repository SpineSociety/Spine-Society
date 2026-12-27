import { createPersonalShelves } from "../personal-shelves.mjs";
import { countLibraryBookStatuses, filterLibraryBooks } from "../library-view-state.mjs";
import {
  buildStack,
  createInitialArrangement,
  setOrientation,
} from "../library-arrangement-model.mjs";
import { serializeArrangementV2 } from "../library-arrangement-v2.mjs";

const books = [
  ["book-amber", "The Lantern at Dusk", "Mara Ellery", "Completed", 184],
  ["book-garden", "A Garden of Margins", "Jon Bell", "In Progress", 256],
  ["book-water", "The Quiet Water", "S. A. Rowan", "Want to Read", 312],
  ["book-clock", "A Clock for the Moon", "Milo Finch", "Completed", 168],
  ["book-archive", "The Archive of Rain", "E. W. North", "Want to Read", 224],
  ["book-small", "Small Notes from Elsewhere", "Ada North", "In Progress", 192],
  ["book-copper", "The Copper Garden", "Nell Arbour", "Want to Read", 340],
  ["book-paper", "Rooms of Paper", "R. L. Moss", "Completed", 132],
].map(([id, title, author, status, lengthCount], index) => ({
  id, title, author, status, lengthCount, lengthType: "pages",
  shelfGap: 5,
}));
const screen = new URLSearchParams(location.search).get("screen") || "nook";
const isArrangeScreen = screen === "collection-arrange" || screen === "collection-arrange-stack";
const dimensions = getBookSpineDimensions;

let screenshotArrangement = null;
if (isArrangeScreen) {
  let shelfX = 0;
  for (const book of books) {
    book.shelfX = shelfX;
    shelfX += dimensions(book).width + 16;
  }
  let scene = createInitialArrangement(books, dimensions);
  for (const [bookId, orientation] of [
    ["book-garden", "lean-left"],
    ["book-archive", "lean-right"],
  ]) {
    const result = setOrientation(scene, bookId, orientation);
    if (!result.ok) throw new Error(`Arrange screenshot setup failed: ${result.reason}`);
    scene = result.scene;
  }
  const stacked = buildStack(scene, ["book-small", "book-copper", "book-paper"], {
    shelfId: "shelf-2",
    x: 180,
  });
  if (!stacked.ok) throw new Error(`Arrange screenshot stack setup failed: ${stacked.reason}`);
  screenshotArrangement = {
    ...serializeArrangementV2(stacked.scene),
    revision: 1,
  };
}
const bookmarks = [
  { ...books[3], id: "saved-clock", category: "Fantasy" },
  { ...books[5], id: "saved-small", category: "Poetry" },
  { ...books[7], id: "saved-paper", category: "Literary Fiction" },
];

function getBookSpineDimensions(book) {
  const count = Number(book.lengthCount);
  const estimatedPages = (book.lengthType || "pages") === "chapters" ? count * 12 : count;
  const width = Math.round(Math.max(58, Math.min(102, 55 + estimatedPages * 0.075)));
  const seed = [...String(book.id || book.title || "book")]
    .reduce((total, character) => total + character.charCodeAt(0), 0);
  return { width, height: 196 + (seed % 27) - 13 };
}

function renderSpine(book) {
  const dimensions = getBookSpineDimensions(book);
  const palettes = ["palette-olive", "palette-oxblood", "palette-blue", "palette-plum", "palette-umber", "palette-forest"];
  const seed = [...String(book.id || book.title || "book")]
    .reduce((total, character) => total + character.charCodeAt(0), 0);
  const spine = document.createElement("div");
  spine.className = `library-book-spine ${palettes[seed % palettes.length]}`;
  spine.style.setProperty("--book-height", `${dimensions.height}px`);
  spine.style.width = `${dimensions.width}px`;
  spine.style.height = `${dimensions.height}px`;
  spine.style.flex = `0 0 ${dimensions.width}px`;
  spine.title = book.title;
  spine.addEventListener("click", event => event.preventDefault());
  const title = document.createElement("div");
  const titleClass = Array.from(String(book.title || "")).length > 22
    ? " library-spine-title--long"
    : "";
  title.className = `library-spine-title${titleClass}`;
  title.textContent = book.title;
  const author = document.createElement("div");
  author.className = "library-spine-author";
  author.textContent = book.author || "Unknown";
  const status = document.createElement("div");
  status.className = "library-spine-status";
  status.textContent = book.category || book.status || "Want to Read";
  spine.append(title, author, status);
  return spine;
}

function renderDiscoverySpine(book, index) {
  const colors = ["#596746", "#824b43", "#42606a", "#866744", "#765263", "#465c67"];
  const ornaments = ["❧", "✦", "✥", "◇"];
  const button = document.createElement("button");
  button.type = "button";
  button.className = `dr-book dr-book--${index % 8}`;
  button.style.setProperty("--cover", colors[index % colors.length]);
  button.style.setProperty("--spine-width", `${30 + (index % 3) * 3}px`);
  button.style.setProperty("--book-height", `${126 + ((index * 17) % 34)}px`);
  button.setAttribute("aria-label", `Open ${book.title} discovery record`);
  for (const [className, text] of [
    ["dr-spine-grain", ""],
    ["dr-spine-band dr-spine-band--top", ""],
    [`dr-spine-ornament dr-spine-ornament--${index % ornaments.length}`, ornaments[index % ornaments.length]],
    ["dr-spine-band dr-spine-band--bottom", ""],
  ]) {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    button.append(span);
  }
  const copy = document.createElement("span");
  copy.className = "dr-spine-copy";
  for (const [className, text] of [
    ["dr-spine-title", book.title],
    ["dr-spine-author", book.author],
  ]) {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    copy.append(span);
  }
  button.append(copy);
  return button;
}

function renderDiscoveryBooks() {
  const container = document.getElementById("bookmarksList");
  if (!container) return;
  const ledges = Array.from(
    { length: Math.ceil(bookmarks.length / 8) },
    (_, index) => bookmarks.slice(index * 8, (index + 1) * 8),
  );
  container.replaceChildren(...ledges.map((ledgeBooks, ledgeIndex) => {
    const row = document.createElement("section");
    row.className = "antiquarian-book-row";
    row.setAttribute("aria-label", `Display ledge ${ledgeIndex + 1}`);
    const shelf = document.createElement("div");
    shelf.className = "antiquarian-shelf-unit";
    const rowBooks = document.createElement("div");
    rowBooks.className = "antiquarian-row-books";
    rowBooks.append(...ledgeBooks.map(renderDiscoverySpine));
    const art = document.createElement("img");
    art.className = "antiquarian-shelf-art";
    art.src = "assets/discovery-room/discovery-room-antiquarian-carved-shelf.png";
    art.alt = "";
    art.setAttribute("aria-hidden", "true");
    shelf.append(rowBooks, art);
    row.append(shelf);
    return row;
  }));
  document.getElementById("phase3g-bookmark-count").textContent = String(bookmarks.length);
  document.getElementById("libraryBookmarksTabCount").textContent = bookmarks.length;
  document.getElementById("phase4d-discovery-results").innerHTML =
    `<span>${bookmarks.length} pages on display</span><span>Tap a spine to open its Discovery Record.</span>`;
}

const fakeSession = Object.freeze({ uid: "fictional-screenshot-reader" });
const shelves = createPersonalShelves({
  getBooks: () => books,
  getUid: () => fakeSession.uid,
  getSession: () => fakeSession,
  getSavedArrangement: () => screenshotArrangement ? { v2: screenshotArrangement, v1: null } : null,
  dimensions,
  renderSpine,
  saveArrangement: async () => { throw new Error("Screenshot preview is read-only."); },
});

let currentFilter = "All";
let currentSearch = "";
function renderCollection() {
  const visible = filterLibraryBooks(books, currentFilter, currentSearch);
  const counts = countLibraryBookStatuses(books);
  document.querySelectorAll("#collectionScreen [data-filter-count]").forEach(node => {
    node.textContent = String(counts[node.dataset.filterCount] || 0);
  });
  const resultCount = document.getElementById("libraryResultCount");
  if (resultCount) resultCount.textContent = `${visible.length} of ${books.length} books`;
  shelves.render(document.getElementById("libraryGrid"), "collection", visible, {
    emptyMessage: "No books match these filters.",
  });
}

function setScreen(screenName) {
  const libraryView = screenName === "bookmarks"
    ? "bookmarks"
    : screenName.startsWith("collection") ? "collection" : null;
  const nookView = screenName.startsWith("nook");
  const activeScreenName = libraryView ? "collection" : screenName;
  const screenIds = {
    nook: "nookScreen",
    "nook-lower": "nookScreen",
    collection: "collectionScreen",
    randomizer: "randomizerScreen",
    stacks: "stacksScreen",
    reflection: "reflectionScreen",
    profile: "profileScreen",
  };
  document.querySelectorAll(".screen").forEach(screen => screen.classList.remove("active"));
  document.querySelectorAll("#mainNav .nav-btn").forEach(button => {
    button.classList.remove("active");
    button.removeAttribute("aria-current");
  });
  const discoveryActive = libraryView === "bookmarks";
  document.getElementById("collectionPane")?.toggleAttribute("hidden", discoveryActive);
  const discoveryRoom = document.getElementById("bookmarksScreen");
  discoveryRoom?.toggleAttribute("hidden", !discoveryActive);
  discoveryRoom?.classList.toggle("active", discoveryActive);
  document.getElementById("collectionScreen")?.classList.toggle("discovery-room-active", discoveryActive);
  document.getElementById("mainApp")?.classList.toggle("phase4d-discovery-only", discoveryActive);
  document.getElementById(screenIds[activeScreenName] || "nookScreen")?.classList.add("active");
  const navName = libraryView ? "nook" : nookView ? "nook" : screenName;
  const navButton = document.getElementById(`${navName}Tab`);
  navButton?.classList.add("active");
  navButton?.setAttribute("aria-current", "page");
  if (libraryView) {
    const eyebrow = document.getElementById("phase4d-library-eyebrow");
    if (eyebrow) eyebrow.textContent = libraryView === "bookmarks"
      ? "A RECORD OF WHAT WE FIND"
      : "A record of what stays";
    document.getElementById("phase4d-library-page-title")?.toggleAttribute("hidden", libraryView !== "bookmarks");
    const subtitle = document.getElementById("phase4d-library-subtitle");
    if (subtitle) subtitle.textContent = libraryView === "bookmarks"
      ? "Stories discovered in the libraries of others."
      : "A personal catalogue, in its own quiet corner.";
    const topCount = document.getElementById("phase3g-book-count");
    const tabCount = document.getElementById(
      libraryView === "bookmarks" ? "libraryBookmarksTabCount" : "libraryCollectionTabCount"
    );
    if (topCount) {
      const count = Number(tabCount?.textContent || 0);
      topCount.textContent = libraryView === "bookmarks"
          ? `${count} SAVED ${count === 1 ? "DISCOVERY" : "DISCOVERIES"}`
        : `${count} ${count === 1 ? "VOLUME" : "VOLUMES"}`;
    }
    document.querySelectorAll(".phase3g-collection-tabs [data-library-view]").forEach(button => {
      const active = button.dataset.libraryView === libraryView;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
  }
  window.scrollTo(0, 0);
}

window.showScreen = setScreen;
window.showLibraryView = screenName =>
  setScreen(screenName === "bookmarks" ? "bookmarks" : "collection");
window.setLibraryFilter = (status, button) => {
  currentFilter = status;
  document.querySelectorAll("#collectionScreen [data-filter]").forEach(candidate => {
    const active = candidate === button;
    candidate.classList.toggle("active", active);
    candidate.setAttribute("aria-pressed", String(active));
  });
  renderCollection();
};
window.setLibrarySearch = query => {
  currentSearch = String(query || "");
  renderCollection();
};
window.toggleNookCircleForm = () => {};

const authScreen = document.getElementById("authScreen");
if (authScreen) authScreen.style.setProperty("display", "none", "important");
const societyEntrance = document.querySelector(".society-entrance");
if (societyEntrance) societyEntrance.style.setProperty("display", "none", "important");
const mainApp = document.getElementById("mainApp");
if (mainApp) mainApp.style.display = "block";
const mainNav = document.getElementById("mainNav");
if (mainNav) mainNav.style.display = "grid";
const readerName = document.getElementById("nookReaderName");
if (readerName) readerName.textContent = "Avery";
const collectionCount = document.getElementById("phase3g-book-count");
if (collectionCount) collectionCount.textContent = `${books.length} BOOKS`;
const clubCount = document.getElementById("clubCount");
if (clubCount) clubCount.textContent = "A QUIET PLACE TO GATHER";
const clubList = document.getElementById("clubList");
if (clubList) {
  clubList.innerHTML = '<p class="status">Your circles will appear here when you join one.</p>';
}

shelves.render(document.getElementById("nookCollectionShelf"), "nook", books.slice(0, 6));
renderCollection();
renderDiscoveryBooks();

document.getElementById("nookTab")?.addEventListener("click", () => setScreen("nook"));
document.getElementById("randomizerTab")?.addEventListener("click", () => setScreen("randomizer"));
document.getElementById("stacksTab")?.addEventListener("click", () => setScreen("stacks"));
document.getElementById("reflectionTab")?.addEventListener("click", () => setScreen("reflection"));
document.getElementById("profileTab")?.addEventListener("click", () => setScreen("profile"));

setScreen(screen);
if (isArrangeScreen) {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const menu = document.querySelector("#libraryGrid .personal-shelf-menu");
  menu?.querySelector("summary")?.click();
  const arrangeButton = [...document.querySelectorAll("#libraryGrid .personal-shelf-menu-action")]
    .find(button => button.textContent === "Arrange");
  arrangeButton?.click();
  await new Promise(resolve => requestAnimationFrame(resolve));
  const activeScreen = document.getElementById("collectionScreen");
  const tools = document.querySelector("#libraryGrid .personal-shelf-tools");
  if (activeScreen && tools) {
    activeScreen.scrollTop += tools.getBoundingClientRect().top -
      activeScreen.getBoundingClientRect().top - 12;
  }
  const viewport = document.querySelector("#libraryGrid .personal-shelf-viewport");
  if (viewport) {
    const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    viewport.scrollTop = screen === "collection-arrange-stack"
      ? Math.min(maxScroll, Math.round(maxScroll / 2) + 40)
      : maxScroll;
    viewport.scrollLeft = 0;
  }
}
if (screen === "nook-lower" || screen === "collection-shelf" || screen === "collection-shelf-next") {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const activeScreen = document.querySelector(".screen.active");
  if (screen === "nook-lower") {
    const target = document.querySelector("#nookScreen .phase4b1-nook-room-card");
    if (activeScreen && target) {
      activeScreen.scrollTop += target.getBoundingClientRect().top -
        activeScreen.getBoundingClientRect().top - 14;
    }
  } else {
    const viewport = document.querySelector("#collectionScreen #libraryGrid .personal-shelf-viewport");
    if (activeScreen && viewport) {
      activeScreen.scrollTop += viewport.getBoundingClientRect().top -
        activeScreen.getBoundingClientRect().top - 14;
      viewport.scrollTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
      if (screen === "collection-shelf-next") {
        const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        viewport.scrollLeft = Math.min(maxScroll, viewport.clientWidth);
      }
    }
  }
}
await document.fonts?.ready;
await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
document.documentElement.dataset.screenshotReady = "true";
