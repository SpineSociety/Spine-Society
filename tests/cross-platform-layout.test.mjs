import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

const viewports = [
  { name: "Android phone Chrome emulation", width: 360, height: 800, mobile: true, displayMode: "browser" },
  { name: "Android installed-app emulation", width: 412, height: 915, mobile: true, displayMode: "standalone-modern" },
  { name: "tablet portrait", width: 768, height: 1024, mobile: true, displayMode: "browser",
    safeAreaInsets: { top: 24, right: 0, bottom: 20, left: 0 } },
  { name: "large tablet portrait", width: 820, height: 1180, mobile: true, displayMode: "browser",
    safeAreaInsets: { top: 24, right: 0, bottom: 20, left: 0 } },
  { name: "tablet landscape installed-app emulation", width: 1024, height: 768, mobile: true, displayMode: "standalone-modern",
    safeAreaInsets: { top: 0, right: 20, bottom: 20, left: 20 } },
  { name: "wide tablet landscape", width: 1280, height: 800, mobile: true, displayMode: "browser",
    safeAreaInsets: { top: 0, right: 18, bottom: 18, left: 18 } },
  { name: "desktop Chrome viewport", width: 1280, height: 800, mobile: false, displayMode: "browser" },
  { name: "desktop laptop viewport", width: 1366, height: 768, mobile: false, displayMode: "browser" },
  { name: "desktop large viewport", width: 1440, height: 900, mobile: false, displayMode: "browser" },
  { name: "wide desktop viewport", width: 1920, height: 1080, mobile: false, displayMode: "browser" },
];

const routes = [
  { open: "document.getElementById('nookTab').click()", screen: "nookScreen" },
  { open: "document.getElementById('randomizerTab').click()", screen: "randomizerScreen" },
  { open: "window.showScreen('club')", screen: "clubScreen" },
  { open: "window.showScreen('societyLounge')", screen: "societyLoungeScreen" },
  { open: "window.showLibraryView('collection')", screen: "collectionScreen" },
  { open: "window.showLibraryView('bookmarks')", screen: "bookmarksScreen" },
  { open: "window.showScreen('circleOfFate')", screen: "circleOfFateScreen" },
  { open: "document.getElementById('stacksTab').click()", screen: "stacksScreen" },
  { open: "window.showScreen('marginalia')", screen: "marginaliaScreen" },
  { open: "document.getElementById('reflectionTab').click()", screen: "reflectionScreen" },
  { open: "document.getElementById('profileTab').click()", screen: "profileScreen" },
];

async function until(browser, expression, message) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`${message}: ${JSON.stringify(browser.exceptions)}`);
}

