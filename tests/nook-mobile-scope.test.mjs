import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import test from "node:test";

const root = new URL("..", import.meta.url);
const baseline = path => execFileSync("git", ["show", `d482aea:${path}`], {
  cwd: root, encoding: "utf8",
});
const current = path => readFile(new URL(path, root), "utf8");
const segment = (source, from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));

test("Living Nook release leaves Reading Room, profile/photo, rules and core arrangement modules unchanged", async () => {
  for (const path of [
    "styles.css", "shelf-controls.css", "reader-host.css", "golden-view.mjs", "approved-room-source.txt",
    "library-restoration.css", "library-arrangement-model.mjs", "library-arrangement-session.mjs",
    "personal-library-session.mjs", "shelf-layout.mjs", "reader-profile-editor.mjs",
    "reader-profile-data.mjs", "reader-profile-photo.mjs", "security-utils.mjs",
    "rules/reader-release-1-1-2-rtdb-rules.json",
  ]) assert.equal(await current(path), baseline(path), `${path} changed unexpectedly`);
  const rules = await current("rules/reader-release-1-1-2-rtdb-rules.json");
  assert.equal(createHash("sha256").update(rules).digest("hex"),
    "a21a0362756290853c9e36c08024d63f6e8fc7c57258e315a98a9ed707d303c4");
});

test("collection geometry/gestures/persistence code and existing non-Nook screen markup are preserved", async () => {
  const shelves = await current("personal-shelves.mjs");
  const oldShelves = baseline("personal-shelves.mjs");
  assert.equal(shelves.slice(0, shelves.indexOf("  function renderNook(")),
    oldShelves.slice(0, oldShelves.indexOf("  function renderNook(")));
  assert.equal(shelves.slice(shelves.indexOf("  function renderUnarrangedCollection(")),
    oldShelves.slice(oldShelves.indexOf("  function renderUnarrangedCollection(")));
  const html = await current("index.html"), oldHtml = baseline("index.html");
  assert.equal(segment(html, '<section id="collectionScreen"', '<nav class="top-nav"').trimEnd(),
    segment(oldHtml, '<section id="collectionScreen"', '<nav class="top-nav"').trimEnd());
  // Auth entry artwork, SDK configuration, photo controls and bindings remain.
  assert.equal(segment(html, '<div id="authScreen"', '<section id="nookScreen"'),
    segment(oldHtml, '<div id="authScreen"', '<section id="nookScreen"'));
  const script = await current("script.js"), oldScript = baseline("script.js");
  for (const marker of ["window.createClub =", "window.joinClubFromInput =",
    "window.saveReaderProfileDraft =", "window.openBookModal =", "window.closeBookModal ="]) {
    const extract = source => {
      const start = source.indexOf(marker);
      assert.ok(start >= 0, `Missing existing handler ${marker}`);
      return source.slice(start, source.indexOf("\n};", start) + 3);
    };
    assert.equal(extract(script), extract(oldScript), `${marker} changed`);
  }
});
