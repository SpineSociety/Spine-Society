import { availableShelfPosition, resolveShelfLayout } from "./_approvedShelfLayout.mjs";

// Display transformation only. Logical coordinates are never normalized to the phone width.
export const DISPLAY_SCALE = 0.5;
export const PREVIEW_STORAGE_KEY = "ss-fictional-grand-library-v4-layout-v1";
export const HOLD_MS = 450;
export const STACK_GAP = 0;
export const MAX_STACK_BOOKS = 3;
export const SHELF_HEIGHT = 158 / DISPLAY_SCALE;
export const LEAN_DEGREES = 3;
export const SUPPORT_GAP = 9;
const EPSILON = 0.5;
const PLACEMENT_GAP = 0;
const LEGACY_SEED_GAP = 1 / DISPLAY_SCALE;
const EDGE_SNAP_DISTANCE = 8;
const SUPPORT_CONTACT_TOLERANCE = 0.5;

const copy = value => structuredClone(value);
const bookById = (books, id) => books.find(book => book.id === id);
const validCoordinate = value => Number.isFinite(value) && value >= 0;
const orientationIsValid = value =>
  value === "upright" || value === "horizontal" ||
  value === "lean-left" || value === "lean-right";
const isLean = orientation => orientation === "lean-left" || orientation === "lean-right";

function validSupportRef(value) {
  return Boolean(value && typeof value === "object" &&
    (value.kind === "book" || value.kind === "stack") &&
    typeof value.id === "string" && value.id.length > 0);
}

function initialPlacements(books, shelfIds, placementGap = PLACEMENT_GAP) {
  const placements = {};
  for (const shelfId of shelfIds) {
    const members = books.filter(book => book.shelfId === shelfId);
    const records = members.map((book, index) => ({
      ...book,
      shelfGap: index ? placementGap : 0,
    }));
    const resolved = resolveShelfLayout(records, book => ({
      width: book.width / DISPLAY_SCALE,
      height: book.height / DISPLAY_SCALE,
    }));
    for (const item of resolved) {
      placements[item.id] = { shelfId, x: item.x, orientation: "upright", stackId: null };
    }
  }
  return placements;
}

function validatePlacement(placement, shelfIds, orientation = true) {
  return Boolean(placement && shelfIds.includes(placement.shelfId) &&
    validCoordinate(placement.x) &&
    (!orientation || orientationIsValid(placement.orientation)) &&
    (!orientation || placement.support === undefined ||
      placement.support === null || validSupportRef(placement.support)));
}

function normalizeStoredLayout(value, books, shelfIds) {
  if (!value || typeof value !== "object" || ![1, 2, 3].includes(value.version) ||
      !value.placements || typeof value.placements !== "object" ||
      (value.version >= 2 && (!value.stacks || typeof value.stacks !== "object"))) {
    throw new Error("The fictional saved layout has an unsupported format.");
  }
  const knownIds = new Set(books.map(book => book.id));
  const placements = {};
  for (const [id, raw] of Object.entries(value.placements)) {
    if (!knownIds.has(id)) continue; // Removed/session-only fixtures are not recreated.
    const placement = value.version === 1
      ? { shelfId: raw?.shelfId, x: raw?.x, orientation: "upright", stackId: null }
      : {
        shelfId: raw?.shelfId,
        x: raw?.x,
        orientation: raw?.orientation,
        stackId: raw?.stackId ?? null,
        ...(value.version === 3 && raw?.support ? { support: raw.support } : {}),
      };
    if (!validatePlacement(placement, shelfIds) ||
        (placement.orientation === "horizontal" && !placement.stackId) ||
        (placement.orientation !== "horizontal" && placement.stackId) ||
        (isLean(placement.orientation) && !validSupportRef(placement.support)) ||
        (!isLean(placement.orientation) && placement.support)) {
      throw new Error("The fictional saved layout contains an invalid position.");
    }
    placements[id] = placement;
  }

  const stacks = {};
  if (value.version >= 2) {
    for (const [id, raw] of Object.entries(value.stacks)) {
      if (!raw || raw.id !== id || !Array.isArray(raw.bookIds) ||
          !raw.bookIds.length || raw.bookIds.length > MAX_STACK_BOOKS ||
          !shelfIds.includes(raw.shelfId) || !validCoordinate(raw.x) ||
          !raw.origins || typeof raw.origins !== "object") {
        throw new Error("The fictional saved layout contains an invalid stack.");
      }
      const bookIds = [...new Set(raw.bookIds)].filter(bookId => knownIds.has(bookId));
      if (!bookIds.length) continue;
      if (bookIds.length !== raw.bookIds.filter(bookId => knownIds.has(bookId)).length) {
        throw new Error("A fictional book appears more than once in a stack.");
      }
      const origins = {};
      for (const bookId of bookIds) {
        const origin = raw.origins[bookId];
        if (!validatePlacement(origin, shelfIds) || origin.stackId ||
            origin.orientation !== "upright" || origin.support) {
          throw new Error("A fictional stack has an invalid saved source position.");
        }
        origins[bookId] = { ...origin, stackId: null };
      }
      stacks[id] = { id, shelfId: raw.shelfId, x: raw.x, bookIds, origins };
    }
  }

  for (const [id, placement] of Object.entries(placements)) {
    if (!placement.stackId) continue;
    const stack = stacks[placement.stackId];
    if (!stack || !stack.bookIds.includes(id) || stack.shelfId !== placement.shelfId ||
        Math.abs(stack.x - placement.x) > EPSILON) {
      throw new Error("The fictional saved layout has inconsistent stack membership.");
    }
  }
  for (const stack of Object.values(stacks)) {
    for (const id of stack.bookIds) {
      const placement = placements[id];
      if (!placement || placement.stackId !== stack.id ||
          placement.orientation !== "horizontal" ||
          placement.support ||
          placement.shelfId !== stack.shelfId ||
          Math.abs(placement.x - stack.x) > EPSILON) {
        throw new Error("The fictional saved layout has inconsistent stack membership.");
      }
    }
  }
  let normalized = { version: 3, placements, stacks };
  for (const [id, placement] of Object.entries(normalized.placements)) {
    if (!isLean(placement.orientation)) continue;
    const snapped = snapSavedSupportContact(books, normalized, id);
    if (!snapped) throw new Error("A saved leaning book no longer has its saved support.");
    normalized = snapped;
  }
  for (const [id, placement] of Object.entries(placements)) {
    if (isLean(placement.orientation) &&
        !supportRelationValid(books, normalized, id, placement)) {
      throw new Error("A saved leaning book no longer has its saved support.");
    }
  }
  if (value.version === 3 && !Object.keys(normalized.stacks).length &&
      Object.keys(normalized.placements).length === books.length &&
      Object.values(normalized.placements).every(placement =>
        placement.orientation === "upright" && !placement.support && !placement.stackId)) {
    const previousSeed = initialPlacements(books, shelfIds, LEGACY_SEED_GAP);
    const matchesPreviousSeed = books.every(book => {
      const saved = normalized.placements[book.id];
      const initial = previousSeed[book.id];
      return saved && initial && saved.shelfId === initial.shelfId &&
        Math.abs(saved.x - initial.x) < 0.0001;
    });
    if (matchesPreviousSeed) {
      normalized = {
        version: 3,
        placements: initialPlacements(books, shelfIds),
        stacks: {},
      };
    }
  }
  return normalized;
}

