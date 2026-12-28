import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

const revision = "spine-20261227-cross-platform-01";
const safeAreaInsets = { top: 59, right: 0, bottom: 34, left: 0 };
const viewports = [
  [320, 700],
  [375, 812],
  [390, 844],
  [430, 932],
];
const modes = ["browser", "standalone-legacy", "standalone-modern"];

async function until(browser, expression, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`${label}: ${JSON.stringify(browser.exceptions)}`);
}

async function enterApp(browser) {
  await until(browser, "Boolean(window.__mobileLayoutTest?.authReady)", "Local fictional account did not load");
  await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
  await pause(1250);
}

async function readLayout(browser, screenId) {
  return browser.evaluate(`(() => {
    const rect = node => {
      const r = node.getBoundingClientRect();
      return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height };
    };
    const screen = document.getElementById(${JSON.stringify(screenId)});
    const app = document.getElementById("mainApp");
    const nav = document.getElementById("mainNav");
    const wall = getComputedStyle(app, "::after");
    const navStyle = getComputedStyle(nav);
    const navRect = rect(nav);
    const appRect = rect(app);
    const screenRect = rect(screen);
    return {
      id: screen.id,
      active: screen.classList.contains("active"),
      shown: getComputedStyle(screen).display !== "none" && !screen.hidden,
      width: innerWidth,
      height: visualViewport?.height || innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      app: appRect,
      screen: screenRect,
      background: getComputedStyle(app).backgroundImage,
      rootBackground: getComputedStyle(document.body).backgroundImage,
      wall: {
        position: wall.position,
        bottom: wall.bottom,
        height: wall.height,
        background: wall.backgroundImage
      },
      nav: {
        display: navStyle.display,
        position: navStyle.position,
        top: navRect.top,
        bottom: navRect.bottom,
        width: navRect.width,
        paddingBottom: navStyle.paddingBottom
      }
    };
  })()`);
}

function assertViewportLayout(layout, mode) {
  assert.equal(layout.active, true, `${layout.id} should become active`);
  assert.equal(layout.shown, true, `${layout.id} should be visible`);
  assert.ok(layout.documentWidth <= layout.width + 1, `${layout.id} created horizontal page overflow`);
  assert.ok(layout.app.left >= -1 && layout.app.right <= layout.width + 1,
    `${layout.id} pushed the app outside the viewport`);
  assert.ok(layout.screen.left >= -1 && layout.screen.right <= layout.width + 1,
    `${layout.id} pushed its content outside the viewport`);
  if (layout.nav.display !== "none") {
    assert.ok(Math.abs(layout.nav.bottom - layout.height) < 1, `${layout.id} dock left the visible viewport`);
    assert.ok(Number.parseFloat(layout.nav.paddingBottom) >= safeAreaInsets.bottom,
      `${layout.id} dock ignored the emulated bottom safe area`);
  }
  if (layout.id === "bookmarksScreen") {
    assert.match(layout.background, /damask-wallpaper\.webp/);
    assert.equal(layout.wall.position, "absolute");
    assert.equal(layout.wall.bottom, "0px");
    assert.ok(Math.abs(Number.parseFloat(layout.wall.height) - layout.width * 0.5234) < 1,
      "The approved walnut artwork must keep its viewport width proportion.");
    assert.match(layout.wall.background, /walnut-wainscoting\.webp/);
  }
  if (mode !== "browser") assert.ok(layout.nav.width <= layout.width + 1);
}