async function enterApp(browser, port) {
  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${port}/?books=14&bookmarks=25`,
  });
  await until(browser, "Boolean(window.__mobileLayoutTest?.authReady)", "Fictional local account did not load");
  await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
  await pause(1250);
}

async function measureScreen(browser, screenId) {
  return browser.evaluate(`(() => {
    const rect = node => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
    };
    const screen = document.getElementById(${JSON.stringify(screenId)});
    const app = document.getElementById("mainApp");
    const nav = document.getElementById("mainNav");
    const navStyle = getComputedStyle(nav);
    return {
      id: screen.id,
      active: screen.classList.contains("active"),
      shown: getComputedStyle(screen).display !== "none" && !screen.hidden,
      width: visualViewport?.width || innerWidth,
      height: visualViewport?.height || innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      app: rect(app),
      screen: rect(screen),
      nav: { display: navStyle.display, position: navStyle.position, ...rect(nav) },
      mode: document.documentElement.dataset.ssDisplayMode
    };
  })()`);
}

test("all primary screens stay in bounds across mobile, tablet, and desktop emulation", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));

  for (const viewport of viewports) {
    await t.test(`${viewport.name} ${viewport.width}x${viewport.height}`, async () => {
      const browser = await startBrowser(viewport.width, viewport.height, {
        mobile: viewport.mobile,
        displayMode: viewport.displayMode,
        safeAreaInsets: viewport.safeAreaInsets || null,
      });
      try {
        await enterApp(browser, server.address().port);
        const expectedMode = viewport.displayMode === "browser" ? "browser" : "standalone";
        assert.equal(await browser.evaluate("document.documentElement.dataset.ssDisplayMode"), expectedMode);

        for (const route of routes) {
          await browser.evaluate(route.open);
          await pause(100);
          if (route.screen === "bookmarksScreen") {
            await browser.evaluate(`(() => {
              while (document.querySelector(".dr-load-more")) {
                document.querySelector(".dr-load-more").click();
              }
            })()`);
            await pause(60);
          }
          const layout = await measureScreen(browser, route.screen);
          assert.equal(layout.active, true, `${route.screen} did not activate`);
          assert.equal(layout.shown, true, `${route.screen} is not visible`);
          assert.ok(layout.documentWidth <= layout.width + 1,
            `${route.screen} creates horizontal overflow at ${viewport.width}px`);
          assert.ok(layout.app.left >= -1 && layout.app.right <= layout.width + 1,
            `${route.screen} moves the app outside the viewport`);
          assert.ok(layout.screen.left >= -1 && layout.screen.right <= layout.width + 1,
            `${route.screen} moves its content outside the viewport`);
          if (layout.nav.display !== "none") {
            assert.ok(layout.nav.left >= -1 && layout.nav.right <= layout.width + 1,
              `${route.screen} moves navigation outside the viewport`);
            if (layout.nav.position === "fixed") {
              assert.ok(Math.abs(layout.nav.bottom - layout.height) < 1,
                `${route.screen} leaves fixed navigation outside the visible viewport`);
            }
          }
        }

        assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
      } finally {
        await browser.close();
      }
    });
  }
});

test("the direct Circle of Fate page stays in bounds on phone, tablet, and desktop", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const directViewports = [
    { name: "phone browser", width: 390, height: 844, mobile: true, displayMode: "browser" },
    { name: "tablet landscape", width: 1024, height: 768, mobile: true, displayMode: "standalone-modern" },
    { name: "desktop", width: 1440, height: 900, mobile: false, displayMode: "browser" },
  ];

  for (const viewport of directViewports) {
    await t.test(viewport.name, async () => {
      const browser = await startBrowser(viewport.width, viewport.height, {
        mobile: viewport.mobile,
        displayMode: viewport.displayMode,
      });
      try {
        await browser.send("Page.navigate", {
          url: `http://127.0.0.1:${server.address().port}/circle-of-fate.html`,
        });
        await until(browser, "document.readyState === 'complete' && !!document.querySelector('#room')",
          "The direct Circle of Fate page did not load");
        const layout = await browser.evaluate(`(() => {
          const app = document.querySelector("#app");
          const room = document.querySelector("#room");
          const appBox = app.getBoundingClientRect();
          const roomBox = room.getBoundingClientRect();
          return {
            width: visualViewport?.width || innerWidth,
            appLeft: appBox.left,
            appRight: appBox.right,
            roomLeft: roomBox.left,
            roomRight: roomBox.right,
            documentWidth: document.documentElement.scrollWidth,
            mode: document.documentElement.dataset.ssDisplayMode
          };
        })()`);
        assert.ok(layout.documentWidth <= layout.width + 1, "The direct page creates horizontal overflow.");
        assert.ok(layout.appLeft >= -1 && layout.appRight <= layout.width + 1,
          "The direct app shell extends outside the viewport.");
        assert.ok(layout.roomLeft >= -1 && layout.roomRight <= layout.width + 1,
          "The Circle of Fate room extends outside the viewport.");
        assert.equal(layout.mode, viewport.displayMode === "browser" ? "browser" : "standalone");
        assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
      } finally {
        await browser.close();
      }
    });
  }
});