export function createPreviewLayout(books, shelfIds, saved = null) {
  const seeded = saved
    ? normalizeStoredLayout(saved, books, shelfIds)
    : { version: 3, placements: initialPlacements(books, shelfIds), stacks: {} };
  const layout = copy(seeded);
  for (const book of books) {
    if (layout.placements[book.id]) continue;
    const shelfId = shelfIds.includes(book.shelfId) ? book.shelfId : shelfIds[0];
    const existing = objectsOnShelf(books, layout, shelfId);
    const x = existing.reduce((right, object) => Math.max(right, object.footprint.right), 0) +
      (existing.length ? PLACEMENT_GAP : 0);
    layout.placements[book.id] = { shelfId, x, orientation: "upright", stackId: null };
  }
  return layout;
}

export function validatePreviewSave(value, books, shelfIds) {
  if (!Array.isArray(books) || !Array.isArray(shelfIds) || !shelfIds.length) {
    throw new Error("The fictional shelf list could not be checked.");
  }
  return normalizeStoredLayout(value, books, shelfIds);
}

export function serializePreviewLayout(layout) {
  return {
    version: 3,
    placements: copy(layout.placements),
    stacks: copy(layout.stacks),
  };
}

function rotatedBounds(width, height, degrees) {
  const radians = degrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const points = [
    [-width / 2, 0], [width / 2, 0], [width / 2, -height], [-width / 2, -height],
  ].map(([x, y]) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
  return {
    minX: Math.min(...points.map(point => point.x)),
    maxX: Math.max(...points.map(point => point.x)),
    minY: Math.min(...points.map(point => point.y)),
    maxY: Math.max(...points.map(point => point.y)),
    points,
  };
}

function bookFootprint(book, placement) {
  if (!book || !placement || !["upright", "lean-left", "lean-right"].includes(placement.orientation)) return null;
  const width = book.width / DISPLAY_SCALE;
  const height = book.height / DISPLAY_SCALE;
  const angle = placement.orientation === "lean-left"
    ? -LEAN_DEGREES
    : placement.orientation === "lean-right" ? LEAN_DEGREES : 0;
  const rotated = rotatedBounds(width, height, angle);
  const center = placement.x + width / 2;
  const top = SHELF_HEIGHT - (rotated.maxY - rotated.minY);
  return {
    left: center + rotated.minX,
    right: center + rotated.maxX,
    top,
    bottom: SHELF_HEIGHT,
    width: rotated.maxX - rotated.minX,
    height: rotated.maxY - rotated.minY,
    baseX: placement.x,
    shelfId: placement.shelfId,
    bookIds: [book.id],
    objectId: book.id,
    orientation: placement.orientation,
    corners: rotated.points.map(point => ({
      x: center + point.x,
      y: top + point.y - rotated.minY,
    })),
  };
}

function stackFootprint(books, stack) {
  const members = stack.bookIds.map(id => bookById(books, id));
  if (!members.length || members.some(book => !book)) return null;
  const length = Math.max(...members.map(book => book.height / DISPLAY_SCALE));
  const thickness = members.reduce((sum, book) => sum + book.width / DISPLAY_SCALE, 0) +
    Math.max(0, members.length - 1) * STACK_GAP;
  return {
    left: stack.x,
    right: stack.x + length,
    top: SHELF_HEIGHT - thickness,
    bottom: SHELF_HEIGHT,
    width: length,
    height: thickness,
    baseX: stack.x,
    shelfId: stack.shelfId,
    bookIds: [...stack.bookIds],
    objectId: stack.id,
    orientation: "horizontal",
    corners: [
      { x: stack.x, y: SHELF_HEIGHT - thickness },
      { x: stack.x + length, y: SHELF_HEIGHT - thickness },
      { x: stack.x + length, y: SHELF_HEIGHT },
      { x: stack.x, y: SHELF_HEIGHT },
    ],
  };
}

export function objectsOnShelf(books, layout, shelfId) {
  const objects = [];
  const seenStacks = new Set();
  for (const book of books) {
    const placement = layout.placements[book.id];
    if (!placement || placement.shelfId !== shelfId) continue;
    if (placement.stackId) {
      if (seenStacks.has(placement.stackId)) continue;
      seenStacks.add(placement.stackId);
      const stack = layout.stacks[placement.stackId];
      if (stack) objects.push({
        id: stack.id,
        type: "stack",
        bookIds: [...stack.bookIds],
        stack,
        footprint: stackFootprint(books, stack),
      });
      continue;
    }
    const footprint = bookFootprint(book, placement);
    if (footprint) objects.push({
      id: book.id,
      type: "book",
      bookIds: [book.id],
      book,
      placement,
      footprint,
    });
  }
  return objects.filter(object => object.footprint)
    .sort((a, b) => a.footprint.left - b.footprint.left || a.id.localeCompare(b.id));
}

function supportObjectFor(books, layout, placement) {
  if (!validSupportRef(placement.support)) return null;
  const candidate = objectsOnShelf(books, layout, placement.shelfId)
    .find(object => object.id === placement.support.id);
  if (!candidate) return null;
  if (placement.support.kind === "book") {
    return candidate.type === "book" &&
      candidate.placement?.orientation === "upright" &&
      !candidate.placement?.stackId
      ? candidate
      : null;
  }
  return candidate.type === "stack" ? candidate : null;
}

function moveArrangementObjectToLeft(books, layout, objectId, left) {
  const next = cloneLayout(layout);
  const stack = next.stacks[objectId];
  if (stack) {
    stack.x = left;
    for (const bookId of stack.bookIds) {
      next.placements[bookId] = { ...next.placements[bookId], x: left };
    }
    return next;
  }
  const placement = next.placements[objectId];
  if (!placement) return null;
  next.placements[objectId] = { ...placement, x: left };
  return next;
}

function snapSavedSupportContact(books, layout, bookId) {
  const placement = layout.placements[bookId];
  const book = bookById(books, bookId);
  const footprint = bookFootprint(book, placement);
  const support = supportObjectFor(books, layout, placement);
  if (!footprint || !support || support.bookIds.includes(bookId)) return null;

  const gap = placement.orientation === "lean-left"
    ? support.footprint.left - footprint.right
    : footprint.left - support.footprint.right;
  if (gap < -EPSILON || gap > SUPPORT_GAP) return null;
  const targetLeft = placement.orientation === "lean-left"
    ? footprint.right
    : footprint.left - support.footprint.width;
  if (Math.abs(targetLeft - support.footprint.left) <= 0.0001) return layout;
  return moveArrangementObjectToLeft(books, layout, support.id, targetLeft);
}

function supportRelationValid(books, layout, bookId, placement) {
  if (!isLean(placement.orientation) || !validSupportRef(placement.support)) return false;
  const book = bookById(books, bookId);
  const footprint = bookFootprint(book, placement);
  const support = supportObjectFor(books, layout, placement);
  if (!footprint || !support || support.bookIds.includes(bookId) ||
      support.footprint.shelfId !== placement.shelfId) return false;
  const gap = placement.orientation === "lean-left"
    ? support.footprint.left - footprint.right
    : footprint.left - support.footprint.right;
  const verticalOverlap = Math.min(footprint.bottom, support.footprint.bottom) -
    Math.max(footprint.top, support.footprint.top);
  return gap >= -EPSILON && gap <= SUPPORT_CONTACT_TOLERANCE &&
    verticalOverlap >= Math.max(
      Math.min(footprint.height, support.footprint.height) * 0.65,
      footprint.height * 0.45,
    );
}

function overlaps(a, b) {
  if (a.left >= b.right - EPSILON || a.right <= b.left + EPSILON ||
      a.top >= b.bottom - EPSILON || a.bottom <= b.top + EPSILON) return false;
  const polygonA = a.corners || [
    { x: a.left, y: a.top }, { x: a.right, y: a.top },
    { x: a.right, y: a.bottom }, { x: a.left, y: a.bottom },
  ];
  const polygonB = b.corners || [
    { x: b.left, y: b.top }, { x: b.right, y: b.top },
    { x: b.right, y: b.bottom }, { x: b.left, y: b.bottom },
  ];
  for (const polygon of [polygonA, polygonB]) {
    for (let index = 0; index < polygon.length; index += 1) {
      const first = polygon[index];
      const second = polygon[(index + 1) % polygon.length];
      const axisX = -(second.y - first.y);
      const axisY = second.x - first.x;
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const point of polygonA) {
        const projection = point.x * axisX + point.y * axisY;
        minA = Math.min(minA, projection);
        maxA = Math.max(maxA, projection);
      }
      for (const point of polygonB) {
        const projection = point.x * axisX + point.y * axisY;
        minB = Math.min(minB, projection);
        maxB = Math.max(maxB, projection);
      }
      const axisLength = Math.hypot(axisX, axisY) || 1;
      if (maxA <= minB + EPSILON * axisLength ||
          maxB <= minA + EPSILON * axisLength) return false;
    }
  }
  return true;
}

