import {
  addBooksToStack,
  addShelf,
  buildStack,
  combineObjects,
  createInitialArrangement,
  moveObject,
  renameShelf,
  sceneObjects,
  separateStack,
  setOrientation,
  removeFromStack,
  prepareLegacyRecovery,
  prepareDerivedRecovery,
} from "./library-arrangement-model.mjs";
import { hydrateArrangementV2 } from "./library-arrangement-v2.mjs";
import { createApprovedDrag } from "./library-v4-drag.mjs";
import { renderV4Spine } from "./library-v4-appearance.mjs";

const SHELF_ROW_HEIGHT = 316;
// V4's miniature uses 56% of its visible full-size geometry (logical × .5 × .56).
const NOOK_DISPLAY_SCALE = 0.5 * 0.56;
const clone = value => structuredClone(value);
const isFiniteNonNegative = value => Number.isFinite(value) && value >= 0;
const bookLayoutSignature = (books, measure) => JSON.stringify(books.map(book => [
  book.id, book.shelfX ?? null, book.shelfGap ?? null,
  measure(book).width, measure(book).height,
]));

export function createPersonalShelves({
  getBooks,
  getUid,
  getSession = getUid,
  getSavedArrangement = () => null,
  dimensions,
  renderSpine,
  saveArrangement,
}) {
  const views = new Map();
  let owner = getUid();
  let session = getSession();
  let scene = null;
  let sceneSignature = "";
  let notice = "";
  let active = null;
  let selected = new Set();
  let saving = false;
  let disposed = false;
  let recoveryPreview = null;
  const approvedDrag = createApprovedDrag({
    getScene: arrangement, apply,
    isEnabled: view => view.arranging && !saving && !recoveryPreview,
    select: selectBook,
    announce: (view, text) => { notice = text; status(view); },
  });

  function checkOwner() {
    if (owner === getUid() && session === getSession()) return;
    cancelDrag();
    owner = getUid();
    session = getSession();
    scene = null;
    sceneSignature = "";
    selected.clear();
    notice = "";
    saving = false;
    recoveryPreview = null;
  }

  function arrangement() {
    checkOwner();
    if (recoveryPreview) return recoveryPreview.scene;
    const books = getBooks();
    const saved = getSavedArrangement();
    const signature = `${owner || ""}:${JSON.stringify(saved || null)}:${books.map(book =>
      `${book.id}:${book.shelfX ?? ""}:${book.shelfGap ?? ""}:${book.lengthCount ?? ""}:${book.lengthType ?? ""}`
    ).join("|")}`;
    if (!scene || signature !== sceneSignature) {
      scene = hydrateArrangementV2(books, dimensions, saved?.v2, saved?.v1);
      sceneSignature = signature;
      const liveIds = new Set(books.map(book => book.id));
      selected = new Set([...selected].filter(id => liveIds.has(id)));
    }
    return scene;
  }

  function setScene(next) {
    scene = next;
    const books = getBooks();
    sceneSignature = `${owner || ""}:${JSON.stringify(getSavedArrangement() || null)}:${books.map(book =>
      `${book.id}:${book.shelfX ?? ""}:${book.shelfGap ?? ""}:${book.lengthCount ?? ""}:${book.lengthType ?? ""}`
    ).join("|")}`;
  }

  function status(view, text = notice) {
    if (!view.status.isConnected) return;
    const fallback = view.arranging
      ? "Tap books to select. Hold and drag to move across shelves; use the controls for orientation and stacking."
      : "";
    view.status.textContent = saving ? "Saving arrangement…" : (text || fallback);
    view.tools.hidden = !view.arranging;
    view.doneButton.hidden = !view.arranging;
    view.viewport.classList.toggle("is-arranging", view.arranging);
    view.controls.hidden = !view.arranging;
    for (const node of view.track.querySelectorAll("[data-book-id]")) {
      const isSelected = selected.has(node.dataset.bookId);
      node.classList.toggle("is-selected", isSelected);
      node.setAttribute("aria-pressed", String(isSelected));
      node.tabIndex = 0;
    }
    for (const button of view.controls.querySelectorAll("button")) button.disabled = saving;
  }

  function cancelDrag() {
    approvedDrag.cancel();
    if (!active) return;
    clearTimeout(active.timer);
    active.node.classList.remove("is-held", "is-dragging");
    active = null;
  }

  function renderSpineNode(book, dimensionsForBook, collection = false, horizontal = false) {
    const node = document.createElement("div");
    node.className = "personal-shelf-book collection-sortable-book";
    node.dataset.bookId = book.id;
    node.setAttribute("role", "button");
    node.setAttribute("aria-label", book.title || "Book");
    node.tabIndex = -1;
    node.style.setProperty("--spine-thickness", `${dimensionsForBook.width}px`);
    node.style.setProperty("--spine-length", `${dimensionsForBook.height}px`);
    const markup = collection ? renderV4Spine(book, horizontal) : renderSpine(book);
    if (markup instanceof Node) node.append(markup);
    else node.innerHTML = markup;
    return node;
  }

  function shelfIndex(shelfId, currentScene = arrangement()) {
    return Math.max(0, currentScene.shelves.indexOf(shelfId));
  }

  function stackOrder(bookId, currentScene) {
    const stackId = currentScene.positions[bookId]?.stackId;
    if (!stackId) return 0;
    return Math.max(0, currentScene.stacks[stackId]?.bookIds.indexOf(bookId) ?? 0);
  }

  function placementStyles(node, bookId, currentScene, view) {
    const position = currentScene.positions[bookId];
    const book = currentScene.books.find(item => item.id === bookId);
    if (!position || !book) return;
    const size = dimensions(book);
    const horizontal = position.orientation === "horizontal";
    const order = stackOrder(bookId, currentScene);
    const layerOffset = horizontal
      ? currentScene.stacks[position.stackId].bookIds.slice(0, order)
        .reduce((sum, id) => sum + dimensions(currentScene.books.find(item => item.id === id)).width, 0)
      : 0;
    const scale = view.kind === "nook" ? NOOK_DISPLAY_SCALE : 0.5;
    const width = (horizontal ? size.height : size.width) * scale;
    const height = (horizontal ? size.width : size.height) * scale;
    node.classList.toggle("is-horizontal", horizontal);
    node.classList.toggle("is-lean-left", position.orientation === "lean-left");
    node.classList.toggle("is-lean-right", position.orientation === "lean-right");
    node.style.width = `${width}px`;
    // Explicit geometry width wins over the legacy sortable auto-width rule.
    node.style.setProperty("--rendered-book-width", `${width}px`);
    node.style.height = `${height}px`;
    node.style.left = `${position.x * scale}px`;
    node.style.bottom = `${layerOffset * scale}px`;
    node.style.setProperty("--arrangement-left", `${position.x * scale}px`);
    node.style.setProperty("--arrangement-bottom", `${layerOffset * scale}px`);
    node.style.setProperty("--spine-thickness", `${size.width * scale}px`);
    node.style.setProperty("--spine-length", `${size.height * scale}px`);
    node.dataset.shelfId = position.shelfId;
    node.dataset.orientation = position.orientation;
  }

  async function persist(next, successText) {
    if (saving) return false;
    if (recoveryPreview && !recoveryPreview.approved) return false;
    checkOwner();
    if (next.derivedRecoverySource &&
        next.derivedRecoverySource !== bookLayoutSignature(getBooks(), dimensions)) {
      notice = "Recovery not saved: your books or shelf coordinates changed while this copy was being reviewed. The original remains unchanged.";
      for (const view of views.values()) status(view);
      return false;
    }
    const capturedSession = session;
    const capturedUid = owner;
    if (!capturedUid || capturedSession !== getSession()) {
      notice = "Sign in again before saving an arrangement.";
      for (const view of views.values()) status(view);
      return false;
    }
    saving = true;
    for (const view of views.values()) status(view);
    try {
      const saved = await saveArrangement(capturedUid, next, capturedSession);
      if (capturedUid !== getUid() || capturedSession !== getSession()) return false;
      const currentBooks = getBooks();
      scene = hydrateArrangementV2(currentBooks, dimensions, saved?.v2, saved?.v1);
      sceneSignature = `${owner || ""}:${JSON.stringify(getSavedArrangement() || null)}:${currentBooks.map(book =>
        `${book.id}:${book.shelfX ?? ""}:${book.shelfGap ?? ""}:${book.lengthCount ?? ""}:${book.lengthType ?? ""}`
      ).join("|")}`;
      notice = successText || "Bookshelf arrangement saved.";
      return true;
    } catch (error) {
      if (capturedUid === getUid() && capturedSession === getSession()) {
        notice = error?.message || "Arrangement could not be saved. Your last saved layout is unchanged.";
      }
      return false;
    } finally {
      if (capturedUid === getUid() && capturedSession === getSession()) {
        saving = false;
        for (const view of views.values()) {
          render(view.host, view.kind, view.visibleBooks, view.options);
        }
      }
    }
  }

  async function apply(result) {
    if (!result.ok) {
      notice = result.reason;
      for (const view of views.values()) status(view);
      return false;
    }
    return persist(result.scene, result.reason);
  }

  function addToolButton(container, label, action, description = label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "personal-shelf-action";
    button.textContent = label;
    button.setAttribute("aria-label", description);
    button.addEventListener("click", action);
    container.append(button);
    return button;
  }

  function selectBook(bookId, view) {
    if (selected.has(bookId)) selected.delete(bookId);
    else if (selected.size < 3) selected.add(bookId);
    else notice = "Select up to three books for one stack.";
    status(view);
  }

  async function handleControl(view, command) {
    const currentScene = arrangement();
    const ids = [...selected];
    if (!ids.length) {
      notice = "Select a book first.";
      status(view);
      return;
    }
    let result;
    if (["upright", "lean-left", "lean-right", "horizontal"].includes(command)) {
      if (ids.length !== 1) {
        notice = "Choose one book to change its orientation.";
        status(view);
        return;
      }
      result = setOrientation(currentScene, ids[0], command);
    } else if (command === "stack") {
      const positions = ids.map(id => currentScene.positions[id]);
      const stacks = [...new Set(positions.map(p => p.stackId).filter(Boolean))];
      const additions = ids.filter(id => !currentScene.positions[id].stackId);
      if (stacks.length === 1 && additions.length) {
        result = addBooksToStack(currentScene, stacks[0], additions);
      } else {
        const anchor = currentScene.positions[ids.at(-1)];
        result = buildStack(currentScene, ids, { shelfId: anchor.shelfId, x: anchor.x });
      }
    } else if (command === "remove") {
      if (ids.length === 1) result = removeFromStack(currentScene, ids[0]);
    } else if (command === "clear") {
      selected.clear(); status(view); return;
    } else if (command === "separate") {
      const stackIds = new Set(ids.map(id => currentScene.positions[id]?.stackId).filter(Boolean));
      if (stackIds.size !== 1) {
        notice = "Select books from one stack to separate it.";
        status(view);
        return;
      }
      result = separateStack(currentScene, [...stackIds][0]);
    }
    if (result) {
      const success = await apply(result);
      if (success) selected.clear();
      status(view);
    }
  }

  function setCollectionMode(view, arranging) {
    if (!view) return;
    cancelDrag();
    view.arranging = arranging === true;
    notice = "";
    if (!view.arranging) selected.clear();
    render(view.host, view.kind, view.visibleBooks, view.options);
  }

  function createCollectionView(host) {
    const tools = document.createElement("div");
    tools.className = "personal-shelf-tools";
    tools.hidden = true;
    const doneButton = document.createElement("button");
    doneButton.type = "button";
    doneButton.className = "personal-shelf-done";
    doneButton.textContent = "Done";
    doneButton.setAttribute("aria-label", "Done arranging; return to Browse");
    doneButton.hidden = true;
    const navigation = document.createElement("div");
    navigation.className = "personal-shelf-navigation";
    for (const [text, amount, label] of [
      ["←", -1, "Scroll bookshelf left"],
      ["→", 1, "Scroll bookshelf right"],
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "personal-shelf-scroll";
      button.textContent = text;
      button.setAttribute("aria-label", label);
      button.addEventListener("click", () => {
        const row = viewport.querySelector("[data-arrangement-shelf]:focus") ||
          viewport.querySelector("[data-arrangement-shelf]") || viewport;
        row.scrollBy({ left: amount * Math.max(140, row.clientWidth * .7), behavior: "auto" });
      });
      navigation.append(button);
    }
    const statusNode = document.createElement("p");
    statusNode.className = "personal-shelf-status";
    statusNode.setAttribute("role", "status");
    statusNode.setAttribute("aria-live", "polite");
    const controls = document.createElement("div");
    controls.className = "personal-shelf-arrangement-actions";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Selected book arrangement");
    for (const [label, command] of [
      ["Stand upright", "upright"],
      ["Lean left", "lean-left"],
      ["Lean right", "lean-right"],
      ["Lay flat", "horizontal"],
      ["Stack selected", "stack"],
      ["Separate stack", "separate"],
      ["Remove from stack", "remove"],
      ["Clear selection", "clear"],
    ]) {
      addToolButton(controls, label, () => void handleControl(view, command));
    }
    const viewport = document.createElement("div");
    viewport.className = "personal-shelf-viewport";
    viewport.setAttribute("role", "region");
    viewport.setAttribute("aria-label", "My Collection shelves");
    viewport.tabIndex = 0;
    const track = document.createElement("div");
    track.className = "personal-shelf-track";
    viewport.append(track);
    const newShelfButton = document.createElement("button");
    newShelfButton.type = "button";
    newShelfButton.className = "personal-shelf-new-shelf";
    newShelfButton.textContent = "＋ New Shelf";
    const caseBase = document.createElement("div");
    caseBase.className = "personal-shelf-base";
    caseBase.setAttribute("aria-hidden", "true");
    const newShelfForm = document.createElement("form");
    newShelfForm.className = "personal-shelf-create-form";
    newShelfForm.hidden = true;
    const newShelfLabel = document.createElement("label");
    newShelfLabel.htmlFor = "personalShelfNameInput";
    newShelfLabel.textContent = "Shelf name";
    const newShelfInput = document.createElement("input");
    newShelfInput.id = "personalShelfNameInput";
    newShelfInput.name = "shelfName";
    newShelfInput.required = true;
    newShelfInput.maxLength = 36;
    newShelfInput.autocomplete = "off";
    newShelfInput.placeholder = "Name this shelf";
    const newShelfSave = document.createElement("button");
    newShelfSave.type = "submit";
    newShelfSave.textContent = "Save shelf";
    const newShelfCancel = document.createElement("button");
    newShelfCancel.type = "button";
    newShelfCancel.textContent = "Cancel";
    newShelfForm.append(newShelfLabel, newShelfInput, newShelfSave, newShelfCancel);
    const renameForm = document.createElement("form");
    renameForm.className = "personal-shelf-rename-form";
    renameForm.hidden = true;
    const renameLabel = document.createElement("label");
    renameLabel.htmlFor = "personalShelfRenameInput";
    renameLabel.textContent = "Rename shelf";
    const renameInput = document.createElement("input");
    renameInput.id = "personalShelfRenameInput";
    renameInput.name = "shelfName";
    renameInput.required = true;
    renameInput.maxLength = 36;
    renameInput.autocomplete = "off";
    const renameSave = document.createElement("button");
    renameSave.type = "submit";
    renameSave.textContent = "Save name";
    const renameCancel = document.createElement("button");
    renameCancel.type = "button";
    renameCancel.textContent = "Cancel";
    renameForm.append(renameLabel, renameInput, renameSave, renameCancel);
    tools.append(doneButton, navigation);
    host.replaceChildren(tools, controls, statusNode, viewport, caseBase, newShelfButton, newShelfForm, renameForm);
    host.classList.add("personal-shelf-host");
    const view = { host, kind: "collection", tools, doneButton, status: statusNode,
      controls, viewport, track, newShelfButton, newShelfForm, newShelfInput, renameForm, renameInput,
      renameShelfId: null, arranging: false, visibleBooks: [], options: {}, initialScrollSet: false };
    const commitShelfChange = async result => {
      const success = await apply(result);
      if (success) {
        view.newShelfForm.hidden = true;
        view.renameForm.hidden = true;
        view.newShelfInput.value = "";
        view.renameShelfId = null;
      }
      render(view.host, view.kind, view.visibleBooks, view.options);
    };
    newShelfButton.addEventListener("click", () => {
      view.newShelfForm.hidden = !view.newShelfForm.hidden;
      if (!view.newShelfForm.hidden) requestAnimationFrame(() => view.newShelfInput.focus());
    });
    newShelfForm.addEventListener("submit", event => {
      event.preventDefault();
      void commitShelfChange(addShelf(arrangement(), view.newShelfInput.value));
    });
    newShelfCancel.addEventListener("click", () => {
      view.newShelfForm.hidden = true;
      view.newShelfInput.value = "";
    });
    renameForm.addEventListener("submit", event => {
      event.preventDefault();
      if (!view.renameShelfId) return;
      void commitShelfChange(renameShelf(arrangement(), view.renameShelfId, view.renameInput.value));
    });
    renameCancel.addEventListener("click", () => {
      view.renameForm.hidden = true;
      view.renameShelfId = null;
    });
    doneButton.addEventListener("click", () => setCollectionMode(view, false));
    views.set(host, view);
    return view;
  }

  function showRenameShelf(view, shelfId, name) {
    if (!view) return;
    view.renameShelfId = shelfId;
    view.renameInput.value = name || "";
    view.renameForm.hidden = false;
    requestAnimationFrame(() => view.renameInput.focus());
  }

  function addShelfRails(track, sceneWidth, shelves, scene = null, view = null) {
    for (let index = 0; index < shelves.length; index += 1) {
      const rail = document.createElement("div");
      rail.className = "personal-shelf-rail";
      if (index === shelves.length - 1) rail.classList.add("is-top");
      if (index === 0) rail.classList.add("is-bottom");
      rail.setAttribute("aria-label", `${scene?.shelfNames?.[shelves[index]] || `Shelf ${index + 1}`} shelf`);
      rail.style.left = "0";
      rail.style.bottom = `${index * SHELF_ROW_HEIGHT}px`;
      rail.style.width = `${sceneWidth}px`;
      const plate = document.createElement("div");
      plate.className = "personal-shelf-nameplate";
      const label = document.createElement("span");
      label.textContent = scene?.shelfNames?.[shelves[index]] || `Shelf ${index + 1}`;
      plate.append(label);
      if (view && scene) {
        const menu = document.createElement("details");
        menu.className = "personal-shelf-menu";
        const summary = document.createElement("summary");
        summary.setAttribute("aria-label", `Manage ${label.textContent}`);
        summary.textContent = "⋯";
        const action = document.createElement("button");
        action.type = "button";
        action.textContent = "Rename shelf";
        action.addEventListener("click", () => {
          menu.open = false;
          showRenameShelf(view, shelves[index], label.textContent);
        });
        menu.append(summary, action);
        plate.append(menu);
      }
      rail.append(plate);
      track.append(rail);
    }
  }

  function bindBook(view, node, book) {
    node.addEventListener("click", event => {
      if (view.arranging) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!approvedDrag.clickSuppressed()) selectBook(book.id, view);
      }
    }, true);
    node.addEventListener("keydown", event => {
      if (!view.arranging && ["Enter", " "].includes(event.key)) {
        event.preventDefault();
        node.querySelector(".library-book-spine")?.click();
        return;
      }
      if (!view.arranging || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Escape"].includes(event.key)) return;
      event.preventDefault();
      if (event.key === "Escape") {
        selected.clear();
        status(view);
        return;
      }
      const currentScene = arrangement();
      const place = currentScene.positions[book.id];
      const index = shelfIndex(place.shelfId, currentScene);
      const nextIndex = event.key === "ArrowUp" ? Math.min(currentScene.shelves.length - 1, index + 1)
        : event.key === "ArrowDown" ? Math.max(0, index - 1) : index;
      const x = place.x + (event.key === "ArrowLeft" ? -24 : event.key === "ArrowRight" ? 24 : 0);
      const next = moveObject(currentScene, book.id, currentScene.shelves[nextIndex], x);
      void apply(next);
    });
    if (!node.closest(".personal-shelf-stack")) approvedDrag.bind(node, view, book.id);
  }

  function renderNook(host, visibleBooks, options) {
    if (!host) return;
    const track = document.createElement("div");
    track.className = "personal-shelf-track personal-shelf-track--arranged";
    track.setAttribute("aria-label", "Miniature shelf");
    track.style.position = "relative";
    track.style.width = "100%";
    track.style.height = "100%";
    const allBooks = getBooks();
    let currentScene;
    try {
      currentScene = arrangement();
    } catch {
      currentScene = null;
    }
    const saved = getSavedArrangement() || {};
    const rawRecord = saved.v2 || saved.v1 || null;
    const rawPositions = new Map(Object.values(rawRecord?.positions || {})
      .filter(position => position?.bookId && typeof position.x === "number")
      .map(position => [position.bookId, position]));
    let fallbackCursor = 0;
    const positionFor = book => {
      if (currentScene?.positions[book.id]) return currentScene.positions[book.id];
      const legacyPosition = rawPositions.get(book.id);
      if (legacyPosition) return legacyPosition;
      const x = typeof book.shelfX === "number" && book.shelfX >= 0
        ? book.shelfX
        : fallbackCursor;
      fallbackCursor = Math.max(fallbackCursor, x + dimensions(book).width);
      return { shelfId: "shelf-1", x, orientation: "upright" };
    };
    const firstOccupiedShelf = currentScene?.shelves.find(shelfId =>
      allBooks.some(book => positionFor(book)?.shelfId === shelfId)) ||
      [...new Set(allBooks.map(book => positionFor(book)?.shelfId).filter(Boolean))]
        .sort((a, b) => Number(a.match(/\d+$/)?.[0] || 0) - Number(b.match(/\d+$/)?.[0] || 0))[0];
    const booksOnFirstShelf = firstOccupiedShelf
      ? allBooks.filter(book => positionFor(book)?.shelfId === firstOccupiedShelf).slice(0, 10)
      : [];
    const previewView = { kind: "nook", viewport: host, arranging: false };
    let previewOrder = 0;
    for (const book of booksOnFirstShelf) {
      const node = renderSpineNode(book, dimensions(book));
      node.classList.add("nook-sortable-book");
      node.dataset.bookId = book.id;
      node.dataset.previewOrder = String(previewOrder++);
      node.setAttribute("role", "button");
      node.tabIndex = 0;
      node.setAttribute("aria-label", book.title || "Book");
      if (currentScene) {
        placementStyles(node, book.id, currentScene, previewView);
      } else {
        const position = positionFor(book);
        const size = dimensions(book);
        const horizontal = position.orientation === "horizontal";
        const scale = NOOK_DISPLAY_SCALE;
        let stackOffset = 0;
        const stack = position.stackId ? rawRecord?.stacks?.[position.stackId] : null;
        if (stack?.members) {
          const members = Object.entries(stack.members).sort(([left], [right]) => left.localeCompare(right));
          const memberIndex = members.findIndex(([, member]) => member.bookId === book.id);
          for (const [, member] of members.slice(0, Math.max(0, memberIndex))) {
            const prior = allBooks.find(item => item.id === member.bookId);
            if (prior) stackOffset += dimensions(prior).width;
          }
        } else if (Array.isArray(stack?.bookIds)) {
          const memberIndex = stack.bookIds.indexOf(book.id);
          for (const id of stack.bookIds.slice(0, Math.max(0, memberIndex))) {
            const prior = allBooks.find(item => item.id === id);
            if (prior) stackOffset += dimensions(prior).width;
          }
        }
        node.classList.toggle("is-horizontal", horizontal);
        node.classList.toggle("is-lean-left", position.orientation === "lean-left");
        node.classList.toggle("is-lean-right", position.orientation === "lean-right");
        node.style.width = `${(horizontal ? size.height : size.width) * scale}px`;
        node.style.setProperty("--spine-thickness", `${size.width * scale}px`);
        node.style.setProperty("--spine-length", `${size.height * scale}px`);
        node.style.height = `${(horizontal ? size.width : size.height) * scale}px`;
        node.style.left = `${position.x * scale}px`;
        node.style.bottom = `${stackOffset * scale}px`;
        node.style.setProperty("--arrangement-left", `${position.x * scale}px`);
        node.style.setProperty("--arrangement-bottom", `${stackOffset * scale}px`);
        node.dataset.orientation = position.orientation;
      }
      bindBook(previewView, node, book);
      track.append(node);
    }
    if (!allBooks.length) {
      const empty = document.createElement("p");
      empty.className = "nook-shelf-empty";
      empty.textContent = "Your shelf is waiting for its first book.";
      track.append(empty);
    } else if (!booksOnFirstShelf.length) {
      const empty = document.createElement("p");
      empty.className = "nook-shelf-empty";
      empty.textContent = "Your shelf is waiting for its first book.";
      track.append(empty);
    }
    host.replaceChildren(track);
    host.classList.add("personal-shelf-host");
  }

  function resolveNookPositions(books, measure) {
    let x = 0;
    const output = {};
    for (const book of books.slice(0, 10)) {
      const size = measure(book);
      output[book.id] = { x, width: size.width, height: size.height };
      x += Math.max(25, Math.min(34, size.width * .36)) + 5;
    }
    return output;
  }

  function renderUnarrangedCollection(host, visibleBooks, options = {}, explanation) {
    const allBooks = getBooks();
    const previousViewport = host.querySelector(".personal-shelf-viewport");
    const previousScroll = previousViewport
      ? { left: previousViewport.scrollLeft, top: previousViewport.scrollTop }
      : null;
    const rowFor = new Map();
    const cursorByRow = new Map();
    let width = 520;
    allBooks.forEach((book, index) => {
      const row = Math.floor(index / 12);
      const size = dimensions(book);
      const cursor = cursorByRow.get(row) || 0;
      const gap = Number(book.shelfGap);
      const x = typeof book.shelfX === "number" && isFiniteNonNegative(book.shelfX)
        ? book.shelfX
        : cursor + (Number.isFinite(gap) && gap > 0 ? gap : 0);
      rowFor.set(book.id, { row, x, size });
      cursorByRow.set(row, Math.max(cursor, x + size.width));
      width = Math.max(width, x + size.width + 260);
    });
    const noticeNode = document.createElement("p");
    noticeNode.className = "personal-shelf-status";
    noticeNode.setAttribute("role", "status");
    noticeNode.setAttribute("aria-live", "polite");
    noticeNode.textContent = explanation ||
      "Arrange mode supports up to 300 books. Browse and search remain available for your full collection.";
    const viewport = document.createElement("div");
    viewport.className = "personal-shelf-viewport is-legacy-browse";
    viewport.setAttribute("role", "region");
    viewport.setAttribute("aria-label", "My Collection shelves");
    viewport.tabIndex = 0;
    const track = document.createElement("div");
    track.className = "personal-shelf-track";
    const rowCount = Math.max(1, Math.ceil(allBooks.length / 12));
    track.style.width = `${width}px`;
    track.style.height = `${rowCount * SHELF_ROW_HEIGHT}px`;
    track.style.minHeight = `${rowCount * SHELF_ROW_HEIGHT}px`;
    viewport.style.height = "auto";
    addShelfRails(track, width, Array.from({ length: rowCount }, (_, index) => `shelf-${index + 1}`));
    const view = { arranging: false, viewport };
    for (const book of visibleBooks) {
      const placement = rowFor.get(book.id);
      if (!placement) continue;
      const node = renderSpineNode(book, placement.size);
      node.tabIndex = 0;
      node.style.width = `${placement.size.width}px`;
      node.style.setProperty("--rendered-book-width", `${placement.size.width}px`);
      node.style.height = `${placement.size.height}px`;
      node.style.left = `${placement.x}px`;
      node.style.bottom = `${placement.row * SHELF_ROW_HEIGHT}px`;
      node.dataset.shelfId = `shelf-${placement.row + 1}`;
      node.dataset.orientation = "upright";
      bindBook(view, node, book);
      track.append(node);
    }
    if (!visibleBooks.length) {
      const empty = document.createElement("p");
      empty.className = "status personal-shelf-empty";
      empty.textContent = options.emptyMessage || "Your collection is waiting for its books.";
      track.append(empty);
    }
    viewport.append(track);
    host.replaceChildren(noticeNode, viewport);
    host.classList.add("personal-shelf-host");
    requestAnimationFrame(() => {
      if (!viewport.isConnected) return;
      viewport.scrollLeft = previousScroll?.left || 0;
      viewport.scrollTop = previousScroll
        ? previousScroll.top
        : Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    });
  }

  function render(host, kind, visibleBooks, options = {}) {
    if (!host || disposed) return;
    checkOwner();
    if (kind === "nook") {
      renderNook(host, visibleBooks, options);
      return;
    }
    if (getBooks().length > 300) {
      renderUnarrangedCollection(host, visibleBooks, options);
      return;
    }
    let currentScene;
    try {
      currentScene = arrangement();
    } catch (error) {
      renderUnarrangedCollection(
        host,
        visibleBooks,
        options,
        `Saved arrangement could not be loaded. Browse remains available; the saved copy was not changed. ${error?.message || ""}`.trim(),
      );
      offerRecovery(host, kind, visibleBooks, options);
      return;
    }
    let view = views.get(host);
    if (!view || !host.contains(view.viewport)) view = createCollectionView(host);
    if (!recoveryPreview) host.querySelector(".personal-shelf-recovery")?.remove();
    view.visibleBooks = visibleBooks;
    view.options = options;
    const scrolls = new Map([...view.track.querySelectorAll("[data-arrangement-shelf]")]
      .map(row => [row.dataset.arrangementShelf, row.scrollLeft]));
    view.track.replaceChildren();
    view.track.style.width = "100%";
    view.track.style.height = "auto";
    view.track.style.minHeight = "0";
    view.viewport.style.height = "auto";
    view.track.setAttribute("aria-label", `${currentScene.shelves.length} personal bookshelves`);
    for (const shelfId of currentScene.shelves) {
      const section = document.createElement("section");
      section.className = "personal-shelf-compartment";
      const row = document.createElement("div");
      row.className = "personal-shelf-row-scroll";
      row.dataset.arrangementShelf = shelfId;
      row.setAttribute("aria-label", currentScene.shelfNames[shelfId] || shelfId);
      row.tabIndex = 0;
      const track = document.createElement("div");
      track.className = "personal-shelf-row-track";
      const objects = sceneObjects(currentScene, shelfId);
      const occupied = Math.max(0, ...objects.map(o => o.footprint.right * .5));
      track.style.width = `${Math.max(occupied + (view.arranging ? 180 : 0), 260)}px`;
      const showBooks = view.arranging ? currentScene.books : visibleBooks;
      const visible = new Set(showBooks.map(b => b.id));
      for (const object of objects) {
        if (!object.bookIds.some(id => visible.has(id))) continue;
        let parent = track;
        if (object.type === "stack") {
          parent = document.createElement("div");
          parent.className = "personal-shelf-stack";
          parent.dataset.arrangementObject = object.id;
          parent.dataset.shelfId = shelfId;
          parent.style.cssText = `position:absolute;bottom:0;left:${object.footprint.left * .5}px;width:${object.footprint.width * .5}px;height:${object.footprint.height * .5}px;`;
          parent.setAttribute("role", "group");
          parent.setAttribute("aria-label", `${object.bookIds.length}-book horizontal stack`);
          track.append(parent);
          approvedDrag.bind(parent, view, object.bookIds[0]);
        }
        for (const id of object.bookIds) {
          const book = currentScene.books.find(b => b.id === id);
          const node = renderSpineNode(book, dimensions(book), true, object.type === "stack");
          placementStyles(node, id, currentScene, view);
          if (object.type === "stack") node.style.left = "0";
          node.classList.toggle("is-filtered-out", view.arranging && !visibleBooks.some(b => b.id === id));
          parent.append(node);
          bindBook(view, node, book);
        }
      }
      row.append(track);
      const plate = document.createElement("div");
      plate.className = "personal-shelf-nameplate";
      const label = document.createElement("span");
      label.textContent = currentScene.shelfNames[shelfId] || shelfId;
      const menu = document.createElement("details");
      menu.className = "personal-shelf-menu";
      const summary = document.createElement("summary");
      summary.setAttribute("aria-label", `Manage ${label.textContent}`);
      summary.textContent = "⋯";
      const menuActions = document.createElement("div");
      menuActions.className = "personal-shelf-menu-actions";
      menuActions.setAttribute("role", "group");
      menuActions.setAttribute("aria-label", `Actions for ${label.textContent}`);
      const addModeAction = (text, arranging) => {
        const action = document.createElement("button");
        action.type = "button";
        action.className = "personal-shelf-menu-action";
        action.textContent = text;
        action.setAttribute("aria-pressed", String(view.arranging === arranging));
        if (view.arranging === arranging) action.dataset.current = "true";
        action.addEventListener("click", () => {
          menu.open = false;
          setCollectionMode(view, arranging);
        });
        menuActions.append(action);
      };
      addModeAction("Browse", false);
      addModeAction("Arrange", true);
      const rename = document.createElement("button");
      rename.type = "button";
      rename.className = "personal-shelf-menu-action";
      rename.textContent = "Rename shelf";
      rename.onclick = () => { menu.open = false; showRenameShelf(view, shelfId, label.textContent); };
      menuActions.append(rename);
      menu.addEventListener("toggle", () => {
        menu.classList.remove("opens-down");
        menuActions.style.maxHeight = "";
        if (!menu.open) return;
        requestAnimationFrame(() => {
          if (!menu.isConnected || !menu.open) return;
          const probe = document.createElement("div");
          probe.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top, 0px);padding-bottom:env(safe-area-inset-bottom, 0px)";
          document.body.append(probe);
          const safeTop = Math.max(8, parseFloat(getComputedStyle(probe).paddingTop) + 8 || 8);
          const safeBottom = Math.max(8, parseFloat(getComputedStyle(probe).paddingBottom) + 8 || 8);
          probe.remove();
          const trigger = summary.getBoundingClientRect();
          const viewportHeight = window.visualViewport?.height || window.innerHeight;
          const spaceAbove = Math.max(0, trigger.top - safeTop);
          const spaceBelow = Math.max(0, viewportHeight - safeBottom - trigger.bottom);
          const panelHeight = menuActions.getBoundingClientRect().height;
          menu.classList.toggle("opens-down", spaceAbove < panelHeight && spaceBelow > spaceAbove);
          menuActions.style.maxHeight = `${Math.max(80, Math.min(260, Math.max(spaceAbove, spaceBelow)))}px`;
        });
      });
      menu.append(summary, menuActions); plate.append(label, menu);
      section.append(row, plate); view.track.append(section);
      row.scrollLeft = scrolls.get(shelfId) || 0;
    }
    if (!visibleBooks.length) {
      const empty = document.createElement("p");
      empty.className = "status personal-shelf-empty";
      empty.textContent = options.emptyMessage || "Your shelf is waiting for its books.";
      view.track.append(empty);
    }
    status(view);
    if (recoveryPreview) renderRecoveryReview(view);
  }

  function offerRecovery(host, kind, books, options) {
    const saved = getSavedArrangement();
    if (saved?.v2 || getBooks().length > 300) return;
    if (saved?.v1 && saved.v1.schemaVersion !== 1) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "personal-shelf-action";
    button.textContent = "Review a safe recovery copy";
    button.onclick = () => {
      try {
        const plan = saved?.v1
          ? prepareLegacyRecovery(getBooks(), dimensions, saved.v1)
          : prepareDerivedRecovery(getBooks(), dimensions);
        plan.scene.recoveringLegacy = true;
        plan.scene.recoverySource = JSON.stringify(saved?.v1 || null);
        if (plan.scene.derivedRecoverySource) {
          plan.scene.derivedRecoverySource = bookLayoutSignature(getBooks(), dimensions);
        }
        recoveryPreview = { ...plan, approved: false };
        render(host, kind, books, options);
      } catch (error) {
        const message = document.createElement("p");
        message.setAttribute("role", "alert"); message.textContent = error.message;
        button.replaceWith(message);
      }
    };
    host.append(button);
  }

  function renderRecoveryReview(view) {
    view.arranging = false;
    view.tools.inert = true; view.track.inert = true;
    view.controls.inert = true;
    view.newShelfButton.disabled = true;
    view.newShelfForm.inert = true;
    view.renameForm.inert = true;
    const panel = document.createElement("section");
    panel.className = "personal-shelf-recovery";
    panel.setAttribute("aria-label", "Review legacy recovery");
    const intro = document.createElement("p");
    intro.textContent = recoveryPreview.scene.recoverySource !== "null"
      ? "Recovery preview only. Your original books and V1 layout are unchanged. Unsupported legacy leaning relationships will stand upright in a separate V2 copy; only listed books may move to clear collisions."
      : "Recovery preview only. Your original book records and shelf coordinates are unchanged. Only listed books move in this separate V2 copy to clear collisions revealed by the approved book dimensions.";
    const list = document.createElement("ul");
    for (const change of recoveryPreview.changes) {
      const li = document.createElement("li");
      li.textContent = `${change.title}: ${change.from} → ${change.to}; position ${change.fromX} → ${change.toX}.`;
      list.append(li);
    }
    const label = document.createElement("label");
    const consent = document.createElement("input"); consent.type = "checkbox";
    label.append(consent, " I reviewed these changes and want to save this separate copy.");
    const save = document.createElement("button");
    save.type = "button"; save.textContent = "Save reviewed V2 copy"; save.disabled = true;
    consent.onchange = () => { save.disabled = !consent.checked; };
    save.onclick = async () => {
      if (!consent.checked || !recoveryPreview) return;
      const plan = recoveryPreview;
      plan.approved = true; save.disabled = true;
      const success = await persist(plan.scene, "Recovery copy saved. Your original V1 layout remains unchanged.");
      if (success) { recoveryPreview = null; scene = null; sceneSignature = ""; }
      else plan.approved = false;
      view.tools.inert = false; view.track.inert = false; view.newShelfButton.disabled = false;
      view.controls.inert = false; view.newShelfForm.inert = false; view.renameForm.inert = false;
      render(view.host, view.kind, view.visibleBooks, view.options);
    };
    const cancel = document.createElement("button");
    cancel.type = "button"; cancel.textContent = "Cancel recovery";
    cancel.onclick = () => {
      recoveryPreview = null;
      view.tools.inert = false; view.track.inert = false; view.newShelfButton.disabled = false;
      view.controls.inert = false; view.newShelfForm.inert = false; view.renameForm.inert = false;
      render(view.host, view.kind, view.visibleBooks, view.options);
    };
    panel.append(intro, list, label, save, cancel);
    view.host.querySelector(".personal-shelf-recovery")?.remove();
    view.host.append(panel);
  }

  function resetSession() {
    cancelDrag();
    recoveryPreview = null;
    owner = getUid();
    session = getSession();
    scene = null;
    sceneSignature = "";
    selected.clear();
    notice = "";
    saving = false;
    for (const view of views.values()) {
      view.arranging = false;
      view.track.replaceChildren();
      view.viewport.scrollLeft = 0;
      view.viewport.scrollTop = 0;
      view.initialScrollSet = false;
    }
  }

  function dispose() {
    disposed = true;
    resetSession();
    approvedDrag.dispose();
    views.clear();
  }

  return { render, cancelDrag, resetSession, dispose };
}