test("the main app keeps approved screens consistent across mobile display modes", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  const reference = new Map();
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

  for (const [width, height] of viewports) {
    for (const mode of modes) {
      await t.test(`${width}x${height} ${mode}`, async () => {
        const browser = await startBrowser(width, height, { displayMode: mode, safeAreaInsets });
        try {
          await browser.send("Page.navigate", {
            url: `http://127.0.0.1:${server.address().port}/?books=3&bookmarks=25`,
          });
          await enterApp(browser);

          const bootstrap = await browser.evaluate(`(() => ({
            mode: document.documentElement.dataset.ssDisplayMode,
            assetRevision: window.SPINE_ASSET_REVISION,
            viewportHeight: getComputedStyle(document.documentElement).getPropertyValue("--ss-viewport-height").trim(),
            standalone: navigator.standalone === true,
            displayMode: matchMedia("(display-mode: standalone)").matches,
            cover: document.querySelector(".society-cover-image").currentSrc,
            coverFit: getComputedStyle(document.querySelector(".society-cover-image")).objectFit,
            imports: JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports,
            resources: performance.getEntriesByType("resource").map(entry => entry.name)
          }))()`);
          const standaloneExpected = mode !== "browser";
          assert.equal(bootstrap.mode, standaloneExpected ? "standalone" : "browser");
          assert.equal(bootstrap.standalone, mode === "standalone" || mode === "standalone-legacy");
          assert.equal(bootstrap.displayMode, mode === "standalone" || mode === "standalone-modern");
          assert.equal(bootstrap.assetRevision, revision);
          // Every size in this matrix is a full-height phone shape, in all three modes.
          assert.ok(bootstrap.cover.endsWith(`/Spine-Society-Cover.png?v=${revision}`), bootstrap.cover);
          assert.equal(bootstrap.coverFit, "cover");
          assert.ok(Object.keys(bootstrap.imports).length >= 30, "The import map must version the full local module graph.");
          for (const value of Object.values(bootstrap.imports)) {
            assert.equal(new URL(value).searchParams.get("v"), revision);
          }
          const localVersionedAssets = bootstrap.resources.filter(name => {
            const url = new URL(name);
            return url.origin === `http://127.0.0.1:${server.address().port}` &&
              /\.(?:css|js|mjs)$/.test(url.pathname) &&
              !url.pathname.includes("/tests/helpers/");
          });
          assert.ok(localVersionedAssets.length >= 40, "The app should load its versioned shell and module assets.");
          for (const asset of localVersionedAssets) {
            assert.equal(new URL(asset).searchParams.get("v"), revision, `${asset} is missing the release query.`);
          }

          for (const route of routes) {
            await browser.evaluate(route.open);
            await pause(80);
            if (route.screen === "bookmarksScreen") {
              await browser.evaluate(`(() => {
                while (document.querySelector(".dr-load-more")) {
                  document.querySelector(".dr-load-more").click();
                }
              })()`);
              await pause(80);
            }
            const layout = await readLayout(browser, route.screen);
            assertViewportLayout(layout, mode);
            const key = `${width}:${route.screen}`;
            const comparable = {
              appLeft: layout.app.left,
              appRight: layout.app.right,
              screenLeft: layout.screen.left,
              screenRight: layout.screen.right,
              navDisplay: layout.nav.display,
              navPosition: layout.nav.position,
              navTop: layout.nav.top,
              navBottom: layout.nav.bottom,
              navWidth: layout.nav.width,
              navPaddingBottom: layout.nav.paddingBottom,
              background: layout.background,
              rootBackground: layout.rootBackground,
              wall: layout.wall,
            };
            if (mode === "browser") reference.set(key, comparable);
            else assert.deepEqual(comparable, reference.get(key), `${route.screen} differs by display mode.`);
            if (route.screen === "bookmarksScreen") {
              await browser.evaluate(`(() => {
                const screen = document.getElementById("collectionScreen");
                screen.scrollTop = screen.scrollHeight;
              })()`);
              await pause(60);
              const wallAfterScroll = await browser.evaluate(`(() => {
                const app = document.getElementById("mainApp");
                const wall = getComputedStyle(app, "::after");
                const nav = document.getElementById("mainNav").getBoundingClientRect();
                return {
                  scrollTop: document.getElementById("collectionScreen").scrollTop,
                  wallPosition: wall.position,
                  wallBottom: wall.bottom,
                  wallHeight: wall.height,
                  navBottom: nav.bottom,
                  viewport: visualViewport?.height || innerHeight
                };
              })()`);
              assert.ok(wallAfterScroll.scrollTop > 0, "Dog-Eared must actually scroll for this check to mean anything.");
              assert.equal(wallAfterScroll.wallPosition, "absolute");
              assert.equal(wallAfterScroll.wallBottom, "0px");
              assert.equal(wallAfterScroll.wallHeight, layout.wall.height);
              assert.ok(Math.abs(wallAfterScroll.navBottom - wallAfterScroll.viewport) < 1);
            }
          }

          await browser.send("Emulation.setDeviceMetricsOverride", {
            width,
            height: height - 80,
            deviceScaleFactor: 1,
            mobile: true,
          });
          await pause(80);
          const resized = await browser.evaluate(`(() => ({
            viewport: visualViewport?.height || innerHeight,
            cssHeight: getComputedStyle(document.documentElement).getPropertyValue("--ss-viewport-height").trim(),
            navBottom: document.querySelector("#mainNav").getBoundingClientRect().bottom,
            navDisplay: getComputedStyle(document.querySelector("#mainNav")).display
          }))()`);
          assert.ok(Math.abs(Number.parseFloat(resized.cssHeight) - resized.viewport) < 1,
            "The shared viewport height must track browser-chrome/keyboard resizing.");
          if (resized.navDisplay !== "none") {
            assert.ok(Math.abs(resized.navBottom - resized.viewport) < 1,
              "The dock must follow a changing visible viewport.");
          }
          assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
        } finally {
          await browser.close();
        }
      });
    }
  }
});