function translateFootprint(footprint, deltaX) {
  return {
    ...footprint,
    left: footprint.left + deltaX,
    right: footprint.right + deltaX,
    baseX: footprint.baseX + deltaX,
    corners: footprint.corners?.map(point => ({ x: point.x + deltaX, y: point.y })),
  };
}

function objectFits(footprint) {
  return footprint.left >= -EPSILON && footprint.top >= -EPSILON &&
    footprint.bottom <= SHELF_HEIGHT + EPSILON;
  // There is no finite right edge: the approved bookcase track scrolls horizontally.
}

export function previewConflicts(books, layout, shelfId) {
  const objects = objectsOnShelf(books, layout, shelfId);
  const conflicts = new Set();
  for (let i = 0; i < objects.length; i += 1) {
    const current = objects[i].footprint;
    if (!objectFits(current)) objects[i].bookIds.forEach(id => conflicts.add(id));
    for (let j = i + 1; j < objects.length; j += 1) {
      if (overlaps(current, objects[j].footprint)) {
        objects[i].bookIds.forEach(id => conflicts.add(id));
        objects[j].bookIds.forEach(id => conflicts.add(id));
      }
    }
  }
  return conflicts;
}

function findClearX(books, layout, footprint, shelfId, movingIds, proposedLeft, previousLeft) {
  const obstacleObjects = objectsOnShelf(books, layout, shelfId)
    .filter(object => !object.bookIds.some(id => movingIds.includes(id)));
  const obstacles = obstacleObjects.map(object => ({
    ...object.footprint,
    x: object.footprint.left,
    width: object.footprint.width,
  }));
  const leftOffset = footprint.left - footprint.baseX;
  const nearestApproved = availableShelfPosition(
    proposedLeft, footprint.width, obstacles, previousLeft,
  );
  const edgeCandidates = obstacles.flatMap(obstacle => [
    Math.max(0, obstacle.x - footprint.width),
    Math.max(0, obstacle.x + obstacle.width),
  ]);
  const candidates = [
    Math.max(0, proposedLeft),
    nearestApproved,
    Math.max(0, previousLeft),
    0,
    ...edgeCandidates,
  ].filter((value, index, values) =>
    Number.isFinite(value) && values.indexOf(value) === index);
  const isClearAt = left => {
    const placed = translateFootprint(footprint, left - footprint.left);
    return objectFits(placed) && obstacleObjects.every(object =>
      !overlaps(placed, object.footprint));
  };
  const proposed = Math.max(0, proposedLeft);
  const snappedEdge = edgeCandidates
    .filter(left => Math.abs(left - proposed) <= EDGE_SNAP_DISTANCE && isClearAt(left))
    .sort((a, b) => Math.abs(a - proposed) - Math.abs(b - proposed))[0];
  if (isClearAt(proposed)) {
    return (snappedEdge ?? proposed) - leftOffset;
  }
  candidates.sort((a, b) =>
    Math.abs(a - proposed) - Math.abs(b - proposed) ||
    Math.abs(a - previousLeft) - Math.abs(b - previousLeft));
  const clearLeft = candidates.find(isClearAt);
  return clearLeft === undefined ? undefined : clearLeft - leftOffset;
}

