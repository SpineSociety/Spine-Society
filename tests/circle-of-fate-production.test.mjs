import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  DEFAULT_PERMISSIONS,
  mayPerform,
  uniqueEligibleBooks,
  unbiasedIndex,
} from "../circle-fate-domain.mjs";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const parse = async path => JSON.parse(await read(path));
const getPath = (value, path) => path.split("/").reduce((node, key) => node?.[key], value);

test("the production Society Room doorway opens its own Circle of Fate screen", async () => {
  const [html, experience, script, host] = await Promise.all([
    read("index.html"),
    read("society-circle-experience.mjs"),
    read("script.js"),
    read("circle-of-fate-production.mjs"),
  ]);
  assert.match(experience, /data-action="open-circle-fate"/);
  assert.doesNotMatch(experience, /cr-circle-fate-entry/);
  assert.doesNotMatch(experience, />Draw a book</);
  assert.match(experience, />Enter Circle of Fate</);
  assert.match(experience, /data-action="open-fate-settings"/);
  assert.match(script, /action === "open-circle-fate"/);
  assert.match(html, /id="circleOfFateScreen"/);
  assert.match(html, /id="circleOfFateFrame"/);
  assert.match(html, /id="circleOfFateSettingsModal"/);
  assert.doesNotMatch(html, /class="cf-host-topbar"|class="cf-control-panel"|id="circleOfFateNominationForm"/);
  assert.match(host, /new URL\("\.\/circle-of-fate\.html", document\.baseURI\)/);
  assert.match(host, /showScreen\("club"\)/);
  assert.match(html, /id="randomizerScreen"/);
});

test("the integrated artwork uses the frozen room assets and has no fixture fallback", async () => {
  const [html, css, interactions, host] = await Promise.all([
    read("circle-of-fate.html"),
    read("circle-of-fate.css"),
    read("circle-of-fate-interactions.js"),
    read("circle-of-fate-production.mjs"),
  ]);
  for (const asset of [
    "antique-brass-sconce.webp",
    "mahogany-arched-crown.webp",
    "oxblood-damask-tile.jpg",
    "mahogany-grain.jpg",
    "aged-leather.jpg",
    "book-cloth.jpg",
    "wax-seal-blank.webp",
    "spine-society-monogram.png",
  ]) {
    assert.ok(html.includes(`assets/circle-of-fate/${asset}`) ||
      css.includes(`assets/circle-of-fate/${asset}`), `missing Circle of Fate asset: ${asset}`);
  }
  assert.doesNotMatch(interactions, /fixtureBooks|fictional volumes|Prototype only/);
  assert.doesNotMatch(host, /fictional|fixture|seed|__phase3|emulator admin|dev proxy/i);
  const shuffle = interactions.slice(interactions.indexOf("function startShuffle()"),
    interactions.indexOf("function", interactions.indexOf("function startShuffle()") + 10));
  assert.match(shuffle, /circleFateDemo\.randomIndex\(list\.length\)/);
  assert.doesNotMatch(shuffle, /Math\.random/);
  assert.match(interactions, /event\.origin !== window\.location\.origin/);
});

test("selection uses one candidate per eligible book ID and rejection-sampled randomness", () => {
  const collection = {
    a: { title: "A", author: "One" },
    b: { title: "B", author: "Two" },
  };
  const books = uniqueEligibleBooks({
    collection,
    nominations: [
      { bookId: "a", nominatedByName: "Member One" },
      { bookId: "a", nominatedByName: "Member Two" },
      { bookId: "b", nominatedByName: "Member Three" },
    ],
  });
  assert.deepEqual(books.map(book => book.id), ["a", "b"]);
  const draws = [0xffffffff, 5];
  assert.equal(unbiasedIndex(3, () => draws.shift()), 2);
});

test("Circle of Fate defaults and existing owner/member roles stay explicit", () => {
  assert.deepEqual(DEFAULT_PERMISSIONS, {
    nominateBooks: "allMembers",
    shuffleBooks: "allMembers",
    confirmNextRead: "ownerOnly",
    reserveBooks: "ownerOnly",
  });
  assert.equal(mayPerform({
    uid: "owner", role: "owner", ownerUid: "owner", settings: {},
  }, "confirmNextRead"), true);
  assert.equal(mayPerform({
    uid: "member", role: "member", ownerUid: "owner", settings: {},
  }, "confirmNextRead"), false);
  assert.equal(mayPerform({
    uid: "admin", role: "admin", ownerUid: "owner", settings: {},
  }, "nominateBooks"), false);
});

