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

test("walnut artwork reaches the viewport bottom behind the dock", async () => {
  await withRoom(390, 260, async browser => {
    const geometry = () => browser.evaluate(`(() => {
      const lamp = document.querySelector('.dr-wall-light img');
      const lampRect = lamp.getBoundingClientRect();
      const markRect = document.querySelector('.dr-crown-mark').getBoundingClientRect();
      const caseRect = document.querySelector('.dr-bookcase').getBoundingClientRect();
      const mainApp = document.querySelector('#mainApp');
      const collectionScreen = document.querySelector('#collectionScreen');
      const appStyle = getComputedStyle(mainApp);
      const roomWall = getComputedStyle(mainApp, '::after');
      const floor = document.querySelector('.dr-room-floor');
      const floorRect = floor.getBoundingClientRect();
      const floorWall = getComputedStyle(floor, '::before');
      const base = document.querySelector('.dr-bookcase-base').getBoundingClientRect();
      const baseStyle = getComputedStyle(document.querySelector('.dr-bookcase-base'));
      const navRect = document.querySelector('#mainNav').getBoundingClientRect();
      const navStyle = getComputedStyle(document.querySelector('#mainNav'));
      const lampGap = document.querySelector('.dr-bookcase-crown').getBoundingClientRect().top - lampRect.bottom;
      const wallTop = parseFloat(roomWall.top);
      return {
        lampLoaded: lamp.complete && lamp.naturalWidth > 0,
        lampCenter: lampRect.left + lampRect.width / 2,
        markCenter: markRect.left + markRect.width / 2,
        lampGap,
          caseTop: caseRect.top,
        caseBottom: caseRect.bottom,
        floorOffset: floorRect.top - caseRect.bottom,
        wallTop,
        wallPosition: roomWall.position,
        wallZIndex: roomWall.zIndex,
        collectionZIndex: getComputedStyle(collectionScreen).zIndex,
        wallBottom: innerHeight - parseFloat(roomWall.bottom),
        wallHeight: parseFloat(roomWall.height),
        artworkHeight: mainApp.getBoundingClientRect().width * 358 / 684,
        navTop: navRect.top,
        navBottom: navRect.bottom,
        navPosition: navStyle.position,
        navBottomInset: navStyle.bottom,
        navZIndex: navStyle.zIndex,
        wallBackgroundColor: roomWall.backgroundColor,
        appWidth: mainApp.getBoundingClientRect().width,
        appMinWidth: appStyle.minWidth,
        wallpaperBackgroundSize: appStyle.backgroundSize,
        wallpaperBackgroundRepeat: appStyle.backgroundRepeat,
        wallWidth: parseFloat(roomWall.width),
        panelingBackgroundSize: roomWall.backgroundSize,
        panelingBackgroundRepeat: roomWall.backgroundRepeat,
        panelingFilter: roomWall.filter,
        panelingAsset: roomWall.backgroundImage.includes('walnut-wainscoting'),
        floorHeight: floorRect.height,
        floorHasWall: floorWall.content !== 'none' && floorWall.content !== 'normal',
        baseHeight: base.height,
        baseArtwork: baseStyle.borderImageSource.includes('walnut-plinth'),
        bookCount: document.querySelectorAll('#bookmarksList .dr-book').length
      };
    })()`);

    const initial = await geometry();
    assert.equal(initial.lampLoaded, true);
    assert.ok(Math.abs(initial.lampCenter - initial.markCenter) <= 1);
    assert.ok(initial.lampGap >= 24 && initial.lampGap <= 32);
    assert.equal(initial.wallPosition, 'absolute');
    assert.equal(initial.wallZIndex, '1');
    assert.equal(initial.collectionZIndex, '2');
    assert.equal(initial.wallBottom, 844);
    assert.equal(initial.navBottom, initial.wallBottom);
    assert.equal(initial.navPosition, 'fixed');
    assert.equal(initial.navBottomInset, '0px');
    assert.ok(Number(initial.navZIndex) > Number(initial.wallZIndex));
    assert.equal(initial.wallBackgroundColor, 'rgba(0, 0, 0, 0)');
    assert.ok(Math.abs(initial.wallHeight - initial.artworkHeight) < 0.2);
    assert.ok(Math.abs(initial.wallTop + initial.artworkHeight - initial.wallBottom) < 0.2);
    assert.ok(initial.navTop > initial.wallTop && initial.navTop < initial.wallBottom);
    assert.equal(initial.appWidth, 390);
    assert.equal(initial.appMinWidth, 'auto');
    assert.equal(initial.wallpaperBackgroundSize, 'auto, auto, 245px 245px, auto');
    assert.ok(initial.wallpaperBackgroundRepeat.includes('repeat'));
    assert.equal(initial.wallWidth, 390);
    assert.equal(initial.panelingBackgroundSize.endsWith("100% auto"), true);
    assert.equal(initial.panelingBackgroundRepeat.endsWith("no-repeat"), true);
    assert.equal(initial.panelingFilter, "saturate(0.72) brightness(0.78) contrast(1.04)");
    assert.equal(initial.panelingAsset, true);
    assert.match(await browser.evaluate("getComputedStyle(document.querySelector('#mainApp'),'::after').backgroundImage"), /52, 37, 24/);
    assert.ok(initial.floorHeight <= 120);
    assert.equal(initial.floorHasWall, false);
    assert.equal(initial.baseHeight, 42);
    assert.equal(initial.baseArtwork, true);

    while (await browser.evaluate("Boolean(document.querySelector('.dr-load-more'))")) {
      await browser.evaluate("document.querySelector('.dr-load-more').click()");
    }

    const expanded = await geometry();
    assert.equal(expanded.bookCount, 260);
    assert.equal(expanded.wallBottom, 844);
    assert.ok(Math.abs(expanded.wallTop + expanded.artworkHeight - expanded.wallBottom) < 0.2);
    assert.ok(expanded.navTop > expanded.wallTop && expanded.navTop < expanded.wallBottom);
    assert.equal(expanded.wallTop, initial.wallTop);
    assert.equal(expanded.wallHeight, initial.wallHeight);
    assert.equal(expanded.caseTop, initial.caseTop);
    assert.ok(expanded.caseBottom - initial.caseBottom > 5000);
    assert.equal(expanded.floorOffset, initial.floorOffset);
    assert.ok(Math.abs(expanded.lampCenter - expanded.markCenter) <= 1);
    assert.equal(await browser.evaluate(fits), true);

    const scrolled = await browser.evaluate(`(() => {
      const screen = document.querySelector('#collectionScreen');
      screen.scrollTop = screen.scrollHeight;
      const wall = getComputedStyle(document.querySelector('#mainApp'), '::after');
      const nav = document.querySelector('#mainNav').getBoundingClientRect();
      return {
        scrollTop: screen.scrollTop,
        wallTop: parseFloat(wall.top),
        wallHeight: parseFloat(wall.height),
        wallBottom: innerHeight - parseFloat(wall.bottom),
        navTop: nav.top
      };
    })()`);
    assert.ok(scrolled.scrollTop > 0);
    assert.equal(scrolled.wallTop, initial.wallTop);
    assert.equal(scrolled.wallHeight, initial.wallHeight);
    assert.equal(scrolled.wallBottom, 844);
    assert.equal(scrolled.wallBottom - scrolled.navTop, 86);
  });
});

