import assert from "node:assert/strict";
import test from "node:test";

import { pause, startBrowser, startLocalApp } from "./helpers/local-browser.mjs";

async function waitFor(browser, expression, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`${label}: ${JSON.stringify(browser.exceptions)}`);
}

test("verified sign-in and refresh restore the current Circle session without a version gate", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await startBrowser(390, 844, {
    displayMode: "browser",
    safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
  });
  t.after(() => browser.close());

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/?loungeCircles=3&signedOut=1`,
  });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "signed-out shell did not settle");
  assert.equal(await browser.evaluate("window.__mobileLayoutTest.authReady"), true);
  assert.equal(await browser.evaluate("window.__mobileLayoutTest.writes.length"), 0);

  await browser.evaluate("window.__mobileLayoutTest.signInAgain()");
  await waitFor(
    browser,
    `document.querySelector('#societyLoungeCircleCount')?.textContent === "3"`,
    "verified sign-in did not restore the Circle list",
  );
  const signInWrites = await browser.evaluate("window.__mobileLayoutTest.writes");
  assert.ok(signInWrites.length <= 2);
  assert.ok(signInWrites.every(write =>
    write.path === "users/fictional-mobile-layout-reader" &&
      Object.keys(write.patch || {}).every(key => ["email", "updatedAt"].includes(key) &&
        !Object.hasOwn(write.patch || {}, "readerProfile")) ||
    write.path === "users/fictional-mobile-layout-reader/clubs/legacy_fictional_lounge_circle" &&
      write.value === null
  ), JSON.stringify(signInWrites));

  await browser.evaluate(`history.replaceState({}, "", "?loungeCircles=3")`);
  await browser.send("Page.reload", { ignoreCache: false });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true", "refreshed shell did not settle");
  await waitFor(
    browser,
    `document.querySelector('#societyLoungeCircleCount')?.textContent === "3"`,
    "refresh did not restore verified Circle state",
  );

  const result = await browser.evaluate(`(() => ({
    count: document.querySelector("#societyLoungeCircleCount")?.textContent,
    cards: document.querySelectorAll("#societyLoungeCircleList [data-circle-id]").length,
    hasIndexGate: Boolean(document.querySelector("[data-minimum-version-gate]")),
  }))()`);
  assert.equal(result.count, "3");
  assert.equal(result.cards, 3);
  assert.equal(result.hasIndexGate, false);
  assert.equal(await browser.evaluate("navigator.serviceWorker?.getRegistrations().then(list => list.length) ?? 0"), 0);
  assert.deepEqual(browser.exceptions, []);
});
