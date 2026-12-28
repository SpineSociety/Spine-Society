import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("..", import.meta.url);
const baseline = path => execFileSync("git", ["show", `392409ffad1cc836a2aa9b191dc8f1cf655df71e:${path}`], {
  cwd: root, encoding: "utf8",
});
const current = path => readFile(new URL(path, root), "utf8");
const segment = (source, from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
const stripCircleDiagnostics = source => source
  .replace(/^\s*if \(!isFriendshipPermissionDenied\(error\)\) circleDiagnostic\([^;\n]*\);\n/gm, "")
  .replace(/^\s*if \(!isFriendshipPermissionDenied\(error\)\) \{\n\s*circleDiagnostic\([^;]*;\n\s*\}\n/gm, "")
  .replace(/^\s*circleDiagnostic\([^;\n]*\);\n/gm, "");

test("shared dock changes leave Nook and Reader behavior unchanged outside the mobile inset", async () => {
  for (const path of [
    "styles.css", "shelf-controls.css", "reader-host.css", "golden-view.mjs", "approved-room-source.txt",
    "library-restoration.css", "living-nook.css",
    "personal-library-session.mjs", "shelf-layout.mjs", "reader-profile-editor.mjs",
    "reader-profile-data.mjs", "reader-profile-photo.mjs", "security-utils.mjs",
  ]) {
    let actual = await current(path);
    if (path === "library-restoration.css") {
      actual = actual
        .replace("scroll-padding-bottom: calc(116px + env(safe-area-inset-bottom, 0px));", "scroll-padding-bottom: 20px;")
        .replace(
          "padding-bottom: calc(116px + env(safe-area-inset-bottom, 0px)) !important;",
          "padding-bottom: 22px !important;"
        );
    }
    if (path === "living-nook.css") {
      actual = actual
        .replaceAll(", #clubScreen.active, #marginaliaScreen.active", "")
        .replaceAll(", #societyLoungeScreen.active", "")
        .replaceAll("#societyLoungeCircleForm", "#nookCircleForm");
    }
    let expected = baseline(path);
    if (path === "styles.css") {
      // Safari and Home Screen now share one cover rendering, so only this
      // standalone-only override is removed from the baseline.
      expected = expected.replace(
        /\/\* =+\n   HOME SCREEN COVER — FINAL\n=+ \*\/\n\.home-screen-app \.society-cover-image \{[^}]*\}\n/,
        "",
      );
    }
    assert.equal(actual, expected, `${path} changed outside the approved dock behavior`);
  }
  const rules = JSON.parse(await current("rules/reader-release-1-1-2-rtdb-rules.json"));
  const oldRules = JSON.parse(await currentFromGit("rules/reader-release-1-1-2-rtdb-rules.json"));
  assert.deepEqual(rules.rules.users.$uid.shelfArrangementV1, oldRules.rules.users.$uid.shelfArrangementV1);
  assert.ok(rules.rules.users.$uid.shelfArrangementV2);
  assert.deepEqual(rules.rules.users.$uid.library, oldRules.rules.users.$uid.library);
});

async function currentFromGit(path) {
  return execFileSync("git", ["show", `392409ffad1cc836a2aa9b191dc8f1cf655df71e:${path}`], {
    cwd: root, encoding: "utf8",
  });
}

test("the approved Nook and main navigation remain unchanged beyond its Society Lounge entrance", async () => {
  const html = await current("index.html"), oldHtml = baseline("index.html");
  const currentNook = segment(html, '<section id="nookScreen"', '<section id="societyLoungeScreen"');
  const baselineNook = segment(oldHtml, '<section id="nookScreen"', '<section id="collectionScreen"');
  const currentBeforeCircles = currentNook.slice(0, currentNook.indexOf('<section class="nook-circles-section'));
  const baselineBeforeCircles = baselineNook.slice(0, baselineNook.indexOf('<section class="nook-circles-section'));
  assert.equal(currentBeforeCircles, baselineBeforeCircles,
    "Preserve the existing welcome, reading, artwork, and bookshelf content above Your Circles.");
  assert.match(currentNook, /<p class="living-nook-kicker">Read together<\/p>/);
  assert.match(currentNook, /<h2 id="nook-circles-title">Your Circles<\/h2>/);
  assert.match(currentNook, /<p class="nook-section-subtitle">Small company for good stories\.<\/p>/);
  assert.match(currentNook, /id="societyLoungeCircleCount"/);
  assert.match(currentNook, /id="societyLoungeInvitationCount"/);
  assert.match(currentNook, /id="societyLoungeEnterButton"[^>]*>Enter the Lounge/);
  assert.doesNotMatch(currentNook, /nook-create-join-btn|societyLoungeCircleForm|circleInvitationInbox/);
  const lounge = segment(html, '<section id="societyLoungeScreen"', '<header id="libraryV4Masthead"');
  assert.match(lounge, /id="societyLoungeCircleToggle"[^>]*>[\s\S]*?Create or join/);
  assert.match(lounge, /id="societyLoungeCircleForm"/);
  assert.match(lounge, /id="circleInvitationInbox"/);
  assert.equal(segment(html, '<nav id="mainNav"', '</nav>'), segment(oldHtml, '<nav id="mainNav"', '</nav>'));
  // Auth entry artwork, SDK configuration, photo controls and bindings remain.
  assert.equal(segment(html, '<div id="authScreen"', '<section id="nookScreen"'),
    segment(oldHtml, '<div id="authScreen"', '<section id="nookScreen"'));
  assert.match(html, /id="phase3g-collection-title">My Library/);
  assert.match(html, /data-library-view="collection"/);
  assert.match(html, /data-library-view="bookmarks"/);
  assert.doesNotMatch(segment(html, '<nav id="mainNav"', '</nav>'), /My Library/);
  const integrationCss = await current("my-library-integration.css");
  assert.match(integrationCss, /#collectionScreen/);
  assert.match(integrationCss, /#nookScreen #nookCollectionShelf/);
  assert.doesNotMatch(integrationCss, /#mainNav/);
  const script = await current("script.js"), oldScript = baseline("script.js");
  for (const marker of ["window.createClub =", "window.joinClubFromInput =",
    "window.saveReaderProfileDraft =", "window.closeBookModal ="]) {
    const extract = source => {
      const start = source.indexOf(marker);
      assert.ok(start >= 0, `Missing existing handler ${marker}`);
      return source.slice(start, source.indexOf("\n};", start) + 3);
    };
    assert.equal(
      stripCircleDiagnostics(extract(script)),
      stripCircleDiagnostics(extract(oldScript)),
      `${marker} changed outside temporary Circle diagnostics`,
    );
  }
  const openBookModal = source => {
    const start = source.indexOf("window.openBookModal =");
    assert.ok(start >= 0, "Missing book details handler");
    return source.slice(start, source.indexOf("\n};", start) + 3);
  };
  const currentBookModal = openBookModal(script);
  const bookmarkBranchStart = currentBookModal.indexOf("  if (isBookmark) {");
  const collectionModalStart = currentBookModal.indexOf("\n  const isCollectionBook =", bookmarkBranchStart);
  assert.ok(bookmarkBranchStart >= 0 && collectionModalStart > bookmarkBranchStart,
    "Expected the Discovery Record branch before the existing book modal");
  assert.match(currentBookModal.slice(bookmarkBranchStart, collectionModalStart),
    /openDiscoveryRecord\(book\.id\)/);
  assert.equal(
    currentBookModal.slice(0, bookmarkBranchStart) + currentBookModal.slice(collectionModalStart + 1),
    openBookModal(oldScript),
    "Existing My Collection book details changed outside the Discovery Record branch"
  );
});
