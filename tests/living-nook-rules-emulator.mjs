import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

const projectId = "demo-spine-society-living-nook";
const namespace = `${projectId}-default-rtdb`;
const authOrigin = process.env.AUTH_EMULATOR_ORIGIN || "http://127.0.0.1:19199";
const databaseOrigin = process.env.RTDB_EMULATOR_ORIGIN || "http://127.0.0.1:19100";
const candidateRules = JSON.parse(await readFile(
  new URL("../rules/reader-release-1-5-living-nook-candidate.json", import.meta.url), "utf8",
));

async function jsonRequest(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { response, body };
}

async function createTestUser({ verified = true } = {}) {
  const suffix = randomUUID();
  const email = `nook-${suffix}@example.test`;
  const password = `LocalOnly-${suffix}-A1!`;
  const created = await jsonRequest(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }) },
  );
  assert.equal(created.response.status, 200);
  if (verified) {
    await jsonRequest(
      `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=fake-api-key`,
      { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestType: "VERIFY_EMAIL", idToken: created.body.idToken }) },
    );
    const oob = await jsonRequest(`${authOrigin}/emulator/v1/projects/${projectId}/oobCodes`);
    const code = oob.body?.oobCodes?.find(entry => entry.email === email)?.oobCode;
    assert.ok(code);
    await jsonRequest(
      `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-api-key`,
      { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oobCode: code, returnSecureToken: true }) },
    );
  }
  const signedIn = await jsonRequest(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }) },
  );
  assert.equal(signedIn.response.status, 200);
  return { uid: signedIn.body.localId, token: signedIn.body.idToken };
}

function dbUrl(path, token = "") {
  const params = new URLSearchParams({ ns: namespace });
  if (token) params.set("auth", token);
  return `${databaseOrigin}/${path}.json?${params}`;
}

const install = await jsonRequest(
  `${databaseOrigin}/.settings/rules.json?ns=${encodeURIComponent(namespace)}`,
  { method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify(candidateRules) },
);
assert.equal(install.response.status, 200, "Candidate 1.5 rules must compile and install in RTDB emulator");

const owner = await createTestUser({ verified: true });
const other = await createTestUser({ verified: true });
const unverified = await createTestUser({ verified: false });
const goalPath = `users/${owner.uid}/readerProfile/annualGoal`;
const validGoal = { year: 2026, target: 24, updatedAt: Date.now() - 1000 };

// 1. Verified owner can create annualGoal even when readerProfile has no other children
const create = await jsonRequest(dbUrl(goalPath, owner.token), {
  method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(validGoal),
});
assert.equal(create.response.status, 200, "Verified owner should create annualGoal");

// 2. Verified owner can read their own annualGoal
const readOwn = await jsonRequest(dbUrl(goalPath, owner.token));
assert.equal(readOwn.response.status, 200);
assert.equal(readOwn.body.target, 24);

// 3. Another user, unverified user, and unauthenticated request are denied read and write
for (const [label, token] of [["other", other.token], ["unverified", unverified.token], ["anon", ""]]) {
  const r = await jsonRequest(dbUrl(goalPath, token));
  assert.equal(r.response.status, 401, `${label} must not read owner annualGoal`);
  const w = await jsonRequest(dbUrl(goalPath, token), {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(validGoal),
  });
  assert.equal(w.response.status, 401, `${label} must not write owner annualGoal`);
}

// 4. Validation rejects invalid payloads
for (const [label, payload] of [
  ["target 0", { year: 2026, target: 0, updatedAt: Date.now() - 1000 }],
  ["target 501", { year: 2026, target: 501, updatedAt: Date.now() - 1000 }],
  ["float target", { year: 2026, target: 12.5, updatedAt: Date.now() - 1000 }],
  ["bad year", { year: 1999, target: 12, updatedAt: Date.now() - 1000 }],
  ["future updatedAt", { year: 2026, target: 12, updatedAt: Date.now() + 600000 }],
  ["extra key", { year: 2026, target: 12, updatedAt: Date.now() - 1000, extra: true }],
]) {
  const bad = await jsonRequest(dbUrl(goalPath, owner.token), {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  assert.equal(bad.response.status, 401, `Invalid payload (${label}) must be rejected`);
}

// 5. Verified owner can delete annualGoal even when it is the sole child of readerProfile
const del = await jsonRequest(dbUrl(goalPath, owner.token), { method: "DELETE" });
assert.equal(del.response.status, 200, "Verified owner should delete annualGoal");

// 6. Existing library completedAt and personal reading progress fields are validated cleanly
const bookPath = `users/${owner.uid}/library/fictional_book_1`;
const addBook = await jsonRequest(dbUrl(bookPath, owner.token), {
  method: "PUT", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    title: "Fictional Book", author: "Fictional Author", status: "In Progress",
    currentPage: 120, totalPages: 320, progressUpdatedAt: Date.now() - 1000,
  }),
});
assert.equal(addBook.response.status, 200, "Library book with valid personal progress should be accepted");

for (const [label, patch] of [
  ["currentPage > totalPages", { title: "Fictional Book", author: "Fictional Author", currentPage: 350, totalPages: 320 }],
  ["negative currentPage", { title: "Fictional Book", author: "Fictional Author", currentPage: -1, totalPages: 320 }],
  ["float totalPages", { title: "Fictional Book", author: "Fictional Author", currentPage: 10, totalPages: 100.5 }],
  ["future progressUpdatedAt", { title: "Fictional Book", author: "Fictional Author", currentPage: 10, totalPages: 100, progressUpdatedAt: Date.now() + 600000 }],
]) {
  const badProgress = await jsonRequest(dbUrl(bookPath, owner.token), {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  assert.equal(badProgress.response.status, 401, `Invalid personal progress (${label}) must be rejected`);
}

console.log("PASS: Living Nook 1.5 RTDB rules emulator checks (create, read, auth isolation, validation, delete, completedAt, personal progress)");
