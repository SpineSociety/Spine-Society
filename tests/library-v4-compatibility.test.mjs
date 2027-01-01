import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import * as model from "../library-arrangement-model.mjs";
import * as v4 from "../approved-v4/arrangement.mjs";
import { hydrateArrangementV2, serializeArrangementV2 } from "../library-arrangement-v2.mjs";

const books = ["a", "b", "c", "d"].map((id, i) => ({
  id, title: `Fictional ${id}`, shelfX: [0, 70, 150, 390][i],
  width: [60, 68, 52, 80][i], height: [240, 280, 250, 300][i],
}));
const dimensions = b => ({ width: b.width, height: b.height });
const initial = () => model.createInitialArrangement(books, dimensions);
const canonical = layout => {
  const copy = structuredClone(layout);
  const ids = Object.keys(copy.stacks).sort();
  for (const p of Object.values(copy.placements)) {
    if (p.stackId) p.stackId = `stack-${ids.indexOf(p.stackId) + 1}`;
    if (p.support?.kind === "stack") p.support.id = `stack-${ids.indexOf(p.support.id) + 1}`;
  }
  return copy.placements;
};
function compare(scene, actual, fn, ...args) {
  const approved = fn(model.toApprovedBooks(scene), model.toApprovedLayout(scene), ...args);
  assert.equal(actual.ok, approved.ok, actual.reason);
  if (actual.ok) {
    assert.deepEqual(canonical(model.toApprovedLayout(actual.scene)), canonical(approved.layout));
    assert.equal(model.validateArrangement(actual.scene).ok, true);
  } else assert.equal(actual.scene, scene);
  return actual.ok ? actual.scene : scene;
}

test("V4 geometry differs only by the Pages-safe import and the helper is byte-identical", async () => {
  const sourceCandidates = [
    new URL("../../../artifacts/mockup-sandbox/src/components/mockups/my-library-grand-collectors-v4/", import.meta.url),
    new URL("../../../../artifacts/mockup-sandbox/src/components/mockups/my-library-grand-collectors-v4/", import.meta.url),
    new URL("../../../../../artifacts/mockup-sandbox/src/components/mockups/my-library-grand-collectors-v4/", import.meta.url),
  ];
  const source = sourceCandidates.find(candidate => existsSync(new URL("_arrangement.mjs", candidate)));
  assert.ok(source, "The approved V4 source must be present at the repository root or its workspace sibling.");
  assert.equal(await readFile(new URL("../approved-v4/arrangement.mjs", import.meta.url), "utf8"),
    (await readFile(new URL("_arrangement.mjs", source), "utf8")).replace('from "./_approvedShelfLayout.mjs"', 'from "./approvedShelfLayout.mjs"'));
  assert.deepEqual(await readFile(new URL("../approved-v4/approvedShelfLayout.mjs", import.meta.url)),
    await readFile(new URL("_approvedShelfLayout.mjs", source)));
});

test("edge contact snapping, intentional gaps and cross-shelf free placement match V4", () => {
  let scene = initial();
  for (const [id, shelf, x] of [["b", "shelf-1", 65], ["d", "shelf-2", 121], ["c", "shelf-1", 230]]) {
    scene = compare(scene, model.moveObject(scene, id, shelf, x), v4.movePreviewObject, id, shelf, x);
  }
  assert.equal(scene.positions.b.x, 60);
  assert.equal(scene.positions.c.x, 230);
  assert.equal(scene.positions.d.shelfId, "shelf-2");
});

test("left and right leaning reuse V4 automatic support movement and polygon contacts", () => {
  for (const orientation of ["lean-left", "lean-right"]) {
    const scene = model.createInitialArrangement(books.map(b => ({ ...b, shelfX: b.shelfX + 40 })), dimensions);
    const next = compare(scene, model.setOrientation(scene, "b", orientation), v4.setPreviewOrientation, "b", orientation);
    assert.equal(next.positions.b.orientation, orientation);
    assert(next.positions.b.support);
    assert.equal(scene.positions.b.orientation, "upright");
    const stored = serializeArrangementV2(next, 0);
    const reopened = hydrateArrangementV2(books, dimensions, stored, null);
    assert.deepEqual({ ...reopened.positions.b, stackId: reopened.positions.b.stackId ?? null },
      { ...next.positions.b, stackId: next.positions.b.stackId ?? null });
  }
});

