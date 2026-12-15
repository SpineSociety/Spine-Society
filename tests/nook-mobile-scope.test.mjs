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
        .replaceAll("text-shadow: 0 1px 5px rgba(9, 6, 5, .4);", "text-shadow: 0 1px 6px rgba(9, 6, 5, .62);")
        .replace("text-shadow: 0 2px 10px rgba(9, 6, 5, .42), 0 1px 2px rgba(9, 6, 5, .32);",
          "text-shadow: 0 2px 12px rgba(9, 6, 5, .64), 0 1px 2px rgba(9, 6, 5, .5);")
        .replace("text-shadow: 0 1px 6px rgba(9, 6, 5, .45);", "text-shadow: 0 1px 7px rgba(9, 6, 5, .66);");
    }
    assert.equal(actual, baseline(path), `${path} changed outside the approved dock behavior`);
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
  // Living Nook finalization: the welcome, bell, Reading Journey, and
  // relocating Circle invitations/management to the Lounge are the only
  // intended Nook markup changes.
  const currentNook = segment(html, '<section id="nookScreen"', '<section id="societyLoungeScreen"')
    .replace(/\s*<article class="society-lounge-portal"[\s\S]*?<\/article>/, "")
    .replace(/\s*<div class="nook-notifications">[\s\S]*?<\/div>\s*<\/div>\n(?=\s*<\/header>)/, "\n")
    .replace(/\s*<section id="nookJourney"[\s\S]*?<\/section>\n/, "\n");
  const approvedNook = segment(oldHtml, '<section id="nookScreen"', '<section id="collectionScreen"')
    .replace('<h1 id="phase4b1-nook-title">Welcome to<br /><em>your Nook.</em></h1>',
      '<h1 id="phase4b1-nook-title">Welcome back, <br /><em id="nookReaderName">Reader</em></h1>')
    .replace("Rain at the window. A story within reach. Stay awhile.", "A story within reach. Stay awhile.")
    .replace(/\s*<p class="phase4b1-nook-greeting living-nook-greeting">[\s\S]*?<\/p>/, "")
    .replace(/\s*<button\s+type="button"\s+class="nook-create-join-btn"[\s\S]*?<\/button>/, "")
    .replace(/\s*<div id="nookCircleForm"[\s\S]*?<div id="circleAccessStatus"[^>]*><\/div>\s*<\/div>\s*<\/div>/, "")
    .replace(/\s*<div id="circleInvitationInbox"[^>]*><\/div>/, "")
    .replace(/\s*<div id="circleLeaveStatus"[^>]*><\/div>/, "")
    .replace(/\s*<div class="nook-circle-count"><span id="clubCount"[^>]*><\/span><\/div>/, "")
    .replace(/\s*<div id="clubList"><p class="status">Loading circles\.\.\.<\/p><\/div>/, "");
  assert.equal(currentNook, approvedNook);
  assert.match(html, /A LITTLE ROOM OF YOUR OWN|A little room of your own/);
  assert.doesNotMatch(segment(html, '<section id="nookScreen"', '<section id="societyLoungeScreen"'), /rain/i);
  assert.match(segment(html, '<section id="societyLoungeScreen"', '</section>\n\n<section'),
    /id="societyLoungeCircleToggle"/);
  assert.match(html, /<section id="societyLoungeScreen"[\s\S]*id="nookCircleForm"/);
  assert.match(segment(html, '<section id="nookScreen"', '<section id="societyLoungeScreen"'),
    /class="society-lounge-portal"/);
  assert.equal(segment(html, '<nav id="mainNav"', '</nav>'), segment(oldHtml, '<nav id="mainNav"', '</nav>'));
  // Auth entry artwork, SDK configuration, photo controls and bindings remain.
  assert.equal(segment(html, '<div id="authScreen"', '<section id="nookScreen"')
      .replace('<div id="nookAtmosphere" class="nook-atmosphere" aria-hidden="true"></div>\n', ""),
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
    /selectedDiscoveryBookId = selectedDiscoveryBookId === book\.id \? null : book\.id/);
  assert.equal(
    currentBookModal.slice(0, bookmarkBranchStart) + currentBookModal.slice(collectionModalStart + 1),
    openBookModal(oldScript),
    "Existing My Collection book details changed outside the Discovery Record branch"
  );
});
