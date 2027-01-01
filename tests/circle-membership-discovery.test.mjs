import assert from "node:assert/strict";
import test from "node:test";

import {
  countVerifiedMembershipEntries,
  readVerifiedCircleSummary,
} from "../circle-membership-discovery.mjs";

const snapshot = value => ({ exists: () => value !== undefined, val: () => value });

test("reads the private per-Reader index before owner metadata and Circle name", async () => {
  const calls = [];
  const summary = await readVerifiedCircleSummary({
    circleId: "v2_fictional_circle",
    uid: "fictional-member",
    readMembership: async () => {
      calls.push("membership");
      return snapshot({ role: "member", status: "active", joinedAt: 20 });
    },
    readCanonicalRole: async () => {
      calls.push("canonical-role");
      return snapshot("member");
    },
    readOwner: async () => {
      calls.push("owner");
      return snapshot("fictional-owner");
    },
    readName: async () => {
      calls.push("name");
      return snapshot("Fictional Circle");
    },
  });
  assert.deepEqual(calls, ["membership", "canonical-role", "owner", "name"]);
  assert.deepEqual(summary, {
    kind: "verified",
    role: "member",
    joinedAt: 20,
    ownerUid: "fictional-owner",
    name: "Fictional Circle",
    memberCount: null,
  });
});

test("does not read owner metadata or name for an absent or inactive index entry", async () => {
  let ownerReads = 0;
  let nameReads = 0;
  const absent = await readVerifiedCircleSummary({
    circleId: "v2_fictional_circle",
    uid: "fictional-member",
    readMembership: async () => snapshot(undefined),
    readCanonicalRole: async () => { throw new Error("must not read"); },
    readOwner: async () => { ownerReads++; return snapshot("owner"); },
    readName: async () => { nameReads++; return snapshot("Hidden"); },
  });
  const pending = await readVerifiedCircleSummary({
    circleId: "v2_fictional_circle",
    uid: "fictional-member",
    readMembership: async () => snapshot({ role: "member", status: "pending" }),
    readCanonicalRole: async () => { throw new Error("must not read"); },
    readOwner: async () => { ownerReads++; return snapshot("owner"); },
    readName: async () => { nameReads++; return snapshot("Hidden"); },
  });
  assert.equal(absent.kind, "not-member");
  assert.equal(pending.kind, "not-member");
  assert.equal(ownerReads, 0);
  assert.equal(nameReads, 0);
});

test("does not read the Circle name when the index role conflicts with canonical ownership", async () => {
  let nameReads = 0;
  const result = await readVerifiedCircleSummary({
    circleId: "v2_fictional_circle",
    uid: "fictional-member",
    readMembership: async () => snapshot({
      role: "owner",
      status: "active",
      uid: "fictional-member",
    }),
    readCanonicalRole: async () => snapshot("owner"),
    readOwner: async () => snapshot("fictional-owner"),
    readName: async () => { nameReads++; return snapshot("Do not reveal"); },
  });
  assert.equal(result.kind, "unrecognized-membership");
  assert.equal(nameReads, 0);
});

test("does not read owner metadata when the private index role disagrees with the canonical member role", async () => {
  let ownerReads = 0;
  let nameReads = 0;
  const result = await readVerifiedCircleSummary({
    circleId: "v2_fictional_circle",
    uid: "fictional-member",
    readMembership: async () => snapshot({ role: "member", status: "active" }),
    readCanonicalRole: async () => snapshot("owner"),
    readOwner: async () => { ownerReads++; return snapshot("fictional-owner"); },
    readName: async () => { nameReads++; return snapshot("Hidden"); },
  });
  assert.equal(result.kind, "unrecognized-membership");
  assert.equal(ownerReads, 0);
  assert.equal(nameReads, 0);
});

test("reports a missing canonical member without reading owner or Circle metadata", async () => {
  let ownerReads = 0;
  let nameReads = 0;
  const result = await readVerifiedCircleSummary({
    circleId: "v2_fictional_circle",
    uid: "fictional-member",
    readMembership: async () => snapshot({ role: "member", status: "active" }),
    readCanonicalRole: async () => snapshot(undefined),
    readOwner: async () => { ownerReads++; return snapshot("fictional-owner"); },
    readName: async () => { nameReads++; return snapshot("Hidden"); },
  });
  assert.equal(result.kind, "canonical-membership-missing");
  assert.equal(ownerReads, 0);
  assert.equal(nameReads, 0);
});

test("shows an unknown total for malformed index records instead of fabricating a count", () => {
  assert.deepEqual(countVerifiedMembershipEntries({
    v2_fictional_a: { status: "active", role: "owner" },
    v2_fictional_b: { status: "active", role: "member" },
  }), { complete: true, count: 2 });
  assert.deepEqual(countVerifiedMembershipEntries({
    v2_fictional_a: { status: "active", role: "owner" },
    v2_fictional_b: { status: "pending", role: "member" },
  }), { complete: false, count: null });
  assert.deepEqual(countVerifiedMembershipEntries({
    legacy_like_key: { status: "active", role: "member" },
  }), { complete: false, count: null });
  assert.deepEqual(countVerifiedMembershipEntries({
    v2_fictional_a: {
      status: "active",
      role: "member",
      invitationId: "invalid/invitation",
    },
  }), { complete: false, count: null });
});

test("does not convert failed index reads into empty memberships", async () => {
  const result = await readVerifiedCircleSummary({
    circleId: "v2_fictional_circle",
    uid: "fictional-member",
    readMembership: async () => { throw new Error("fictional permission failure"); },
    readCanonicalRole: async () => snapshot("member"),
    readOwner: async () => snapshot("owner"),
    readName: async () => snapshot("Hidden"),
  });
  assert.equal(result.kind, "read-failed");
});

