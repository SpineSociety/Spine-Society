import {
  hydrateArrangement,
  sceneObjects,
  serializeArrangement,
  validateArrangement,
} from "./library-arrangement-model.mjs";

const MAX_SHELVES = 300;
const MAX_NAME_LENGTH = 36;
const clone = value => structuredClone(value);
const shelfNumber = id => {
  const match = /^shelf-([1-9]\d{0,2})$/.exec(String(id || ""));
  return match ? Number(match[1]) : 0;
};

function fallbackNames(scene) {
  return Object.fromEntries(scene.shelves.map((id, index) => [id, `Shelf ${index + 1}`]));
}

function validShelfMap(shelves) {
  if (!shelves || typeof shelves !== "object" || Array.isArray(shelves)) return false;
  const ids = Object.keys(shelves);
  if (!ids.length || ids.length > MAX_SHELVES) return false;
  const numbers = ids.map(shelfNumber).sort((a, b) => a - b);
  return numbers.every((number, index) => number === index + 1) &&
    ids.every(id => /^shelf-([1-9]\d{0,2})$/.test(id) &&
    typeof shelves[id] === "string" && shelves[id].trim().length > 0 &&
    shelves[id].trim().length <= MAX_NAME_LENGTH);
}

function savedToCore(record) {
  return {
    ...record,
    schemaVersion: 1,
    shelves: undefined,
  };
}

function ensureLegacySupportRefs(scene) {
  for (const book of scene.books) {
    const placement = scene.positions[book.id];
    if (!placement?.orientation?.startsWith("lean-") || placement.support) continue;
    // Version 1 did not persist the support identity. Keep its layout untouched;
    // record a relationship only when the existing opposite-side book is clear.
    const side = placement.orientation === "lean-left" ? "right" : "left";
    const size = scene.dimensions(book);
    const candidates = sceneObjects(scene, placement.shelfId)
      .filter(item => !item.bookIds.includes(book.id) &&
        (side === "left"
          ? item.footprint.right <= placement.x + 0.5
          : item.footprint.left >= placement.x + size.width - 0.5))
      .sort((a, b) => side === "left"
        ? b.footprint.right - a.footprint.right
        : a.footprint.left - b.footprint.left);
    const candidate = candidates.find(item => item.type === "stack" ||
      (item.type === "book" && item.orientation === "upright"));
    if (candidate) {
      placement.support = { kind: candidate.type, id: candidate.id };
    }
  }
}

export function hydrateArrangementV2(books, dimensions, savedV2, savedV1) {
  if (savedV2 !== null && savedV2 !== undefined) {
    if (!savedV2 || savedV2.schemaVersion !== 2 ||
        !Number.isInteger(savedV2.revision) || savedV2.revision < 0 ||
        !Number.isInteger(savedV2.sourceLegacyRevision) ||
        savedV2.sourceLegacyRevision < 0 ||
        !validShelfMap(savedV2.shelves)) {
      throw new Error("Saved bookshelf arrangement has an unsupported or incomplete format.");
    }
    if ((Number(savedV1?.revision) || 0) > savedV2.sourceLegacyRevision) {
      throw new Error("An older app version changed this bookshelf. Keep both saved layouts and reload before arranging.");
    }
    const coreRecord = savedToCore(savedV2);
    const scene = hydrateArrangement(books, dimensions, coreRecord);
    const maxNamedShelf = Math.max(0, ...Object.keys(savedV2.shelves).map(shelfNumber));
    if (maxNamedShelf > scene.shelves.length) {
      for (let index = scene.shelves.length + 1; index <= maxNamedShelf; index += 1) {
        scene.shelves.push(`shelf-${index}`);
      }
    }
    scene.shelfNames = fallbackNames(scene);
    for (const [id, name] of Object.entries(savedV2.shelves)) {
      if (!scene.shelves.includes(id)) {
        throw new Error("A saved shelf name has no matching shelf.");
      }
      scene.shelfNames[id] = name.trim();
    }
    for (const [bookId, placement] of Object.entries(scene.positions)) {
      if (placement.orientation.startsWith("lean-") &&
          (!placement.support || !["book", "stack"].includes(placement.support.kind) ||
            typeof placement.support.id !== "string")) {
        throw new Error(`Saved leaning book ${bookId} has no support identity.`);
      }
    }
    const result = validateArrangement(scene);
    if (!result.ok) throw new Error(`Saved bookshelf arrangement needs attention: ${result.reason}`);
    return scene;
  }

  const scene = hydrateArrangement(books, dimensions, savedV1 || null);
  scene.shelfNames = fallbackNames(scene);
  scene.sourceLegacyRevision = Number(savedV1?.revision) || 0;
  ensureLegacySupportRefs(scene);
  const baseline = validateArrangement(scene);
  if (!baseline.ok) {
    throw new Error(`Saved bookshelf arrangement needs attention: ${baseline.reason}`);
  }
  return scene;
}

export function validateArrangementV2Record(record, books, dimensions, savedV1 = null) {
  if (!record || record.schemaVersion !== 2 || !validShelfMap(record.shelves) ||
      !Number.isInteger(record.revision) || record.revision < 0 ||
      !Number.isInteger(record.sourceLegacyRevision) || record.sourceLegacyRevision < 0 ||
      !record.positions || typeof record.positions !== "object") {
    throw new Error("The version 2 arrangement record is invalid.");
  }
  const scene = hydrateArrangementV2(books, dimensions, record, savedV1);
  for (const [bookId, placement] of Object.entries(scene.positions)) {
    if (placement.orientation.startsWith("lean-") &&
        (!placement.support || !["book", "stack"].includes(placement.support.kind) ||
          typeof placement.support.id !== "string")) {
      throw new Error(`Leaning book ${bookId} needs a saved support relationship.`);
    }
  }
  return scene;
}

export function serializeArrangementV2(scene, sourceLegacyRevision = scene.sourceLegacyRevision || 0) {
  const validation = validateArrangement(scene);
  if (!validation.ok) throw new Error(`Arrangement not saved: ${validation.reason}`);
  const shelves = Object.fromEntries(scene.shelves.map((id, index) => {
    const name = scene.shelfNames?.[id] || `Shelf ${index + 1}`;
    if (typeof name !== "string" || !name.trim() || name.trim().length > MAX_NAME_LENGTH) {
      throw new Error("Arrangement not saved: a shelf name is invalid.");
    }
    return [id, name.trim()];
  }));
  for (const [bookId, placement] of Object.entries(scene.positions)) {
    if (placement.orientation.startsWith("lean-") &&
        (!placement.support || !["book", "stack"].includes(placement.support.kind) ||
          typeof placement.support.id !== "string")) {
      throw new Error(`Arrangement not saved: leaning book ${bookId} needs an explicit support.`);
    }
  }
  const record = serializeArrangement(scene);
  for (const book of scene.books) {
    const slot = record.bookSlots[book.id];
    const current = scene.positions[book.id];
    const serialized = record.positions[slot];
    if (current.orientation.startsWith("lean-") && current.support) {
      serialized.support = clone(current.support);
    }
    if (current.stackId) {
      const origin = scene.stacks[current.stackId]?.origins?.[book.id];
      if (origin?.orientation?.startsWith("lean-") && origin.support) {
        serialized.origin.support = clone(origin.support);
      }
    }
  }
  record.schemaVersion = 2;
  record.sourceLegacyRevision = sourceLegacyRevision;
  record.shelves = clone(shelves);
  if (Object.keys(record.shelves).length > MAX_SHELVES) {
    throw new Error("Arrangement not saved: this library exceeds the 300-shelf limit.");
  }
  return record;
}