function stackForObject(books, layout, id) {
  const stack = layout.stacks[id];
  if (stack) return stack;
  const placement = layout.placements[id];
  return placement?.stackId ? layout.stacks[placement.stackId] : null;
}

function cloneLayout(layout) {
  return copy(layout);
}

function shelfIdsIn(layout) {
  return new Set([
    ...Object.values(layout?.placements || {}).map(placement => placement.shelfId),
    ...Object.values(layout?.stacks || {}).map(stack => stack.shelfId),
  ]);
}

function validateShelfState(books, layout, shelfId) {
  const objects = objectsOnShelf(books, layout, shelfId);
  for (let i = 0; i < objects.length; i += 1) {
    const current = objects[i].footprint;
    if (!objectFits(current)) {
      return { ok: false, reason: "That rotated book or stack would cross a shelf boundary." };
    }
    for (let j = i + 1; j < objects.length; j += 1) {
      if (overlaps(current, objects[j].footprint)) {
        return { ok: false, reason: "That arrangement would overlap another book or stack." };
      }
    }
    const object = objects[i];
    if (object.type === "book" && isLean(object.placement.orientation) &&
        !supportRelationValid(books, layout, object.id, object.placement)) {
      return { ok: false, reason: "That change would leave a leaning book without its saved support." };
    }
  }
  return { ok: true, reason: "" };
}

function validateAffectedShelves(books, before, after, extraShelves = []) {
  const shelves = new Set([
    ...shelfIdsIn(before),
    ...shelfIdsIn(after),
    ...extraShelves,
  ]);
  for (const shelfId of shelves) {
    const result = validateShelfState(books, after, shelfId);
    if (!result.ok) return result;
  }
  return { ok: true, reason: "" };
}

function supportAwareReason(validation, fallback) {
  return /support/i.test(validation.reason) ? validation.reason : fallback;
}

function validateShelfAfter(books, layout, shelfId) {
  return validateShelfState(books, layout, shelfId).ok;
}

function rejected(layout, reason) {
  return { ok: false, layout, reason };
}

function accepted(layout, reason) {
  return { ok: true, layout, reason };
}

function supportReferenceFor(object) {
  if (object.type === "book" && object.placement?.orientation === "upright" &&
      !object.placement?.stackId) {
    return { kind: "book", id: object.id };
  }
  if (object.type === "stack") return { kind: "stack", id: object.id };
  return null;
}

function objectOnShelfById(books, layout, shelfId, objectId) {
  return objectsOnShelf(books, layout, shelfId).find(object => object.id === objectId) || null;
}

function minimumOutwardShift(footprint, blockers, side) {
  const direction = side === "left" ? -1 : 1;
  const collides = distance => blockers.some(blocker =>
    overlaps(translateFootprint(footprint, direction * distance), blocker));
  if (!collides(0)) return 0;
  let high = 1;
  while (high < 1_000_000 && collides(high)) high *= 2;
  if (high >= 1_000_000 && collides(high)) return undefined;
  let low = 0;
  for (let iteration = 0; iteration < 36; iteration += 1) {
    const middle = (low + high) / 2;
    if (collides(middle)) low = middle;
    else high = middle;
  }
  return high;
}