test("walnut artwork reaches the viewport bottom on narrower phones", async () => {
  await withRoom(375, 5, async browser => {
    const geometry = await browser.evaluate(`(() => {
      const wall = getComputedStyle(document.querySelector('#mainApp'), '::after');
      const app = document.querySelector('#mainApp');
      const appStyle = getComputedStyle(app);
      const caseTop = document.querySelector('.dr-bookcase').getBoundingClientRect().top;
      const nav = document.querySelector('#mainNav').getBoundingClientRect();
      const navStyle = getComputedStyle(document.querySelector('#mainNav'));
      return {
        wallTop: parseFloat(wall.top),
        wallBottom: innerHeight - parseFloat(wall.bottom),
        wallHeight: parseFloat(wall.height),
        artworkHeight: app.getBoundingClientRect().width * 358 / 684,
        caseTop,
        navTop: nav.top,
        navBottom: nav.bottom,
        navPosition: navStyle.position,
        navBottomInset: navStyle.bottom,
        appWidth: app.getBoundingClientRect().width,
        appMinWidth: appStyle.minWidth,
        wallpaperBackgroundSize: appStyle.backgroundSize,
        panelingBackgroundSize: wall.backgroundSize
      };
    })()`);
    assert.equal(geometry.wallBottom, 812);
    assert.equal(geometry.navBottom, geometry.wallBottom);
    assert.equal(geometry.navPosition, 'fixed');
    assert.equal(geometry.navBottomInset, '0px');
    assert.ok(Math.abs(geometry.wallHeight - geometry.artworkHeight) < 0.2);
    assert.ok(Math.abs(geometry.wallTop + geometry.artworkHeight - geometry.wallBottom) < 0.2);
    assert.ok(geometry.navTop > geometry.wallTop && geometry.navTop < geometry.wallBottom);
    assert.equal(geometry.appWidth, 375);
    assert.equal(geometry.appMinWidth, 'auto');
    assert.equal(geometry.wallpaperBackgroundSize, 'auto, auto, 245px 245px, auto');
    assert.ok(geometry.panelingBackgroundSize.endsWith('100% auto'));
  });
});

