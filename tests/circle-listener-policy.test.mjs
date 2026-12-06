import assert from "node:assert/strict";
import test from "node:test";

import {
  isOptionalCircleListener,
  markOptionalCircleListenerUnavailable,
} from "../circle-listener-policy.mjs";

test("annual goal listener failures are optional and do not invalidate Circle access", () => {
  const state = { clubId: "v2_fictional", annualGoalStatus: "loading" };
  let rerenders = 0;

  assert.equal(markOptionalCircleListenerUnavailable({
    key: "society-room-annual-goal",
    state,
    circleId: "v2_fictional",
    onUnavailable: () => { rerenders++; },
  }), true);
  assert.equal(state.annualGoalStatus, "unavailable");
  assert.equal(rerenders, 1);
  assert.equal(isOptionalCircleListener("society-room-annual-goal"), true);
  assert.equal(markOptionalCircleListenerUnavailable({
    key: "society-room-members",
    state,
    circleId: "v2_fictional",
  }), false);
  assert.equal(markOptionalCircleListenerUnavailable({
    key: "society-room-annual-goal",
    state,
    circleId: "v2_other",
  }), true, "A stale state must not turn an optional read into a fatal failure.");
  assert.equal(state.annualGoalStatus, "unavailable");
});

test("other secondary Society Room and archive listeners are optional, but member access is critical", () => {
  for (const key of [
    "society-room-next-read",
    "society-room-bookmarks",
    "society-room-nominations",
    "society-room-votes",
    "society-room-selections",
    "society-room-next-shared",
    "society-room-books-read",
    "society-room-finished-ratings",
    "society-room-discussion",
    "society-room-featured-volume",
    "society-room-meetings",
    "society-archive-notes",
    "society-archive-discussions",
    "society-archive-ratings",
  ]) {
    assert.equal(isOptionalCircleListener(key), true, `${key} cannot revoke Circle access.`);
  }
  assert.equal(isOptionalCircleListener("society-room-members"), false,
    "The live membership list remains access-critical.");
});
