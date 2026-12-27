import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

async function until(browser, expression) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`timed out: ${expression} ${JSON.stringify(browser.exceptions)}`);
}

async function withRoom(width, bookmarks, run) {
  const server = await startLocalApp();
  const browser = await startBrowser(width, width === 375 ? 812 : 844);
  try {
    await browser.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/?books=3&bookmarks=${bookmarks}` });
    await until(browser, "Boolean(window.__mobileLayoutTest?.authReady)");
    await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
    await pause(600);
    await browser.evaluate("showLibraryView('bookmarks')");
    await until(browser, `document.querySelector('#phase3g-bookmark-count').textContent === '${bookmarks}'`);
    await pause(100);
    await run(browser);
    assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
  } finally {
    await browser.close();
    await new Promise(done => server.close(done));
  }
}

const count = selector => `document.querySelectorAll('${selector}').length`;
const fits = `document.documentElement.scrollWidth <= innerWidth &&
  document.querySelector('#collectionScreen').scrollWidth <= document.querySelector('#collectionScreen').clientWidth`;

for (const width of [375, 390]) {
  for (const saved of [0, 1, 5, 25, 100, 260]) {
    test(`every one of ${saved} saved books is reachable at ${width}px`, async () => {
      await withRoom(width, saved, async browser => {
        assert.equal(await browser.evaluate(fits), true);
        while (await browser.evaluate("Boolean(document.querySelector('.dr-load-more'))")) {
          await browser.evaluate("document.querySelector('.dr-load-more').click()");
        }
        assert.equal(await browser.evaluate(count("#bookmarksList .dr-book")), saved);
        assert.equal(await browser.evaluate(
          "[...document.querySelectorAll('.antiquarian-book-row')].every(row => row.querySelector('.dr-book'))"), true);
        assert.equal(await browser.evaluate(fits), true);
      });
    });
  }
}

test("lamp stays centered and the lower wall follows expanding shelves", async () => {
  await withRoom(390, 260, async browser => {
    const geometry = () => browser.evaluate(`(() => {
      const lamp = document.querySelector('.dr-wall-light img');
      const lampRect = lamp.getBoundingClientRect();
      const markRect = document.querySelector('.dr-crown-mark').getBoundingClientRect();
      const caseRect = document.querySelector('.dr-bookcase').getBoundingClientRect();
      const floor = document.querySelector('.dr-room-floor');
      const floorRect = floor.getBoundingClientRect();
      const wall = getComputedStyle(floor, '::before');
      const base = document.querySelector('.dr-bookcase-base').getBoundingClientRect();
      const wallTop = floorRect.top - parseFloat(wall.height);
      return {
        lampLoaded: lamp.complete && lamp.naturalWidth > 0,
        lampCenter: lampRect.left + lampRect.width / 2,
        markCenter: markRect.left + markRect.width / 2,
        caseBottom: caseRect.bottom,
        floorOffset: floorRect.top - caseRect.bottom,
        railBehindCase: wallTop < base.top - 40,
        wallWidth: parseFloat(wall.width),
        panelingAsset: wall.backgroundImage.includes('walnut-wainscoting'),
        baseHeight: base.height,
        bookCount: document.querySelectorAll('#bookmarksList .dr-book').length
      };
    })()`);

    const initial = await geometry();
    assert.equal(initial.lampLoaded, true);
    assert.ok(Math.abs(initial.lampCenter - initial.markCenter) <= 1);
    assert.equal(initial.wallWidth, 390);
    assert.equal(initial.panelingAsset, true);
    assert.equal(initial.railBehindCase, true);
    assert.ok(initial.baseHeight <= 20);

    while (await browser.evaluate("Boolean(document.querySelector('.dr-load-more'))")) {
      await browser.evaluate("document.querySelector('.dr-load-more').click()");
    }

    const expanded = await geometry();
    assert.equal(expanded.bookCount, 260);
    assert.equal(expanded.railBehindCase, true);
    assert.ok(expanded.caseBottom - initial.caseBottom > 5000);
    assert.equal(expanded.floorOffset, initial.floorOffset);
    assert.ok(Math.abs(expanded.lampCenter - expanded.markCenter) <= 1);
    assert.equal(await browser.evaluate(fits), true);
  });
});

test("search, filter, record actions and closing keep saved data correct", async () => {
  await withRoom(390, 3, async browser => {
    const set = (id, value, type) => browser.evaluate(`(() => { const el = document.getElementById('${id}');
      el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('${type}', { bubbles: true })); })()`);
    await set("phase4d-bookmark-search", "Map of Quiet", "input");
    assert.equal(await browser.evaluate(count("#bookmarksList .dr-book")), 1);
    await set("phase4d-bookmark-search", "", "input");
    await set("phase4d-bookmark-filter", "Completed", "change");
    assert.equal(await browser.evaluate(count("#bookmarksList .dr-book")), 2);
    await set("phase4d-bookmark-filter", "all", "change");

    const open = "document.querySelector('#discoveryRecordDialog').open";
    await browser.evaluate("document.querySelector('.dr-book').click()");
    await until(browser, `${open} && document.querySelector('#discoveryRecordDialog').dataset.phase === 'open'`);
    assert.match(await browser.evaluate("document.querySelector('#discoveryRecord').textContent"),
      /The Lantern at Fenwick[\s\S]*Mara Vale[\s\S]*Fictional Source Reader[\s\S]*286 pages/);

    await browser.evaluate("document.querySelector('#discoveryRecord .primary').click()");
    await until(browser, "document.querySelector('.dr-record-status')?.textContent === 'Added to My Collection.'");
    await browser.evaluate("document.querySelector('#discoveryRecord .primary').click()");
    await until(browser, "/already in My Collection/.test(document.querySelector('.dr-record-status').textContent)");

    await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await until(browser, `!${open}`);
    assert.match(await browser.evaluate("document.activeElement.getAttribute('aria-label')"), /The Lantern at Fenwick/);

    await browser.evaluate("document.querySelector('.dr-book').click()");
    await until(browser, `${open} && !!document.querySelector('.dr-remove')`);
    await browser.evaluate("document.querySelector('.dr-remove').click()");
    await until(browser, `${count("#bookmarksList .dr-book")} === 2 && !${open}`);
    assert.deepEqual(await browser.evaluate(`(() => { const data = window.__mobileLayoutTest; return {
      library: Object.keys(data.read('users/' + data.uid + '/library')).length,
      saved: Object.keys(data.read('users/' + data.uid + '/bookmarks')).length }; })()`), { library: 4, saved: 2 });
  });
});

test("reduced motion opens the record without the hardcover sequence", async () => {
  await withRoom(390, 2, async browser => {
    await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await browser.evaluate("document.querySelector('.dr-book').click()");
    assert.equal(await browser.evaluate("document.querySelector('#discoveryRecordDialog').dataset.phase"), "open");
    await browser.evaluate("showScreen('nook')");
    assert.equal(await browser.evaluate("document.querySelector('#discoveryRecordDialog').open"), false);
  });
});