test("Reader and settings overlays remain usable on phone, tablet, and desktop", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const overlayViewports = [
    { name: "phone", width: 360, height: 800, mobile: true, displayMode: "browser" },
    { name: "tablet landscape", width: 1024, height: 768, mobile: true, displayMode: "standalone-modern" },
    { name: "desktop", width: 1280, height: 800, mobile: false, displayMode: "browser" },
  ];

  for (const viewport of overlayViewports) {
    await t.test(viewport.name, async () => {
      const browser = await startBrowser(viewport.width, viewport.height, {
        mobile: viewport.mobile,
        displayMode: viewport.displayMode,
      });
      try {
        await enterApp(browser, server.address().port);
        await browser.evaluate("window.showScreen('profile')");
        await until(browser,
          "Boolean(document.querySelector('#goldenReaderHost')?.shadowRoot?.querySelector('[data-action=\"edit\"]'))",
          "Reader profile did not render");
        await browser.evaluate(
          "document.querySelector('#goldenReaderHost').shadowRoot.querySelector('[data-action=\"edit\"]').click()"
        );
        await until(browser,
          "document.body.classList.contains('reader-editor-open')",
          "Reader editor did not open");

        const editor = await browser.evaluate(`(() => {
          const save = document.getElementById("readerSaveChanges");
          save.scrollIntoView({ block: "end", behavior: "instant" });
          const navigation = document.getElementById("mainNav");
          const navigationTop = navigation.getBoundingClientRect().top;
          const saveRect = save.getBoundingClientRect();
          if (saveRect.bottom > navigationTop - 12) {
            window.scrollBy({
              top: saveRect.bottom - navigationTop + 12,
              behavior: "instant"
            });
          }
          const rect = save.getBoundingClientRect();
          const dock = navigation.getBoundingClientRect();
          return {
            width: document.documentElement.scrollWidth,
            viewport: visualViewport?.width || innerWidth,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            dockTop: dock.top
          };
        })()`);
        assert.ok(editor.width <= editor.viewport + 1, "Reader editor creates horizontal overflow.");
        assert.ok(editor.left >= -1 && editor.right <= viewport.width + 1,
          "Reader editor actions extend outside the viewport.");
        assert.ok(editor.top >= -1 && editor.bottom <= editor.dockTop - 1,
          "Reader editor save action is not reachable above the navigation dock.");
        await browser.evaluate("document.getElementById('readerEditBack').click()");

        await browser.evaluate("window.openReaderProfile('fictional-mobile-layout-reader')");
        await until(browser,
          "document.getElementById('readerProfileModal')?.style.display === 'flex'",
          "Fictional Reader profile did not open");
        const readerProfile = await browser.evaluate(`(() => {
          const modal = document.getElementById("readerProfileModal");
          const card = modal.firstElementChild.getBoundingClientRect();
          return {
            width: document.documentElement.scrollWidth,
            viewport: visualViewport?.width || innerWidth,
            left: card.left,
            right: card.right,
            top: card.top
          };
        })()`);
        assert.ok(readerProfile.width <= readerProfile.viewport + 1,
          "Reader profile creates horizontal overflow.");
        assert.ok(readerProfile.left >= -1 && readerProfile.right <= viewport.width + 1,
          "Reader profile card extends outside the viewport.");
        assert.ok(readerProfile.top >= 0, "Reader profile card begins above the viewport.");
        await browser.evaluate("window.closeReaderProfileModal()");

        await browser.evaluate(`(() => {
          window.showScreen("club");
          window.currentClubId = "fictional-mobile-layout-circle";
          window.opencircleSettingsModal();
        })()`);
        const circleSettings = await browser.evaluate(`(() => {
          const modal = document.getElementById("circleSettingsModal");
          const card = modal.firstElementChild.getBoundingClientRect();
          return {
            display: getComputedStyle(modal).display,
            width: document.documentElement.scrollWidth,
            viewport: visualViewport?.width || innerWidth,
            height: visualViewport?.height || innerHeight,
            left: card.left,
            right: card.right,
            top: card.top,
            bottom: card.bottom
          };
        })()`);
        assert.equal(circleSettings.display, "flex");
        assert.ok(circleSettings.width <= circleSettings.viewport + 1,
          "Circle settings create horizontal overflow.");
        assert.ok(circleSettings.left >= 0 && circleSettings.right <= viewport.width,
          "Circle settings card extends outside the viewport.");
        assert.ok(circleSettings.top >= 0 && circleSettings.bottom <= viewport.height,
          "Circle settings card is clipped vertically.");
        await browser.evaluate("window.closecircleSettingsModal()");

        await browser.evaluate(`(() => {
          window.showScreen("circleOfFate");
          document.getElementById("circleOfFateSettingsModal").hidden = false;
        })()`);
        const fateSettings = await browser.evaluate(`(() => {
          const modal = document.getElementById("circleOfFateSettingsModal");
          const dialog = modal.querySelector(".cf-settings-dialog").getBoundingClientRect();
          return {
            display: getComputedStyle(modal).display,
            width: document.documentElement.scrollWidth,
            viewport: visualViewport?.width || innerWidth,
            height: visualViewport?.height || innerHeight,
            left: dialog.left,
            right: dialog.right,
            top: dialog.top,
            bottom: dialog.bottom
          };
        })()`);
        assert.equal(fateSettings.display, "grid");
        assert.ok(fateSettings.width <= fateSettings.viewport + 1,
          "Circle of Fate settings create horizontal overflow.");
        assert.ok(fateSettings.left >= 0 && fateSettings.right <= viewport.width,
          "Circle of Fate settings card extends outside the viewport.");
        assert.ok(fateSettings.top >= 0 && fateSettings.bottom <= viewport.height,
          "Circle of Fate settings card extends vertically outside the viewport.");
        assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
      } finally {
        await browser.close();
      }
    });
  }
});