for (const saved of [5, 100]) {
  test(`wood artwork stays behind the dock with ${saved} saved books`, async () => {
    await withRoom(390, saved, async browser => {
      const before = await browser.evaluate(`(() => {
        const wall = getComputedStyle(document.querySelector('#mainApp'), '::after');
        const nav = document.querySelector('#mainNav').getBoundingClientRect();
        return {
          top: parseFloat(wall.top),
          height: parseFloat(wall.height),
          bottom: innerHeight - parseFloat(wall.bottom),
          navTop: nav.top,
          navBottom: nav.bottom,
          color: wall.backgroundColor,
          size: wall.backgroundSize,
          repeat: wall.backgroundRepeat
        };
      })()`);
      assert.equal(before.bottom, 844);
      assert.equal(before.navBottom, before.bottom);
      assert.equal(before.color, 'rgba(0, 0, 0, 0)');
      assert.ok(before.navTop > before.top && before.navTop < before.bottom);
      assert.ok(Math.abs(before.top + before.height - before.bottom) < 0.2);
      assert.equal(before.size.endsWith('100% auto'), true);
      assert.equal(before.repeat.endsWith('no-repeat'), true);
      while (await browser.evaluate("Boolean(document.querySelector('.dr-load-more'))")) {
        await browser.evaluate("document.querySelector('.dr-load-more').click()");
      }
      assert.equal(await browser.evaluate(count("#bookmarksList .dr-book")), saved);
      await browser.evaluate("document.querySelector('#collectionScreen').scrollTop = document.querySelector('#collectionScreen').scrollHeight");
      const after = await browser.evaluate(`(() => {
        const wall = getComputedStyle(document.querySelector('#mainApp'), '::after');
        const nav = document.querySelector('#mainNav').getBoundingClientRect();
        return {
          top: parseFloat(wall.top),
          height: parseFloat(wall.height),
          bottom: innerHeight - parseFloat(wall.bottom),
          navTop: nav.top,
          navBottom: nav.bottom
        };
      })()`);
      assert.equal(after.top, before.top);
      assert.equal(after.height, before.height);
      assert.equal(after.bottom, 844);
      assert.equal(after.navBottom, after.bottom);
      assert.ok(after.navTop > after.top && after.navTop < after.bottom);
    });
  });
}

test("every expanded shelf uses My Collection's unbroken wood backing", async () => {
  await withRoom(390, 100, async browser => {
    while (await browser.evaluate("Boolean(document.querySelector('.dr-load-more'))")) {
      await browser.evaluate("document.querySelector('.dr-load-more').click()");
    }
    const backing = await browser.evaluate(`(() => {
      const interior = document.querySelector('.dr-bookcase-interior').getBoundingClientRect();
      const rows = [...document.querySelectorAll('#bookmarksList > *')];
      return {
        books: document.querySelectorAll('#bookmarksList .dr-book').length,
        shelves: rows.length,
        top: rows.map((row, index) => {
          const style = getComputedStyle(row, '::after');
          const rect = row.getBoundingClientRect();
          return rect.top + parseFloat(style.top) + parseFloat(style.marginTop);
        }),
        bottoms: rows.map((row, index) => {
          const style = getComputedStyle(row, '::after');
          const rect = row.getBoundingClientRect();
          return rect.bottom - parseFloat(style.bottom);
        }),
        firstShelfTop: interior.top,
        lastShelfBottom: interior.bottom,
        backgrounds: rows.map(row => {
          const style = getComputedStyle(row, '::after');
          return {
            image: style.backgroundImage,
            size: style.backgroundSize,
            position: style.backgroundPosition,
            filter: style.filter,
            opacity: style.opacity,
            blend: style.mixBlendMode
          };
        })
      };
    })()`);

    assert.equal(backing.books, 100);
    assert.ok(backing.shelves > 1);
    assert.ok(Math.abs(backing.top[0] - backing.firstShelfTop) < 0.5);
    assert.ok(Math.abs(backing.bottoms.at(-1) - backing.lastShelfBottom) < 0.5);
    for (let index = 1; index < backing.shelves; index += 1) {
      assert.ok(Math.abs(backing.top[index] - backing.bottoms[index - 1]) < 0.5,
        `wood backing seam at shelf ${index + 1}`);
    }
    for (const layer of backing.backgrounds) {
      assert.match(layer.image, /alcove-wall-panel-v2\.jpg/);
      assert.equal(layer.size, '380% auto');
      assert.equal(layer.position, '50% 51%');
      assert.equal(layer.filter, 'grayscale(0.62) brightness(0.62) contrast(1.05)');
      assert.equal(layer.opacity, '0.2');
      assert.equal(layer.blend, 'screen');
    }
  });
});