function repositionSideNeighbors(books, layout, bookId, side, fixedObjectId = null) {
  const placement = layout.placements[bookId];
  const book = bookById(books, bookId);
  const center = placement.x + book.width / DISPLAY_SCALE / 2;
  const candidates = objectsOnShelf(books, layout, placement.shelfId)
    .filter(object => !object.bookIds.includes(bookId) && (
      side === "left"
        ? (object.footprint.left + object.footprint.right) / 2 < center
        : (object.footprint.left + object.footprint.right) / 2 >= center
    ))
    .sort((a, b) => side === "left"
      ? b.footprint.right - a.footprint.right
      : a.footprint.left - b.footprint.left);

  let next = layout;
  const blockers = [objectOnShelfById(books, layout, placement.shelfId, bookId)?.footprint]
    .filter(Boolean);
  for (const candidate of candidates) {
    const current = objectOnShelfById(books, next, placement.shelfId, candidate.id);
    if (!current) continue;
    if (candidate.id !== fixedObjectId) {
      const shift = minimumOutwardShift(current.footprint, blockers, side);
      if (shift === undefined) return null;
      if (shift > 0.0001) {
        const direction = side === "left" ? -1 : 1;
        next = moveArrangementObjectToLeft(
          books, next, current.id, current.footprint.baseX + direction * shift,
        );
      }
      if (!next) return null;
    }
    const moved = objectOnShelfById(books, next, placement.shelfId, current.id);
    if (!moved) return null;
    blockers.push(moved.footprint);
  }
  return next;
}

function stackOrigin(placement) {
  const { support: _support, ...origin } = placement;
  return { ...origin, orientation: "upright", stackId: null };
}

export function leanPreviewBook(books, layout, bookId, orientation) {
  const placement = layout?.placements?.[bookId];
  const book = bookById(books, bookId);
  if (!book || !placement || !isLean(orientation)) {
    return rejected(layout, "Select one book and choose Lean Left or Lean Right.");
  }
  if (placement.stackId) {
    return rejected(layout, "Separate the horizontal stack before leaning one of its books.");
  }

  const width = book.width / DISPLAY_SCALE;
  const anchored = bookFootprint(book, { ...placement, orientation });
  if (!objectFits(anchored)) {
    return rejected(layout, "That lean would cross the shelf's vertical boundary. Choose a shorter book or another position.");
  }

  const supportSide = orientation === "lean-right" ? "left" : "right";
  const baseRight = placement.x + width;
  const sideObjects = objectsOnShelf(books, layout, placement.shelfId)
    .filter(object => !object.bookIds.includes(bookId) && (
      supportSide === "left"
        ? object.footprint.right <= placement.x + EPSILON
        : object.footprint.left >= baseRight - EPSILON
    ))
    .sort((a, b) => supportSide === "left"
      ? b.footprint.right - a.footprint.right
      : a.footprint.left - b.footprint.left);
  const supportObject = sideObjects[0];
  if (!supportObject) {
    return rejected(
      layout,
      `Place an upright book or horizontal stack on the ${supportSide} as support before leaning. The arrangement is unchanged.`,
    );
  }
  const support = supportReferenceFor(supportObject);
  if (!support) {
    return rejected(
      layout,
      `The nearest book on the ${supportSide} is already leaning and cannot support this book. The arrangement is unchanged.`,
    );
  }

  const next = cloneLayout(layout);
  next.placements[bookId] = { ...placement, orientation, support };
  const leanFootprint = bookFootprint(book, next.placements[bookId]);
  const supportLeft = orientation === "lean-right"
    ? leanFootprint.left - supportObject.footprint.width
    : leanFootprint.right;
  let arranged = moveArrangementObjectToLeft(books, next, supportObject.id, supportLeft);
  if (!arranged) {
    return rejected(layout, "The support could not be repositioned. The arrangement is unchanged.");
  }

  arranged = repositionSideNeighbors(
    books,
    arranged,
    bookId,
    supportSide,
    supportObject.id,
  );
  if (!arranged) {
    return rejected(layout, "The support could not be repositioned. The arrangement is unchanged.");
  }

  const leanSide = supportSide === "left" ? "right" : "left";
  arranged = repositionSideNeighbors(
    books,
    arranged,
    bookId,
    leanSide,
  );
  if (!arranged) {
    return rejected(layout, "A neighboring book could not be repositioned. The arrangement is unchanged.");
  }

  const validation = validateAffectedShelves(books, layout, arranged);
  if (!validation.ok) {
    return rejected(
      layout,
      /support|boundary/i.test(validation.reason)
        ? validation.reason
        : "That lean cannot fit within the shelf boundaries without overlap.",
    );
  }

  const supportName = support.kind === "book"
    ? supportObject.book.title
    : `${supportObject.bookIds.length}-book horizontal stack`;
  const movedSupport = objectOnShelfById(books, arranged, placement.shelfId, supportObject.id);
  const supportMoved = movedSupport &&
    Math.abs(movedSupport.footprint.left - supportObject.footprint.left) > 0.1;
  const shifted = objectsOnShelf(books, arranged, placement.shelfId)
    .filter(object => !object.bookIds.includes(bookId) && object.id !== supportObject.id)
    .filter(object => {
      const before = objectOnShelfById(books, layout, placement.shelfId, object.id);
      return before && Math.abs(before.footprint.left - object.footprint.left) > 0.1;
    }).length;
  const motion = supportMoved
    ? ` Moved its support${shifted ? ` and ${shifted} nearby ${shifted === 1 ? "book" : "books"}` : ""} only as needed.`
    : shifted
      ? ` Shifted ${shifted} nearby ${shifted === 1 ? "book" : "books"} only as needed.`
      : "";
  return accepted(
    arranged,
    `Leaning ${orientation === "lean-left" ? "left" : "right"} flush against ${supportName}.${motion}`,
  );
}

