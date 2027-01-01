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

async function clickTrusted(browser, selector) {
  const rect = await browser.evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      receivesClick: Boolean(hit && (hit === element || element.contains(hit))),
    };
  })()`);
  assert.ok(rect && rect.width > 0 && rect.height > 0, `${selector} is visible for an explicit click`);
  assert.equal(rect.receivesClick, true, `${selector} receives the explicit click`);
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await browser.send("Input.dispatchMouseEvent", {
    type: "mousePressed", x, y, button: "left", clickCount: 1,
  });
  await browser.send("Input.dispatchMouseEvent", {
    type: "mouseReleased", x, y, button: "left", clickCount: 1,
  });
}

async function enterThroughCover(browser) {
  await clickTrusted(browser, "#societyEntranceButton");
  await waitFor(
    browser,
    `getComputedStyle(document.querySelector("#societyEntrance")).display === "none"`,
    "the entrance cover to finish opening",
  );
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
    assert.equal(typeof await browser.evaluate("window.toggleSocietyLoungeCircleForm"), "undefined");
    await browser.evaluate("document.querySelector('#societyLoungeCircleToggle').click()");
    assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog')?.open ?? false"), false,
      "an untrusted programmatic click cannot open the Circle dialog");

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

test("a Circle link reaches the Lounge for review, opens only on action, and clears when dismissed", async () => {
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
        document.querySelector("#nookCircleDialog")?.open === false &&
        document.querySelector("#societyLoungeCircleToggle")?.textContent.includes("Review invitation")`,
      "the invitation review opportunity after sign-in without opening a dialog",
    );
    assert.equal(await browser.evaluate("document.querySelector('#societyEntrance')?.style.display"), "",
      "the invitation does not bypass or remove the entrance cover");
    const invitationState = await browser.evaluate(`(() => ({
      activeScreen: document.querySelector(".screen.active")?.id,
      title: document.querySelector("#nookCircleDialogTitle")?.textContent,
      code: document.querySelector("#joinClubId")?.value,
      dialogOpen: document.querySelector("#nookCircleDialog")?.open ?? false,
      entranceCoverStillReceivesTap:
        document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("#societyEntranceButton") ===
        document.querySelector("#societyEntranceButton"),
      requestWrites: window.__mobileLayoutTest.writes.filter(write =>
        /readerCirclesV2|circleInvitations|access\\/requests/.test(write.path || "")
      ).length,
      member: window.__mobileLayoutTest.read("readerCirclesV2/${circleId}/access/members/fictional-mobile-layout-reader"),
      request: window.__mobileLayoutTest.read("readerCirclesV2/${circleId}/access/requests/fictional-mobile-layout-reader"),
      inviteQuery: new URL(location.href).searchParams.get("club")
    }))()`);
    assert.equal(invitationState.activeScreen, "societyLoungeScreen");
    assert.equal(invitationState.title, "Your Circles");
    assert.equal(invitationState.code, circleId);
    assert.equal(invitationState.dialogOpen, false);
    assert.equal(invitationState.entranceCoverStillReceivesTap, true,
      "the invitation dialog does not cover or intercept the entrance");
    assert.equal(invitationState.requestWrites, 0);
    assert.equal(invitationState.member, null);
    assert.equal(invitationState.request, null);
    assert.equal(invitationState.inviteQuery, null);
    assert.equal(new URL(await browser.evaluate("location.href")).searchParams.get("club"), null,
      "The invitation is captured in this history entry for the Lounge review action.");
    assert.equal(await browser.evaluate("history.state?.__spineSocietyCircleInviteV1?.status"), "pending");

    await browser.evaluate(`history.pushState({unrelatedHistoryValue:"kept"}, "",
      "?books=0&signedOut=1&keep=restored#later")`);
    await browser.evaluate("history.back()");
    await waitFor(
      browser,
      `document.querySelector("#societyLoungeScreen").classList.contains("active") &&
        document.querySelector("#nookCircleDialog")?.open === false`,
      "pending invitation history restoration without automatic dialog opening",
    );
    await enterThroughCover(browser);
    await clickTrusted(browser, "#societyLoungeCircleToggle");
    await waitFor(browser, "document.querySelector('#nookCircleDialog')?.open === true",
      "the dialog after an explicit action inside the Lounge");
    assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialogTitle')?.textContent"),
      "Join a Circle");

    await browser.send("Page.reload");
    await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "the reloaded local auth callback");
    await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
    await waitFor(
      browser,
      `document.querySelector("#societyLoungeScreen").classList.contains("active") &&
        document.querySelector("#nookCircleDialog")?.open === false &&
        document.querySelector("#societyLoungeCircleToggle")?.textContent.includes("Review invitation")`,
      "the pending invitation review opportunity after refresh",
    );
    await enterThroughCover(browser);
    await clickTrusted(browser, "#societyLoungeCircleToggle");
    await waitFor(browser, "document.querySelector('#nookCircleDialog')?.open === true",
      "explicit invitation review after refresh");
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

