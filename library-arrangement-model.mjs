// Account-format adapter over the exact approved V4 geometry. The source module
// under approved-v4 is copied unchanged; it never imports Firebase or storage.
import * as approved from "./approved-v4/arrangement.mjs";
import * as legacy from "./library-arrangement-legacy.mjs";
import { availableShelfPosition } from "./approved-v4/_approvedShelfLayout.mjs";

export const ARRANGEMENT_VERSION = 1;
export const ORIENTATIONS = legacy.ORIENTATIONS;
export const LEAN_DEGREES = approved.LEAN_DEGREES;
export const LEAN_SUPPORT_GAP = approved.SUPPORT_GAP;
export const STACK_GAP = approved.STACK_GAP;
export const MAX_STACK_BOOKS = approved.MAX_STACK_BOOKS;
export const INITIAL_BOOKS_PER_SHELF = 12;
export const MAX_SHELVES = 300;
export const isDirectBookDrop = approved.isDirectBookDrop;
const clone = value => structuredClone(value);
export const toApprovedBooks = scene => scene.books.map(book => ({
  ...book, width: scene.dimensions(book).width * approved.DISPLAY_SCALE,
  height: scene.dimensions(book).height * approved.DISPLAY_SCALE,
  shelfId: scene.positions[book.id]?.shelfId || scene.shelves[0],
}));
export const toApprovedLayout = scene => ({
  version: 3, placements: clone(scene.positions), stacks: clone(scene.stacks),
});

function fromApproved(scene, layout) {
  const stacks = clone(layout.stacks);
  const positions = clone(layout.placements);
  const names = new Map();
  const used = new Set(Object.keys(stacks).filter(id => /^stack-\d+$/.test(id)));
  for (const id of Object.keys(stacks)) {
    if (/^stack-\d+$/.test(id)) continue;
    let n = 1;
    while (used.has(`stack-${n}`)) n++;
    const key = `stack-${n}`;
    used.add(key); names.set(id, key);
    stacks[key] = { ...stacks[id], id: key };
    delete stacks[id];
  }
  for (const place of Object.values(positions)) {
    if (names.has(place.stackId)) place.stackId = names.get(place.stackId);
    if (place.support?.kind === "stack" && names.has(place.support.id)) {
      place.support.id = names.get(place.support.id);
    }
  }
  const next = { ...scene, positions, stacks, shelves: [...scene.shelves],
    shelfNames: { ...scene.shelfNames }, shelfHeight: approved.SHELF_HEIGHT };
  if (next.shelves.length < MAX_SHELVES &&
      Object.values(positions).some(p => p.shelfId === next.shelves.at(-1))) {
    const id = `shelf-${next.shelves.length + 1}`;
    next.shelves.push(id); next.shelfNames[id] = `Shelf ${next.shelves.length}`;
  }
  const right = Math.max(0, ...next.shelves.flatMap(id =>
    sceneObjects(next, id).map(object => object.footprint.right)));
  next.shelfWidth = Math.min(20000, Math.max(scene.shelfWidth, right + 260));
  return next;
}

export function createInitialArrangement(books, dimensions) {
  return { ...legacy.createInitialArrangement(books, dimensions), shelfHeight: approved.SHELF_HEIGHT };
}

export function sceneObjects(scene, shelfId) {
  return approved.objectsOnShelf(toApprovedBooks(scene), toApprovedLayout(scene), shelfId)
    .map(object => ({ ...object, orientation: object.placement?.orientation }));
}

export function validateArrangement(scene) {
  try {
    if (scene.books.length > 300 || !scene.shelves?.length || scene.shelves.length > 300 ||
        new Set(scene.shelves).size !== scene.shelves.length ||
        !Number.isFinite(scene.shelfWidth) || scene.shelfWidth < 520 || scene.shelfWidth > 20000) {
      return { ok: false, reason: "The arrangement exceeds its supported shelf or book limits." };
    }
    for (const [id, name] of Object.entries(scene.shelfNames || {})) {
      if (!scene.shelves.includes(id) || typeof name !== "string" ||
          !name.trim() || name.trim().length > 36) {
        return { ok: false, reason: "A shelf name is invalid." };
      }
    }
    const validation = approved.validatePreviewLayout(toApprovedBooks(scene), toApprovedLayout(scene), scene.shelves);
    if (!validation.ok) return validation;
    // Also check the actual input polygons. V4's saved-layout reader can
    // normalize old seed spacing; account loading must never silently do so.
    for (const shelfId of scene.shelves) {
      if (approved.previewConflicts(toApprovedBooks(scene), toApprovedLayout(scene), shelfId).size ||
          sceneObjects(scene, shelfId).some(o => o.footprint.right > scene.shelfWidth + .5)) {
        return { ok: false, reason: "Books or stacks overlap or extend beyond the shelf." };
      }
    }
    for (const [id, place] of Object.entries(scene.positions)) {
      if (!place.orientation.startsWith("lean-")) continue;
      const objects = sceneObjects(scene, place.shelfId);
      const book = objects.find(o => o.id === id);
      const support = objects.find(o => o.id === place.support?.id);
      const gap = place.orientation === "lean-left"
        ? support?.footprint.left - book?.footprint.right
        : book?.footprint.left - support?.footprint.right;
      if (!Number.isFinite(gap) || Math.abs(gap) > .5) {
        return { ok: false, reason: "A leaning book needs natural contact with its saved support." };
      }
    }
    return { ok: true, reason: "" };
  } catch (error) {
    return { ok: false, reason: error.message || "This saved arrangement needs review." };
  }
}