export function movePreviewObject(books, layout, objectId, shelfId, proposedX) {
  if (!layout || !Array.isArray(books) || !layout.placements ||
      !Object.keys(layout.placements).length || !Number.isFinite(proposedX)) {
    return rejected(layout, "Choose a valid book or stack position.");
  }
  const stack = stackForObject(books, layout, objectId);
  const book = bookById(books, objectId);
  const object = stack
    ? { id: stack.id, bookIds: stack.bookIds }
    : book && layout.placements[objectId]
      ? { id: objectId, bookIds: [objectId] }
      : null;
  if (!object || !layout.placements[object.bookIds[0]]) {
    return rejected(layout, "This fictional book or stack is no longer on a shelf.");
  }
  const destinationBooks = object.bookIds.map(id => bookById(books, id));
  const sourceFootprint = stack
    ? stackFootprint(books, stack)
    : bookFootprint(destinationBooks[0], layout.placements[object.bookIds[0]]);
  if (!sourceFootprint) {
    return rejected(layout, "The requested arrangement is outside the shelf.");
  }
  const x = findClearX(
    books, layout, sourceFootprint, shelfId, object.bookIds, proposedX, sourceFootprint.left,
  );
  if (x === undefined) {
    return rejected(layout, "There is no clear space on that shelf. The saved arrangement is unchanged.");
  }
  const next = cloneLayout(layout);
  if (stack) {
    const movedStack = next.stacks[stack.id];
    const minOrigin = Math.min(...movedStack.bookIds.map(id => movedStack.origins[id].x));
    const delta = x - minOrigin;
    const originShelves = new Set(movedStack.bookIds.map(id => movedStack.origins[id].shelfId));
    movedStack.shelfId = shelfId;
    movedStack.x = x;
    for (const id of movedStack.bookIds) {
      next.placements[id] = {
        ...next.placements[id], shelfId, x, orientation: "horizontal", stackId: stack.id,
      };
    }
    if (originShelves.size > 1) {
      let separationX = x;
      for (const id of movedStack.bookIds) {
        const origin = movedStack.origins[id];
        origin.shelfId = shelfId;
        origin.x = separationX;
        separationX += bookById(books, id).width / DISPLAY_SCALE + PLACEMENT_GAP;
      }
    } else {
      for (const id of movedStack.bookIds) {
        movedStack.origins[id].shelfId = shelfId;
        movedStack.origins[id].x += delta;
      }
    }
  } else {
    const sourcePlacement = next.placements[object.id];
    next.placements[object.id] = {
      ...sourcePlacement,
      shelfId,
      x,
      stackId: null,
    };
  }
  const validation = validateAffectedShelves(books, layout, next, [shelfId]);
  if (!validation.ok) {
    return rejected(layout, supportAwareReason(
      validation, "That book or stack would overlap another object or exceed the shelf.",
    ));
  }
  return accepted(next, stack
    ? "The horizontal stack moved; other books stayed in place."
    : "Placed in the nearest clear space; other books stayed in place.");
}

export function swapPreviewBooks(books, layout, firstId, secondId) {
  const first = layout.placements[firstId];
  const second = layout.placements[secondId];
  if (!first || !second || firstId === secondId) {
    return rejected(layout, "Choose two different upright books to exchange.");
  }
  if (first.orientation !== "upright" || first.stackId ||
      second.orientation !== "upright" || second.stackId) {
    return rejected(layout, "Direct exchanges are only available between upright books.");
  }
  const next = cloneLayout(layout);
  next.placements[firstId] = { ...first, shelfId: second.shelfId, x: second.x };
  next.placements[secondId] = { ...second, shelfId: first.shelfId, x: first.x };
  const validation = validateAffectedShelves(
    books, layout, next, [first.shelfId, second.shelfId],
  );
  if (!validation.ok) {
    return rejected(layout, supportAwareReason(
      validation, "Those book sizes do not fit both saved positions. The arrangement is unchanged.",
    ));
  }
  return accepted(next, "The two books exchanged positions; every other book stayed in place.");
}

function newStackId(layout) {
  let index = 1;
  while (layout.stacks[`fictional-stack-${index}`]) index += 1;
  return `fictional-stack-${index}`;
}

