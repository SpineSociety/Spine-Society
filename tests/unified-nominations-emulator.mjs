import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createCircleFateRtdb } from "../circle-fate-rtdb.mjs";
import { DEFAULT_PERMISSIONS } from "../circle-fate-domain.mjs";
import { bookIdentity, unifiedEligibleBooks } from "../circle-fate-unified.mjs";
import { routeCircleDatabasePath } from "../circle-paths.mjs";
const require = createRequire(new URL("../../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json", import.meta.url));
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { ref, get, set, remove, runTransaction, update, onValue } = require("firebase/database");
const projectId = "demo-unified-nominations-tests";
const environment = await initializeTestEnvironment({ projectId, database: {
  host: "127.0.0.1", port: 31999,
  rules: await readFile(new URL("../rules/reader-release-1-4-unified-nominations-candidate.json", import.meta.url), "utf8"),
} });
const owner = "fictional-owner", member = "fictional-member", clubId = "v2_unified_test";
const base = `readerCirclesV2/${clubId}`;
const oldTime = 1700000000000;
const nomination = (title, extra = {}) => ({
  title, author: "A. Fiction", nominatedBy: member, nominatedByName: "Original Member", createdAt: oldTime, ...extra,
});
const seed = async data => environment.withSecurityRulesDisabled(async c => set(ref(c.database(), base), {
  schemaVersion: 2, name: "Fictional Unified Circle", createdAt: oldTime, creationRequestId: "fictional-setup",
  authority: { ownerUid: owner, creationRequestId: "fictional-setup" },
  access: { ownerUid: owner, members: { [owner]: { role: "owner", joinedAt: oldTime }, [member]: { role: "member", joinedAt: oldTime } } },
  societyRoom: { nominations: {
    one: nomination("First Possibility", { genre: "Mystery", shelf: "Want to Read" }),
    two: nomination("Second Possibility"), alias: nomination(" FIRST POSSIBILITY ", { createdAt: oldTime + 1 }),
  }, votes: { one: { [member]: true } }, circleOfFate: { permissions: DEFAULT_PERMISSIONS } },
  ...data,
}));
const db = uid => environment.authenticatedContext(uid, { email_verified: true }).database();
const ownerDb = db(owner), memberDb = db(member);
const repo = (database, uid = owner) => createCircleFateRtdb({
  database, uid, clubId, ref, get, set, remove, runTransaction, update, onValue, routePath: routeCircleDatabasePath,
});
const a = repo(ownerDb), b = repo(db(owner)), m = repo(memberDb, member);
let passed = 0;
async function check(label, run) {
  await seed();
  await run();
  passed++;
  console.log(`PASS ${label}`);
}
try {
  await check("Society nominations need no collection or personal library; duplicate aliases have equal unique chances", async () => {
    const state = await a.load();
    const pool = unifiedEligibleBooks(state);
    assert.equal(pool.length, 2);
    assert.equal(pool[0].nominatedByUid, member);
    assert.equal(pool[0].nominatedByName, "Original Member");
    assert.equal(pool.find(book => book.id === "shared_two").genre, "Unspecified");
    assert.equal(pool.find(book => book.id === "shared_one").genre, "Mystery");
    assert.equal((await get(ref(ownerDb, `${base}/societyRoom/votes/one/${member}`))).val(), true);
  });
  await check("member nomination metadata and attribution accepted; edits and spoofed credit denied", async () => {
    await assertSucceeds(set(ref(memberDb, `${base}/societyRoom/nominations/new`), nomination("Third", { genre: "Gothic", shelf: "In Progress" })));
    await assertFails(set(ref(memberDb, `${base}/societyRoom/nominations/one/title`), "Overwrite"));
    await assertFails(set(ref(memberDb, `${base}/societyRoom/nominations/spoof`), nomination("Spoof", { nominatedBy: owner })));
    await assertFails(set(ref(memberDb, `${base}/societyRoom/nominations/bad`), nomination("Bad", { genre: 42 })));
  });
  await check("owner-only nomination enforced; uninitialized Circles retain nomination access", async () => {
    await a.setPermissions({ ...DEFAULT_PERMISSIONS, nominateBooks: "ownerOnly" });
    await assertFails(set(ref(memberDb, `${base}/societyRoom/nominations/new`), nomination("Third")));
    await environment.withSecurityRulesDisabled(async c => remove(ref(c.database(), `${base}/societyRoom/circleOfFate/permissions`)));
    await assertSucceeds(set(ref(memberDb, `${base}/societyRoom/nominations/new`), nomination("Third")));
    await assert.rejects(m.draw("shared_one", "uninitialized"));
  });
  await check("shuffle, confirm, reserve and settings enforce per-Circle permissions", async () => {
    await m.draw("shared_one", "member-draw");
    await assert.rejects(m.confirm("member-draw", "shared_one"));
    await assert.rejects(m.reserve("shared_two"));
    await assertFails(set(ref(memberDb, `${base}/societyRoom/circleOfFate/permissions`), DEFAULT_PERMISSIONS));
    await a.setPermissions({ ...DEFAULT_PERMISSIONS, shuffleBooks: "ownerOnly" });
    await assert.rejects(m.draw("shared_two", "denied-draw"));
  });
  await check("Fate confirmation atomically fills current, marks shelf, preserves original credit and votes", async () => {
    await a.draw("shared_one", "draw-first");
    await a.confirm("draw-first", "shared_one");
    const current = (await get(ref(ownerDb, `${base}/nextRead`))).val();
    assert.equal(current.sourceNominationId, "one");
    assert.equal(current.nominatedByUid, member);
    assert.equal(current.nominatedByName, "Original Member");
    assert.equal((await get(ref(ownerDb, `${base}/societyRoom/selections/one`))).exists(), true);
    assert.equal((await get(ref(ownerDb, `${base}/societyRoom/votes/one/${member}`))).val(), true);
    await assert.rejects(b.confirmNomination("alias"));
    assert.equal(unifiedEligibleBooks(await a.load()).length, 1);
  });
  await check("voting uses same pool; duplicate Fate confirmation cannot win afterward", async () => {
    await a.draw("shared_one", "before-vote");
    await a.confirmNomination("one");
    await assert.rejects(b.confirm("before-vote", "shared_one"));
    await a.beginQueuedRead();
    assert.equal((await get(ref(ownerDb, `${base}/nextRead`))).val().title, "First Possibility");
    assert.equal((await get(ref(ownerDb, `${base}/societyRoom/nextSharedRead`))).exists(), false);
  });
  await check("reserved titles and aliases excluded; release restores eligibility", async () => {
    await a.reserve("shared_one");
    assert.equal(unifiedEligibleBooks(await a.load()).length, 1);
    await assert.rejects(b.confirmNomination("alias"));
    await assertFails(remove(ref(memberDb, `${base}/societyRoom/circleOfFate/reservations/shared_one`)));
    await a.unreserve("shared_one");
    assert.equal(unifiedEligibleBooks(await a.load()).length, 2);
  });
  await check("finish archives exactly once and completed book cannot re-enter either method", async () => {
    await a.draw("shared_one", "finish-draw");
    await a.confirm("finish-draw", "shared_one");
    await a.finishCurrentRead();
    assert.equal((await get(ref(ownerDb, `${base}/booksRead/unified_shared_one`))).val().nominatedByUid, member);
    assert.equal((await get(ref(ownerDb, `${base}/nextRead`))).exists(), false);
    await assert.rejects(a.finishCurrentRead());
    await assert.rejects(a.confirmNomination("alias"));
    await assertFails(remove(ref(ownerDb, `${base}/societyRoom/circleOfFate/bookClaims/${bookIdentity("First Possibility", "A. Fiction")}`)));
  });
  await check("concurrent voting versus Fate has one winner for the same title", async () => {
    await a.draw("shared_one", "race-draw");
    const results = await Promise.allSettled([a.confirm("race-draw", "shared_one"), b.confirmNomination("one")]);
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    await seed();
    await a.draw("shared_one", "reserve-race-draw");
    const reservationRace = await Promise.allSettled([
      a.confirm("reserve-race-draw", "shared_one"),
      b.reserve("shared_one"),
    ]);
    assert.equal(reservationRace.filter(r => r.status === "fulfilled").length, 1);
    const claim = (await get(ref(ownerDb,
      `${base}/societyRoom/circleOfFate/bookClaims/${bookIdentity("First Possibility", "A. Fiction")}`))).val();
    assert.ok(["reserved", "selected"].includes(claim?.state));
  });
  await check("competing different titles cannot overwrite occupied current or queue", async () => {
    await environment.withSecurityRulesDisabled(async c => set(ref(c.database(), `${base}/nextRead`), { title: "Existing current", author: "C. Fixture", setAt: oldTime }));
    await a.draw("shared_one", "race-one");
    await b.draw("shared_two", "race-two");
    const results = await Promise.allSettled([a.confirm("race-one", "shared_one"), b.confirm("race-two", "shared_two")]);
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    assert.equal((await get(ref(ownerDb, `${base}/nextRead`))).val().title, "Existing current");
    const queue = (await get(ref(ownerDb, `${base}/societyRoom/nextSharedRead`))).val();
    await assertFails(set(ref(ownerDb, `${base}/nextRead`), { ...queue, setBy: owner }));
    await assertFails(set(ref(ownerDb, `${base}/societyRoom/nextSharedRead`), { ...queue, title: "Overwrite" }));
    await assertFails(remove(ref(ownerDb, `${base}/societyRoom/nextSharedRead`)));
  });
  await check("cross-Circle, outsider, anonymous and unverified access denied", async () => {
    for (const database of [db("fictional-outsider"), environment.unauthenticatedContext().database(),
      environment.authenticatedContext(member, { email_verified: false }).database()]) {
      await assertFails(get(ref(database, `${base}/societyRoom/nominations`)));
      await assertFails(set(ref(database, `${base}/societyRoom/nominations/new`), nomination("Bad")));
    }
    await assertFails(get(ref(memberDb, "readerCirclesV2/v2_other_circle/societyRoom/nominations")));
  });
  await check("forged draws, standalone markers and incomplete atomic confirmations denied", async () => {
    await a.draw("shared_one", "real-draw");
    const draw = (await get(ref(ownerDb, `${base}/societyRoom/circleOfFate/draws/real-draw`))).val();
    await assertFails(set(ref(ownerDb, `${base}/societyRoom/circleOfFate/draws/forged`), { ...draw, nominatedByUid: owner }));
    await assertFails(set(ref(ownerDb, `${base}/societyRoom/selections/one`), { selectedBy: owner, selectedAt: oldTime }));
    await assertFails(set(ref(ownerDb, `${base}/nextRead`), { ...draw, sourceCircleOfFateDrawId: "real-draw", setBy: owner, setAt: oldTime }));
  });
  await check("legacy Fate nominations, reservations, and existing archive exclusion remain compatible", async () => {
    await environment.withSecurityRulesDisabled(async c => update(ref(c.database(), base), {
      "collection/legacy": { title: "Legacy Book", author: "B. Fiction", addedBy: owner, status: "Want to Read" },
      "societyRoom/circleOfFate/nominations/legacy": { bookId: "legacy", title: "Legacy Book", author: "B. Fiction", nominatedByUid: owner, nominatedByName: "Earlier Owner", createdAt: oldTime },
      "societyRoom/circleOfFate/reservations/legacy": { bookId: "legacy", title: "Legacy Book", author: "B. Fiction", reservedBy: owner, reservedAt: oldTime },
      "booksRead/old-entry": { title: "Second Possibility", author: "A. Fiction", finishedAt: oldTime, finishedBy: owner },
    }));
    assert.equal(unifiedEligibleBooks(await a.load()).length, 1);
    await a.unreserve("legacy");
    await a.draw("legacy", "legacy-draw");
    await a.confirm("legacy-draw", "legacy");
    assert.equal((await get(ref(ownerDb, `${base}/nextRead`))).val().nominatedByName, "Earlier Owner");
  });
  await check("a legacy queued Society read can still be promoted to current", async () => {
    await environment.withSecurityRulesDisabled(async c => update(ref(c.database(), base), {
      "societyRoom/selections/one": { selectedBy: member, selectedAt: oldTime },
      "societyRoom/nextSharedRead": {
        sourceNominationId: "one", title: "First Possibility", author: "A. Fiction",
        selectedBy: member, selectedAt: oldTime,
      },
    }));
    await a.beginQueuedRead();
    const current = (await get(ref(ownerDb, `${base}/nextRead`))).val();
    assert.equal(current.title, "First Possibility");
    assert.equal(current.sourceNominationId, "one");
    assert.equal((await get(ref(ownerDb, `${base}/societyRoom/nextSharedRead`))).exists(), false);
  });
  await check("legacy current-read progress and completion fields remain usable", async () => {
    await environment.withSecurityRulesDisabled(async c => set(ref(c.database(), `${base}/nextRead`), {
      title: "Existing Reader Read", author: "Old Data", setAt: oldTime, startedAt: oldTime,
    }));
    await assertSucceeds(update(ref(memberDb, base), {
      "nextRead/progress": "Chapters 1–3",
      "nextRead/updatedAt": oldTime,
    }));
    await assertFails(set(ref(memberDb, `${base}/nextRead/title`), "Tampered"));
  });
  await check("cross-user beginQueuedRead, first bookmark startedAt, and legacy bypass denial", async () => {
    await assertFails(set(ref(memberDb, `${base}/nextRead`), {
      title: "First Possibility", author: "A. Fiction", setAt: oldTime,
    }));
    await assertFails(set(ref(memberDb, `${base}/societyRoom/nextSharedRead`), {
      sourceNominationId: "one", title: "First Possibility", author: "A. Fiction", selectedBy: member, selectedAt: oldTime,
    }));
    // 1. Member confirms when confirmNextRead=allMembers; Owner can start the queued read.
    await a.setPermissions({ ...DEFAULT_PERMISSIONS, confirmNextRead: "allMembers" });
    await m.confirmNomination("one");
    await a.beginQueuedRead();
    assert.equal((await get(ref(ownerDb, `${base}/nextRead`))).val().title, "First Possibility");
    await assertSucceeds(update(ref(memberDb, `${base}/nextRead`), {
      progress: "Chapters 1–3",
      updatedAt: oldTime,
    }));
    await assertFails(set(ref(memberDb, `${base}/nextRead/title`), "Tampered"));
    // 2. Member saving first reading bookmark can record nextRead/startedAt once, but cannot overwrite it or sibling fields.
    await assertSucceeds(update(ref(memberDb, base), {
      [`societyRoom/bookmarks/${member}`]: { unit: "percentage", value: 25, total: 100, percent: 25, readKey: "shared_one", updatedAt: oldTime },
      "nextRead/startedAt": oldTime,
    }));
    await assertFails(set(ref(memberDb, `${base}/nextRead/startedAt`), oldTime + 1));
    await assertFails(set(ref(memberDb, `${base}/nextRead/title`), "Tampered"));
    // 3. Finish read, then verify modified client cannot bypass bookClaims or ownerOnly via legacy nextSharedRead or legacy nextRead.
    await a.finishCurrentRead();
    await a.setPermissions({ ...DEFAULT_PERMISSIONS, confirmNextRead: "ownerOnly" });
    await assertFails(set(ref(memberDb, `${base}/societyRoom/nextSharedRead`), {
      sourceNominationId: "one", title: "First Possibility", author: "A. Fiction", selectedBy: member, selectedAt: oldTime,
    }));
    await assertFails(set(ref(memberDb, `${base}/nextRead`), {
      title: "First Possibility", author: "A. Fiction", setAt: oldTime,
    }));
    // 4. Forged bookKey and standalone bookClaims writes are denied; special-character normalization matches RTDB rules.
    await assertSucceeds(set(ref(memberDb, `${base}/societyRoom/nominations/special`),
      nomination("The $100% [Book] #1 / A.B | C")));
    await a.reserve("shared_special");
    const specialKey = bookIdentity("The $100% [Book] #1 / A.B | C", "A. Fiction");
    assert.equal((await get(ref(ownerDb, `${base}/societyRoom/circleOfFate/bookClaims/${specialKey}`))).val().state, "reserved");
    await assertFails(set(ref(memberDb, `${base}/societyRoom/votes/special/${member}`), true));
    await assertFails(set(ref(ownerDb, `${base}/societyRoom/circleOfFate/bookClaims/fake|key`), {
      bookId: "shared_two", bookKey: "fake|key", title: "Second Possibility", author: "A. Fiction",
      sourceNominationId: "two", state: "reserved", by: owner, at: oldTime,
    }));
  });
  console.log(`${passed} functionality and security scenarios passed.`);
} finally { await environment.cleanup(); }