test("the rules candidate preserves the deployed discussion rule and adds only Circle paths", async () => {
  const [base, candidate] = await Promise.all([
    parse("rules/reader-release-1-2-society-room-candidate.json"),
    parse("rules/reader-release-1-3-circle-of-fate-candidate.json"),
  ]);
  const changed = [];
  const compare = (before, after, path = []) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    if (before && after && typeof before === "object" && typeof after === "object" &&
        !Array.isArray(before) && !Array.isArray(after)) {
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        compare(before[key], after[key], [...path, key]);
      }
      return;
    }
    changed.push(path.join("/"));
  };
  compare(base.rules, candidate.rules);

  const allowed = [
    "readerCirclesV2/$clubId/discussion/$postId/.write",
    "readerCirclesV2/$clubId/collection/$bookId/.write",
    "readerCirclesV2/$clubId/nextRead/",
    "readerCirclesV2/$clubId/booksRead/$entryId/",
    "readerCirclesV2/$clubId/societyRoom/nextSharedRead/",
    "readerCirclesV2/$clubId/societyRoom/circleOfFate",
  ];
  assert.ok(changed.length > 0);
  assert.equal(changed.length, 17,
    "16 Circle of Fate changes plus one production-only discussion rule must remain.");
  assert.ok(changed.every(path => allowed.some(prefix =>
    prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix || path.startsWith(`${prefix}/`))),
  `unexpected RTDB rule change: ${changed.find(path => !allowed.some(prefix =>
    prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix || path.startsWith(`${prefix}/`)))}`);
  const productionDiscussionWrite = "readerCirclesV2/$clubId/discussion/$postId/.write";
  assert.equal(
    getPath(candidate.rules, productionDiscussionWrite),
    "auth != null && auth.token.email_verified === true && root.child('readerCirclesV2').child($clubId).child('access').child('members').child(auth.uid).child('role').val().matches(/^(owner|member)$/) && ((!data.exists() && newData.exists() && newData.child('authorId').val() === auth.uid) || (data.exists() && !newData.exists() && !data.child('replies').exists() && (root.child('readerCirclesV2').child($clubId).child('access').child('ownerUid').val() === auth.uid || data.child('authorId').val() === auth.uid)))",
    "the stricter production create/delete-only discussion rule must be preserved exactly.",
  );

  for (const path of [
    ".read",
    ".write",
    "readerCirclesV2/$clubId/.read",
    "readerCirclesV2/$clubId/.write",
    "readerCirclesV2/$clubId/societyRoom/.read",
    "readerCirclesV2/$clubId/societyRoom/.write",
    "readerCirclesV2/$clubId/societyRoom/circleOfFate/.read",
    "readerCirclesV2/$clubId/societyRoom/circleOfFate/.write",
  ]) {
    assert.equal(getPath(candidate.rules, path), getPath(base.rules, path),
      `a broad ancestor rule must not be introduced at ${path}`);
  }
  for (const path of [
    "readerCirclesV2/$clubId/societyRoom/discussion",
    "readerCirclesV2/$clubId/finishedBookRatings",
    "readerCirclesV2/$clubId/societyRoom/annualGoals",
    "readerCirclesV2/$clubId/collection/$bookId/.validate",
  ]) {
    assert.deepEqual(getPath(candidate.rules, path), getPath(base.rules, path),
      `existing Reading Circle behavior must remain unchanged at ${path}`);
  }
});

test("new Circle of Fate writes require the stored settings and owner role", async () => {
  const rules = await parse("rules/reader-release-1-3-circle-of-fate-candidate.json");
  const fate = rules.rules.readerCirclesV2.$clubId.societyRoom.circleOfFate;
  assert.equal(fate.permissions[".write"].includes("child('ownerUid').val() === auth.uid"), true);
  assert.equal(fate.permissions[".write"].includes("child('role').val() === 'owner'"), true);
  assert.equal(fate.permissions[".validate"].includes("hasChildren(['nominateBooks','shuffleBooks','confirmNextRead','reserveBooks'])"), true);
  for (const branch of ["nominations", "draws", "reservations"]) {
    const rule = Object.values(fate[branch]).find(value =>
      value && typeof value === "object" && typeof value[".write"] === "string")?.[".write"];
    assert.ok(rule, `${branch} should have per-record write authorization`);
    assert.doesNotMatch(rule, /permissions'\)\.child\('[^']+'\)\.exists\(\)/,
      `${branch} must not rely on an uninitialized default`);
  }
});

test("the production script does not ship Firebase emulator bootstrap", async () => {
  const script = await read("script.js");
  assert.match(script, /const firebaseConfig = productionFirebaseConfig/);
  assert.doesNotMatch(
    script,
    /connectAuthEmulator|connectDatabaseEmulator|firebaseEmulator|demo-spine-society-circle-e2e|31998|31999/,
  );
});

test("GitHub Pages excludes development configs, rules, tests, and release reports", async () => {
  const config = await read("_config.yml");
  for (const path of [
    "firebase.arrangement.json",
    "firebase.circle-of-fate-release.json",
    "firebase.society-e2e.json",
    "rules",
    "tests",
    "CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md",
    "CIRCLE-OF-FATE-PHASE-4-RELEASE-REVIEW.md",
    "UNIFIED-CIRCLE-OF-FATE-PHASE-4-RELEASE-REPORT.md",
  ]) {
    assert.ok(config.includes(`- ${path}`), `GitHub Pages should exclude ${path}.`);
  }
});