test("Dog-Eared Pages reuses My Collection heading and back-link styles", async () => {
  await withRoom(390, 5, async browser => {
    const dogEared = await browser.evaluate(`(() => {
      const title = document.querySelector('#phase4d-library-page-title');
      const heading = document.querySelector('.phase3g-library-heading');
      const subtitle = document.querySelector('#phase4d-library-subtitle');
      const back = document.querySelector('.gcv4-back');
      const count = document.querySelector('#phase3g-book-count');
      const style = element => {
        const css = getComputedStyle(element);
        return { font: css.font, margin: css.margin, color: css.color, textAlign: css.textAlign };
      };
      const backStyle = getComputedStyle(back);
      const countStyle = getComputedStyle(count);
      return {
        eyebrow: document.querySelector('#phase4d-library-eyebrow').textContent,
        titleTag: title.tagName,
        title: style(title),
        headingAlign: getComputedStyle(heading).textAlign,
        subtitleText: subtitle.textContent,
        subtitle: style(subtitle),
        back: {
          font: backStyle.font,
          padding: backStyle.padding,
          background: backStyle.backgroundColor,
          border: backStyle.borderTopStyle
        },
        countText: count.textContent,
        count: {
          font: countStyle.font,
          color: countStyle.color,
          background: countStyle.backgroundColor,
          border: countStyle.borderTopStyle,
          transform: countStyle.textTransform
        }
      };
    })()`);
    assert.equal(dogEared.eyebrow, "A RECORD OF WHAT WE FIND");
    assert.equal(dogEared.titleTag, "H1");
    assert.equal(dogEared.headingAlign, "start");
    assert.equal(dogEared.subtitleText, "Stories discovered in the libraries of others.");
    assert.match(dogEared.countText, /^5\s+Saved Discoveries$/);
    assert.equal(dogEared.count.background, "rgba(0, 0, 0, 0)");
    assert.equal(dogEared.count.border, "none");
    assert.equal(dogEared.count.transform, "uppercase");

    await browser.evaluate("showLibraryView('collection')");
    const collection = await browser.evaluate(`(() => {
      const style = element => {
        const css = getComputedStyle(element);
        return { font: css.font, margin: css.margin, color: css.color, textAlign: css.textAlign };
      };
      const backStyle = getComputedStyle(document.querySelector('.gcv4-back'));
      const title = document.querySelector('#phase3g-collection-title');
      return {
        eyebrow: document.querySelector('#phase4d-library-eyebrow').textContent,
        title: style(title),
        subtitleText: document.querySelector('#phase4d-library-subtitle').textContent,
        subtitle: style(document.querySelector('#phase4d-library-subtitle')),
        back: {
          font: backStyle.font,
          padding: backStyle.padding,
          background: backStyle.backgroundColor,
          border: backStyle.borderTopStyle
        }
      };
    })()`);
    assert.equal(collection.eyebrow, "A record of what stays");
    assert.equal(collection.subtitleText, "A personal catalogue, in its own quiet corner.");
    assert.deepEqual(dogEared.title, collection.title);
    assert.deepEqual(dogEared.subtitle, collection.subtitle);
    assert.deepEqual(dogEared.back, collection.back);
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