test("the signed-out account remains usable when a mobile keyboard shrinks the viewport", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const accountViewports = [
    { name: "Android phone", width: 360, height: 800, mobile: true, displayMode: "browser" },
    { name: "Android installed app", width: 412, height: 915, mobile: true, displayMode: "standalone-modern" },
    { name: "desktop", width: 1280, height: 800, mobile: false, displayMode: "browser" },
  ];

  for (const viewport of accountViewports) {
    await t.test(viewport.name, async () => {
      const browser = await startBrowser(viewport.width, viewport.height, {
        mobile: viewport.mobile,
        displayMode: viewport.displayMode,
      });
      try {
        await browser.send("Page.navigate", {
          url: `http://127.0.0.1:${server.address().port}/?signedOut=1`,
        });
        await until(browser, "Boolean(window.__mobileLayoutTest?.authReady)", "Signed-out account did not load");
        await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
        await pause(1250);

        await browser.send("Emulation.setDeviceMetricsOverride", {
          width: viewport.width,
          height: 560,
          deviceScaleFactor: 1,
          mobile: viewport.mobile,
        });
        await pause(100);

        const layout = await browser.evaluate(`(() => {
          const auth = document.getElementById("authScreen");
          const email = document.getElementById("loginEmail").getBoundingClientRect();
          const password = document.getElementById("loginPassword").getBoundingClientRect();
          const authBox = auth.getBoundingClientRect();
          return {
            display: getComputedStyle(auth).display,
            authHeight: authBox.height,
            viewport: visualViewport?.height || innerHeight,
            emailLeft: email.left,
            emailRight: email.right,
            passwordLeft: password.left,
            passwordRight: password.right,
            documentWidth: document.documentElement.scrollWidth,
            cssViewportHeight: Number.parseFloat(
              getComputedStyle(document.documentElement).getPropertyValue("--ss-viewport-height")
            )
          };
        })()`);
        assert.equal(layout.display, "block");
        assert.ok(Math.abs(layout.authHeight - layout.viewport) < 1);
        assert.ok(Math.abs(layout.cssViewportHeight - layout.viewport) < 1);
        assert.ok(layout.emailLeft >= -1 && layout.emailRight <= viewport.width + 1);
        assert.ok(layout.passwordLeft >= -1 && layout.passwordRight <= viewport.width + 1);
        assert.ok(layout.documentWidth <= viewport.width + 1);
        assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
      } finally {
        await browser.close();
      }
    });
  }
});

test("phone rotation refreshes viewport geometry and keeps the active room in bounds", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await startBrowser(412, 915, {
    mobile: true,
    displayMode: "standalone-modern",
    safeAreaInsets: { top: 24, right: 0, bottom: 20, left: 0 },
  });

  try {
    await enterApp(browser, server.address().port);
    await browser.evaluate("document.getElementById('nookTab').click()");
    await pause(100);
    const portrait = await measureScreen(browser, "nookScreen");
    assert.equal(portrait.width, 412);
    assert.equal(portrait.height, 915);
    assert.equal(portrait.active, true);

    await browser.send("Emulation.setDeviceMetricsOverride", {
      width: 915,
      height: 412,
      deviceScaleFactor: 1,
      mobile: true,
      screenOrientation: { angle: 90, type: "landscapePrimary" },
    });
    await browser.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 0, right: 20, bottom: 20, left: 20 },
    });
    await browser.evaluate("window.dispatchEvent(new Event('orientationchange'))");
    await until(browser,
      "Math.abs(Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ss-viewport-height')) - (visualViewport?.height || innerHeight)) < 1",
      "The responsive viewport height did not update after rotation");
    const landscape = await measureScreen(browser, "nookScreen");
    assert.equal(landscape.width, 915);
    assert.equal(landscape.height, 412);
    assert.equal(landscape.active, true);
    assert.equal(landscape.shown, true);
    assert.equal(landscape.mode, "standalone");
    assert.ok(landscape.documentWidth <= landscape.width + 1);
    assert.ok(landscape.app.left >= -1 && landscape.app.right <= landscape.width + 1);
    assert.ok(landscape.screen.left >= -1 && landscape.screen.right <= landscape.width + 1);
    assert.ok(Math.abs(landscape.nav.bottom - landscape.height) < 1);

    await browser.send("Emulation.setDeviceMetricsOverride", {
      width: 412,
      height: 915,
      deviceScaleFactor: 1,
      mobile: true,
      screenOrientation: { angle: 0, type: "portraitPrimary" },
    });
    await browser.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 24, right: 0, bottom: 20, left: 0 },
    });
    await browser.evaluate("window.dispatchEvent(new Event('orientationchange'))");
    await until(browser,
      "Math.abs(Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ss-viewport-height')) - (visualViewport?.height || innerHeight)) < 1",
      "The responsive viewport height did not restore after rotating back");
    const restoredPortrait = await measureScreen(browser, "nookScreen");
    assert.equal(restoredPortrait.width, 412);
    assert.equal(restoredPortrait.height, 915);
    assert.equal(restoredPortrait.active, true);
    assert.equal(restoredPortrait.mode, "standalone");
    assert.ok(restoredPortrait.documentWidth <= restoredPortrait.width + 1);
    assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
  } finally {
    await browser.close();
  }
});
