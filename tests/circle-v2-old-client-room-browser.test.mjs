import assert from "node:assert/strict";
import test from "node:test";

import {
  pause,
  startBrowser,
  startHistoricalApp,
  startLocalApp,
} from "./helpers/local-browser.mjs";

const preIndexClientCommit = "35fa0159c2d464fa0c43be4937ec6f28f0d94ebe";

async function waitFor(browser, expression, label) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`${label}: ${JSON.stringify(browser.exceptions)}`);
}

test("current verified membership keeps Circle access when its roster projection is missing", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await startBrowser(390, 844, { displayMode: "browser" });
  t.after(() => browser.close());

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/?loungeCircles=1&missingRoster=1&allowRosterCreate=1&denyRosterCreate=1`,
  });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "current client did not sign in");
  await browser.evaluate("window.openClubRoom('v2_fictional_lounge_circle')");
  await waitFor(
    browser,
    `document.querySelector("#clubScreen")?.classList.contains("active") &&
      document.querySelector("#clubHeroMemberCount")?.textContent === "Member list unavailable"`,
    "missing roster did not preserve canonical Circle access",
  );

  const result = await browser.evaluate(`(() => ({
    roomOpen: document.querySelector("#clubScreen")?.classList.contains("active"),
    status: document.querySelector("#clubHeroMemberCount")?.textContent,
    selfRole: window.__mobileLayoutTest.read(
      "readerCirclesV2/v2_fictional_lounge_circle/access/members/fictional-mobile-layout-reader"
    )?.role,
    roster: window.__mobileLayoutTest.read(
      "readerCirclesV2/v2_fictional_lounge_circle/access/roster"
    ),
  }))()`);
  assert.equal(result.roomOpen, true);
  assert.equal(result.status, "Member list unavailable");
  assert.equal(result.selfRole, "owner");
  assert.equal(Object.hasOwn(result.roster, "fictional-mobile-layout-reader"), false);
  assert.deepEqual(browser.exceptions, []);
});

test("current client skips matching roster writes and creates a missing projection only once", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await startBrowser(390, 844, { displayMode: "browser" });
  t.after(() => browser.close());

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/?loungeCircles=1&missingRoster=1&allowRosterCreate=1`,
  });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "current client did not sign in");
  await browser.evaluate("window.openClubRoom('v2_fictional_lounge_circle')");
  await waitFor(
    browser,
    `window.__mobileLayoutTest.read(
      "readerCirclesV2/v2_fictional_lounge_circle/access/roster/fictional-mobile-layout-reader"
    )?.role === "owner"`,
    "client did not create the missing safe roster leaf",
  );
  await browser.evaluate("window.openClubRoom('v2_fictional_lounge_circle')");
  await waitFor(
    browser,
    `document.querySelector("#clubScreen")?.classList.contains("active")`,
    "repeat room open did not preserve Circle access",
  );

  const rosterWrites = await browser.evaluate(`window.__mobileLayoutTest.writes.filter(write =>
    write.path === "readerCirclesV2/v2_fictional_lounge_circle/access/roster/fictional-mobile-layout-reader")`);
  assert.equal(rosterWrites.length, 1);
  assert.deepEqual(rosterWrites[0].value, { role: "owner", joinedAt: 1 });
  assert.deepEqual(browser.exceptions, []);
});