export function hydrateArrangement(books, dimensions, saved) {
  if (saved == null) return createInitialArrangement(books, dimensions);
  const scene = {
    ...legacy.hydrateArrangement(books, dimensions, saved, { skipGeometry: true }),
    shelfHeight: approved.SHELF_HEIGHT,
  };
  // Infer only an already touching support. No coordinate is changed on read.
  for (const [id, place] of Object.entries(scene.positions)) {
    if (!place.orientation.startsWith("lean-") || place.support) continue;
    const objects = sceneObjects(scene, place.shelfId);
    const book = objects.find(o => o.id === id);
    const candidates = objects.filter(o => !o.bookIds.includes(id) &&
      (o.type === "stack" || o.orientation === "upright"));
    const contact = candidates.find(o => Math.abs(place.orientation === "lean-left"
      ? o.footprint.left - book.footprint.right : book.footprint.left - o.footprint.right) <= .5);
    if (contact) place.support = { kind: contact.type, id: contact.id };
  }
  const valid = validateArrangement(scene);
  if (!valid.ok) throw new Error(`Saved bookshelf arrangement needs attention: ${valid.reason}`);
  return scene;
}

export const serializeArrangement = legacy.serializeArrangement;

function clearRecoveryCollisions(scene, changes) {
  for (const shelfId of scene.shelves) {
    const objects = sceneObjects(scene, shelfId);
    const conflicts = approved.previewConflicts(toApprovedBooks(scene), toApprovedLayout(scene), shelfId);
    if (!conflicts.size) continue;
    const affected = objects.filter(object => object.bookIds.some(id => conflicts.has(id)))
      .sort((a, b) => a.footprint.left - b.footprint.left);
    const fixed = objects.filter(object => !object.bookIds.some(id => conflicts.has(id)));
    const placed = fixed.map(object => ({ x: object.footprint.left, width: object.footprint.width }));
    for (const object of affected) {
      const fromX = object.footprint.left;
      const toX = availableShelfPosition(fromX, object.footprint.width, placed, fromX);
      if (object.type === "stack") {
        const stack = scene.stacks[object.id];
        stack.x = toX;
        for (const id of stack.bookIds) scene.positions[id].x = toX;
      } else {
        scene.positions[object.bookIds[0]].x = toX;
      }
      placed.push({ x: toX, width: object.footprint.width });
      if (Math.abs(toX - fromX) > .01) {
        const id = object.bookIds[0];
        const existing = changes.find(change => change.bookId === id && !change.stackOrigin);
        if (existing) { existing.fromX = fromX; existing.toX = toX; }
        else changes.push({ bookId: id,
          title: scene.books.find(book => book.id === id)?.title || id,
          from: "existing shelf position", to: "nearest clear position", fromX, toX });
      }
    }
    const remaining = approved.previewConflicts(toApprovedBooks(scene), toApprovedLayout(scene), shelfId);
    if (remaining.size) throw new Error("A safe recovery copy could not clear every collision. Original coordinates remain unchanged.");
  }
  const right = Math.max(0, ...scene.shelves.flatMap(id =>
    sceneObjects(scene, id).map(object => object.footprint.right)));
  scene.shelfWidth = Math.min(20000, Math.max(scene.shelfWidth, right + 260));
}

function applyApproved(scene, fn, ...args) {
  const result = fn(toApprovedBooks(scene), toApprovedLayout(scene), ...args);
  if (!result.ok) return { ok: false, scene, reason: result.reason };
  const next = fromApproved(scene, result.layout);
  const valid = validateArrangement(next);
  return valid.ok ? { ok: true, scene: next, reason: result.reason } :
    { ok: false, scene, reason: valid.reason };
}
export const moveObject = (scene, id, shelfId, x) =>
  scene.shelves.includes(shelfId) && Number.isFinite(x)
    ? applyApproved(scene, approved.movePreviewObject, id, shelfId, x)
    : { ok: false, scene, reason: "Choose a valid shelf and position." };
export const setOrientation = (scene, id, orientation) =>
  applyApproved(scene, orientation === "upright" ? approved.setPreviewBookUpright :
    approved.setPreviewOrientation, id, ...(orientation === "upright" ? [] : [orientation]));
export const buildStack = (scene, ids, destination = {}) =>
  applyApproved(scene, approved.buildPreviewStack, ids, destination || {});
export const addBooksToStack = (scene, id, ids) =>
  applyApproved(scene, approved.addBooksToPreviewStack, id, ids);
