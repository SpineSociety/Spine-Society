import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

for (const width of [375, 390]) {
  for (const savedCount of [0, 8, 40]) {
    test(`wainscoting keeps its carved artwork at ${width}px with ${savedCount} saved books`, async () => {
      const server = await startLocalApp();
      const height = savedCount === 0 ? 1200 : width === 390 ? 844 : 812;
      const browser = await startBrowser(width, height);
      try {
        await browser.send("Page.navigate", {
          url: `http://127.0.0.1:${server.address().port}/?books=3&bookmarks=${savedCount}`,
        });
        let ready = false;
        for (let attempt = 0; attempt < 100; attempt += 1) {
          ready = await browser.evaluate("Boolean(window.__mobileLayoutTest?.authReady)");
          if (ready) break;
          await pause(100);
        }
        assert.equal(ready, true, JSON.stringify(browser.exceptions));

        await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
        await pause(300);
        await browser.evaluate("document.querySelector('[data-library-view=\"bookmarks\"]').click()");
        for (let attempt = 0; attempt < 60; attempt += 1) {
          if (await browser.evaluate(
            `document.querySelectorAll('#bookmarksList .dr-book').length === ${savedCount}`,
          )) break;
          await pause(50);
        }
        assert.equal(await browser.evaluate(
          "document.querySelectorAll('#bookmarksList .dr-book').length",
        ), savedCount);

        if (savedCount > 0) {
          await browser.evaluate(`(() => {
            const screen = document.querySelector('#collectionScreen');
            screen.scrollTop = screen.scrollHeight;
          })()`);
        }
        await pause(100);

        const state = await browser.evaluate(`(() => {
          const screen = document.querySelector('#collectionScreen');
          const wall = document.querySelector('#discoveryWainscoting');
          const nav = document.querySelector('#mainNav');
          const wallRect = wall.getBoundingClientRect();
          const screenRect = screen.getBoundingClientRect();
          const extension = getComputedStyle(wall, '::after');
          const navRect = nav.getBoundingClientRect();
          return {
            savedCount: document.querySelectorAll('#bookmarksList .dr-book').length,
            wallHeight: wallRect.height,
            wallBottomGap: screenRect.bottom - wallRect.bottom,
            originalArt: getComputedStyle(wall).backgroundImage,
            originalSize: getComputedStyle(wall).backgroundSize,
            extensionPosition: extension.position,
            extensionTop: extension.top,
            extensionHeight: parseFloat(extension.height),
            extensionAsset: extension.backgroundImage,
            extensionSize: extension.backgroundSize,
            dockPosition: getComputedStyle(nav).position,
            dockBottom: innerHeight - navRect.bottom,
            bottomPadding: getComputedStyle(screen).paddingBottom,
            pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
          };
        })()`);

        assert.equal(state.savedCount, savedCount);
        assert.match(state.originalArt, /discovery-room-antiquarian-continuous-wainscoting/);
        assert.doesNotMatch(state.originalArt, /panel-extension/);
        assert.equal(state.originalSize, "100% 308px");
        assert.equal(state.extensionPosition, "absolute");
        assert.equal(state.extensionTop, "308px");
        assert.match(state.extensionAsset, /discovery-room-antiquarian-panel-extension/);
        assert.equal(state.extensionSize, "100% 163px");
        assert.ok(Math.abs(state.wallBottomGap) < 1.5,
          `woodwork should end with the room content: ${JSON.stringify(state)}`);
        assert.equal(state.dockPosition, "fixed");
        assert.ok(Math.abs(state.dockBottom) < 1);
        assert.equal(state.bottomPadding, "0px");
        assert.equal(state.pageOverflow, false);

        if (savedCount === 0) {
          assert.ok(state.wallHeight > 308,
            `an empty tall room should grow only its lower woodwork: ${JSON.stringify(state)}`);
          assert.ok(Math.abs(state.extensionHeight - (state.wallHeight - 308)) < 1);
        } else {
          assert.equal(state.wallHeight, 308,
            "a full shelf stack keeps the approved panel proportions");
          assert.equal(state.extensionHeight, 0,
            "the extension must not alter panels when content already fills the room");
        }
        assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
      } finally {
        await browser.close();
        await new Promise(resolve => server.close(resolve));
      }
    });
  }
}
