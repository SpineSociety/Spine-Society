import assert from "node:assert/strict";
import test from "node:test";

import { readCircleWithVerifiedTokenRefresh } from "../circle-auth-read.mjs";

const permissionDenied = Object.assign(new Error("Permission denied"), {
  code: "PERMISSION_DENIED",
});

test("permission-denied Circle reads refresh a verified current user and retry once", async () => {
  let reads = 0;
  let refreshes = 0;
  const result = await readCircleWithVerifiedTokenRefresh({
    user: { uid: "fictional-owner" },
    isCurrentUser: uid => uid === "fictional-owner",
    refreshAuth: async () => { refreshes++; return true; },
    read: async () => {
      reads++;
      if (reads === 1) throw permissionDenied;
      return { role: "owner" };
    },
  });

  assert.deepEqual(result, { role: "owner" });
  assert.equal(refreshes, 1);
  assert.equal(reads, 2);
});

test("a stale or changed account is never retried", async () => {
  let reads = 0;
  let refreshes = 0;
  await assert.rejects(readCircleWithVerifiedTokenRefresh({
    user: { uid: "fictional-owner" },
    isCurrentUser: () => true,
    refreshAuth: async () => { refreshes++; return false; },
    read: async () => { reads++; throw permissionDenied; },
  }), error => error === permissionDenied);
  assert.equal(refreshes, 1);
  assert.equal(reads, 1);

  await assert.rejects(readCircleWithVerifiedTokenRefresh({
    user: { uid: "fictional-owner" },
    isCurrentUser: () => false,
    refreshAuth: async () => { throw new Error("must not run"); },
    read: async () => { throw permissionDenied; },
  }), error => error === permissionDenied);
});

test("non-permission failures do not force token refresh", async () => {
  const networkError = new Error("network unavailable");
  let refreshes = 0;
  await assert.rejects(readCircleWithVerifiedTokenRefresh({
    user: { uid: "fictional-owner" },
    isCurrentUser: () => true,
    refreshAuth: async () => { refreshes++; return true; },
    read: async () => { throw networkError; },
  }), error => error === networkError);
  assert.equal(refreshes, 0);
});

test("a still-denied read is not retried a second time", async () => {
  let reads = 0;
  let refreshes = 0;
  await assert.rejects(readCircleWithVerifiedTokenRefresh({
    user: { uid: "fictional-owner" },
    isCurrentUser: () => true,
    refreshAuth: async () => { refreshes++; return true; },
    read: async () => { reads++; throw permissionDenied; },
  }), error => error === permissionDenied);
  assert.equal(refreshes, 1);
  assert.equal(reads, 2);
});
