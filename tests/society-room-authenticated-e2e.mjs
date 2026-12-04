import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, resolve, sep } from "node:path";
import { pause, root, startBrowser } from "./helpers/local-browser.mjs";

const projectId = "demo-spine-society-circle-e2e";
const authOrigin = "http://127.0.0.1:31998";
const databaseHost = "127.0.0.1";
const databasePort = 31999;
const circleId = "v2_society_e2e_fixture";
const currentRead = {
  title: "A Rainy-Day Reading",
  author: "Fictional Author",
  lengthType: "pages",
  lengthCount: 300,
  setAt: 100,
  startedAt: 101,
};
const readKey = "title:a rainy-day reading|author:fictional author";
const mime = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const require = createRequire(new URL(
  "../../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json",
  import.meta.url,
));
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const { ref, set, get } = require("firebase/database");

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Local Auth Emulator returned ${response.status}: ${JSON.stringify(payload)}`);
  }
  return payload;
}

async function createVerifiedUser(email, displayName) {
  const query = `?key=demo-api-key`;
  const created = await postJson(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signUp${query}`,
    { email, password: "fictional-test-password-82", returnSecureToken: true },
  );
  await postJson(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:update${query}`,
    { idToken: created.idToken, displayName, returnSecureToken: true },
  );
  await postJson(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:sendOobCode${query}`,
    { requestType: "VERIFY_EMAIL", idToken: created.idToken },
  );
  const oobResponse = await fetch(`${authOrigin}/emulator/v1/projects/${projectId}/oobCodes`);
  const oobPayload = await oobResponse.json();
  const oobCode = oobPayload.oobCodes?.find(entry => entry.email === email)?.oobCode;
  assert.ok(oobCode, "The Auth Emulator should issue a local email-verification code.");
  const verified = await postJson(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:update${query}`,
    { oobCode, returnSecureToken: true },
  );
  assert.equal(verified.emailVerified, true, "The Auth Emulator must verify each fictional test account.");
  return { uid: created.localId, email, displayName };
}

function userRecord(user, clubRole) {
  return {
    email: user.email,
    username: user.displayName.replace(/\s+/g, ""),
    displayName: user.displayName,
    avatar: "📚",
    readerProfile: { biography: "", currentlyReadingBookId: "" },
    library: {
      "preserved-personal-book": {
        title: "A Personal Story Kept Safe",
        author: "Fictional Author",
        status: "In Progress",
      },
    },
    bookmarks: {
      "preserved-personal-bookmark": {
        title: "A Separate Personal Bookmark",
        status: "Want to Read",
      },
    },
    clubs: { [circleId]: { role: clubRole } },
  };
}

function waitForBrowser(browser, expression, label, timeoutMs = 15000) {
  const started = Date.now();
  return (async () => {
    while (Date.now() - started < timeoutMs) {
      if (await browser.evaluate(expression)) return;
      await pause(100);
    }
    let state = {};
    try {
      state = await browser.evaluate(`({
        toast: document.getElementById("toast")?.textContent,
        activeScreen: document.querySelector(".screen.active")?.id,
        dialogOpen: document.getElementById("societyExperienceDialog")?.open,
        dialogTitle: document.getElementById("societyExperienceDialogTitle")?.textContent,
        circleVisible: !document.getElementById("societyCircleExperience")?.hidden,
        topThreads: Array.from(document.querySelectorAll(".cr-thread-text")).map(node => node.textContent).slice(-3)
      })`);
    } catch {}
    throw new Error(`Timed out waiting for ${label}; browser state=${JSON.stringify(state)}`);
  })();
}

async function setField(browser, selector, value) {
  await browser.evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)});
    if (!field) throw new Error("Missing field: " + ${JSON.stringify(selector)});
    field.value = ${JSON.stringify(String(value))};
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
}

async function click(browser, selector) {
  const clicked = await browser.evaluate(`(() => {
    const target = document.querySelector(${JSON.stringify(selector)});
    if (!target) return false;
    target.click();
    return true;
  })()`);
  assert.equal(clicked, true, `Expected a clickable control: ${selector}`);
}

function waitForSelector(browser, selector, label) {
  return waitForBrowser(
    browser,
    `document.querySelector(${JSON.stringify(selector)}) !== null`,
    label,
  );
}

async function waitForDatabaseValue(database, path, predicate, label, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = (await get(ref(database, path))).val();
    if (predicate(value)) return value;
    await pause(100);
  }
  throw new Error(`Timed out waiting for ${label} in the emulator database`);
}

async function submit(browser, selector) {
  const submitted = await browser.evaluate(`(() => {
    const form = document.querySelector(${JSON.stringify(selector)});
    if (!form) return false;
    form.requestSubmit();
    return true;
  })()`);
  assert.equal(submitted, true, `Expected a form: ${selector}`);
}

function startStaticServer() {
  const server = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url, "http://127.0.0.1").pathname;
      const relative = pathname === "/" ? "index.html" : `.${decodeURIComponent(pathname)}`;
      const file = resolve(root, relative);
      if (!file.startsWith(`${root}${sep}`)) {
        response.writeHead(403).end();
        return;
      }
      const body = await readFile(file);
      response.writeHead(200, {
        "content-type": mime[extname(file)] || "application/octet-stream",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolveServer, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolveServer(server));
  });
}

async function openAs(user, { expectCircle = true } = {}) {
  const browser = await startBrowser(390, 844, { externalNetwork: true });
  try {
    await browser.send("Network.enable");
    await browser.send("Network.setBlockedURLs", {
      urls: [
        "https://*.firebaseio.com/*",
        "https://*.firebasedatabase.app/*",
        "https://*.firebaseapp.com/*",
        "https://identitytoolkit.googleapis.com/*",
        "https://securetoken.googleapis.com/*",
      ],
    });
    await browser.send("Page.navigate", { url: `${baseUrl}/?firebaseEmulator=1` });
    await waitForBrowser(browser, `document.readyState === "complete"`, "the local app");
    await browser.evaluate(`document.getElementById("societyEntranceButton").click()`);
    await pause(1200);
    await setField(browser, "#loginEmail", user.email);
    await setField(browser, "#loginPassword", "fictional-test-password-82");
    await browser.evaluate("window.loginWithEmail()");
    await waitForBrowser(
      browser,
      `document.getElementById("mainApp").style.display === "block"`,
      `${user.displayName}'s authenticated app`,
    );
    if (expectCircle) {
      await waitForBrowser(
        browser,
        `document.querySelector("#societyLoungeCircleList [data-circle-id]") !== null`,
        `${user.displayName}'s private Circle card`,
      );
    } else {
      await waitForBrowser(
        browser,
        `document.getElementById("societyLoungeCircleCount").textContent === "0"`,
        "the empty Society Lounge for a nonmember",
      );
    }
    await click(browser, ".society-lounge-enter");
    await waitForBrowser(
      browser,
      `document.querySelector("#societyLoungeScreen").classList.contains("active")`,
      "the Society Lounge",
    );
    if (expectCircle) {
      await click(browser, `#societyLoungeCircleList [data-circle-id="${circleId}"]`);
      await waitForBrowser(
        browser,
        `!document.getElementById("societyCircleExperience").hidden &&
         document.querySelector(".cr-room-heading h1")?.textContent === "The Rainy Chapter Circle"`,
        `${user.displayName}'s authorized Circle room`,
      );
    }
    return browser;
  } catch (error) {
    let diagnostics = {};
    try {
      diagnostics = await browser.evaluate(`({
        readyState: document.readyState,
        loginFunction: typeof window.loginWithEmail,
        emailDisabled: document.getElementById("loginEmail")?.disabled,
        authScreenDisplay: document.getElementById("authScreen")?.style.display,
        mainAppDisplay: document.getElementById("mainApp")?.style.display,
        toast: document.getElementById("toast")?.textContent,
        loungeCount: document.getElementById("societyLoungeCircleCount")?.textContent,
        bodyText: document.body.innerText.slice(0, 1200)
      })`);
    } catch {}
    await browser.close();
    throw new Error(`${error.message}; browser diagnostics=${JSON.stringify(diagnostics)}; exceptions=${JSON.stringify(browser.exceptions)}`);
  }
}