test("the signed-out account and standalone Circle of Fate use the same viewport foundation", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));

  for (const mode of modes) {
    await t.test(`signed-out account at 390px in ${mode}`, async () => {
      const browser = await startBrowser(390, 844, { displayMode: mode, safeAreaInsets });
      try {
        await browser.send("Page.navigate", {
          url: `http://127.0.0.1:${server.address().port}/?signedOut=1`,
        });
        await until(browser, "Boolean(window.__mobileLayoutTest?.authReady)", "Signed-out account did not load");
        await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
        await pause(1250);
        const login = await browser.evaluate(`(() => {
          const auth = document.querySelector("#authScreen");
          const main = document.querySelector("#mainApp");
          const nav = document.querySelector("#mainNav");
          const rect = auth.getBoundingClientRect();
          const email = document.querySelector("#loginEmail").getBoundingClientRect();
          return {
            authDisplay: getComputedStyle(auth).display,
            authHeight: rect.height,
            viewport: visualViewport?.height || innerHeight,
            emailInside: email.left >= 0 && email.right <= innerWidth,
            mainDisplay: getComputedStyle(main).display,
            navDisplay: getComputedStyle(nav).display,
            docWidth: document.documentElement.scrollWidth
          };
        })()`);
        assert.equal(login.authDisplay, "block");
        assert.ok(Math.abs(login.authHeight - login.viewport) < 1);
        assert.equal(login.emailInside, true);
        assert.equal(login.mainDisplay, "none");
        assert.equal(login.navDisplay, "none");
        assert.ok(login.docWidth <= 391);

        await browser.send("Emulation.setDeviceMetricsOverride", {
          width: 390,
          height: 650,
          deviceScaleFactor: 1,
          mobile: true,
        });
        await pause(80);
        assert.ok(Math.abs(Number.parseFloat(await browser.evaluate(
          "getComputedStyle(document.documentElement).getPropertyValue('--ss-viewport-height')"
        )) - 650) < 1, "The account screen must resize with the visible viewport.");
        assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
      } finally {
        await browser.close();
      }
    });
  }

  for (const [width, height] of [[320, 700], [390, 844], [430, 932]]) {
    for (const mode of ["browser", "standalone"]) {
      await t.test(`direct Circle of Fate at ${width}px in ${mode}`, async () => {
        const browser = await startBrowser(width, height, { displayMode: mode, safeAreaInsets });
        try {
          await browser.send("Page.navigate", {
            url: `http://127.0.0.1:${server.address().port}/circle-of-fate.html`,
          });
          await until(browser, "document.readyState === 'complete' && !!document.querySelector('#room')",
            "Standalone Circle of Fate did not load");
          const layout = await browser.evaluate(`(() => {
            const app = document.querySelector("#app");
            const room = document.querySelector("#room");
            return {
              title: document.querySelector("#title").innerText,
              appHeight: app.getBoundingClientRect().height,
              viewport: visualViewport?.height || innerHeight,
              roomWidth: room.getBoundingClientRect().width,
              documentWidth: document.documentElement.scrollWidth,
              revision: document.documentElement.dataset.ssAssetRevision,
              assets: performance.getEntriesByType("resource").map(entry => entry.name)
            };
          })()`);
          assert.match(layout.title, /Circle of Fate/);
          assert.ok(layout.appHeight >= layout.viewport - 1);
          assert.ok(layout.roomWidth <= width + 1);
          assert.ok(layout.documentWidth <= width + 1);
          assert.equal(layout.revision, revision);
          for (const asset of layout.assets.filter(name =>
            new URL(name).origin === `http://127.0.0.1:${server.address().port}` &&
            /\.(?:css|js)$/.test(new URL(name).pathname))) {
            assert.equal(new URL(asset).searchParams.get("v"), revision, `${asset} is missing the release query.`);
          }
          assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
        } finally {
          await browser.close();
        }
      });
    }
  }
});

test("cover artwork follows the screen shape, identically in every display mode", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));
  for (const mode of modes) {
    await t.test(mode, async () => {
      const browser = await startBrowser(390, 844, { displayMode: mode, safeAreaInsets });
      try {
        await browser.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
        const cover = "document.querySelector('.society-cover-image')?.currentSrc";
        await until(browser, `(${cover} || "").includes("Spine-Society-Cover.png")`, "Tall cover missing");
        // Safari with its toolbars showing leaves a shorter, wider viewport.
        await browser.send("Emulation.setDeviceMetricsOverride", {
          width: 390, height: 664, deviceScaleFactor: 1, mobile: true,
        });
        await until(browser, `${cover}.includes("spine-society-cover-safari.jpg")`, "Short cover missing");
      } finally {
        await browser.close();
      }
    });
  }
});