test("a legitimate link waits for explicit review in iOS standalone display modes", async () => {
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
          document.querySelector("#nookCircleDialog")?.open === false &&
          document.querySelector("#societyLoungeCircleToggle")?.textContent.includes("Review invitation")`,
        `the invitation review opportunity in ${displayMode}`,
      );
      await enterThroughCover(browser);
      assert.equal(
        await browser.evaluate("document.querySelector('#joinClubId').value"),
        circleId,
      );
      await clickTrusted(browser, "#societyLoungeCircleToggle");
      await waitFor(browser, "document.querySelector('#nookCircleDialog')?.open === true",
        `explicit review in ${displayMode}`);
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

    await enterThroughCover(browser);
    await browser.evaluate("document.querySelector('#societyLoungeEnterButton').click()");
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeScreen').classList.contains('active')"), true);
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeCircleList .society-lounge-circle-open')?.getAttribute('aria-label')"), "Open The Fictional Reading Circle");
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeInvitationCountLabel').textContent"), "1 waiting");
    assert.equal(await browser.evaluate("document.querySelectorAll('#circleInvitationInbox .circle-access-card').length"), 2);
    assert.equal(await browser.evaluate("document.querySelectorAll('#societyLoungeCircleList .society-lounge-circle-open').length"), 1);
    assert.equal(await browser.evaluate("document.querySelector('#societyLoungeCircleToggle').getAttribute('aria-expanded')"), "false");
    await browser.evaluate("document.querySelector('#societyLoungeCircleToggle').click()");
    assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog')?.open"), false,
      "programmatic clicks cannot open the dialog");
    await clickTrusted(browser, "#societyLoungeCircleToggle");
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

test("an unmapped saved Circle reference makes the total unavailable instead of showing zero", async () => {
  const server = await startLocalApp();
  const browser = await startBrowser(390, 844);
  try {
    await openApp(browser, server.address().port, "?books=0&staleCircle=1");
    await waitFor(
      browser,
      `document.querySelector("#societyLoungeCircleCount")?.textContent === "—" &&
        document.querySelector("#societyLoungeCircleList .society-lounge-data-status")`,
      "the saved Circle verification warning",
    );
    const result = await browser.evaluate(`(() => ({
      count: document.querySelector("#societyLoungeCircleCount")?.textContent,
      label: document.querySelector("#societyLoungeCircleCountLabel")?.textContent,
      message: document.querySelector("#societyLoungeCircleList .society-lounge-data-status")?.textContent
    }))()`);
    assert.equal(result.count, "—");
    assert.equal(result.label, "verification unavailable");
    assert.match(result.message, /verification is incomplete/i);
    assert.deepEqual(browser.exceptions, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test("the client joins through a preserved legacy invitation alias and writes a minimal index", async () => {
  const server = await startLocalApp();
  const browser = await startBrowser(390, 844);
  try {
    await openApp(browser, server.address().port, "?books=0&circleJoin=1");
    await enterThroughCover(browser);
    await browser.evaluate("document.querySelector('#societyLoungeEnterButton')?.click()");
    await waitFor(
      browser,
      `document.querySelector("#circleInvitationInbox button")?.textContent.includes("Accept & join")`,
      "the fictional Circle invitation",
    );
    await browser.evaluate(`(() => {
      const action = [...document.querySelectorAll("#circleInvitationInbox button")]
        .find(button => button.textContent.includes("Accept & join"));
      action?.click();
    })()`);
    await waitFor(
      browser,
      `window.__mobileLayoutTest.read("circleMembershipsV2/fictional-mobile-layout-reader/v2_fictional_invited_circle")?.status === "active" &&
        window.__mobileLayoutTest.read("circleInvitations/fictional-mobile-layout-reader/v2_fictional_invited_circle/fictional_invitation_001/status") === "consumed"`,
      "the canonical Circle membership and consumed invitation",
    );
    const result = await browser.evaluate(`(() => {
      const membership = window.__mobileLayoutTest.read(
        "circleMembershipsV2/fictional-mobile-layout-reader/v2_fictional_invited_circle"
      );
      const roster = window.__mobileLayoutTest.read(
        "readerCirclesV2/v2_fictional_invited_circle/access/roster/fictional-mobile-layout-reader"
      );
      return {
        membership,
        roster,
        circleCount: document.querySelector("#societyLoungeCircleCount")?.textContent,
        invitationCount: document.querySelector("#societyLoungeInvitationCount")?.textContent,
        memberWrites: window.__mobileLayoutTest.writes
          .filter(write => write.path?.includes("/access/members/")),
        countWrites: window.__mobileLayoutTest.writes
          .filter(write => write.path?.includes("/access/memberCount") ||
            Object.keys(write.patch || {}).some(path => path.includes("/access/memberCount")))
      };
    })()`);
    assert.deepEqual(result.membership, {
      role: "member",
      status: "active",
      joinedAt: result.membership.joinedAt,
      invitationId: "fictional_invitation_001",
    });
    assert.deepEqual(result.roster, { role: "member", joinedAt: result.membership.joinedAt });
    assert.equal(Number.isFinite(result.membership.joinedAt), true);
    assert.equal(result.circleCount, "1");
    assert.equal(result.invitationCount, "0");
    assert.equal(result.memberWrites.length, 1);
    assert.equal(result.countWrites.length, 0);
    assert.deepEqual(browser.exceptions, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test("a saved Circle alias lets a Reader safely restore their own missing membership index", async () => {
  const server = await startLocalApp();
  const browser = await startBrowser(390, 844);
  try {
    await openApp(browser, server.address().port, "?books=0&circles=1&selfIndex=1");
    await waitFor(
      browser,
      `window.__mobileLayoutTest.read("circleMembershipsV2/fictional-mobile-layout-reader/v2_fictional_lounge_circle")?.status === "active" &&
        document.querySelector("#societyLoungeCircleCount")?.textContent === "1"`,
      "the rules-backed self-index repair",
    );
    const result = await browser.evaluate(`(() => ({
      membership: window.__mobileLayoutTest.read(
        "circleMembershipsV2/fictional-mobile-layout-reader/v2_fictional_lounge_circle"
      ),
      countLabel: document.querySelector("#societyLoungeCircleCountLabel")?.textContent,
      warning: document.querySelector("#societyLoungeCircleList .society-lounge-data-status")?.textContent,
      indexWrites: window.__mobileLayoutTest.writes.filter(write =>
        write.path === "circleMembershipsV2/fictional-mobile-layout-reader/v2_fictional_lounge_circle")
    }))()`);
    assert.deepEqual(result.membership, {
      role: "owner",
      status: "active",
      joinedAt: 1,
    });
    assert.equal(result.countLabel, "reading circle");
    assert.equal(result.warning, undefined);
    assert.equal(result.indexWrites.length, 1);
    assert.deepEqual(browser.exceptions, []);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
