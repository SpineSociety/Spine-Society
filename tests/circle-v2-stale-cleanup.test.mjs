import assert from "node:assert/strict";
import test from "node:test";

import { planStaleCircleCleanupPaths } from "../circle-membership-discovery.mjs";

const uid = "fictional-cleanup-reader";
const circleId = "v2_fictional_cleanup_circle";
const pointerIds = ["legacy_fictional_cleanup_alias"];

test("stale cleanup omits already absent index and roster leaves but removes navigation pointers", () => {
  const paths = planStaleCircleCleanupPaths({
    uid,
    circleId,
    membershipIndex: null,
    pointerIds,
  });

  assert.deepEqual(paths, [
    `users/${uid}/clubs/${circleId}`,
    `users/${uid}/clubs/${pointerIds[0]}`,
  ]);
  assert.ok(!paths.includes(`circleMembershipsV2/${uid}/${circleId}`));
  assert.ok(!paths.includes(`readerCirclesV2/${circleId}/access/roster/${uid}`));
});

test("Phase A deletes a missing roster as a no-op when the active stale index remains", () => {
  const paths = planStaleCircleCleanupPaths({
    uid,
    circleId,
    membershipIndex: { role: "member", status: "active" },
    pointerIds,
  });

  assert.ok(paths.includes(`circleMembershipsV2/${uid}/${circleId}`));
  assert.ok(paths.includes(`readerCirclesV2/${circleId}/access/roster/${uid}`));
});

test("stale cleanup stops on owner, inactive, or malformed membership indexes", () => {
  for (const membershipIndex of [
    { role: "owner", status: "active" },
    { role: "member", status: "revoked" },
    { role: "member" },
  ]) {
    assert.throws(() => planStaleCircleCleanupPaths({
      uid,
      circleId,
      membershipIndex,
    }), /verified stale member entry/);
  }
});

test("stale cleanup rejects malformed targets instead of widening its write paths", () => {
  assert.throws(() => planStaleCircleCleanupPaths({
    uid,
    circleId: "legacy_not_v2",
    membershipIndex: null,
  }), /target is invalid/);
  assert.throws(() => planStaleCircleCleanupPaths({
    uid,
    circleId,
    membershipIndex: null,
    pointerIds: ["bad/pointer"],
  }), /navigation pointer is invalid/);
});