export function buildPreviewStack(books, layout, bookIds, options = {}) {
  const ids = [...new Set(bookIds)];
  if (!ids.length || ids.length > MAX_STACK_BOOKS) {
    return rejected(layout, "Select one to three books for a horizontal stack.");
  }
  const existingStackIds = [...new Set(ids
    .map(id => layout.placements[id]?.stackId).filter(Boolean))];
  if (existingStackIds.length) {
    if (existingStackIds.length > 1) {
      return rejected(layout, "Select books from just one existing stack at a time.");
    }
    const stack = layout.stacks[existingStackIds[0]];
    const additions = ids.filter(id => !stack.bookIds.includes(id));
    if (!additions.length) return rejected(layout, "Those books are already in that stack.");
    return addBooksToPreviewStack(books, layout, stack.id, additions);
  }
  if (ids.some(id => !bookById(books, id) ||
      !["upright", "lean-left", "lean-right"].includes(layout.placements[id]?.orientation) ||
      layout.placements[id]?.stackId)) {
    return rejected(layout, "Only separate upright or leaning books can be added to a new stack.");
  }
  const destinationShelfId = options.shelfId || layout.placements[ids[0]].shelfId;
  if (!layout.placements[ids[0]] || !layout.placements[ids[0]].shelfId) {
    return rejected(layout, "Choose books that are currently on a shelf.");
  }
  const preferredX = Number.isFinite(options.x)
    ? options.x
    : Math.min(...ids.filter(id => layout.placements[id].shelfId === destinationShelfId)
      .map(id => layout.placements[id].x).concat(layout.placements[ids[0]].x));
  const id = newStackId(layout);
  const includesLeaningBooks = ids.some(bookId => isLean(layout.placements[bookId].orientation));
  const origins = Object.fromEntries(ids.map(bookId =>
    [bookId, stackOrigin(layout.placements[bookId])]));
  const draft = cloneLayout(layout);
  const stack = { id, shelfId: destinationShelfId, x: Math.max(0, preferredX), bookIds: ids, origins };
  draft.stacks[id] = stack;
  for (const bookId of ids) {
    draft.placements[bookId] = {
      ...draft.placements[bookId],
      shelfId: destinationShelfId,
      x: stack.x,
      orientation: "horizontal",
      stackId: id,
    };
  }
  const footprint = stackFootprint(books, stack);
  const x = footprint && findClearX(
    books, draft, footprint, destinationShelfId, ids, preferredX, preferredX,
  );
  if (x === undefined) {
    return rejected(layout, "That stack is too tall or there is no clear space on the shelf.");
  }
  stack.x = x;
  for (const bookId of ids) draft.placements[bookId].x = x;
  for (const bookId of ids) {
    delete draft.placements[bookId].support;
  }
  const validation = validateAffectedShelves(
    books, layout, draft, [destinationShelfId],
  );
  if (!validation.ok) {
    return rejected(layout, supportAwareReason(
      validation, "That stack would overlap another object or exceed the shelf.",
    ));
  }
  return accepted(draft, includesLeaningBooks
    ? `Built a ${ids.length}-book horizontal stack; separated books return upright to their saved positions.`
    : `Built a ${ids.length}-book horizontal stack; original positions were saved.`);
}

export function addBooksToPreviewStack(books, layout, stackId, bookIds) {
  const stack = layout.stacks[stackId];
  const additions = [...new Set(bookIds)];
  if (!stack || !additions.length || additions.some(id =>
    !bookById(books, id) || layout.placements[id]?.stackId ||
    !["upright", "lean-left", "lean-right"].includes(layout.placements[id]?.orientation)) ||
    stack.bookIds.length + additions.length > MAX_STACK_BOOKS) {
    return rejected(layout, "That stack can hold up to three separate upright or leaning books.");
  }
  const next = cloneLayout(layout);
  const target = next.stacks[stackId];
  const includesLeaningBooks = additions.some(id => isLean(layout.placements[id].orientation));
  target.bookIds.push(...additions);
  for (const id of additions) {
    target.origins[id] = stackOrigin(next.placements[id]);
    next.placements[id] = {
      ...next.placements[id], shelfId: target.shelfId, x: target.x,
      orientation: "horizontal", stackId,
    };
    delete next.placements[id].support;
  }
  const footprint = stackFootprint(books, target);
  const x = footprint && findClearX(
    books, next, footprint, target.shelfId, target.bookIds, target.x, target.x,
  );
  if (x === undefined) return rejected(layout, "There is no room for the larger stack on that shelf.");
  target.x = x;
  for (const id of target.bookIds) next.placements[id].x = x;
  const validation = validateAffectedShelves(
    books, layout, next, [target.shelfId],
  );
  if (!validation.ok) {
    return rejected(layout, supportAwareReason(
      validation, "The expanded stack would overlap another object or exceed the shelf.",
    ));
  }
  return accepted(next, includesLeaningBooks
    ? `Added books to the ${target.bookIds.length}-book horizontal stack; separated books return upright.`
    : `Added books to the ${target.bookIds.length}-book horizontal stack.`);
}

export function dropHorizontalBookOnStack(books, layout, bookId, targetBookId) {
  const sourcePlacement = layout.placements[bookId];
  const targetPlacement = layout.placements[targetBookId];
  if (!sourcePlacement || !targetPlacement || bookId === targetBookId) {
    return rejected(layout, "Choose two different books.");
  }
  const sourceIsUpright = sourcePlacement.orientation === "upright" && !sourcePlacement.stackId;
  const sourceIsHorizontal = sourcePlacement.orientation === "horizontal" && sourcePlacement.stackId;
  if ((!sourceIsUpright && !sourceIsHorizontal) ||
      targetPlacement.orientation !== "horizontal" || !targetPlacement.stackId) {
    return rejected(layout, "Drop an upright or horizontal book onto a horizontal book or stack.");
  }
  if (sourcePlacement.stackId === targetPlacement.stackId) {
    return rejected(layout, "That book is already in the destination stack.");
  }
  const sourceStack = sourceIsHorizontal ? layout.stacks[sourcePlacement.stackId] : null;
  const targetStack = layout.stacks[targetPlacement.stackId];
  if ((sourceIsHorizontal && !sourceStack?.bookIds.includes(bookId)) || !targetStack ||
      targetStack.bookIds.length >= MAX_STACK_BOOKS) {
    return rejected(layout, "The destination stack is full or no longer available.");
  }
  const origin = sourceStack ? sourceStack.origins[bookId] : sourcePlacement;
  if (!origin) return rejected(layout, "The source book has no saved position to restore.");

  const next = cloneLayout(layout);
  if (sourceStack) {
    const source = next.stacks[sourceStack.id];
    source.bookIds = source.bookIds.filter(id => id !== bookId);
    delete source.origins[bookId];
    if (!source.bookIds.length) delete next.stacks[source.id];
  }
  const destination = next.stacks[targetStack.id];
  destination.bookIds.push(bookId);
  destination.origins[bookId] = { ...origin, stackId: null };
  next.placements[bookId] = {
    ...next.placements[bookId],
    shelfId: destination.shelfId,
    x: destination.x,
    orientation: "horizontal",
    stackId: destination.id,
  };

  const validation = validateAffectedShelves(
    books, layout, next, [sourcePlacement.shelfId, destination.shelfId],
  );
  if (!validation.ok) {
    return rejected(layout, supportAwareReason(
      validation, "That book would make a stack overlap or exceed its shelf. Nothing moved.",
    ));
  }
  return accepted(next, "The horizontal book was added on top; unrelated books stayed in place.");
}

