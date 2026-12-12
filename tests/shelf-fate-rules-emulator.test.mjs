import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

const projectId = "demo-spine-society-shelf-fate";
const namespace = `${projectId}-default-rtdb`;
const authOrigin = "http://127.0.0.1:19099";
const databaseOrigin = "http://127.0.0.1:19000";
const candidateRules = JSON.parse(await readFile(
  new URL("../rules/reader-release-1-1-2-rtdb-rules.json", import.meta.url), "utf8",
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
  const email = `reader-${suffix}@example.test`;
  const password = `LocalOnly-${suffix}-A1!`;
  const created = await jsonRequest(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }) },
  );
  assert.equal(created.response.status, 200, "Auth Emulator must create fictional accounts.");
  let token = created.body.idToken;
  if (verified) {
    const sent = await jsonRequest(
      `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=fake-api-key`,
      { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestType: "VERIFY_EMAIL", idToken: token }) },
    );
    assert.equal(sent.response.status, 200, "Auth Emulator must issue a local verification code.");
    const oobResult = await jsonRequest(`${authOrigin}/emulator/v1/projects/${projectId}/oobCodes`);
    const oobCode = oobResult.body?.oobCodes?.find(entry => entry.email === email)?.oobCode;
    assert.ok(oobCode, "Auth Emulator must retain the fictional verification code locally.");
    const verifiedResult = await jsonRequest(
      `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-api-key`,
      { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oobCode, returnSecureToken: true }) },
    );
    assert.equal(verifiedResult.response.status, 200);
  }
  const signedIn = await jsonRequest(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, returnSecureToken: true }) },
  );
  assert.equal(signedIn.response.status, 200);
  return {
    uid: signedIn.body.localId,
    token: signedIn.body.idToken,
    email,
    password,
    verified,
  };
}

function databaseUrl(path, token = "") {
  const params = new URLSearchParams({ ns: namespace });
  if (token) params.set("auth", token);
  return `${databaseOrigin}/${path}.json?${params}`;
}

async function setRules(rules) {
  const result = await jsonRequest(
    `${databaseOrigin}/.settings/rules.json?ns=${encodeURIComponent(namespace)}`,
    { method: "PUT", headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
      body: JSON.stringify(rules) },
  );
  assert.equal(result.response.status, 200, "Local emulator must install the candidate rules.");
}

function book(status = "Want to Read") {
  return {
    title: "The Lantern at Fenwick",
    author: "Mara Vale",
    category: "Mystery",
    genre: "Mystery",
    status,
    lengthType: "pages",
    lengthCount: 308,
  };
}

async function seedOwner(uid, record, selectedBookId = "") {
  const result = await jsonRequest(databaseUrl(`users/${uid}`), {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: "Bearer owner" },
    body: JSON.stringify(record(selectedBookId)),
  });
  assert.equal(result.response.status, 200, "Local test data must seed before candidate rules are installed.");
}

const owner = await createTestUser();
const otherReader = await createTestUser();
const unverifiedOwner = await createTestUser({ verified: false });
await setRules({ rules: { ".read": true, ".write": true } });
for (const user of [owner, otherReader, unverifiedOwner]) {
  await seedOwner(user.uid, selectedBookId => ({
    username: "Fictional Reader",
    email: user.email,
    readerProfile: {
      biography: "",
      favoriteGenres: ["mystery"],
      currentlyReadingBookId: selectedBookId,
    },
    library: { "book-fate-1": book() },
  }));
}
await setRules(candidateRules);

const selected = await jsonRequest(databaseUrl(`users/${owner.uid}/readerProfile`, owner.token), {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ currentlyReadingBookId: "book-fate-1" }),
});
assert.equal(selected.response.status, 200, "Verified owners can select an existing library book.");

const started = await jsonRequest(databaseUrl(`users/${owner.uid}/library/book-fate-1`, owner.token), {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ ...book("In Progress"), updatedAt: Date.now() }),
});
assert.equal(started.response.status, 200, "Verified owners can update an existing personal book status.");

const refreshed = await jsonRequest(
  `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
  { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: owner.email, password: owner.password, returnSecureToken: true }) },
);
assert.equal(refreshed.response.status, 200);
const persistedBook = await jsonRequest(databaseUrl(
  `users/${owner.uid}/library/book-fate-1`, refreshed.body.idToken,
));
const persistedPointer = await jsonRequest(databaseUrl(
  `users/${owner.uid}/readerProfile/currentlyReadingBookId`, refreshed.body.idToken,
));
assert.equal(persistedBook.body.status, "In Progress", "The existing status must persist after fresh authentication.");
assert.equal(persistedPointer.body, "book-fate-1", "The Nook's current-book pointer must persist.");

const crossAccount = await fetch(databaseUrl(`users/${owner.uid}/library/book-fate-1`, otherReader.token), {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(book("Want to Read")),
});
assert.ok([401, 403].includes(crossAccount.status), "A different verified reader cannot update this book.");

const unverified = await fetch(databaseUrl(
  `users/${unverifiedOwner.uid}/library/book-fate-1`, unverifiedOwner.token,
), {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(book("In Progress")),
});
assert.ok([401, 403].includes(unverified.status), "An unverified owner cannot update a library book.");

const anonymous = await fetch(databaseUrl(`users/${owner.uid}/library/book-fate-1`), {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(book("Want to Read")),
});
assert.ok([401, 403].includes(anonymous.status), "Anonymous visitors cannot update a library book.");

const deleteSelected = await fetch(databaseUrl(`users/${owner.uid}/library/book-fate-1`, owner.token), {
  method: "DELETE",
});
assert.ok([401, 403].includes(deleteSelected.status),
  "The currently selected Nook book cannot be deleted while the current-book pointer references it.");

console.log("Shelf of Fate local RTDB checks passed: owner-scoped current-book and status updates persist; other readers, unverified owners, anonymous writes, and deletion of the selected book are denied.");