const rules = await readFile(
  new URL("../rules/reader-release-1-2-society-room-candidate.json", import.meta.url),
  "utf8",
);
const environment = await initializeTestEnvironment({
  projectId,
  database: { host: databaseHost, port: databasePort, rules },
});
const server = await startStaticServer();
const baseUrl = `http://127.0.0.1:${server.address().port}`;
let ownerBrowser;
let memberBrowser;
let outsiderBrowser;

try {
  await environment.clearDatabase();
  const [owner, member, outsider] = await Promise.all([
    createVerifiedUser("owner@society-e2e.test", "Fictional Owner"),
    createVerifiedUser("member@society-e2e.test", "Fictional Member"),
    createVerifiedUser("outsider@society-e2e.test", "Fictional Visitor"),
  ]);
  const finishedBookId = "fictional-finished-book";
  const futureMeetingId = "fictional-existing-meeting";
  await environment.withSecurityRulesDisabled(async context => {
    const database = context.database();
    await set(ref(database, `users/${owner.uid}`), userRecord(owner, "owner"));
    await set(ref(database, `users/${member.uid}`), userRecord(member, "member"));
    await set(ref(database, `users/${outsider.uid}`), {
      ...userRecord(outsider, "visitor"),
      clubs: { [circleId]: { role: "forged-index-only" } },
    });
    await set(ref(database, `readerCirclesV2/${circleId}`), {
      schemaVersion: 2,
      name: "The Rainy Chapter Circle",
      createdAt: 100,
      creationRequestId: "society-e2e-request-001",
      authority: { ownerUid: owner.uid, creationRequestId: "society-e2e-request-001" },
      access: {
        ownerUid: owner.uid,
        members: {
          [owner.uid]: { role: "owner", joinedAt: 100 },
          [member.uid]: { role: "member", joinedAt: 100 },
        },
      },
      collection: {
        "fictional-current-book": {
          title: currentRead.title,
          author: currentRead.author,
        },
      },
      nextRead: currentRead,
      booksRead: {
        [finishedBookId]: {
          title: "The Lantern We Remember",
          author: "M. Fiction",
          startedAt: 200,
          finishedAt: 300,
          finishedBy: owner.uid,
        },
      },
      discussion: {
        "fictional-prior-discussion": {
          message: "We remembered the quiet final chapter.",
          authorId: member.uid,
          authorAlias: member.displayName,
          bookTitle: "The Lantern We Remember",
          createdAt: 250,
        },
      },
      featuredVolume: { currentGoal: "Chapters 1–5", goalTarget: 12 },
      societyRoom: {
        bookmarks: {
          [owner.uid]: {
            unit: "page", value: 60, total: 300, percent: 20, readKey, updatedAt: 300,
          },
          [member.uid]: {
            unit: "page", value: 120, total: 300, percent: 40, readKey, updatedAt: 301,
          },
        },
        nominations: {
          "fictional-nomination-existing": {
            title: "The Orchard After Rain",
            author: "E. Story",
            nominatedBy: member.uid,
            nominatedByName: member.displayName,
            note: "A fictional quiet novel for our next gathering.",
            createdAt: 320,
          },
        },
        votes: {},
        selections: {},
        nextSharedRead: null,
        archiveNotes: {},
        archiveDiscussions: {},
        meetings: {
          [futureMeetingId]: {
            details: {
              title: "A Chapter by the Window",
              place: "The Society Lounge",
              startsAt: Date.now() + 86400000,
              createdAt: 350,
              createdBy: owner.uid,
            },
            attendance: {},
          },
        },
      },
    });
  });

  ownerBrowser = await openAs(owner);
  const ownerProgress = await ownerBrowser.evaluate(
    `document.querySelector(".cr-progress-shared")?.getAttribute("aria-valuenow")`,
  );
  assert.equal(ownerProgress, "30", "Shared progress averages participating members.");
  assert.equal(
    await ownerBrowser.evaluate(`document.querySelector(".cr-meeting-create") !== null`),
    true,
    "The Circle owner can access meeting scheduling.",
  );

  await click(ownerBrowser, '[data-action="open-bookmark"]');
  await waitForSelector(ownerBrowser, '#societyExperienceDialog form[data-society-form="bookmark"]', "the bookmark editor");
  await setField(ownerBrowser, "#societyBookmarkUnit", "page");
  await setField(ownerBrowser, "#societyBookmarkValue", "150");
  await setField(ownerBrowser, "#societyBookmarkTotal", "300");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="bookmark"]');
  await waitForBrowser(ownerBrowser, `document.querySelector(".cr-progress-shared")?.getAttribute("aria-valuenow") === "45"`, "shared progress after the owner's bookmark update");
  const ownerDb = environment.authenticatedContext(owner.uid, { email_verified: true }).database();
  let stored = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/bookmarks/${owner.uid}`))).val();
  assert.equal(stored.value, 150);
  assert.equal(stored.percent, 50);

  await setField(ownerBrowser, "#societyCircleDiscussionInput", "The first authenticated browser note.");
  await submit(ownerBrowser, '.cr-note-form[data-society-form="discussion"]');
  const discussions = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/discussion`,
    value => Object.values(value || {}).some(item => item.message === "The first authenticated browser note."),
    "the new Circle discussion",
  );
  assert.ok(Object.values(discussions).some(item => item.message === "The first authenticated browser note."));
  await waitForBrowser(ownerBrowser, `Array.from(document.querySelectorAll(".cr-thread-text")).some(node => node.textContent.includes("authenticated browser note"))`, "the saved Circle discussion");

  await click(ownerBrowser, '[data-action="open-nomination"]');
  await setField(ownerBrowser, "#societyNominationTitle", "A Fictional Garden of Stars");
  await setField(ownerBrowser, "#societyNominationAuthor", "N. Imaginative");
  await setField(ownerBrowser, "#societyNominationNote", "A browser-tested nomination.");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="nomination"]');
  await waitForBrowser(ownerBrowser, `Array.from(document.querySelectorAll(".cr-spine-title")).some(node => node.textContent === "A Fictional Garden of Stars")`, "the new nomination on the shelf");
  let nominations = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/nominations`))).val();
  const createdNominationId = Object.keys(nominations)
    .find(id => nominations[id].title === "A Fictional Garden of Stars");
  assert.ok(createdNominationId, "The nomination is stored in this Circle.");
  await click(ownerBrowser, `[data-action="nomination-record"][data-record-id="${createdNominationId}"]`);
  await click(ownerBrowser, '#societyExperienceDialog [data-action="toggle-vote"]');
  await waitForBrowser(ownerBrowser, `!document.getElementById("societyExperienceDialog").open`, "the vote confirmation");
  await waitForBrowser(ownerBrowser, `document.querySelector('[data-action="toggle-vote"][data-record-id="${createdNominationId}"]')?.getAttribute("aria-pressed") === "true"`, "the saved vote");
  const nominationVotes = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/votes/${createdNominationId}`))).val();
  assert.equal(nominationVotes?.[owner.uid], true);

  await click(ownerBrowser, '[data-action="draw-book"]');
  await click(ownerBrowser, '#societyExperienceDialog [data-action="confirm-draw"]');
  await waitForBrowser(ownerBrowser, `document.querySelector(".cr-next-read") !== null`, "the queued next shared read");
  const queuedRead = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/nextSharedRead`))).val();
  const stillCurrentRead = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/nextRead`))).val();
  assert.ok(queuedRead);
  assert.equal(stillCurrentRead.title, currentRead.title, "Drawing does not replace the current read.");

  await click(ownerBrowser, `[data-action="archive-record"][data-record-id="${finishedBookId}"]`);
  await waitForSelector(ownerBrowser, "#societyArchiveReflection", "the archive memory record");
  await click(ownerBrowser, '#societyExperienceDialog [data-action="memory-rating"][data-rating="4"]');
  await setField(ownerBrowser, "#societyArchiveReflection", "The rain-soaked ending stayed with me.");
  await setField(ownerBrowser, "#societyArchiveFavorite", "Our conversation about the lantern.");
  await setField(ownerBrowser, "#societyArchiveMilestone", "Our first shared book.");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="archive-reflection"]');
  await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/societyRoom/archiveNotes/${finishedBookId}/${owner.uid}`,
    value => value?.reflection === "The rain-soaked ending stayed with me.",
    "the saved archive reflection",
  );
  stored = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/archiveNotes/${finishedBookId}/${owner.uid}`))).val();
  assert.equal(stored.reflection, "The rain-soaked ending stayed with me.");
  assert.equal(stored.favoriteMemory, "Our conversation about the lantern.");
  assert.equal(stored.milestone, "Our first shared book.");
  const archiveRatings = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/finishedBookRatings/The Lantern We Remember`))).val();
  assert.equal(archiveRatings?.[owner.uid]?.rating, 4);
  await setField(ownerBrowser, "#societyArchiveDiscussion", "We still talk about the lamp-lit ending.");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="archive-discussion"]');
  const archiveDiscussions = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/societyRoom/archiveDiscussions/${finishedBookId}`,
    value => Object.values(value || {}).some(item => item.authorUid === owner.uid),
    "the saved shared archive memory",
  );
  assert.ok(Object.values(archiveDiscussions || {}).some(item => item.authorUid === owner.uid));

  await click(ownerBrowser, '[data-action="create-meeting"]');
  await setField(ownerBrowser, "#societyMeetingTitle", "A Fictional E2E Gathering");
  await setField(ownerBrowser, "#societyMeetingPlace", "The Emulator Reading Room");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="meeting"]');
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyExperienceDialog").open === false`,
    "the saved Circle meeting",
  );
  const meetings = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/societyRoom/meetings`,
    value => Object.values(value || {}).some(item => item.details?.title === "A Fictional E2E Gathering"),
    "the owner-created Circle meeting",
  );
  assert.ok(Object.values(meetings).some(item => item.details?.title === "A Fictional E2E Gathering"));

  memberBrowser = await openAs(member);
  assert.equal(
    await memberBrowser.evaluate(`document.querySelector(".cr-meeting-create") === null`),
    true,
    "A Circle member does not receive the owner-only meeting control.",
  );
  assert.equal(
    await memberBrowser.evaluate(`document.querySelector(".cr-bookmark-update")?.textContent.trim()`),
    "Update my bookmark",
    "Members receive one self-service bookmark control, not controls for other readers.",
  );
  await click(memberBrowser, '[data-action="open-bookmark"]');
  await setField(memberBrowser, "#societyBookmarkUnit", "page");
  await setField(memberBrowser, "#societyBookmarkValue", "180");
  await setField(memberBrowser, "#societyBookmarkTotal", "300");
  await submit(memberBrowser, '#societyExperienceDialog form[data-society-form="bookmark"]');
  const memberDb = environment.authenticatedContext(member.uid, { email_verified: true }).database();
  await waitForBrowser(memberBrowser, `document.querySelector(".cr-progress-shared")?.getAttribute("aria-valuenow") === "55"`, "both readers' updated shared progress");
  const ownerBookmark = (await get(ref(memberDb, `readerCirclesV2/${circleId}/societyRoom/bookmarks/${owner.uid}`))).val();
  const memberBookmark = (await get(ref(memberDb, `readerCirclesV2/${circleId}/societyRoom/bookmarks/${member.uid}`))).val();
  assert.equal(ownerBookmark.value, 150, "The member flow leaves the owner's bookmark unchanged.");
  assert.equal(memberBookmark.value, 180);
  await click(memberBrowser, `[data-action="toggle-meeting-attendance"][data-meeting-id="${futureMeetingId}"]`);
  await waitForBrowser(memberBrowser, `document.querySelector('[data-action="toggle-meeting-attendance"][data-meeting-id="${futureMeetingId}"]')?.getAttribute("aria-pressed") === "true"`, "the member's meeting RSVP");
  const attendance = (await get(ref(memberDb, `readerCirclesV2/${circleId}/societyRoom/meetings/${futureMeetingId}/attendance`))).val();
  assert.equal(attendance?.[member.uid], true);

  outsiderBrowser = await openAs(outsider, { expectCircle: false });
  assert.equal(
    await outsiderBrowser.evaluate(`document.querySelector("#societyLoungeCircleList [data-circle-id]") === null`),
    true,
    "A forged per-user Circle index must not make a private Circle appear or open.",
  );
  assert.equal(
    await outsiderBrowser.evaluate(`(async () => await window.openClubRoom(${JSON.stringify(circleId)}))()`),
    false,
    "A nonmember cannot open a private Circle by calling its route directly.",
  );
  const ownerPersonalLibrary = (await get(ref(ownerDb, `users/${owner.uid}/library`))).val();
  const ownerPersonalBookmarks = (await get(ref(ownerDb, `users/${owner.uid}/bookmarks`))).val();
  assert.equal(ownerPersonalLibrary["preserved-personal-book"].title, "A Personal Story Kept Safe");
  assert.equal(ownerPersonalBookmarks["preserved-personal-bookmark"].title, "A Separate Personal Bookmark");
  assert.equal(
    (await get(ref(ownerDb, `readerCirclesV2/${circleId}/collection/fictional-current-book`))).val().title,
    currentRead.title,
    "Existing Circle collection data remains unchanged.",
  );

  console.log("Authenticated Society Circle browser E2E passed against Auth and Realtime Database emulators: verified owner/member sign-in, private Circle entry, shared progress, self-only bookmarks, discussion, nomination, voting, draw queue, archive rating/reflection/memory, owner-only meeting creation, member RSVP, and existing-data preservation.");
} finally {
  await Promise.all([ownerBrowser, memberBrowser, outsiderBrowser]
    .filter(Boolean)
    .map(browser => browser.close()));
  server.close();
  await environment.cleanup();
}
