import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { createCircleFateRtdb } from "../circle-fate-rtdb.mjs";
import { DEFAULT_PERMISSIONS } from "../circle-fate-domain.mjs";
import { routeCircleDatabasePath } from "../circle-paths.mjs";

const root = resolve(new URL("../", import.meta.url).pathname);
const rulesPackage = resolve(
  root,
  "../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json",
);
if (!existsSync(rulesPackage)) {
  throw new Error("The local Realtime Database rules-test dependencies are unavailable.");
}
const require = createRequire(rulesPackage);
const { initializeTestEnvironment, assertSucceeds } =
  require("@firebase/rules-unit-testing");
const {
  ref,
  get,
  set,
  remove,
  runTransaction,
  update,
  onValue,
} = require("firebase/database");

const projectId = process.env.FIREBASE_PROJECT_ID || "demo-spine-society-circle-e2e";
const port = Number(process.env.SOCIETY_RULES_EMULATOR_PORT || 31999);
const ownerUid = "fictional-fate-concurrency-owner";
const circleId = "v2_fate_concurrency_fixture";
const now = 1_700_000_000_000;
const rules = await readFile(
  new URL("../rules/reader-release-1-3-circle-of-fate-candidate.json", import.meta.url),
  "utf8",
);

const environment = await initializeTestEnvironment({
  projectId,
  database: { host: "127.0.0.1", port, rules },
});

try {
  await environment.clearDatabase();
  const fixture = {
    schemaVersion: 2,
    name: "Fictional Concurrency Circle",
    createdAt: now,
    creationRequestId: "fictional-concurrency-setup",
    authority: { ownerUid, creationRequestId: "fictional-concurrency-setup" },
    access: {
      ownerUid,
      members: { [ownerUid]: { role: "owner", joinedAt: now } },
    },
    collection: {
      "book-one": {
        title: "A Fictional First Read",
        author: "A. Story",
        addedBy: ownerUid,
        createdAt: now,
        status: "Want to Read",
      },
      "book-two": {
        title: "A Fictional Second Read",
        author: "B. Tale",
        addedBy: ownerUid,
        createdAt: now,
        status: "Want to Read",
      },
    },
    nextRead: {
      title: "The Existing Current Read",
      author: "C. Reader",
      setAt: now,
      startedAt: now,
    },
    societyRoom: {
      circleOfFate: {
        permissions: DEFAULT_PERMISSIONS,
        nominations: {},
        draws: {},
      },
      nextSharedRead: null,
    },
  };

  await environment.withSecurityRulesDisabled(async context => {
    await set(ref(context.database(), `readerCirclesV2/${circleId}`), fixture);
  });

  const ownerContextA = environment.authenticatedContext(ownerUid, { email_verified: true });
  const ownerContextB = environment.authenticatedContext(ownerUid, { email_verified: true });
  const ownerDatabase = ownerContextA.database();
  const queuePath = `readerCirclesV2/${circleId}/societyRoom/nextSharedRead`;
  const createRepository = database => createCircleFateRtdb({
    database,
    ref,
    get,
    onValue,
    set,
    remove,
    runTransaction,
    update,
    routePath: routeCircleDatabasePath,
    uid: ownerUid,
    clubId: circleId,
    now: () => now,
  });
  const repositoryA = createRepository(ownerContextA.database());
  const repositoryB = createRepository(ownerContextB.database());
  await assertSucceeds(set(ref(ownerDatabase,
    `readerCirclesV2/${circleId}/societyRoom/circleOfFate/permissions`), DEFAULT_PERMISSIONS),
  "The authenticated Circle Owner can write the initial permission object.");
  await repositoryA.nominate(
    "book-one",
    { title: "A Fictional First Read", author: "A. Story" },
    "Fictional Owner",
  );
  await repositoryB.nominate(
    "book-two",
    { title: "A Fictional Second Read", author: "B. Tale" },
    "Fictional Owner",
  );
  await repositoryA.draw("book-one", "draw-one");
  await repositoryB.draw("book-two", "draw-two");
  const attempts = await Promise.allSettled([
    repositoryA.confirm("draw-one", "book-one"),
    repositoryB.confirm("draw-two", "book-two"),
  ]);
  const winners = attempts.filter(result => result.status === "fulfilled");
  const rejected = attempts.filter(result => result.status === "rejected");
  if (winners.length !== 1 || rejected.length !== 1) {
    console.error("Concurrent confirmation results:", attempts.map(result =>
      result.status === "fulfilled" ? result.value : result.reason?.message));
  }
  assert.equal(winners.length, 1, "Only one concurrent Fate confirmation may win.");
  assert.equal(rejected.length, 1, "The competing confirmation must report a conflict.");
  assert.match(
    rejected[0].reason?.message || "",
    /A current or queued read is already set/,
    "The losing confirmation must fail with the queue conflict, not a rules denial.",
  );

  const result = (await get(ref(ownerDatabase, queuePath))).val();
  assert.ok(["book-one", "book-two"].includes(result?.sourceCollectionBookId));
  assert.ok(result?.sourceCircleOfFateDrawId);
  assert.equal(result.title,
    result.sourceCollectionBookId === "book-one"
      ? "A Fictional First Read" : "A Fictional Second Read");
  assert.equal(
    (await get(ref(ownerDatabase, `readerCirclesV2/${circleId}/nextRead`))).val().title,
    "The Existing Current Read",
    "Concurrent confirmations cannot replace the current shared read.",
  );
  console.log("Circle of Fate concurrent confirmation test passed against local Auth/Realtime Database rules.");
} finally {
  await environment.cleanup();
}
