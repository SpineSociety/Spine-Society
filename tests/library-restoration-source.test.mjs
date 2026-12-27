import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [html, script, shelves, css, integrationCss, model, drag, rules, screenshotFixture, screenshotRunner, wallAsset, lampAsset, walnutAsset] = await Promise.all([
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../script.js", import.meta.url), "utf8"),
  readFile(new URL("../personal-shelves.mjs", import.meta.url), "utf8"),
  readFile(new URL("../library-restoration.css", import.meta.url), "utf8"),
  readFile(new URL("../my-library-integration.css", import.meta.url), "utf8"),
  readFile(new URL("../library-arrangement-model.mjs", import.meta.url), "utf8"),
  readFile(new URL("../library-v4-drag.mjs", import.meta.url), "utf8"),
  readFile(new URL("../rules/reader-release-1-1-2-rtdb-rules.json", import.meta.url), "utf8"),
  readFile(new URL("./library-screenshot-fixture.mjs", import.meta.url), "utf8"),
  readFile(new URL("./capture-library-screenshots.mjs", import.meta.url), "utf8"),
  readFile(new URL("../assets/grand-collectors-room-wall-v2.jpg", import.meta.url)),
  readFile(new URL("../assets/grand-collectors-brass-light-v2.webp", import.meta.url)),
  readFile(new URL("../assets/alcove-wall-panel-v2.jpg", import.meta.url)),
]);

test("Living Nook keeps the approved sections without demo controls or separate Dog-Eared card", () => {
  const nook = html.slice(html.indexOf('id="nookScreen"'), html.indexOf('id="collectionScreen"'));
  const order = [
    "phase4b1-brandbar",
    "phase4b1-nook-intro",
    "phase4b1-nook-home",
    "nook-circles-section",
  ].map((marker) => nook.indexOf(marker));
  assert.ok(order.every((index) => index >= 0));
  assert.deepEqual(order, [...order].sort((left, right) => left - right));
  assert.match(nook, /Welcome to<br \/><em>your Nook\.<\/em>/);
  assert.match(nook, /My Collection/);
  assert.match(nook, /id="nookCollectionShelf"/);
  assert.match(nook, /showScreen\('collection'\)/);
  assert.match(script, /nook\.insertBefore\(section, home\)/);
  assert.match(script, /const visibleBooks = currentLibraryBooks;/);
  assert.match(shelves, /const firstOccupiedShelf/);
  assert.match(shelves, /booksOnFirstShelf[\s\S]*?placementStyles\(node, book\.id, currentScene, previewView\)/);
  assert.match(script, /fitNookShelfPreview/);
  assert.doesNotMatch(nook, /Demo records|Fictional|RecordControl/);
  assert.doesNotMatch(nook, /nookDogEaredShelf|Dog-Eared Pages/);
});