test("direct swaps and automatic second/third stack additions retain approved behavior", () => {
  let scene = initial();
  scene = compare(scene, model.combineObjects(scene, "a", "b"), v4.swapPreviewBooks, "a", "b");
  scene = model.moveObject(scene, "d", "shelf-2", 60).scene;
  scene = compare(scene, model.setOrientation(scene, "d", "horizontal"), v4.setPreviewOrientation, "d", "horizontal");
  scene = compare(scene, model.combineObjects(scene, "a", "d"), v4.dropHorizontalBookOnStack, "a", "d");
  scene = compare(scene, model.combineObjects(scene, "c", "d"), v4.dropHorizontalBookOnStack, "c", "d");
  const stack = scene.stacks[scene.positions.d.stackId];
  assert.equal(stack.bookIds.length, 3);
  const rejected = model.combineObjects(scene, "b", "d");
  assert.equal(rejected.ok, false);
  assert.equal(rejected.scene, scene);
  const saved = serializeArrangementV2(scene);
  const reopened = hydrateArrangementV2(books, dimensions, saved, null);
  assert.equal(reopened.stacks[stack.id].bookIds.length, 3);
  assert.equal(model.STACK_GAP, 0);
});

test("legacy recovery prepares a consent-only copy and never changes the original", () => {
  const record = model.serializeArrangement(initial());
  record.revision = 9;
  record.positions[record.bookSlots.a].orientation = "lean-right";
  record.positions[record.bookSlots.a].x = 5;
  const before = JSON.stringify(record);
  assert.throws(() => hydrateArrangementV2(books, dimensions, null, record), /needs attention/);
  const review = model.prepareLegacyRecovery(books, dimensions, record);
  assert.equal(JSON.stringify(record), before);
  assert.equal(review.scene.positions.a.orientation, "upright");
  assert.equal(review.changes[0].bookId, "a");
  assert.equal(model.validateArrangement(review.scene).ok, true);
  assert.equal(serializeArrangementV2(review.scene, 9).sourceLegacyRevision, 9);
});

test("legacy recovery normalizes unsupported lean state stored in stack origins", () => {
  let scene = initial();
  scene = model.setOrientation(scene, "a", "horizontal").scene;
  const stack = scene.stacks[scene.positions.a.stackId];
  stack.origins.a.orientation = "lean-right";
  const record = model.serializeArrangement(scene);
  record.revision = 4;
  const original = JSON.stringify(record);
  const review = model.prepareLegacyRecovery(books, dimensions, record);
  assert.equal(JSON.stringify(record), original);
  assert.equal(review.scene.stacks[stack.id].origins.a.orientation, "upright");
  assert(review.changes.some(change => change.stackOrigin && change.bookId === "a"));
});

test("derived V1 book coordinates recover only conflicting books without changing source data", () => {
  const records = [{ id: "left", title: "Left", shelfX: 0 }, { id: "right", title: "Right", shelfX: 50 }];
  const original = JSON.stringify(records);
  const measure = () => ({ width: 60, height: 130 });
  const review = model.prepareDerivedRecovery(records, measure);
  assert.equal(JSON.stringify(records), original);
  assert.equal(review.changes.length, 1);
  assert.equal(review.changes[0].bookId, "right");
  assert.equal(review.changes[0].fromX, 50);
  assert.equal(model.validateArrangement(review.scene).ok, true);
  assert.notEqual(review.scene.derivedRecoverySource, original);
});

test("persistence boundary is enforced without importing a right-edge fix", () => {
  const scene = initial();
  const result = model.moveObject(scene, "d", "shelf-2", 20001);
  assert.equal(result.ok, false);
  assert.equal(result.scene, scene);
});
