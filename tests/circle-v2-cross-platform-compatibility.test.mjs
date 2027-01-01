import assert from "node:assert/strict";
import test from "node:test";

import { pause, startBrowser, startLocalApp } from "./helpers/local-browser.mjs";

const iPhoneSafari =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const androidChrome =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const modes = [
  {
    name: "iPhone Safari",
    userAgent: iPhoneSafari,
    platform: "iPhone",
    displayMode: "browser",
    expectedDisplayMode: "browser",
  },
  {
    name: "iPhone Home Screen",
    userAgent: iPhoneSafari,
    platform: "iPhone",
    displayMode: "standalone-legacy",
    expectedDisplayMode: "standalone",
  },
  {
    name: "Android installed PWA",
    userAgent: androidChrome,
    platform: "Linux armv8l",
    displayMode: "standalone-modern",
    expectedDisplayMode: "standalone",
  },
];
const circleCounts = [0, 3, 12];

async function waitFor(browser, expression, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`${label}: ${JSON.stringify(browser.exceptions)}`);
}

test("V2 Circle counts and Lounge access stay consistent across mobile client modes", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));

  for (const mode of modes) {
    for (const count of circleCounts) {
      await t.test(`${mode.name}, ${count} Circles`, async () => {
        const browser = await startBrowser(390, 844, {
          displayMode: mode.displayMode,
          safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
        });
        try {
          await browser.send("Network.setUserAgentOverride", {
            userAgent: mode.userAgent,
            platform: mode.platform,
            acceptLanguage: "en-US,en;q=0.9",
          });
          await browser.send("Page.navigate", {
            url: `http://127.0.0.1:${server.address().port}/?loungeCircles=${count}`,
          });
          await waitFor(
            browser,
            "window.__mobileLayoutTest?.authReady === true",
            "Fictional account did not load",
          );
          await browser.evaluate("window.showScreen('societyLounge')");
          await waitFor(
            browser,
            `document.documentElement.dataset.ssDisplayMode === ${JSON.stringify(mode.expectedDisplayMode)}`,
            "Expected browser or standalone display mode did not initialize",
          );
          await waitFor(
            browser,
            `document.querySelector('#societyLoungeCircleCount')?.textContent === ${JSON.stringify(String(count))}`,
            "The verified Reader Circle total did not settle",
          );

          const result = await browser.evaluate(`(() => {
            const list = document.querySelector("#societyLoungeCircleList");
            const cards = [...list.querySelectorAll("[data-circle-id]")];
            const lounge = document.querySelector("#societyLoungeScreen");
            const hero = document.querySelector(".society-lounge-hero");
            const nav = document.querySelector("#mainNav");
            return {
              userAgent: navigator.userAgent,
              displayMode: document.documentElement.dataset.ssDisplayMode,
              count: document.querySelector("#societyLoungeCircleCount").textContent,
              countLabel: document.querySelector("#societyLoungeCircleCountLabel").textContent,
              cardCount: cards.length,
              names: cards.map(card => card.textContent.trim()),
              hasMembershipWarning: list.textContent.includes("Circle membership verification is incomplete") ||
                list.textContent.includes("Your circle access could not be verified"),
              loungeActive: lounge.classList.contains("active"),
              heroImage: getComputedStyle(hero, "::before").backgroundImage,
              navigationLeather: getComputedStyle(nav, "::before").backgroundImage,
              navigationCrest: getComputedStyle(nav, "::after").backgroundImage,
              v2PointerCount: Object.keys(
                window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader/clubs") || {}
              ).filter(id => id.startsWith("v2_")).length,
              writes: window.__mobileLayoutTest.writes.map(write => write.path)
            };
          })()`);

          assert.ok(result.userAgent.includes(mode.platform === "iPhone" ? "iPhone" : "Android"));
          assert.equal(result.displayMode, mode.expectedDisplayMode);
          assert.equal(result.count, String(count));
          assert.equal(result.countLabel, count === 1 ? "reading circle" : "reading circles");
          assert.equal(result.cardCount, count);
          assert.equal(result.v2PointerCount, count);
          assert.equal(result.hasMembershipWarning, false);
          assert.equal(result.loungeActive, true);
          assert.match(result.heroImage, /society-lounge-intimate-english-club\.jpg/);
          assert.match(result.navigationLeather, /alcove-cinematic-leather-v1\.jpg/);
          assert.match(result.navigationCrest, /spine-society-monogram-complete\.png/);
          assert.equal(result.writes.some(path =>
            path?.startsWith("circleMembershipsV2/") ||
            path?.startsWith("readerCirclesV2/") ||
            path?.startsWith("circleInvitations/") ||
            path?.startsWith("users/fictional-mobile-layout-reader/clubs/v2_")), false);
          assert.deepEqual(browser.exceptions, []);
        } finally {
          await browser.close();
        }
      });
    }
  }
});

test("the current V2 shell and module graph use the refreshed cache revision", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await startBrowser(390, 844);
  t.after(() => browser.close());

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/`,
  });
  await waitFor(browser, "document.readyState === 'complete'", "App shell did not load");
  const result = await browser.evaluate(`(() => {
    const revision = window.SPINE_ASSET_REVISION;
    const app = document.querySelector('script[type="module"][src*="script.js"]');
    const imports = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    return {
      revision,
      appRevision: new URL(app.src).searchParams.get("v"),
      imports: Object.values(imports).map(url => new URL(url).searchParams.get("v"))
    };
  })()`);

  assert.equal(result.revision, "spine-20261230-v2-membership-01");
  assert.equal(result.appRevision, result.revision);
  assert.ok(result.imports.length >= 30);
  assert.ok(result.imports.every(revision => revision === result.revision));
  assert.equal(
    await browser.evaluate("navigator.serviceWorker?.getRegistrations().then(list => list.length) ?? 0"),
    0,
  );
  assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
});