// Direct interactions require a deliberate body hit, not a grazing edge.
// The moving rectangle is the unrotated drag footprint, so edge placement
// stays available regardless of where within the book the reader grabbed it.
export function isDirectBookDrop(pointer, moving, target) {
  const insetX = Math.min(18, target.width * 0.24);
  const insetY = Math.min(8, target.height * 0.18);
  const overlapX = Math.min(moving.right, target.right) - Math.max(moving.left, target.left);
  return pointer.x >= target.left + insetX && pointer.x <= target.right - insetX &&
    pointer.y >= target.top + insetY && pointer.y <= target.bottom - insetY &&
    overlapX >= Math.min(moving.width, target.width) * 0.55;
}

export function removePreviewBookFromStack(books, layout, bookId) {
  const placement = layout.placements[bookId];
  const stack = placement?.stackId ? layout.stacks[placement.stackId] : null;
  if (!stack || !stack.bookIds.includes(bookId)) {
    return rejected(layout, "Select one horizontal book inside a stack.");
  }
  const origin = stack.origins[bookId];
  if (!origin) return rejected(layout, "The book has no saved position to restore.");
  const next = cloneLayout(layout);
  const updatedStack = next.stacks[stack.id];
  updatedStack.bookIds = updatedStack.bookIds.filter(id => id !== bookId);
  delete updatedStack.origins[bookId];
  if (!updatedStack.bookIds.length) delete next.stacks[stack.id];
  next.placements[bookId] = { ...origin, stackId: null };

  const validation = validateAffectedShelves(
    books, layout, next, [stack.shelfId, origin.shelfId],
  );
  if (!validation.ok) {
    return rejected(layout, supportAwareReason(
      validation, "The book's saved position is occupied. Clear space before removing it.",
    ));
  }
  return accepted(next, `The selected book was restored to its saved ${origin.orientation} position.`);
}

export function setPreviewOrientation(books, layout, bookId, orientation) {
  const placement = layout.placements[bookId];
  if (!placement || !orientationIsValid(orientation)) {
    return rejected(layout, "Choose a book and a supported orientation.");
  }
  if (orientation === "horizontal") {
    if (placement.stackId) return rejected(layout, "This book is already in a horizontal stack.");
    return buildPreviewStack(books, layout, [bookId]);
  }
  if (isLean(orientation)) return leanPreviewBook(books, layout, bookId, orientation);
  if (placement.stackId) return rejected(layout, "Separate the stack before standing its books upright.");
  const next = cloneLayout(layout);
  const { support: _support, ...uprightPlacement } = next.placements[bookId];
  next.placements[bookId] = { ...uprightPlacement, orientation: "upright" };
  const validation = validateAffectedShelves(books, layout, next, [placement.shelfId]);
  return validation.ok
    ? accepted(next, "The book is upright.")
    : rejected(layout, supportAwareReason(
      validation, "That position is occupied. The saved arrangement is unchanged.",
    ));
}

export function separatePreviewStack(books, layout, stackId) {
  const stack = layout.stacks[stackId] ||
    layout.stacks[layout.placements[stackId]?.stackId];
  if (!stack) return rejected(layout, "Select a book in a horizontal stack first.");
  const next = cloneLayout(layout);
  delete next.stacks[stack.id];
  for (const id of stack.bookIds) {
    const origin = stack.origins[id];
    next.placements[id] = { ...origin, stackId: null };
  }
  const validation = validateAffectedShelves(
    books, layout, next, stack.bookIds.map(id => next.placements[id].shelfId),
  );
  if (!validation.ok) {
    return rejected(layout, supportAwareReason(
      validation, "A saved source position is occupied. Clear space before separating this stack.",
    ));
  }
  return accepted(next, "Stack separated; original clear positions were restored.");
}

export function setPreviewBookUpright(books, layout, bookId) {
  const placement = layout.placements[bookId];
  if (!placement) return rejected(layout, "That fictional book is no longer on a shelf.");
  if (placement.stackId) {
    const separated = separatePreviewStack(books, layout, placement.stackId);
    if (!separated.ok) return separated;
    const next = cloneLayout(separated.layout);
    const restored = next.placements[bookId];
    const { support: _support, ...uprightPlacement } = restored;
    next.placements[bookId] = { ...uprightPlacement, orientation: "upright", stackId: null };
    const validation = validateAffectedShelves(books, separated.layout, next);
    return validation.ok
      ? accepted(next, "The selected book is upright; other stack members returned to saved positions.")
      : rejected(layout, validation.reason);
  }
  return setPreviewOrientation(books, layout, bookId, "upright");
}

export function movePreviewBook(books, layout, id, shelfId, proposedX) {
  return movePreviewObject(books, layout, id, shelfId, proposedX);
}

export function validatePreviewLayout(books, layout, shelfIds = []) {
  try {
    const normalized = normalizeStoredLayout(serializePreviewLayout(layout), books, shelfIds);
    const conflicts = new Set();
    for (const shelfId of shelfIds) {
      previewConflicts(books, normalized, shelfId).forEach(id => conflicts.add(id));
    }
    return conflicts.size
      ? { ok: false, reason: "Books or stacks overlap or extend beyond the shelf." }
      : { ok: true, reason: "" };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Invalid arrangement." };
  }
}
