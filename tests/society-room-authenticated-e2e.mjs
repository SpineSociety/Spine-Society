import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, resolve, sep } from "node:path";
import { pause, root, startBrowser } from "./helpers/local-browser.mjs";
import { readCircleWithVerifiedTokenRefresh } from "../circle-auth-read.mjs";

const projectId = "demo-spine-society-circle-e2e";
const authPort = Number(process.env.SOCIETY_E2E_AUTH_PORT || 31998);
const authOrigin = `http://127.0.0.1:${authPort}`;
const databaseHost = "127.0.0.1";
const databasePort = Number(process.env.SOCIETY_E2E_DATABASE_PORT || 31999);
const e2eRunId = `${Date.now().toString(36)}-${process.pid}`;
const circleId = "v2_society_e2e_fixture";
const secondCircleId = "v2_society_e2e_second_fixture";
const minimalCircleId = "v2_society_e2e_minimal_fixture";
const annualGoalYear = String(new Date().getFullYear());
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
const rulesPackage = [
  resolve(root, "../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json"),
  resolve(root, "../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json"),
  resolve(root, "../../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json"),
].find(existsSync);
if (!rulesPackage) throw new Error("The local rules-test dependencies are not installed in this workspace.");
const require = createRequire(rulesPackage);
const { initializeTestEnvironment, assertFails, assertSucceeds } =
  require("@firebase/rules-unit-testing");
const { ref, set, get, remove } = require("firebase/database");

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

