import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

for (const width of [375, 390]) {
  test(`the shared leather dock stays fixed across tabs and subpages at ${width}px`, async () => {
    const server = await startLocalApp();
    const browser = await startBrowser(width, width === 390 ? 844 : 812);
    try {
      await browser.send("Page.navigate", {
        url: `http://127.0.0.1:${server.address().port}/?books=3`,
      });
      let ready = false;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        ready = await browser.evaluate("Boolean(window.__mobileLayoutTest?.authReady)");
        if (ready) break;
        await pause(100);
      }
      assert.equal(ready, true, JSON.stringify(browser.exceptions));
      await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
      await pause(350);

      const readDock = () => browser.evaluate(`(() => {
        const nav = document.querySelector('#mainNav');
        const before = getComputedStyle(nav, '::before');
        const after = getComputedStyle(nav, '::after');
        const rect = nav.getBoundingClientRect();
        const mastheads = [...document.querySelectorAll(
          '#libraryV4Masthead, .living-nook-masthead, .society-section-masthead'
        )].filter(node => node.getBoundingClientRect().width > 0 &&
          node.getBoundingClientRect().height > 0).map(node => ({
            id: node.id,
            position: getComputedStyle(node).position,
            top: node.getBoundingClientRect().top,
          }));
        return {
          position: getComputedStyle(nav).position,
          bottom: getComputedStyle(nav).bottom,
          rectBottom: rect.bottom,
          viewportBottom: window.visualViewport?.height || innerHeight,
          width: rect.width,
          height: rect.height,
          leather: before.backgroundImage,
          leatherMask: before.maskImage,
          crest: after.backgroundImage,
          outlineMask: after.backgroundImage,
          mastheads,
        };
      })()`);

      const baseline = await readDock();
      const assertResizesWithViewport = async () => {
        await browser.send("Emulation.setDeviceMetricsOverride", {
          width, height: 700, deviceScaleFactor: 1, mobile: true,
        });
        await pause(40);
        assertDock(await readDock());
        await browser.send("Emulation.setDeviceMetricsOverride", {
          width, height: width === 390 ? 844 : 812, deviceScaleFactor: 1, mobile: true,
        });
        await pause(40);
        assertDock(await readDock());
      };
      const assertDock = dock => {
        assert.equal(dock.position, "fixed");
        assert.equal(dock.bottom, "0px");
        assert.ok(Math.abs(dock.rectBottom - dock.viewportBottom) < 1,
          `dock should touch the visible viewport edge: ${JSON.stringify(dock)}`);
        assert.equal(dock.width, baseline.width);
        assert.equal(dock.height, baseline.height);
        assert.match(dock.leather, /alcove-cinematic-leather-v1/);
        assert.notEqual(dock.leatherMask, "none");
        assert.match(dock.crest, /spine-society-monogram-complete/);
        assert.ok(dock.mastheads.length <= 1, "Room transitions must not leave duplicate mastheads visible.");
        for (const masthead of dock.mastheads) {
          // The existing Library header is a stationary flex sibling outside
          // its scrolling screen, not a position:fixed element.
          if (masthead.id !== "libraryV4Masthead") {
            assert.ok(["fixed", "sticky"].includes(masthead.position));
          }
          assert.ok(masthead.top >= -1 && masthead.top < 70,
            `The existing room masthead must remain at the viewport top: ${JSON.stringify(masthead)}`);
        }
      };
      assertDock(baseline);

      for (const [tabId, screenId] of [
        ["nookTab", "nookScreen"],
        ["randomizerTab", "randomizerScreen"],
        ["stacksTab", "stacksScreen"],
        ["reflectionTab", "reflectionScreen"],
        ["profileTab", "profileScreen"],
      ]) {
        await browser.evaluate(`document.getElementById(${JSON.stringify(tabId)}).click()`);
        for (let attempt = 0; attempt < 30; attempt += 1) {
          if (await browser.evaluate(`document.getElementById(${JSON.stringify(screenId)}).classList.contains('active')`)) break;
          await pause(50);
        }
        assert.equal(await browser.evaluate(
          `document.getElementById(${JSON.stringify(screenId)}).classList.contains('active')`), true);
        assertDock(await readDock());
        await assertResizesWithViewport();
      }

      for (const subpage of ["societyLounge", "club", "marginalia"]) {
        await browser.evaluate(`window.showScreen(${JSON.stringify(subpage)})`);
        assert.equal(await browser.evaluate(
          `document.getElementById(${JSON.stringify(`${subpage}Screen`)}).classList.contains('active')`), true);
        assertDock(await readDock());
        await assertResizesWithViewport();
      }

      await browser.evaluate("document.getElementById('nookTab').click()");
      await browser.evaluate("document.querySelector('[data-library-view=\"collection\"]').click()");
      assertDock(await readDock());
      assert.equal((await readDock()).mastheads.length, 1, "My Collection shows its stationary masthead.");
      const assertLibraryMastheadStationary = async () => {
        const before = (await readDock()).mastheads[0];
        await browser.evaluate(`(() => {
          const screen = document.getElementById("collectionScreen");
          screen.scrollTop += 200;
          const shelves = screen.querySelector(".personal-shelf-viewport");
          if (shelves) shelves.scrollTop += 150;
        })()`);
        const after = (await readDock()).mastheads[0];
        assert.equal(after.top, before.top, "Library content scroll must not move the external masthead.");
      };
      await assertLibraryMastheadStationary();
      await assertResizesWithViewport();
      await browser.evaluate("document.querySelector('[data-library-view=\"bookmarks\"]').click()");
      assertDock(await readDock());
      assert.equal((await readDock()).mastheads.length, 1, "Dog-Eared Pages keeps the shared Library masthead.");
      await assertLibraryMastheadStationary();
      await assertResizesWithViewport();
      assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
    } finally {
      await browser.close();
      await new Promise(resolve => server.close(resolve));
    }
  });
}
