import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

async function waitFor(browser, expression, label, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await browser.evaluate(expression)) return;
    await pause(100);
  }
  throw new Error(`Timed out waiting for ${label}; exceptions=${JSON.stringify(browser.exceptions)}`);
}

async function openApp(browser, port, query = "") {
  await browser.send("Page.navigate", { url: `http://127.0.0.1:${port}/${query}` });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "the local auth callback");
}

test("normal login and later login open the Nook without a Circle dialog", async () => {
  const server = await startLocalApp();
  const browser = await startBrowser(390, 844);
  try {
    await openApp(browser, server.address().port, "?books=0");
    const initial = await browser.evaluate(`(() => ({
      authVisible: getComputedStyle(document.querySelector("#authScreen")).display !== "none",
      activeScreen: document.querySelector(".screen.active")?.id,
      dialog: document.querySelector("#nookCircleDialog")?.open ?? false,
      inviteQuery: new URL(location.href).searchParams.has("club")
    }))()`);
    assert.deepEqual(initial, {
      authVisible: false,
      activeScreen: "nookScreen",
      dialog: false,
      inviteQuery: false,
    });

    await browser.evaluate("window.logoutUser()");
    await waitFor(
      browser,
      `getComputedStyle(document.querySelector("#authScreen")).display !== "none"`,
      "the signed-out screen",
    );
    await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
    await waitFor(
      browser,
      `getComputedStyle(document.querySelector("#mainApp")).display !== "none" &&
        document.querySelector("#nookScreen").classList.contains("active")`,
      "the Nook after logging in again",
    );
    assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog')?.open ?? false"), false);
    assert.equal(new URL(await browser.evaluate("location.href")).searchParams.has("club"), false);
    assert.deepEqual(browser.exceptions, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test("a Circle link survives sign-in, never auto-joins, and is cleared when dismissed", async () => {
  const server = await startLocalApp();
  const browser = await startBrowser(390, 844);
  const port = server.address().port;
  const circleId = "v2_fictional_invitation_target";
  try {
    await openApp(
      browser,
      port,
      `?books=0&signedOut=1&club=${circleId}&keep=yes#invite`,
    );
    assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('#authScreen')).display !== 'none'"), true);
    assert.equal(new URL(await browser.evaluate("location.href")).searchParams.get("club"), circleId);

    await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
    await waitFor(
      browser,
      `document.querySelector("#societyLoungeScreen").classList.contains("active") &&
        document.querySelector("#nookCircleDialog")?.open === true`,
      "the intentional invitation route after sign-in",
    );
    const invitationState = await browser.evaluate(`(() => ({
      activeScreen: document.querySelector(".screen.active")?.id,
      title: document.querySelector("#nookCircleDialogTitle")?.textContent,
      code: document.querySelector("#joinClubId")?.value,
      status: document.querySelector("#circleAccessStatus")?.textContent,
      requestWrites: window.__mobileLayoutTest.writes.filter(write =>
        /readerCirclesV2|circleInvitations|access\\/requests/.test(write.path || "")
      ).length,
      member: window.__mobileLayoutTest.read("readerCirclesV2/${circleId}/access/members/fictional-mobile-layout-reader"),
      request: window.__mobileLayoutTest.read("readerCirclesV2/${circleId}/access/requests/fictional-mobile-layout-reader"),
      inviteQuery: new URL(location.href).searchParams.get("club")
    }))()`);
    assert.equal(invitationState.activeScreen, "societyLoungeScreen");
    assert.equal(invitationState.title, "Join a Circle");
    assert.equal(invitationState.code, circleId);
    assert.match(invitationState.status, /nothing is submitted automatically/);
    assert.equal(invitationState.requestWrites, 0);
    assert.equal(invitationState.member, null);
    assert.equal(invitationState.request, null);
    assert.equal(invitationState.inviteQuery, null);
    assert.equal(new URL(await browser.evaluate("location.href")).searchParams.get("club"), null,
      "The invitation is captured into this history entry before the dialog opens.");
    assert.equal(await browser.evaluate("history.state?.__spineSocietyCircleInviteV1?.status"), "pending");

    await browser.send("Page.reload");
    await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "the reloaded local auth callback");
    await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
    await waitFor(
      browser,
      `document.querySelector("#societyLoungeScreen").classList.contains("active") &&
        document.querySelector("#nookCircleDialog")?.open === true`,
      "the pending invitation after refresh",
    );
    await browser.evaluate("document.querySelector('#nookCircleDialog .nook-circle-dialog-close').click()");
    await waitFor(
      browser,
      `!new URL(location.href).searchParams.has("club") &&
        document.querySelector("#nookCircleDialog")?.open === false`,
      "dismissed invitation state to be removed",
    );
    const dismissed = new URL(await browser.evaluate("location.href"));
    assert.equal(dismissed.searchParams.get("books"), "0");
    assert.equal(dismissed.searchParams.get("signedOut"), "1");
    assert.equal(dismissed.searchParams.get("keep"), "yes");
    assert.equal(dismissed.hash, "#invite");
    assert.equal(await browser.evaluate("document.querySelector('#joinClubId').value"), "");
    assert.equal(await browser.evaluate("history.state?.__spineSocietyCircleInviteV1?.status"), "dismissed");

    await browser.evaluate(`history.pushState(
      { unrelatedHistoryValue: "kept" }, "",
      "?books=0&signedOut=1&keep=yes#after-dismissal"
    )`);
    await browser.evaluate("history.back()");
    await waitFor(browser, `location.hash !== "#after-dismissal"`, "restored dismissed history entry");
    await browser.evaluate("window.logoutUser()");
    await waitFor(
      browser,
      `getComputedStyle(document.querySelector("#authScreen")).display !== "none"`,
      "the signed-out screen after history restoration",
    );
    await browser.send("Page.reload");
    await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "the post-dismissal relaunch auth callback");
    await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
    await waitFor(
      browser,
      `document.querySelector("#nookScreen").classList.contains("active") &&
        !document.querySelector("#nookCircleDialog")?.open`,
      "a fresh Nook launch after dismissal",
    );

    await browser.evaluate("window.logoutUser()");
    await waitFor(
      browser,
      `getComputedStyle(document.querySelector("#authScreen")).display !== "none"`,
      "the signed-out screen after dismissal",
    );
    await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
    await waitFor(
      browser,
      `getComputedStyle(document.querySelector("#mainApp")).display !== "none" &&
        document.querySelector("#nookScreen").classList.contains("active")`,
      "the Nook after dismissing and reusing the account",
    );
    assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog')?.open ?? false"), false);
    assert.deepEqual(browser.exceptions, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test("a newly opened legitimate link still works in iOS standalone display modes", async () => {
  const server = await startLocalApp();
  const circleId = "v2_fictional_invitation_target";
  for (const displayMode of ["standalone-legacy", "standalone-modern"]) {
    const browser = await startBrowser(390, 844, { displayMode });
    try {
      await openApp(
        browser,
        server.address().port,
        `?books=0&signedOut=1&club=${circleId}&keep=${displayMode}#invite`,
      );
      await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
      await waitFor(
        browser,
        `document.querySelector("#societyLoungeScreen").classList.contains("active") &&
          document.querySelector("#nookCircleDialog")?.open === true`,
        `the invitation in ${displayMode}`,
      );
      assert.equal(
        await browser.evaluate("document.querySelector('#joinClubId').value"),
        circleId,
      );
      assert.equal(
        await browser.evaluate("window.__mobileLayoutTest.writes.filter(write => /circleInvitations|access\\/requests/.test(write.path || '')).length"),
        0,
      );
      await browser.evaluate("document.querySelector('#nookCircleDialog .nook-circle-dialog-close').click()");
      await waitFor(
        browser,
        "document.querySelector('#nookCircleDialog')?.open === false",
        `the dismissed invitation in ${displayMode}`,
      );
      assert.equal(
        await browser.evaluate("new URL(location.href).searchParams.get('keep')"),
        displayMode,
      );
      assert.deepEqual(browser.exceptions, []);
    } finally {
      await browser.close();
    }
  }
  await new Promise(resolve => server.close(resolve));
});

test("the Nook counts verified memberships and pending invitations while the Lounge owns their controls", async () => {
  const server = await startLocalApp();
  const browser = await startBrowser(390, 844);
  try {
    await openApp(browser, server.address().port, "?books=0&circles=1");
    await waitFor(
      browser,
      `document.querySelector("#societyLoungeCircleCount")?.textContent === "1" &&
        document.querySelector("#societyLoungeInvitationCount")?.textContent === "1" &&
        document.querySelector("#societyLoungeCircleList .society-lounge-circle-open")`,
      "the verified Circle and pending invitation counts",
    );
    const nook = await browser.evaluate(`(() => ({
      circles: document.querySelector("#societyLoungeCircleCount").textContent,
      invitations: document.querySelector("#societyLoungeInvitationCount").textContent,
      hasCreateJoin: Boolean(document.querySelector("#nookScreen #societyLoungeCircleToggle")),
      hasInvitationControls: Boolean(document.querySelector("#nookScreen #circleInvitationInbox"))
    }))()`);
    assert.deepEqual(nook, {
      circles: "1",
      invitations: "1",
      hasCreateJoin: false,
      hasInvitationControls: false,
    });

    await browser.evaluate("document.querySelector('#societyLoungeEnterButton').click()");
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeScreen').classList.contains('active')"), true);
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeCircleList .society-lounge-circle-open')?.getAttribute('aria-label')"), "Open The Fictional Reading Circle");
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeInvitationCountLabel').textContent"), "1 waiting");
    assert.equal(await browser.evaluate("document.querySelectorAll('#circleInvitationInbox .circle-access-card').length"), 2);
    assert.equal(await browser.evaluate("document.querySelectorAll('#societyLoungeCircleList .society-lounge-circle-open').length"), 1);
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeCircleToggle').getAttribute('aria-expanded')"), "false");
    await browser.evaluate("document.querySelector('#societyLoungeCircleToggle').click()");
    assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog')?.open"), true);
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeScreen').classList.contains('active')"), true);
    await browser.evaluate("document.querySelector('#nookCircleDialog .nook-circle-dialog-close').click()");
    await browser.evaluate("document.querySelector('#societyLoungeCircleList .society-lounge-circle-open').click()");
    await waitFor(
      browser,
      `document.querySelector("#clubScreen").classList.contains("active") &&
        window.currentClubId === "v2_fictional_lounge_circle"`,
      "the existing Circle opened from the Society Lounge",
    );
    assert.equal(await browser.evaluate("document.querySelector('#circleOwnerBadge')?.textContent.trim().includes('Owner')"), true);
    assert.deepEqual(browser.exceptions, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