function userRecord(user, clubRole, withPhoto = false) {
  return {
    email: user.email,
    username: user.displayName.replace(/\s+/g, ""),
    displayName: user.displayName,
    avatar: withPhoto ? "photo" : "📚",
    ...(withPhoto
      ? { avatarPhoto: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/v1sAAAAASUVORK5CYII=" }
      : {}),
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
    clubs: {
      [circleId]: { role: clubRole },
      ...(clubRole === "owner" ? { [secondCircleId]: { role: "owner" } } : {}),
    },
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
        dialogText: document.getElementById("societyExperienceDialogContent")?.textContent?.slice(0, 500),
        circleVisible: !document.getElementById("societyCircleExperience")?.hidden,
        readerButtons: Array.from(document.querySelectorAll('[data-action="reader-profile"]'))
          .map(node => node.getAttribute("aria-label")),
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

async function clickText(browser, selector, text) {
  const clicked = await browser.evaluate(`(() => {
    const target = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find(node => node.textContent.trim() === ${JSON.stringify(text)});
    if (!target) return false;
    target.click();
    return true;
  })()`);
  assert.equal(clicked, true, `Expected a control labeled: ${text}`);
}

async function clickCircleFateFrame(browser, selector) {
  const clicked = await browser.evaluate(`(() => {
    const frameDocument = window.document.getElementById("circleOfFateFrame")?.contentDocument;
    const target = frameDocument?.querySelector(${JSON.stringify(selector)});
    target?.click();
    return Boolean(target);
  })()`);
  assert.equal(clicked, true, `Expected a Circle of Fate control: ${selector}`);
}

async function setCircleFateField(browser, selector, value) {
  const updated = await browser.evaluate(`(() => {
    const frameDocument = window.document.getElementById("circleOfFateFrame")?.contentDocument;
    const field = frameDocument?.querySelector(${JSON.stringify(selector)});
    if (!field) return false;
    field.value = ${JSON.stringify(String(value))};
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`);
  assert.equal(updated, true, `Expected a Circle of Fate filter: ${selector}`);
}

async function getCircleFateSnapshot(browser) {
  return browser.evaluate(`(() => {
    const frameDocument = window.document.getElementById("circleOfFateFrame")?.contentDocument;
    if (!frameDocument) return null;
    return {
      eligibleCount: frameDocument.getElementById("eligible-count")?.textContent || "",
      shuffleDisabled: frameDocument.getElementById("shuffle")?.disabled,
      eligibleBookIds: [...new Set(
        [...frameDocument.querySelectorAll("#bookshelf .book")].map(node => node.dataset.bookId)
      )]
    };
  })()`);
}

function waitForCircleFateFrame(browser, expression, label, timeoutMs = 20000) {
  return waitForBrowser(
    browser,
    `(() => {
      const document = window.document.getElementById("circleOfFateFrame")?.contentDocument;
      return Boolean(document && (${expression}));
    })()`,
    label,
    timeoutMs,
  );
}

function waitForSelector(browser, selector, label) {
  return waitForBrowser(
    browser,
    `document.querySelector(${JSON.stringify(selector)}) !== null`,
    label,
  );
}

function waitForVisibleSocietyDialog(browser, selector, label) {
  return waitForBrowser(
    browser,
    `(() => {
      const dialog = document.getElementById("societyExperienceDialog");
      const field = dialog?.querySelector(${JSON.stringify(selector)});
      const dialogRect = dialog?.getBoundingClientRect();
      const fieldRect = field?.getBoundingClientRect();
      return Boolean(dialog?.open && getComputedStyle(dialog).display !== "none" &&
        dialogRect?.width > 0 && dialogRect?.height > 0 &&
        fieldRect?.width > 0 && fieldRect?.height > 0);
    })()`,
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
  const archiveState = ownerBrowser ? await ownerBrowser.evaluate(`({
    open: document.getElementById("societyExperienceDialog")?.open,
    reflection: document.getElementById("societyArchiveReflection")?.value,
    favorite: document.getElementById("societyArchiveFavorite")?.value,
    milestone: document.getElementById("societyArchiveMilestone")?.value,
    toast: document.getElementById("toast")?.textContent,
    activeScreen: document.querySelector(".screen.active")?.id
  })`) : {};
  throw new Error(`Timed out waiting for ${label} in the emulator database; fictional browser state=${JSON.stringify(archiveState)}`);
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

function replaceExactly(source, before, after, label) {
  if (!source.includes(before)) {
    throw new Error(`The local E2E could not inject its emulator config at ${label}.`);
  }
  return source.replace(before, after);
}

function configureEmulatorScript(source) {
  let script = source;
  script = replaceExactly(
    script,
    "  getAuth,\n",
    "  getAuth,\n  connectAuthEmulator,\n",
    "Firebase Auth import",
  );
  script = replaceExactly(
    script,
    "  getDatabase,\n",
    "  getDatabase,\n  connectDatabaseEmulator,\n",
    "Firebase Database import",
  );
  script = replaceExactly(
    script,
    "const firebaseConfig = productionFirebaseConfig;",
    `const firebaseConfig = {
  apiKey: "demo-api-key",
  authDomain: "localhost",
  databaseURL: "http://127.0.0.1:${databasePort}/?ns=demo-spine-society-circle-e2e",
  projectId: "demo-spine-society-circle-e2e",
  storageBucket: "demo.local",
  appId: "1:000000000000:web:000000000000000000000000"
};`,
    "Firebase config selection",
  );
  script = replaceExactly(
    script,
    "const auth = getAuth(app);",
    `const auth = getAuth(app);
connectAuthEmulator(auth, "http://127.0.0.1:${authPort}", { disableWarnings: true });`,
    "Firebase Auth initialization",
  );
  script = replaceExactly(
    script,
    "const database = getDatabase(app);",
    `const database = getDatabase(app);
connectDatabaseEmulator(database, "127.0.0.1", ${databasePort});`,
    "Realtime Database initialization",
  );
  return script;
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
      const fileBody = await readFile(file);
      const body = pathname === "/script.js"
        ? Buffer.from(configureEmulatorScript(fileBody.toString("utf8")))
        : fileBody;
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
    await browser.send("Page.navigate", { url: `${baseUrl}/` });
    await waitForBrowser(browser, `document.readyState === "complete"`, "the local app");
    await waitForBrowser(
      browser,
      `typeof window.loginWithEmail === "function"`,
      "the app's interactive scripts",
    );
    await browser.evaluate(`document.getElementById("societyEntranceButton").click()`);
    await waitForBrowser(
      browser,
      `document.getElementById("societyEntrance").style.display === "none"`,
      "the Society entrance opening",
    );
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
  new URL("../rules/reader-release-1-4-unified-nominations-candidate.json", import.meta.url),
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
    createVerifiedUser(`owner-${e2eRunId}@society-e2e.test`, "Fictional Owner"),
    createVerifiedUser(`member-${e2eRunId}@society-e2e.test`, "Fictional Member"),
    createVerifiedUser(`outsider-${e2eRunId}@society-e2e.test`, "Fictional Visitor"),
  ]);
  const finishedBookId = "fictional-finished-book";
  const futureMeetingId = "fictional-existing-meeting";
  await environment.withSecurityRulesDisabled(async context => {
    const database = context.database();
    await set(ref(database, `users/${owner.uid}`), userRecord(owner, "owner"));
    await set(ref(database, `users/${member.uid}`), userRecord(member, "member", true));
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
        requests: {
          [outsider.uid]: {
            status: "approved",
            requestedAt: 309,
            invitationId: "fictional-invitation-001",
          },
        },
      },
      collection: {
        "fictional-current-book": {
          title: currentRead.title,
          author: currentRead.author,
          status: "In Progress",
        },
        "fictional-fate-book-one": {
          title: "The Glass Compass",
          author: "M. Fiction",
          addedBy: owner.uid,
          status: "Want to Read",
        },
        "fictional-fate-book-two": {
          title: "The Quiet Map",
          author: "A. Story",
          addedBy: owner.uid,
          status: "Want to Read",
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
        "fictional-discussion-edit-target": {
          message: "This post cannot be edited.",
          authorId: member.uid,
          createdAt: 251,
        },
        "fictional-discussion-owner-delete": {
          message: "The Owner may remove a reply-free post.",
          authorId: member.uid,
          createdAt: 252,
        },
        "fictional-discussion-with-replies": {
          message: "A post with a reply cannot be removed.",
          authorId: member.uid,
          createdAt: 253,
          replies: {
            "fictional-existing-reply": {
              message: "This reply remains part of the thread.",
              authorId: owner.uid,
              createdAt: 254,
            },
          },
        },
        "fictional-owner-discussion": {
          message: "Members cannot remove another author's post.",
          authorId: owner.uid,
          createdAt: 255,
        },
      },
      featuredVolume: {
        currentGoal: "Chapters 1–5",
        goalTarget: 12,
        checkins: {
          [member.uid]: {
            checkedIn: true,
            checkedInAt: 150,
            displayName: member.displayName,
          },
        },
      },
      rituals: {
        activeRitualId: null,
        suggestions: {
          [member.uid]: {
            "fictional-suggestion-001": {
              authorUid: member.uid,
              type: "sunday-bookmark",
              prompt: "What small detail made you pause?",
              createdAt: 330,
              status: "pending",
            },
          },
        },
      },
      societyRoom: {
        bookmarks: {
          [owner.uid]: {
            unit: "page", value: 60, total: 300, percent: 20, readKey, updatedAt: 300,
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
    await set(ref(database, `readerCirclesV2/${secondCircleId}`), {
      schemaVersion: 2,
      name: "The Second Fictional Circle",
      createdAt: 101,
      creationRequestId: "society-e2e-request-002",
      authority: { ownerUid: owner.uid, creationRequestId: "society-e2e-request-002" },
      access: {
        ownerUid: owner.uid,
        members: { [owner.uid]: { role: "owner", joinedAt: 101 } },
      },
      collection: {},
      nextRead: null,
      booksRead: {},
      discussion: {},
      societyRoom: {
        bookmarks: {},
        nominations: {},
        votes: {},
        selections: {},
        nextSharedRead: null,
        archiveNotes: {},
        archiveDiscussions: {},
        meetings: {},
      },
    });
    await set(ref(database, `readerCirclesV2/${minimalCircleId}`), {
      schemaVersion: 2,
      name: "A Fictional New Circle",
      createdAt: 102,
      creationRequestId: "society-e2e-request-003",
      authority: { ownerUid: owner.uid, creationRequestId: "society-e2e-request-003" },
      access: {
        ownerUid: owner.uid,
        members: { [owner.uid]: { role: "owner", joinedAt: 102 } },
      },
    });
    await set(ref(database,
      `circleInvitations/${outsider.uid}/${circleId}/fictional-invitation-001`), {
      clubId: circleId,
      issuedBy: owner.uid,
      issuedAt: 310,
      status: "offered",
    });
  });

  ownerBrowser = await openAs(owner);
  const ownerDb = environment.authenticatedContext(owner.uid, { email_verified: true }).database();
  const memberSuggestionDb =
    environment.authenticatedContext(member.uid, { email_verified: true }).database();
  const outsiderSuggestionDb =
    environment.authenticatedContext(outsider.uid, { email_verified: true }).database();
  await assertFails(set(ref(memberSuggestionDb,
    `readerCirclesV2/${circleId}/discussion/fictional-discussion-edit-target`), {
    message: "A member attempted to edit an existing post.",
    authorId: member.uid,
    createdAt: 251,
  }), "Production policy allows discussion creation/deletion, not post edits.");
  await assertSucceeds(remove(ref(memberSuggestionDb,
    `readerCirclesV2/${circleId}/discussion/fictional-discussion-edit-target`)),
  "The verified author may delete their own post when no replies exist.");
  await assertSucceeds(remove(ref(ownerDb,
    `readerCirclesV2/${circleId}/discussion/fictional-discussion-owner-delete`)),
  "The verified Circle Owner may delete a reply-free member post.");
  await assertFails(remove(ref(memberSuggestionDb,
    `readerCirclesV2/${circleId}/discussion/fictional-discussion-with-replies`)),
  "Posts with replies remain protected from deletion.");
  await assertFails(remove(ref(memberSuggestionDb,
    `readerCirclesV2/${circleId}/discussion/fictional-owner-discussion`)),
  "Members cannot delete another author's post.");
  const suggestionRoot = `readerCirclesV2/${circleId}/rituals/suggestions`;
  await assertSucceeds(get(ref(ownerDb, suggestionRoot)),
    "The verified Circle Owner can read all private member suggestions.");
  await assertSucceeds(get(ref(memberSuggestionDb, `${suggestionRoot}/${member.uid}`)),
    "A verified member can read their own private suggestions.");
  await assertFails(get(ref(memberSuggestionDb, suggestionRoot)),
    "A member cannot enumerate other members' private suggestions.");
  await assertFails(get(ref(memberSuggestionDb, `${suggestionRoot}/${owner.uid}`)),
    "A member cannot read another member's private suggestion branch.");
  await assertFails(get(ref(outsiderSuggestionDb, suggestionRoot)),
    "A nonmember cannot read the Circle's private suggestions.");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("ritualOwnerSuggestions")?.hidden === false &&
     document.getElementById("ritualSuggestionList")?.textContent.includes("What small detail made you pause?")`,
    "the complete, owner-authorized private suggestion listener",
  );
  const unverifiedClaimDb = environment.authenticatedContext(owner.uid, {
    email_verified: false,
  }).database();
  await assert.rejects(
    get(ref(unverifiedClaimDb,
      `readerCirclesV2/${secondCircleId}/access/members/${owner.uid}`)),
    /permission denied/i,
    "A valid V2 owner record is still protected by the email_verified token claim.",
  );
  const verifiedMembership = await get(ref(ownerDb,
    `readerCirclesV2/${secondCircleId}/access/members/${owner.uid}`));
  assert.equal(verifiedMembership.val()?.role, "owner");
  let tokenReadCount = 0;
  let tokenRefreshCount = 0;
  const recoveredMembership = await readCircleWithVerifiedTokenRefresh({
    user: { uid: owner.uid },
    isCurrentUser: uid => uid === owner.uid,
    refreshAuth: async () => { tokenRefreshCount++; return true; },
    read: async () => get(ref(
      tokenReadCount++ === 0 ? unverifiedClaimDb : ownerDb,
      `readerCirclesV2/${secondCircleId}/access/members/${owner.uid}`,
    )),
  });
  assert.equal(recoveredMembership.val()?.role, "owner",
    "A refreshed verified claim restores the allowed read without changing Circle records.");
  assert.equal(tokenReadCount, 2);
  assert.equal(tokenRefreshCount, 1);
  assert.equal(
    await ownerBrowser.evaluate(`document.getElementById("societyLoungeCircleCount").textContent`),
    "2",
    "A live, confirmed membership appears in the Lounge count.",
  );
  await waitForBrowser(
    ownerBrowser,
    `document.querySelector('.cr-switch-wrap option[value="${secondCircleId}"]') !== null`,
    "the in-room Circle selector",
  );
  await ownerBrowser.evaluate(`(() => {
    const select = document.querySelector('[data-action="switch-circle"]');
    select.value = ${JSON.stringify(secondCircleId)};
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await waitForBrowser(
    ownerBrowser,
    `document.querySelector(".cr-room-heading h1")?.textContent === "The Second Fictional Circle"`,
    "switching to the other verified Circle",
  );
  await ownerBrowser.evaluate(`(() => {
    const select = document.querySelector('[data-action="switch-circle"]');
    select.value = ${JSON.stringify(circleId)};
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await waitForBrowser(
    ownerBrowser,
    `document.querySelector(".cr-room-heading h1")?.textContent === "The Rainy Chapter Circle"`,
    "switching back to the original Circle",
  );
  const readMinimalFixtureWithoutRules = () => environment.withSecurityRulesDisabled(
    async context => (await get(ref(context.database(),
      `readerCirclesV2/${minimalCircleId}`))).val(),
  );
  const minimalBefore = await readMinimalFixtureWithoutRules();
  const minimalOpened = await ownerBrowser.evaluate(
    `(async () => await window.openClubRoom(${JSON.stringify(minimalCircleId)}))()`,
  );
  assert.equal(minimalOpened, true,
    "An owner can open a schemaVersion 2 Circle with no reading-activity nodes.");
  await waitForBrowser(
    ownerBrowser,
    `document.querySelector(".cr-room-heading h1")?.textContent === "A Fictional New Circle"`,
    "opening a new empty Circle",
  );
  await pause(900);
  assert.equal(
    await ownerBrowser.evaluate(`document.querySelector(".screen.active")?.id`),
    "clubScreen",
    "Empty optional activity paths do not evict the owner from the Circle.",
  );
  assert.doesNotMatch(
    await ownerBrowser.evaluate(`document.getElementById("toast")?.textContent || ""`),
    /not available to this account/i,
  );
  assert.deepEqual(await readMinimalFixtureWithoutRules(), minimalBefore,
    "Opening an empty Circle does not write or initialize its records.");
  await ownerBrowser.evaluate(
    `(async () => await window.openClubRoom(${JSON.stringify(circleId)}))()`,
  );
  await waitForBrowser(
    ownerBrowser,
    `document.querySelector(".cr-room-heading h1")?.textContent === "The Rainy Chapter Circle"`,
    "returning from the empty Circle",
  );
  await ownerBrowser.evaluate(`window.__inviteArgs = null;
    window.copyCurrentClubInvite = async (...args) => { window.__inviteArgs = args; };`);
  await click(ownerBrowser, '[data-action="invite-reader"]');
  await waitForBrowser(ownerBrowser, `window.__inviteArgs?.[0] === ${JSON.stringify(circleId)}`,
    "the existing Circle invite action");
  assert.equal(await ownerBrowser.evaluate(`window.__inviteArgs[1]`), "The Rainy Chapter Circle");
  await click(ownerBrowser, '[data-action="reader-profile"][aria-label="View Fictional Owner\'s profile"]');
  await waitForBrowser(ownerBrowser,
    `document.querySelector("#societyExperienceDialogTitle")?.textContent === "Fictional Owner"`,
    "opening a Round Table member profile");
  await click(ownerBrowser, '#societyExperienceDialog [data-action="close-dialog"]');
  await waitForBrowser(ownerBrowser, `!document.getElementById("societyExperienceDialog").open`,
    "closing the reader profile");
  const ownerProgress = await ownerBrowser.evaluate(
    `document.querySelector(".cr-progress-shared")?.getAttribute("aria-valuenow")`,
  );
  assert.equal(ownerProgress, "10", "A Circle member without a bookmark contributes zero to shared progress.");
  await click(ownerBrowser, '[data-action="open-goal"]');
  await setField(ownerBrowser, "#societyReadingGoalTarget", "18");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="reading-goal"]');
  const annualGoalPath = `readerCirclesV2/${circleId}/societyRoom/annualGoals/${annualGoalYear}`;
  const savedAnnualGoal = await waitForDatabaseValue(
    ownerDb,
    annualGoalPath,
    value => value?.target === 18 && value?.updatedBy === owner.uid,
    "the annual Circle reading goal",
  );
  assert.equal(savedAnnualGoal.target, 18);
  await waitForBrowser(ownerBrowser, `document.querySelector(".cr-goal-value")?.textContent.includes("18")`,
    "the updated annual goal shown in the room");
  await ownerBrowser.evaluate(`window.showClubRoomTab("current")`);
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("currentPanel")?.classList.contains("active") &&
     document.getElementById("societyCircleExperience")?.hidden === true`,
    "the existing Circle goal tools",
  );
  await click(ownerBrowser, "#currentPanel .goal-details-btn");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("readingGoalModal")?.style.display === "flex"`,
    "the reading goal editor",
  );
  await clickText(ownerBrowser, "#readingGoalModal button", "Edit Goal");
  await setField(ownerBrowser, "#goalStartChapter", "2");
  await setField(ownerBrowser, "#goalEndChapter", "6");
  await clickText(ownerBrowser, "#readingGoalModal button", "Save Goal");
  await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/featuredVolume/currentGoal`,
    value => value === "Chapters 2–6",
    "the updated Circle reading goal",
  );
  assert.equal(
    (await get(ref(ownerDb, annualGoalPath))).val()?.target,
    18,
    "Editing a chapter goal does not overwrite the separate annual book target.",
  );
  assert.equal(
    (await get(ref(ownerDb, `readerCirclesV2/${circleId}/featuredVolume/checkins/${member.uid}`))).val()?.checkedIn,
    true,
    "Editing a goal preserves each member's separate check-in.",
  );
  await clickText(ownerBrowser, "#readingGoalModal button", "Close");
  await click(ownerBrowser, ".society-room-return");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "the Society Room after goal editing",
  );
  assert.equal(
    await ownerBrowser.evaluate(`document.querySelector(".cr-meeting-create") !== null`),
    true,
    "The Circle owner can access meeting scheduling.",
  );

  await click(ownerBrowser, '[data-action="open-bookmark"]');
  await waitForVisibleSocietyDialog(
    ownerBrowser,
    'form[data-society-form="bookmark"] #societyBookmarkValue',
    "the visible bookmark editor",
  );
  await setField(ownerBrowser, "#societyBookmarkUnit", "page");
  await setField(ownerBrowser, "#societyBookmarkValue", "150");
  await setField(ownerBrowser, "#societyBookmarkTotal", "300");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="bookmark"]');
  await waitForBrowser(ownerBrowser, `document.querySelector(".cr-progress-shared")?.getAttribute("aria-valuenow") === "25"`, "shared progress after the owner's bookmark update");
  let stored = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/bookmarks/${owner.uid}`))).val();
  assert.equal(stored.value, 150);
  assert.equal(stored.percent, 50);

  await ownerBrowser.send("Page.reload", { ignoreCache: true });
  await waitForBrowser(
    ownerBrowser,
    `document.readyState === "complete" &&
     document.getElementById("mainApp")?.style.display === "block" &&
     document.getElementById("societyLoungeCircleCount")?.textContent === "2"`,
    "the owner's saved Circle state after a page reload",
  );
  await waitForBrowser(
    ownerBrowser,
    `typeof window.loginWithEmail === "function"`,
    "the reloaded app's interactive scripts",
  );
  await click(ownerBrowser, "#societyEntranceButton");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyEntrance").style.display === "none"`,
    "the Society entrance opening after reload",
  );
  await click(ownerBrowser, ".society-lounge-enter");
  await waitForBrowser(
    ownerBrowser,
    `document.querySelector("#societyLoungeScreen").classList.contains("active")`,
    "the Lounge after reload",
  );
  await click(ownerBrowser, `#societyLoungeCircleList [data-circle-id="${circleId}"]`);
  await waitForBrowser(
    ownerBrowser,
    `document.querySelector(".cr-progress-shared")?.getAttribute("aria-valuenow") === "25" &&
     Array.from(document.querySelectorAll(".cr-member-row"))
       .some(row => row.textContent.includes("50%"))`,
    "persisted shared and personal bookmark progress after reload",
  );

  await setField(ownerBrowser, "#societyCircleDiscussionChapter", "Chapter 8");
  await setField(ownerBrowser, "#societyCircleDiscussionInput", "The first authenticated browser note.");
  await ownerBrowser.evaluate(`(() => {
    const checkbox = document.querySelector('.cr-note-form [name="spoiler"]');
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await submit(ownerBrowser, '.cr-note-form[data-society-form="discussion"]');
  const discussions = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/discussion`,
    value => Object.values(value || {}).some(item => item.message === "The first authenticated browser note."),
    "the new Circle discussion",
  );
  assert.ok(Object.values(discussions).some(item => item.message === "The first authenticated browser note."));
  const firstDiscussion = Object.values(discussions)
    .find(item => item.message === "The first authenticated browser note.");
  assert.equal(firstDiscussion.chapter, "Chapter 8");
  assert.equal(firstDiscussion.spoiler, true);
  assert.equal(firstDiscussion.bookTitle, currentRead.title);
  assert.equal(firstDiscussion.bookId, readKey);
  await waitForBrowser(ownerBrowser, `Array.from(document.querySelectorAll(".cr-thread-text")).some(node => node.textContent.includes("authenticated browser note"))`, "the saved Circle discussion");

  await click(ownerBrowser, '[data-action="open-nomination"]');
  await waitForVisibleSocietyDialog(
    ownerBrowser,
    "form[data-society-form=\"nomination\"] #societyNominationTitle",
    "the visible Society Shelf nomination form",
  );
  await setField(ownerBrowser, "#societyNominationTitle", "A Fictional Garden of Stars");
  await setField(ownerBrowser, "#societyNominationAuthor", "N. Imaginative");
  await setField(ownerBrowser, "#societyNominationNote", "A browser-tested nomination.");
  await setField(ownerBrowser, "#societyNominationGenre", "Literary Fiction");
  await setField(ownerBrowser, "#societyNominationShelf", "Want to Read");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="nomination"]');
  await waitForBrowser(ownerBrowser, `Array.from(document.querySelectorAll(".cr-spine-title")).some(node => node.textContent === "A Fictional Garden of Stars")`, "the new nomination on the shelf");
  let nominations = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/nominations`))).val();
  const createdNominationId = Object.keys(nominations)
    .find(id => nominations[id].title === "A Fictional Garden of Stars");
  assert.ok(createdNominationId, "The nomination is stored in this Circle.");
  assert.equal(nominations[createdNominationId].genre, "Literary Fiction");
  assert.equal(nominations[createdNominationId].shelf, "Want to Read");
  await click(ownerBrowser, `[data-action="nomination-record"][data-record-id="${createdNominationId}"]`);
  await click(ownerBrowser, '#societyExperienceDialog [data-action="toggle-vote"]');
  await waitForBrowser(ownerBrowser, `!document.getElementById("societyExperienceDialog").open`, "the vote confirmation");
  await waitForBrowser(ownerBrowser, `document.querySelector('[data-action="toggle-vote"][data-record-id="${createdNominationId}"]')?.getAttribute("aria-pressed") === "true"`, "the saved vote");
  const nominationVotes = (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/votes/${createdNominationId}`))).val();
  assert.equal(nominationVotes?.[owner.uid], true);

  await click(ownerBrowser, `[data-action="archive-record"][data-record-id="${finishedBookId}"]`);
  await waitForVisibleSocietyDialog(
    ownerBrowser,
    "#societyArchiveReflection",
    "the visible archive memory record",
  );
  // Reproduce a native close queued by the prior dialog after a new one opens.
  await ownerBrowser.evaluate(`document.getElementById("societyExperienceDialog").dispatchEvent(new Event("close"))`);
  await setField(ownerBrowser, "#societyArchivePersonalRating", "4.5");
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
  assert.equal(archiveRatings?.[owner.uid]?.rating, 4.5);
  await setField(ownerBrowser, "#societyArchiveDiscussion", "We still talk about the lamp-lit ending.");
  await submit(ownerBrowser, '#societyExperienceDialog form[data-society-form="archive-discussion"]');
  const archiveDiscussions = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/societyRoom/archiveDiscussions/${finishedBookId}`,
    value => Object.values(value || {}).some(item => item.authorUid === owner.uid),
    "the saved shared archive memory",
  );
  assert.ok(Object.values(archiveDiscussions || {}).some(item => item.authorUid === owner.uid));
  await click(ownerBrowser, '#societyExperienceDialog [data-action="close-dialog"]');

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
  await click(memberBrowser, `[data-action="nomination-record"][data-record-id="${createdNominationId}"]`);
  await click(memberBrowser, '#societyExperienceDialog [data-action="toggle-vote"]');
  await waitForBrowser(memberBrowser, `!document.getElementById("societyExperienceDialog").open`, "the member's vote confirmation");
  const votesFromBothReaders = await waitForDatabaseValue(
    memberSuggestionDb,
    `readerCirclesV2/${circleId}/societyRoom/votes/${createdNominationId}`,
    value => value?.[owner.uid] === true && value?.[member.uid] === true,
    "both members' persisted nomination votes",
  );
  assert.equal(votesFromBothReaders[owner.uid], true);
  assert.equal(votesFromBothReaders[member.uid], true);
  await waitForBrowser(
    memberBrowser,
    `document.querySelector(".cr-seat .cr-portrait img") !== null &&
     document.querySelector(".cr-member-row .cr-portrait img") !== null`,
    "the member's authorized profile photo",
  );
  assert.equal(
    await memberBrowser.evaluate(`document.querySelector(".cr-seat .cr-portrait img") !== null &&
      document.querySelector(".cr-member-row .cr-portrait img") !== null`),
    true,
    "An authorized member profile photo appears at the Round Table and on the member card.",
  );
  assert.equal(
    await memberBrowser.evaluate(`document.querySelector(".cr-meeting-create") === null`),
    true,
    "A Circle member does not receive the owner-only meeting control.",
  );
  await memberBrowser.evaluate(`window.showClubRoomTab("current")`);
  await waitForBrowser(
    memberBrowser,
    `document.getElementById("circleRitualsCard") !== null &&
     document.getElementById("ritualOwnerSuggestions")?.hidden === true`,
    "the member's private ritual suggestion form without the owner-only list",
  );
  await setField(
    memberBrowser,
    "#ritualSuggestionInput",
    "What image from this chapter stayed with you?",
  );
  await click(memberBrowser, "#circleRitualsCard .ritual-suggestion-form button");
  const memberSuggestions = await waitForDatabaseValue(
    memberSuggestionDb,
    `readerCirclesV2/${circleId}/rituals/suggestions/${member.uid}`,
    value => Object.values(value || {}).some(row =>
      row.prompt === "What image from this chapter stayed with you?" && row.status === "pending"),
    "the member's private ritual suggestion",
  );
  assert.ok(Object.values(memberSuggestions).some(row =>
    row.prompt === "What image from this chapter stayed with you?" && row.status === "pending"));
  await ownerBrowser.evaluate(`window.showClubRoomTab("current")`);
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("ritualOwnerSuggestions")?.hidden === false &&
     document.getElementById("ritualSuggestionList")?.textContent.includes("What image from this chapter stayed with you?")`,
    "the Owner's live view of the member's private suggestion",
  );
  const publishSuggestion = await ownerBrowser.evaluate(`(() => {
    const card = [...document.querySelectorAll("#ritualSuggestionList .ritual-suggestion")]
      .find(node => node.textContent.includes("What image from this chapter stayed with you?"));
    const button = [...(card?.querySelectorAll("button") || [])]
      .find(node => node.textContent.trim() === "Publish this prompt");
    button?.click();
    return Boolean(button);
  })()`);
  assert.equal(publishSuggestion, true, "Only the Owner can promote the suggestion to a ritual.");
  const activeRitualId = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/rituals/activeRitualId`,
    value => typeof value === "string",
    "the Owner-published ritual",
  );
  const publishedPrompt = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/rituals/prompts/${activeRitualId}`,
    value => value?.sourceSuggestionAuthorUid === member.uid,
    "the published prompt linked to its private suggestion",
  );
  assert.equal(publishedPrompt.prompt, "What image from this chapter stayed with you?");
  assert.equal(publishedPrompt.sourceSuggestionId.length >= 8, true);
  await waitForBrowser(
    memberBrowser,
    `document.getElementById("ritualActiveContent")?.textContent.includes("What image from this chapter stayed with you?") &&
     document.getElementById("ritualParticipation")?.hidden === false`,
    "the authorized member's active ritual",
  );
  assert.equal(
    await memberBrowser.evaluate(`document.getElementById("closeCircleRitualButton")?.hidden === true`),
    true,
    "A member cannot access the Owner-only ritual close control.",
  );
  await setField(memberBrowser, "#ritualResponseInput", "The lantern image stayed with me.");
  await click(memberBrowser, "#ritualResponseSaveButton");
  await waitForDatabaseValue(
    memberSuggestionDb,
    `readerCirclesV2/${circleId}/rituals/responses/${activeRitualId}/${member.uid}`,
    value => value?.text === "The lantern image stayed with me.",
    "the authorized member's private ritual response",
  );
  await click(ownerBrowser, "#closeCircleRitualButton");
  await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/rituals/activeRitualId`,
    value => value === null,
    "the Owner closing the active ritual",
  );
  await ownerBrowser.evaluate(`window.returnToSocietyRoom()`);
  await memberBrowser.evaluate(`window.returnToSocietyRoom()`);
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "returning to the Society Room after the ritual",
  );
  assert.equal(
    await memberBrowser.evaluate(`document.querySelector(".cr-goal-value")?.textContent.includes("18")`),
    true,
    "Every Circle member sees the saved annual book target.",
  );
  await waitForBrowser(
    memberBrowser,
    `document.querySelector(".cr-spoiler-hidden .cr-thread-text")?.hidden === true`,
    "a spoiler note hidden by default for another reader",
  );
  await click(memberBrowser, ".cr-spoiler-hidden [data-action='toggle-spoiler']");
  await waitForBrowser(
    memberBrowser,
    `document.querySelector(".cr-spoiler-hidden .cr-thread-text")?.hidden === false`,
    "revealing the spoiler note",
  );
  await click(memberBrowser, ".cr-spoiler-hidden [data-action='toggle-spoiler']");
  await waitForBrowser(
    memberBrowser,
    `document.querySelector(".cr-spoiler-hidden .cr-thread-text")?.hidden === true`,
    "hiding the spoiler note again",
  );
  const discussionPostId = await ownerBrowser.evaluate(`Array.from(
    document.querySelectorAll(".cr-thread[data-post-id]")
  ).find(node => node.textContent.includes("authenticated browser note"))?.dataset.postId`);
  assert.ok(discussionPostId, "The book-specific discussion has a stable thread ID.");
  await setField(
    memberBrowser,
    `.cr-reply-form[data-post-id="${discussionPostId}"] input[name="message"]`,
    "I noticed that detail too.",
  );
  await submit(memberBrowser, `.cr-reply-form[data-post-id="${discussionPostId}"]`);
  const savedReply = await waitForDatabaseValue(
    environment.authenticatedContext(member.uid, { email_verified: true }).database(),
    `readerCirclesV2/${circleId}/discussion/${discussionPostId}/replies`,
    value => Object.values(value || {}).some(reply => reply.message === "I noticed that detail too."),
    "the member’s threaded reply",
  );
  assert.ok(Object.values(savedReply).some(reply => reply.message === "I noticed that detail too."));
  await waitForBrowser(
    memberBrowser,
    `Array.from(document.querySelectorAll(".cr-replies"))
      .some(node => node.textContent.includes("I noticed that detail too."))`,
    "the persisted reply shown in the discussion thread",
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

  await click(memberBrowser, `[data-action="archive-record"][data-record-id="${finishedBookId}"]`);
  await waitForSelector(memberBrowser, "#societyArchivePersonalRating", "the member's archive rating controls");
  await setField(memberBrowser, "#societyArchivePersonalRating", "3.5");
  await setField(memberBrowser, "#societyArchiveReflection", "The last page made me pause.");
  await setField(memberBrowser, "#societyArchiveFavorite", "Reading together at the table.");
  await setField(memberBrowser, "#societyArchiveMilestone", "My first Circle archive note.");
  await submit(memberBrowser, '#societyExperienceDialog form[data-society-form="archive-reflection"]');
  await waitForDatabaseValue(
    memberDb,
    `readerCirclesV2/${circleId}/finishedBookRatings/The Lantern We Remember/${member.uid}`,
    value => value?.rating === 3.5,
    "the member's half-star archive rating",
  );
  await waitForDatabaseValue(
    memberDb,
    `readerCirclesV2/${circleId}/societyRoom/archiveNotes/${finishedBookId}/${member.uid}`,
    value => value?.reflection === "The last page made me pause.",
    "the member's personal archive reflection",
  );
  await waitForBrowser(
    ownerBrowser,
    `Array.from(document.querySelectorAll(".sa-archive-rating-meta"))
      .some(node => node.textContent.includes("4.0"))`,
    "the immediate collective-rating refresh in the other reader's room",
  );
  await click(ownerBrowser, `[data-action="archive-record"][data-record-id="${finishedBookId}"]`);
  await waitForBrowser(
    ownerBrowser,
    `document.querySelectorAll(".cr-archive-contribution").length === 2 &&
     Array.from(document.querySelectorAll(".cr-archive-contribution"))
       .some(node => node.textContent.includes("The last page made me pause."))`,
    "both readers' reflections and memories in the Society Archives",
  );
  await click(ownerBrowser, '#societyExperienceDialog [data-action="close-dialog"]');
  await click(memberBrowser, '#societyExperienceDialog [data-action="close-dialog"]');

  await ownerBrowser.evaluate(`window.showClubRoomTab("current")`);
  await click(ownerBrowser, '#currentPanel button[onclick="checkInForBook()"]');
  await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/featuredVolume/checkins/${owner.uid}`,
    value => value?.checkedIn === true,
    "the owner's reading-goal check-in",
  );
  await memberBrowser.evaluate(`window.showClubRoomTab("current")`);
  await click(memberBrowser, '#currentPanel button[onclick="checkInForBook()"]');
  await waitForDatabaseValue(
    memberDb,
    `readerCirclesV2/${circleId}/featuredVolume/checkins/${member.uid}`,
    value => value?.checkedIn === true,
    "the member's reading-goal check-in",
  );
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("finishedBookBtn")?.disabled === false`,
    "the owner-only completion control after both check-ins",
  );
  await ownerBrowser.evaluate("window.confirm = () => true");
  await click(ownerBrowser, "#finishedBookBtn");
  const completedBooks = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/booksRead`,
    value => Object.values(value || {}).some(book => book.title === currentRead.title && book.finishedBy === owner.uid),
    "the completed current read in the Circle archive",
  );
  const completedBook = Object.values(completedBooks).find(book => book.title === currentRead.title);
  assert.equal(completedBook.startedAt, currentRead.startedAt);
  assert.ok(completedBook.finishedAt > currentRead.startedAt);
  assert.equal(
    (await get(ref(ownerDb, `readerCirclesV2/${circleId}/nextRead`))).val(),
    null,
    "Completing the current read clears it from the current-read slot.",
  );
  assert.equal(
    (await get(ref(ownerDb, `readerCirclesV2/${circleId}/featuredVolume/checkins/${member.uid}`))).val()?.checkedIn,
    true,
    "Finishing a book does not erase another member's check-in.",
  );
  await click(ownerBrowser, ".society-room-return");
  await waitForBrowser(
    ownerBrowser,
    `Array.from(document.querySelectorAll('[data-action="archive-record"]'))
      .some(button => button.textContent.includes(${JSON.stringify(currentRead.title)})) &&
     document.querySelector('[data-action="start-next-read"]') === null`,
    "the completed archive entry with no queued Fate read yet",
  );
  await ownerBrowser.evaluate(`window.returnToSocietyRoom()`);
  await memberBrowser.evaluate(`window.returnToSocietyRoom()`);

  const fateRoot = `readerCirclesV2/${circleId}/societyRoom/circleOfFate`;
  await click(ownerBrowser, '[data-action="open-circle-fate"]');
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("circleOfFateScreen")?.classList.contains("active")`,
    "the Owner opening Circle of Fate",
  );
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#shuffle") !== null`,
    "the current integrated Circle of Fate interface",
  );
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("circleOfFateSetup")?.textContent.includes("Initialize defaults")`,
    "the Owner's explicit Circle of Fate setup",
  );
  await click(ownerBrowser, '#circleOfFateSetup [data-cf-action="initialize"]');
  const initializedPermissions = await waitForDatabaseValue(
    ownerDb,
    `${fateRoot}/permissions`,
    value => value?.nominateBooks === "allMembers" &&
      value?.shuffleBooks === "allMembers" &&
      value?.confirmNextRead === "ownerOnly" &&
      value?.reserveBooks === "ownerOnly",
    "the Owner-initialized Circle of Fate permission defaults",
  );
  assert.deepEqual(initializedPermissions, {
    nominateBooks: "allMembers",
    shuffleBooks: "allMembers",
    confirmNextRead: "ownerOnly",
    reserveBooks: "ownerOnly",
  });
  await clickCircleFateFrame(ownerBrowser, "#fate-settings");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("circleOfFateSettingsModal")?.hidden === false &&
     document.getElementById("circleOfFateSettingsForm")?.hidden === false`,
    "the Owner opening the actual Circle of Fate settings panel",
  );
  assert.deepEqual(
    await ownerBrowser.evaluate(`({
      nominate: document.getElementById("cfPermissionNominate")?.value,
      shuffle: document.getElementById("cfPermissionShuffle")?.value,
      confirm: document.getElementById("cfPermissionConfirm")?.value,
      reserve: document.getElementById("cfPermissionReserve")?.value
    })`),
    { nominate: "allMembers", shuffle: "allMembers", confirm: "ownerOnly", reserve: "ownerOnly" },
  );
  assert.equal(
    await ownerBrowser.evaluate(`Array.from(
      document.querySelectorAll("#circleOfFateSettingsForm select, #circleOfFateSettingsForm button")
    ).every(control => !control.disabled)`),
    true,
    "The Owner can edit Circle of Fate settings.",
  );
  await setField(ownerBrowser, "#cfPermissionShuffle", "ownerOnly");
  await submit(ownerBrowser, "#circleOfFateSettingsForm");
  await waitForDatabaseValue(
    ownerDb,
    `${fateRoot}/permissions`,
    value => value?.shuffleBooks === "ownerOnly",
    "the Owner's saved shuffle permission change",
  );
  await click(ownerBrowser, '#circleOfFateSettingsForm [data-cf-action="close-settings"]');

  await memberBrowser.evaluate(`window.returnToSocietyRoom()`);
  await waitForBrowser(
    memberBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "the member returning to the Society Shelf",
  );
  await click(memberBrowser, '[data-action="open-nomination"]');
  await waitForVisibleSocietyDialog(
    memberBrowser,
    'form[data-society-form="nomination"] #societyNominationTitle',
    "the member's current Society Shelf nomination form",
  );
  await setField(memberBrowser, "#societyNominationTitle", "The Glass Compass");
  await setField(memberBrowser, "#societyNominationAuthor", "M. Fiction");
  await setField(memberBrowser, "#societyNominationNote", "A fictional member nomination.");
  await setField(memberBrowser, "#societyNominationGenre", "Mystery");
  await setField(memberBrowser, "#societyNominationShelf", "Want to Read");
  await submit(memberBrowser, '#societyExperienceDialog form[data-society-form="nomination"]');
  const memberNominations = await waitForDatabaseValue(
    memberSuggestionDb,
    `readerCirclesV2/${circleId}/societyRoom/nominations`,
    value => Object.values(value || {}).some(item =>
      item.title === "The Glass Compass" && item.nominatedBy === member.uid),
    "the member's Society Shelf nomination",
  );
  const memberNominationId = Object.keys(memberNominations)
    .find(id => memberNominations[id].title === "The Glass Compass");
  assert.ok(memberNominationId);
  assert.equal(memberNominations[memberNominationId].genre, "Mystery");
  assert.equal(memberNominations[memberNominationId].shelf, "Want to Read");
  const memberBookId = `shared_${memberNominationId}`;

  await click(memberBrowser, '[data-action="open-circle-fate"]');
  await waitForBrowser(
    memberBrowser,
    `document.getElementById("circleOfFateScreen")?.classList.contains("active") &&
     document.getElementById("circleOfFateSettingsForm")?.hidden === false`,
    "the member opening the initialized Circle of Fate",
  );
  await waitForCircleFateFrame(
    memberBrowser,
    `document.querySelector("#shuffle")?.disabled === true &&
     document.getElementById("fate-settings")?.hidden === true`,
    "the member's restricted shuffle control and unavailable owner settings",
  );
  assert.equal(
    await memberBrowser.evaluate(`Array.from(
      document.querySelectorAll("#circleOfFateSettingsForm select")
    ).every(control => control.disabled) &&
     document.querySelector('#circleOfFateSettingsForm button[type="submit"]')?.disabled === true &&
     document.querySelector('#circleOfFateSettingsForm [data-cf-action="close-settings"]')?.disabled === false`),
    true,
    "A member can view but cannot change Circle of Fate permissions.",
  );

  await clickCircleFateFrame(ownerBrowser, "#fate-settings");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("circleOfFateSettingsModal")?.hidden === false`,
    "the Owner reopening Circle of Fate permissions",
  );
  await setField(ownerBrowser, "#cfPermissionShuffle", "allMembers");
  await submit(ownerBrowser, "#circleOfFateSettingsForm");
  await waitForDatabaseValue(
    ownerDb,
    `${fateRoot}/permissions`,
    value => value?.shuffleBooks === "allMembers",
    "the Owner restoring member shuffle access",
  );
  await click(ownerBrowser, '#circleOfFateSettingsForm [data-cf-action="close-settings"]');
  await waitForCircleFateFrame(
    memberBrowser,
    `document.querySelector("#shuffle")?.disabled === false`,
    "the updated member shuffle permission",
  );

  await setCircleFateField(memberBrowser, "#shelf-filter", "Want to Read");
  await setCircleFateField(memberBrowser, "#genre-filter", "Mystery");
  await waitForCircleFateFrame(
    memberBrowser,
    `document.querySelector("#eligible-count")?.textContent ===
      "1 eligible book · Want to Read · Mystery"`,
    "the exact Society Shelf filter result",
  );
  let memberFateSnapshot = await getCircleFateSnapshot(memberBrowser);
  assert.deepEqual(memberFateSnapshot.eligibleBookIds, [memberBookId]);
  await setCircleFateField(memberBrowser, "#genre-filter", "Romance");
  await waitForCircleFateFrame(
    memberBrowser,
    `document.querySelector("#eligible-count")?.textContent ===
      "0 eligible books · Want to Read · Romance" &&
     document.querySelector("#shuffle")?.disabled === true`,
    "the empty filtered shelf state",
  );
  await setCircleFateField(memberBrowser, "#genre-filter", "Mystery");
  await clickCircleFateFrame(memberBrowser, "#shuffle");
  await waitForCircleFateFrame(
    memberBrowser,
    `document.querySelector(".room")?.dataset.phase === "selected"`,
    "the member's animated selection from the filtered Society Shelf",
  );
  await clickCircleFateFrame(memberBrowser, '.book[aria-label^="Open "]');
  await waitForCircleFateFrame(
    memberBrowser,
    `document.querySelector("#book-modal")?.classList.contains("is-visible")`,
    "the member opening the selected hardcover",
  );
  await waitForCircleFateFrame(
    memberBrowser,
    `document.querySelector(".room")?.dataset.phase === "open" &&
     document.querySelector("#open-spread")?.hidden === false &&
     document.querySelector("#book-title")?.textContent === "The Glass Compass"`,
    "the current member-selected book and details",
  );
  assert.equal(
    await memberBrowser.evaluate(`document.getElementById("circleOfFateFrame")?.contentDocument
      ?.querySelector('[data-action="begin"]')?.disabled`),
    true,
    "A member cannot confirm the next read under the Owner Only default.",
  );
  assert.equal(
    await memberBrowser.evaluate(`document.getElementById("circleOfFateFrame")?.contentDocument
      ?.querySelector('[data-action="reserve"]')?.disabled`),
    true,
    "A member cannot reserve a book under the Owner Only default.",
  );
  const memberDraws = (await get(ref(memberSuggestionDb, `${fateRoot}/draws`))).val() || {};
  const memberDrawId = Object.keys(memberDraws)
    .find(id => memberDraws[id].bookId === memberBookId);
  assert.ok(memberDrawId, "The member's authenticated book draw is saved.");
  const memberDraw = memberDraws[memberDrawId];
  assert.equal(memberDraw.bookKey, "theglasscompass|m%2efiction");
  await assertFails(set(ref(memberSuggestionDb, `${fateRoot}/permissions`), {
    nominateBooks: "ownerOnly",
    shuffleBooks: "ownerOnly",
    confirmNextRead: "allMembers",
    reserveBooks: "allMembers",
  }), "A member cannot change Circle of Fate permissions.");
  await assertFails(set(ref(memberSuggestionDb, `${fateRoot}/draws/forged-book-key`), {
    ...memberDraw,
    bookKey: "forged|identity",
  }), "A modified client cannot forge a normalized book identity in a Fate draw.");
  await assertFails(set(ref(memberSuggestionDb, `${fateRoot}/bookClaims/${memberDraw.bookKey}`), {
    bookId: memberDraw.bookId,
    bookKey: memberDraw.bookKey,
    title: memberDraw.title,
    author: memberDraw.author,
    state: "selected",
    by: member.uid,
    at: Date.now(),
    drawId: memberDrawId,
  }), "A modified client cannot write a standalone book claim.");
  const memberReservation = { ...memberDraw };
  delete memberReservation.selectedBy;
  delete memberReservation.selectedAt;
  Object.assign(memberReservation, { reservedBy: member.uid, reservedAt: Date.now() });
  await assertFails(set(ref(memberSuggestionDb, `${fateRoot}/reservations/${memberBookId}`),
    memberReservation), "A member cannot reserve a book under the Owner Only default.");
  const memberConfirmRecord = { ...memberDraw };
  delete memberConfirmRecord.selectedBy;
  delete memberConfirmRecord.selectedAt;
  Object.assign(memberConfirmRecord, {
    sourceCircleOfFateDrawId: memberDrawId,
    setBy: member.uid,
    setAt: Date.now(),
  });
  await assertFails(set(ref(memberSuggestionDb, `readerCirclesV2/${circleId}/nextRead`),
    memberConfirmRecord), "A member cannot confirm the current read under the Owner Only default.");

  await clickCircleFateFrame(memberBrowser, "#back-circle");
  await waitForBrowser(
    memberBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "the member returning to the Society Room after the Fate draw",
  );
  await setCircleFateField(ownerBrowser, "#shelf-filter", "Want to Read");
  await setCircleFateField(ownerBrowser, "#genre-filter", "Mystery");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#eligible-count")?.textContent ===
      "1 eligible book · Want to Read · Mystery"`,
    "the Owner seeing the same uniquely eligible member nomination",
  );
  await clickCircleFateFrame(ownerBrowser, "#shuffle");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector(".room")?.dataset.phase === "selected"`,
    "the Owner's animated Society Shelf selection",
  );
  await clickCircleFateFrame(ownerBrowser, '.book[aria-label^="Open "]');
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector(".room")?.dataset.phase === "open" &&
     document.querySelector("#book-title")?.textContent === "The Glass Compass"`,
    "the Owner opening the member's nominated book",
  );
  const selectedBookSnapshot = await getCircleFateSnapshot(ownerBrowser);
  assert.deepEqual(selectedBookSnapshot.eligibleBookIds, [memberBookId]);
  const integratedPreviewState = await ownerBrowser.evaluate(`({
    activeScreen: document.querySelector(".screen.active")?.id,
    entranceDisplay: getComputedStyle(document.getElementById("societyEntrance")).display
  })`);
  assert.equal(integratedPreviewState.activeScreen, "circleOfFateScreen");
  assert.equal(integratedPreviewState.entranceDisplay, "none");
  await clickCircleFateFrame(ownerBrowser, '[data-action="begin"]');
  const selectedCurrentRead = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/nextRead`,
    value => value?.title === "The Glass Compass" &&
      typeof value?.sourceCircleOfFateDrawId === "string",
    "the Owner-confirmed Circle of Fate current read",
  );
  assert.equal(selectedCurrentRead.sourceNominationId, memberNominationId);
  const memberBookClaimPath = `${fateRoot}/bookClaims/${memberDraw.bookKey}`;
  const selectedClaim = await waitForDatabaseValue(
    ownerDb,
    memberBookClaimPath,
    value => value?.state === "selected" && value?.bookId === memberBookId,
    "the atomic normalized identity claim for the selected read",
  );
  assert.equal(selectedClaim.title, "The Glass Compass");
  await assertFails(remove(ref(memberSuggestionDb, memberBookClaimPath)),
    "A modified member client cannot remove the selected book claim.");
  await clickCircleFateFrame(ownerBrowser, "#back-circle");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "returning to the Society Shelf after selecting a read",
  );
  await click(ownerBrowser, '[data-action="open-circle-fate"]');
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#shuffle") !== null`,
    "refreshing Circle of Fate from the persisted current read",
  );
  await setCircleFateField(ownerBrowser, "#shelf-filter", "Want to Read");
  await setCircleFateField(ownerBrowser, "#genre-filter", "Mystery");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#eligible-count")?.textContent ===
      "0 eligible books · Want to Read · Mystery"`,
    "the selected book disappearing from eligible Fate filters",
  );

  await setCircleFateField(ownerBrowser, "#genre-filter", "Literary Fiction");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#eligible-count")?.textContent ===
      "1 eligible book · Want to Read · Literary Fiction"`,
    "the remaining Literary Fiction nomination",
  );
  await clickCircleFateFrame(ownerBrowser, "#shuffle");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector(".room")?.dataset.phase === "selected"`,
    "the second filtered Fate shuffle",
  );
  await clickCircleFateFrame(ownerBrowser, '.book[aria-label^="Open "]');
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector(".room")?.dataset.phase === "open" &&
     document.querySelector("#book-title")?.textContent === "A Fictional Garden of Stars"`,
    "the second Society Shelf nomination",
  );
  const reservedBookId = `shared_${createdNominationId}`;
  await clickCircleFateFrame(ownerBrowser, '[data-action="reserve"]');
  const fateReservation = await waitForDatabaseValue(
    ownerDb,
    `${fateRoot}/reservations/${reservedBookId}`,
    value => value?.reservedBy === owner.uid && value?.bookKey,
    "the Owner-only reservation of the second nomination",
  );
  assert.equal(fateReservation.title, "A Fictional Garden of Stars");
  const reservedClaim = await waitForDatabaseValue(
    ownerDb,
    `${fateRoot}/bookClaims/${fateReservation.bookKey}`,
    value => value?.state === "reserved" && value?.bookId === reservedBookId,
    "the matching reserved book claim",
  );
  assert.equal(reservedClaim.title, fateReservation.title);

  await clickCircleFateFrame(ownerBrowser, "#back-circle");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "returning from the Fate reservation to the Society Shelf",
  );
  await waitForSelector(
    ownerBrowser,
    `[data-action="release-fate-reservation"][data-book-id="${reservedBookId}"]`,
    "the current Society Shelf reservation release control",
  );
  await click(ownerBrowser, `[data-action="release-fate-reservation"][data-book-id="${reservedBookId}"]`);
  await waitForDatabaseValue(
    ownerDb,
    `${fateRoot}/reservations/${reservedBookId}`,
    value => value === null,
    "the released Fate reservation",
  );
  assert.equal(
    (await get(ref(ownerDb, `${fateRoot}/bookClaims/${fateReservation.bookKey}`))).val(),
    null,
    "Releasing a reservation clears its matching book claim.",
  );

  await click(ownerBrowser, '[data-action="open-circle-fate"]');
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#shuffle") !== null`,
    "reopening Circle of Fate after the reservation release",
  );
  await setCircleFateField(ownerBrowser, "#shelf-filter", "Want to Read");
  await setCircleFateField(ownerBrowser, "#genre-filter", "Literary Fiction");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#eligible-count")?.textContent ===
      "1 eligible book · Want to Read · Literary Fiction"`,
    "the released nomination returning to the eligible filter",
  );
  await clickCircleFateFrame(ownerBrowser, "#shuffle");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector(".room")?.dataset.phase === "selected"`,
    "the released book's second shuffle",
  );
  await clickCircleFateFrame(ownerBrowser, '.book[aria-label^="Open "]');
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector(".room")?.dataset.phase === "open" &&
     document.querySelector("#book-title")?.textContent === "A Fictional Garden of Stars"`,
    "opening the released book for confirmation",
  );
  await clickCircleFateFrame(ownerBrowser, '[data-action="begin"]');
  const fateQueue = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/societyRoom/nextSharedRead`,
    value => value?.title === "A Fictional Garden of Stars" &&
      value?.sourceNominationId === createdNominationId &&
      typeof value?.sourceCircleOfFateDrawId === "string",
    "the Owner-confirmed Fate selection queued behind the current read",
  );
  assert.equal(fateQueue.bookKey, fateReservation.bookKey);
  assert.equal(
    (await get(ref(ownerDb, `readerCirclesV2/${circleId}/nextRead`))).val().title,
    "The Glass Compass",
    "Queue confirmation does not replace the active shared read.",
  );
  await clickCircleFateFrame(ownerBrowser, "#back-circle");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "returning to the Society Room after queue confirmation",
  );
  await click(ownerBrowser, '[data-action="open-circle-fate"]');
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#shuffle") !== null`,
    "refreshing Fate eligibility after queue confirmation",
  );
  await setCircleFateField(ownerBrowser, "#shelf-filter", "Want to Read");
  await setCircleFateField(ownerBrowser, "#genre-filter", "Literary Fiction");
  await waitForCircleFateFrame(
    ownerBrowser,
    `document.querySelector("#eligible-count")?.textContent ===
      "0 eligible books · Want to Read · Literary Fiction"`,
    "the queued book being filtered out of future Fate selections",
  );
  await clickCircleFateFrame(ownerBrowser, "#back-circle");
  await waitForBrowser(
    ownerBrowser,
    `document.getElementById("societyCircleExperience")?.hidden === false`,
    "returning to the Society Room to finish the current Fate read",
  );
  await waitForSelector(ownerBrowser, '[data-action="finish-fate-read"]', "the current Fate-read completion control");
  await click(ownerBrowser, '[data-action="finish-fate-read"]');
  const finishedFateReads = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/booksRead`,
    value => Object.values(value || {}).some(book =>
      book.title === "The Glass Compass" && book.finishedBy === owner.uid),
    "the completed Society Shelf Fate read",
  );
  const finishedFateRead = Object.values(finishedFateReads)
    .find(book => book.title === "The Glass Compass");
  assert.equal(finishedFateRead.bookId, memberBookId);
  assert.equal(finishedFateRead.bookKey, memberDraw.bookKey);
  assert.equal(
    (await get(ref(ownerDb, memberBookClaimPath))).val()?.state,
    "finished",
    "Finishing a Fate read advances its normalized claim to finished.",
  );
  assert.equal((await get(ref(ownerDb, `readerCirclesV2/${circleId}/nextRead`))).val(), null);
  assert.equal(
    (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/nextSharedRead`))).val()?.title,
    "A Fictional Garden of Stars",
    "Finishing the current read preserves the queued next read.",
  );
  await waitForSelector(ownerBrowser, '[data-action="start-next-read"]', "the queued-read start control");
  await click(ownerBrowser, '[data-action="start-next-read"]');
  const nextFateRead = await waitForDatabaseValue(
    ownerDb,
    `readerCirclesV2/${circleId}/nextRead`,
    value => value?.title === "A Fictional Garden of Stars",
    "the explicitly started queued Fate read",
  );
  assert.equal(nextFateRead.bookKey, fateReservation.bookKey);
  assert.equal(
    (await get(ref(ownerDb, `readerCirclesV2/${circleId}/societyRoom/nextSharedRead`))).val(),
    null,
    "Starting the queued Fate read consumes the queue only after explicit action.",
  );
  await ownerBrowser.evaluate(`window.returnToSocietyRoom()`);
  await memberBrowser.evaluate(`window.returnToSocietyRoom()`);

  const outsiderDb = environment.authenticatedContext(outsider.uid, { email_verified: true }).database();
  const outsiderAvatar = (await get(ref(outsiderDb, `users/${member.uid}/avatarPhoto`))).val();
  assert.equal(
    typeof outsiderAvatar === "string" && outsiderAvatar.startsWith("data:image/png;base64,"),
    true,
    "The current verified-reader profile-photo rule makes profile photos readable outside the Circle.",
  );

  outsiderBrowser = await openAs(outsider, { expectCircle: false });
  await waitForBrowser(
    outsiderBrowser,
    `document.getElementById("societyLoungeInvitationCount")?.textContent === "1"`,
    "the outsider's pending invitation count",
  );
  await waitForBrowser(
    outsiderBrowser,
    `Array.from(document.querySelectorAll("#circleInvitationInbox button"))
      .some(button => button.textContent.trim() === "Accept & join")`,
    "the invitation acceptance control",
  );
  assert.equal(
    await outsiderBrowser.evaluate(`document.getElementById("societyLoungeInvitationCount").textContent`),
    "1",
    "A pending invitation is counted without granting Circle membership.",
  );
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
  await outsiderBrowser.evaluate(`window.showScreen("societyLounge")`);
  await waitForBrowser(
    outsiderBrowser,
    `Array.from(document.querySelectorAll("#circleInvitationInbox button"))
      .some(button => button.textContent.trim() === "Accept & join")`,
    "the invitation control after a denied direct Circle visit",
  );

  await clickText(outsiderBrowser, "#circleInvitationInbox button", "Accept & join");
  await waitForDatabaseValue(
    outsiderDb,
    `readerCirclesV2/${circleId}/access/members/${outsider.uid}`,
    value => value?.role === "member" && value?.invitationId === "fictional-invitation-001",
    "the recipient's accepted invitation membership",
  );
  await waitForBrowser(
    outsiderBrowser,
    `document.getElementById("societyLoungeCircleCount")?.textContent === "1"`,
    "the Circle count after invitation acceptance",
  );
  await click(outsiderBrowser, "#nookTab");
  await click(outsiderBrowser, "#societyLoungeEnterButton");
  await click(outsiderBrowser, "#societyLoungeCircleToggle");
  await clickText(outsiderBrowser, "#nookCircleDialog .nook-circle-dialog-choice", "Create a Circle");
  await setField(outsiderBrowser, "#newClubName", "A Newly Created Fictional Circle");
  await click(outsiderBrowser, "#nookCircleDialog #societyLoungeCircleForm .nook-circle-form-section button");
  await waitForBrowser(
    outsiderBrowser,
    `document.querySelector(".cr-room-heading h1")?.textContent === "A Newly Created Fictional Circle"`,
    "the newly created Circle",
  );
  const newCircleId = await outsiderBrowser.evaluate("window.currentClubId");
  assert.match(newCircleId, /^v2_/);
  await waitForBrowser(
    outsiderBrowser,
    `document.getElementById("societyLoungeCircleCount")?.textContent === "2"`,
    "the live Circle count after creation",
  );
  const newCircleNominations = (await get(
    ref(outsiderDb, `readerCirclesV2/${newCircleId}/societyRoom/nominations`),
  )).val() || {};
  const newCircleArchive = (await get(
    ref(outsiderDb, `readerCirclesV2/${newCircleId}/booksRead`),
  )).val() || {};
  assert.equal(newCircleNominations[createdNominationId], undefined);
  assert.equal(newCircleArchive[finishedBookId], undefined);

  await click(memberBrowser, "#nookTab");
  await click(memberBrowser, "#societyLoungeEnterButton");
  await click(memberBrowser, "#societyLoungeCircleToggle");
  await clickText(memberBrowser, "#nookCircleDialog .nook-circle-dialog-choice", "Join a Circle");
  await setField(memberBrowser, "#joinClubId", newCircleId);
  await click(memberBrowser, "#nookCircleDialog #societyLoungeCircleForm .nook-circle-form-section:last-of-type button");
  await waitForBrowser(
    memberBrowser,
    `document.querySelector("#circleAccessStatus button")?.textContent === "Request Access"`,
    "the Circle access request action",
  );
  await clickText(memberBrowser, "#circleAccessStatus button", "Request Access");
  const requesterDb = environment.authenticatedContext(member.uid, { email_verified: true }).database();
  await waitForDatabaseValue(
    requesterDb,
    `readerCirclesV2/${newCircleId}/access/requests/${member.uid}`,
    value => value?.status === "pending",
    "the member's Circle access request",
  );
  await waitForBrowser(
    outsiderBrowser,
    `document.querySelector("#circleAccessManagement")?.textContent.includes("Approve & send invitation")`,
    "the owner's access-request controls",
  );
  await clickText(outsiderBrowser, "#circleAccessManagement button", "Approve & send invitation");
  const approvedRequest = await waitForDatabaseValue(
    requesterDb,
    `readerCirclesV2/${newCircleId}/access/requests/${member.uid}`,
    value => value?.status === "approved" && typeof value.invitationId === "string",
    "the approved Circle invitation",
  );
  await waitForBrowser(
    memberBrowser,
    `document.getElementById("societyLoungeInvitationCount")?.textContent === "1"`,
    "the new pending invitation count",
  );
  await waitForBrowser(
    memberBrowser,
    `Array.from(document.querySelectorAll("#circleInvitationInbox button"))
      .some(button => button.textContent.trim() === "Accept & join")`,
    "the new invitation acceptance control",
  );
  await clickText(memberBrowser, "#circleInvitationInbox button", "Accept & join");
  await waitForDatabaseValue(
    requesterDb,
    `readerCirclesV2/${newCircleId}/access/members/${member.uid}`,
    value => value?.role === "member" && value?.invitationId === approvedRequest.invitationId,
    "the member's accepted Circle membership",
  );
  await waitForBrowser(
    memberBrowser,
    `document.getElementById("societyLoungeCircleCount")?.textContent === "2"`,
    "the live Circle count after invitation acceptance",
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
  assert.equal(
    (await get(ref(requesterDb,
      `readerCirclesV2/${newCircleId}/societyRoom/circleOfFate/nominations`))).val(),
    null,
    "A different Circle has no Circle of Fate nominations.",
  );
  await assertSucceeds(get(ref(memberSuggestionDb, `${fateRoot}/nominations`)),
    "The member can read Circle Fate nominations before removal.");
  await environment.withSecurityRulesDisabled(async context => {
    await remove(ref(context.database(),
      `readerCirclesV2/${circleId}/access/members/${member.uid}`));
  });
  await assertFails(get(ref(memberSuggestionDb,
    `readerCirclesV2/${circleId}/rituals/suggestions/${member.uid}`)),
  "A removed member cannot read their former private suggestion branch.");
  await assertFails(get(ref(memberSuggestionDb,
    `${fateRoot}/nominations`)),
  "A removed member cannot read the former Circle of Fate data.");

  console.log("Authenticated Society Circle browser E2E passed against Auth and Realtime Database emulators: verified owner/member sign-in and token refresh, full ritual suggestion listener access, owner/member/outsider/removed-member rule boundaries, Circle Fate permission defaults, nomination, shuffle, owner-only confirmation and reservation, unique book selection, Circle isolation, shared reads, Society Shelf preservation, and personal library preservation.");
} finally {
  await Promise.all([ownerBrowser, memberBrowser, outsiderBrowser]
    .filter(Boolean)
    .map(browser => browser.close()));
  server.close();
  await environment.cleanup();
}
