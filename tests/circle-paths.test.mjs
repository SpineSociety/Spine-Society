import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyCircleMembershipRead,
  isVersionedCircleId,
  resolveCircleIdAlias,
  routeCircleDatabasePath,
} from "../circle-paths.mjs";

test("verified V2 Circle membership is recognized only for canonical member roles", () => {
  assert.equal(isVersionedCircleId("v2_fictional-circle"), true);
  assert.equal(routeCircleDatabasePath("clubs/v2_fictional-circle/access/members/reader"),
    "readerCirclesV2/v2_fictional-circle/access/members/reader");
  assert.equal(routeCircleDatabasePath("clubs/v2_fictional-circle/societyRoom/annualGoals/2026"),
    "readerCirclesV2/v2_fictional-circle/societyRoom/annualGoals/2026");
  assert.equal(classifyCircleMembershipRead({
    exists: true,
    role: "owner",
  }), "member");
  assert.equal(classifyCircleMembershipRead({
    exists: true,
    role: "member",
  }), "member");
  assert.equal(classifyCircleMembershipRead({
    exists: false,
  }), "not-member");
  assert.equal(classifyCircleMembershipRead({
    exists: true,
    role: "legacy-owner",
  }), "unrecognized-membership");
});

test("failed Firebase reads are distinct from confirmed nonmembership", () => {
  assert.equal(classifyCircleMembershipRead({
    error: new Error("fictional permission denial"),
  }), "read-failed");
});

test("existing legacy Circle links resolve only through an explicit V2 alias", async () => {
  let reads = 0;
  assert.equal(await resolveCircleIdAlias("v2_current_circle", async () => {
    reads++;
    return "v2_other_circle";
  }), "v2_current_circle");
  assert.equal(reads, 0);
  assert.equal(await resolveCircleIdAlias("legacy_fictional_circle", async id => {
    reads++;
    assert.equal(id, "legacy_fictional_circle");
    return "v2_legacy_7c42";
  }), "v2_legacy_7c42");
  assert.equal(await resolveCircleIdAlias("legacy_without_mapping", async () => null), null);
  assert.equal(await resolveCircleIdAlias("https://invalid", async () => "v2_bad"), null);
});