test("My Collection and Dog-Eared Pages use two shared library tabs", () => {
  const tabNavigations = [...html.matchAll(/<nav class="phase3g-collection-tabs[^"]*"[\s\S]*?<\/nav>/g)]
    .map(([navigation]) => navigation);
  assert.equal(tabNavigations.length, 1);
  for (const navigation of tabNavigations) {
    assert.equal((navigation.match(/data-library-view=/g) || []).length, 2);
    assert.match(navigation, /My Collection/);
    assert.match(navigation, /Dog-Eared Pages/);
  }
  assert.match(html, /id="phase4d-library-subtitle">A personal catalogue, in its own quiet corner\./);
  assert.match(html, /id="phase4d-library-eyebrow" class="gcv4-eyebrow"/);
  assert.match(html, /id="phase4d-library-page-title" class="phase4d-library-page-title" hidden>Dog-Eared Pages<\/h1>/);
  assert.match(html, /id="discoveryRecordDialog" class="dr-dialog"/);
  assert.match(html, /id="phase3g-bookmark-count"[^>]*>0<\/span>/);
  assert.match(script, /Stories discovered in the libraries of others\./);
  assert.match(script, /A RECORD OF WHAT WE FIND/);
  assert.match(script, /count\.textContent = String\(currentBookmarkBooks\.length\)/);
  assert.match(html, /id="collectionPane"/);
  assert.match(html, /id="bookmarksScreen" class="phase4d-discovery antiquarian-room-mode"[^>]*hidden/);
  assert.match(script, /activeScreenName = libraryView \? "collection" : screenName/);
  assert.match(html, /id="phase3g-book-count" class="phase3g-count-pill(?: [^"]*)?"/);
  assert.match(script, /totalCount\.textContent = `\$\{currentLibraryBooks\.length\}/);
  assert.match(html, /id="librarySearchInput"[^>]*type="search"/);
  assert.match(html, /data-filter="In Progress"/);
  assert.match(html, /data-filter="Completed"/);
  assert.match(script, /window\.showLibraryView/);
});

test("My Library retains the approved Victorian room, brass light, and walnut materials", () => {
  assert.match(html, /my-library-integration\.css/);
  assert.match(html, /my-library-antique-light[^>]*><img src="assets\/grand-collectors-brass-light-v2\.webp"/);
  assert.match(integrationCss, /#mainApp:has\(#collectionScreen\.active\)[\s\S]*grand-collectors-room-wall-v2\.jpg/);
  assert.match(integrationCss, /alcove-wall-panel-v2\.jpg/);
  assert.ok(wallAsset.length > 0 && lampAsset.length > 0 && walnutAsset.length > 0);
});

test("shelf menus switch Browse and Arrange, and Done exits without changing saved behavior", () => {
  assert.match(shelves, /addModeAction\("Browse", false\)/);
  assert.match(shelves, /addModeAction\("Arrange", true\)/);
  assert.match(shelves, /rename\.textContent = "Rename shelf"/);
  assert.match(shelves, /doneButton\.textContent = "Done"/);
  assert.match(shelves, /setCollectionMode\(view, false\)/);
  assert.doesNotMatch(shelves, /modeGroup\.className = "personal-shelf-mode-group"/);
  assert.match(shelves, /saveArrangement\(capturedUid, next, capturedSession\)/);
  assert.match(shelves, /personal-shelf-row-scroll/);
  assert.match(integrationCss, /personal-shelf-menu-actions/);
  assert.match(integrationCss, /personal-shelf-done/);
  assert.match(integrationCss, /max-width: calc\(100% - 104px\)/);
  assert.match(integrationCss, /padding-top: 16px/);
  assert.match(integrationCss, /my-library-antique-light \{ margin-bottom:24px; \}/);
  assert.match(integrationCss, /grid-template-columns:minmax\(0,1fr\) minmax\(94px,112px\) minmax\(72px,78px\)/);
  assert.match(integrationCss, /\.gcv4-stage > \.gcv4-button \{ grid-row:2; grid-column:3/);
  assert.match(shelves, /renderV4Spine\(book, horizontal\)/);
  assert.match(shelves, /Lean left/);
  assert.match(shelves, /Stack selected/);
  assert.match(shelves, /createApprovedDrag/);
  assert.match(drag, /requestAnimationFrame\(edgeScroll\)/);
  assert.match(drag, /setTimeout\(\(\) =>/);
  assert.match(drag, /drag\.autoHorizontal/);
  assert.match(drag, /elementFromPoint/);
  assert.match(shelves, /prepareLegacyRecovery/);
  assert.match(shelves, /prepareDerivedRecovery/);
  assert.match(shelves, /Save reviewed V2 copy/);
  assert.match(shelves, /ArrowUp/);
  assert.match(model, /MAX_STACK_BOOKS = approved\.MAX_STACK_BOOKS/);
  assert.match(model, /approved\.setPreviewOrientation/);
  assert.match(script, /users\/\$\{owner\}\/shelfArrangementV2/);
  assert.match(script, /users\/\$\{uid\}\/shelfArrangementV1/);
  const rulesObject = JSON.parse(rules);
  assert.match(rulesObject.rules.users.$uid.shelfArrangementV1[".read"], /auth\.uid === \$uid/);
  assert.match(rulesObject.rules.users.$uid.shelfArrangementV1[".write"], /email_verified === true/);
  assert.match(rulesObject.rules.users.$uid.shelfArrangementV2[".write"], /email_verified === true/);
  assert.match(screenshotRunner, /"nook-lower"/);
  assert.match(screenshotRunner, /"collection-shelf"/);
  assert.match(screenshotRunner, /"collection-shelf-next"/);
  assert.match(screenshotFixture, /phase4b1-nook-room-card/);
  assert.match(screenshotFixture, /target\.getBoundingClientRect\(\)\.top/);
  assert.match(screenshotFixture, /viewport\.scrollTop = Math\.max\(0, viewport\.scrollHeight - viewport\.clientHeight\)/);
  assert.match(screenshotFixture, /viewport\.scrollLeft = Math\.min\(maxScroll, viewport\.clientWidth\)/);
  assert.match(css, /--shelf-walnut|#68452c/);
});

test("Phone layouts keep the dock outside content and Dog-Eared titles face forward", () => {
  assert.match(css, /#bookmarksScreen #bookmarksList \.library-spine-title/);
  assert.match(css, /#bookmarksScreen #bookmarksList \.library-spine-author/);
  assert.match(css, /text-align: center/);
  assert.match(css, /writing-mode: horizontal-tb/);
  assert.match(css, /\.phone-frame:has\(#mainApp\[style\*="block"\] #nookScreen\.active\)/);
  assert.match(css, /position: relative !important/);
  assert.match(css, /padding: 0 16px !important/);
  assert.match(css, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
});

test("long bookshelf titles stay on their covers and remain complete in book details", () => {
  assert.match(script, /Array\.from\(String\(book\.title \|\| ""\)\)\.length > 22/);
  assert.match(script, /class="library-spine-title\$\{titleClass\}"/);
  assert.match(css, /#collectionScreen \.library-spine-title--long \{[^}]*width: calc\(var\(--book-height, 196px\) - 24px\);[^}]*font-size: 9px;/s);
  assert.match(script, /onclick="openBookModal\(\$\{escapeInlineJson\(book\.id\)\}, \$\{escapeInlineJson\(source\)\}\)"/);
  assert.match(script, /<h2>\$\{escapeHTML\(book\.title \|\| "Untitled Book"\)\}<\/h2>/);
});