export const separateStack = (scene, id) => applyApproved(scene, approved.separatePreviewStack, id);
export const removeFromStack = (scene, id) => applyApproved(scene, approved.removePreviewBookFromStack, id);
export function combineObjects(scene, source, target) {
  const a = scene.positions[source], b = scene.positions[target];
  if (a?.orientation === "upright" && b?.orientation === "upright") {
    return applyApproved(scene, approved.swapPreviewBooks, source, target);
  }
  if (["upright", "horizontal"].includes(a?.orientation) && b?.orientation === "horizontal") {
    return applyApproved(scene, approved.dropHorizontalBookOnStack, source, target);
  }
  return { ok: false, scene, reason: "Drop onto an upright book to exchange, or onto a horizontal book to stack." };
}
export function renameShelf(scene, id, name) {
  const clean = String(name || "").trim();
  if (!scene.shelves.includes(id) || !clean || clean.length > 36) {
    return { ok: false, scene, reason: "Enter a shelf name between 1 and 36 characters." };
  }
  return { ok: true, scene: { ...scene, shelfNames: { ...scene.shelfNames, [id]: clean } }, reason: "Shelf name saved." };
}
export function addShelf(scene, name) {
  const clean = String(name || "").trim();
  if (!clean || clean.length > 36 || scene.shelves.length >= 300) {
    return { ok: false, scene, reason: "Enter a valid shelf name within the supported limit." };
  }
  const empty = scene.shelves.find((id, i) => !sceneObjects(scene, id).length &&
    (!scene.shelfNames[id] || scene.shelfNames[id] === `Shelf ${i + 1}`));
  const id = empty || `shelf-${scene.shelves.length + 1}`;
  return { ok: true, scene: { ...scene, shelves: empty ? [...scene.shelves] : [...scene.shelves, id],
    shelfNames: { ...scene.shelfNames, [id]: clean } }, reason: "New named shelf added." };
}
export function insertObject(scene, id, targetId, before = false) {
  const target = sceneObjects(scene, scene.positions[targetId]?.shelfId).find(o => o.bookIds.includes(targetId));
  const source = sceneObjects(scene, scene.positions[id]?.shelfId).find(o => o.bookIds.includes(id));
  if (!target || !source) return { ok: false, scene, reason: "Choose two available books." };
  return moveObject(scene, id, target.footprint.shelfId,
    before ? target.footprint.left - source.footprint.width : target.footprint.right);
}

// Explicit review-only copy. Never mutates the saved V1 or writes to Firebase.
export function prepareLegacyRecovery(books, dimensions, saved) {
  if (!saved || saved.schemaVersion !== 1) throw new Error("This legacy format requires manual review; the original is unchanged.");
  const scene = { ...legacy.hydrateArrangement(books, dimensions, saved, { skipGeometry: true }),
    shelfHeight: approved.SHELF_HEIGHT, sourceLegacyRevision: Number(saved.revision) || 0 };
  const changes = [];
  for (const [id, place] of Object.entries(scene.positions)) {
    if (!place.orientation.startsWith("lean-")) continue;
    changes.push({ bookId: id, title: books.find(b => b.id === id)?.title || id,
      from: place.orientation, to: "upright" });
    place.orientation = "upright"; delete place.support;
  }
  for (const stack of Object.values(scene.stacks)) {
    for (const [id, origin] of Object.entries(stack.origins || {})) {
      if (!origin.orientation?.startsWith("lean-")) continue;
      changes.push({
        bookId: id,
        title: books.find(book => book.id === id)?.title || id,
        from: `${origin.orientation} stack origin`,
        to: "upright stack origin",
        fromX: origin.x,
        toX: origin.x,
        stackOrigin: true,
      });
      origin.orientation = "upright";
      delete origin.support;
      delete origin.stackId;
    }
  }
  // Keep every unaffected coordinate; reposition only colliding objects by
  // the approved baseline's available-space resolver, then run exact V4 checks.
  clearRecoveryCollisions(scene, changes);
  const valid = validateArrangement(scene);
  if (!valid.ok) throw new Error(`Recovery needs manual review: ${valid.reason} The original remains unchanged.`);
  return { scene, changes };
}

// Initial layouts are derived from the existing per-book coordinates. If the
// V4 dimensions reveal a collision, propose a separate copy without editing
// any book records or the original coordinates.
export function prepareDerivedRecovery(books, dimensions) {
  const scene = { ...legacy.createInitialArrangement(books, dimensions),
    shelfHeight: approved.SHELF_HEIGHT, sourceLegacyRevision: 0 };
  const before = JSON.stringify(books.map(book => [book.id, book.shelfX ?? null,
    book.shelfGap ?? null, dimensions(book).width, dimensions(book).height]));
  const changes = [];
  clearRecoveryCollisions(scene, changes);
  const valid = validateArrangement(scene);
  if (!valid.ok) {
    throw new Error(`The derived layout needs manual review: ${valid.reason}. Original book records remain unchanged.`);
  }
  scene.derivedRecoverySource = before;
  return { scene, changes };
}