test("current client reports a conflicting roster without overwriting or losing access", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await startBrowser(390, 844, { displayMode: "browser" });
  t.after(() => browser.close());

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/?loungeCircles=1&conflictingRoster=1`,
  });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "current client did not sign in");
  await browser.evaluate("window.openClubRoom('v2_fictional_lounge_circle')");
  await waitFor(
    browser,
    `document.querySelector("#clubScreen")?.classList.contains("active") &&
      document.querySelector("#clubHeroMemberCount")?.textContent === "Member list unavailable"`,
    "conflicting roster prevented canonical Circle access",
  );
  const result = await browser.evaluate(`(() => ({
    toast: document.querySelector("#toast")?.textContent || "",
    roster: window.__mobileLayoutTest.read(
      "readerCirclesV2/v2_fictional_lounge_circle/access/roster/fictional-mobile-layout-reader"
    ),
    writes: window.__mobileLayoutTest.writes,
    canonicalRole: window.__mobileLayoutTest.read(
      "readerCirclesV2/v2_fictional_lounge_circle/access/members/fictional-mobile-layout-reader"
    )?.role,
  }))()`);
  assert.match(result.toast, /conflicts with verified membership/i);
  assert.deepEqual(result.roster, { role: "member", joinedAt: 1 });
  assert.equal(result.canonicalRole, "owner");
  assert.equal(result.writes.some(write => write.path.includes("/access/roster/")), false);
  assert.deepEqual(browser.exceptions, []);
});

test("actual pre-index Circle room closes on denied full roster read and requires refresh", async t => {
  const server = await startHistoricalApp(preIndexClientCommit);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await startBrowser(390, 844, { displayMode: "browser" });
  t.after(() => browser.close());

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/?loungeCircles=1&oldClientRoom=1&denyCircleMemberList=1`,
  });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "historical client did not sign in");
  const opened = await browser.evaluate("window.openClubRoom('v2_fictional_lounge_circle')");
  assert.equal(opened, false, "the old open flow returns after the denied listener closes the room");
  await waitFor(
    browser,
    `window.__mobileLayoutTest.deniedReads.some(path =>
      path === "readerCirclesV2/v2_fictional_lounge_circle/access/members") &&
      !document.querySelector("#clubScreen")?.classList.contains("active")`,
    "historical Circle UI did not respond to denied roster read",
  );

  const outcome = await browser.evaluate(`(() => ({
    loungeVisible: document.querySelector("#societyLoungeScreen")?.classList.contains("active"),
    roomVisible: document.querySelector("#clubScreen")?.classList.contains("active"),
    toast: document.querySelector("#toast")?.textContent || "",
    deniedPaths: window.__mobileLayoutTest.deniedReads,
    writes: window.__mobileLayoutTest.writes,
    canonicalRole: window.__mobileLayoutTest.read(
      "readerCirclesV2/v2_fictional_lounge_circle/access/members/fictional-mobile-layout-reader"
    )?.role,
    invitation: window.__mobileLayoutTest.read(
      "circleInvitations/fictional-mobile-layout-reader/v2_fictional_lounge_circle/fictional-invite-001"
    )?.status,
  }))()`);
  assert.equal(outcome.loungeVisible, true);
  assert.equal(outcome.roomVisible, false);
  assert.match(outcome.toast, /couldn't verify|temporarily unavailable/i);
  assert.ok(outcome.deniedPaths.length > 0);
  assert.ok(outcome.writes.every(write =>
    write.path === "users/fictional-mobile-layout-reader" &&
    Object.keys(write.patch || {}).every(key => ["email", "updatedAt"].includes(key))
  ), JSON.stringify(outcome.writes));
  assert.equal(outcome.canonicalRole, "member");
  assert.equal(outcome.invitation, "offered");

  const currentServer = await startLocalApp();
  t.after(() => new Promise(resolve => currentServer.close(resolve)));
  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${currentServer.address().port}/?loungeCircles=1&oldClientRoom=1&denyCircleMemberList=1`,
  });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "refreshed client did not sign in");
  await browser.evaluate("window.openClubRoom('v2_fictional_lounge_circle')");
  await waitFor(
    browser,
    `document.querySelector("#clubScreen")?.classList.contains("active")`,
    "refreshed client could not keep the canonical member in the Circle room",
  );
  assert.equal(await browser.evaluate(
    "document.querySelector('#clubHeroMemberCount')?.textContent"), "Member count unavailable");
  assert.equal(await browser.evaluate(
    `window.__mobileLayoutTest.deniedReads.some(path =>
      path === "readerCirclesV2/v2_fictional_lounge_circle/access/members")`), false);
  assert.deepEqual(browser.exceptions, []);
});
