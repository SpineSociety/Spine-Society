import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

for (const width of [375, 390]) {
  test(`Discovery Room interactions remain account-scoped at ${width}px`, async () => {
    const server = await startLocalApp();
    const { port } = server.address();
    const browser = await startBrowser(width, width === 390 ? 844 : 812);
    try {
      await browser.send("Page.navigate", { url: `http://127.0.0.1:${port}/?books=3` });
      let ready = false;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        ready = await browser.evaluate(`Boolean(window.__mobileLayoutTest?.authReady &&
          document.querySelectorAll('#nookCollectionShelf .personal-shelf-book').length === 3)`);
        if (ready) break;
        await pause(100);
      }
      assert.equal(ready, true, JSON.stringify(browser.exceptions));

      await browser.evaluate(`document.querySelector('[data-library-view="bookmarks"]').click()`);
      for (let attempt = 0; attempt < 60; attempt += 1) {
        if (await browser.evaluate("document.querySelectorAll('#bookmarksList .dr-book').length === 2")) break;
        await pause(50);
      }
      const initial = await browser.evaluate(`(() => ({
        parentView: document.querySelector('#collectionScreen').classList.contains('active'),
        childView: document.querySelector('#bookmarksScreen').classList.contains('active'),
        collectionHidden: document.querySelector('#collectionPane').hidden,
        nookActive: document.querySelector('#nookTab').classList.contains('active'),
        savedCount: document.querySelectorAll('#bookmarksList .dr-book').length,
        shelfAssetLoaded: [...document.querySelectorAll('#bookmarksList .antiquarian-shelf-art')]
          .every(image => image.complete && image.naturalWidth > 0),
        lampAssetLoaded: (() => {
          const image = document.querySelector('.antiquarian-lamp img');
          return Boolean(image?.complete && image.naturalWidth > 0);
        })(),
        navCount: document.querySelectorAll('#mainNav > .nav-btn').length,
        wallpaper: getComputedStyle(document.querySelector('#collectionScreen')).backgroundImage,
        dockBackdrop: (() => {
          const frame = document.querySelector('.phone-frame');
          const style = getComputedStyle(frame, '::before');
          const nav = document.querySelector('#mainNav');
          const navStyle = getComputedStyle(nav);
          return {
            content: style.content,
            position: style.position,
            zIndex: style.zIndex,
            height: style.height,
            backgroundImage: style.backgroundImage,
            navBottom: navStyle.bottom,
            navZIndex: navStyle.zIndex,
          };
        })(),
        overflow: document.documentElement.scrollWidth > innerWidth
      }))()`);
      assert.equal(initial.parentView, true);
      assert.equal(initial.childView, true);
      assert.equal(initial.collectionHidden, true);
      assert.equal(initial.nookActive, true);
      assert.equal(initial.savedCount, 2);
      assert.equal(initial.shelfAssetLoaded, true);
      assert.equal(initial.lampAssetLoaded, true);
      assert.equal(initial.navCount, 5);
      assert.match(initial.wallpaper, /discovery-room-antiquarian-wallpaper-only/);
      assert.equal(initial.dockBackdrop.content, '""');
      assert.equal(initial.dockBackdrop.position, "fixed");
      assert.equal(initial.dockBackdrop.zIndex, "49");
      assert.match(initial.dockBackdrop.height, /px$/);
      assert.match(initial.dockBackdrop.backgroundImage, /discovery-room-antiquarian-continuous-wainscoting/);
      assert.equal(initial.dockBackdrop.navBottom, "0px");
      assert.equal(initial.dockBackdrop.navZIndex, "50");
      assert.equal(initial.overflow, false);

      await browser.evaluate(`(() => {
        const search = document.getElementById('phase4d-bookmark-search');
        search.value = 'A Map of Quiet Rooms';
        search.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      assert.equal(await browser.evaluate("document.querySelectorAll('#bookmarksList .dr-book').length"), 1);
      await browser.evaluate(`(() => {
        const search = document.getElementById('phase4d-bookmark-search');
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        const filter = document.getElementById('phase4d-bookmark-filter');
        filter.value = 'Completed';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      assert.equal(await browser.evaluate("document.querySelectorAll('#bookmarksList .dr-book').length"), 1);
      await browser.evaluate(`(() => {
        const filter = document.getElementById('phase4d-bookmark-filter');
        filter.value = 'In Progress';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      assert.equal(await browser.evaluate("document.querySelectorAll('#bookmarksList .dr-book').length"), 0);
      assert.match(await browser.evaluate("document.querySelector('#bookmarksList .phase4d-empty')?.textContent || ''"),
        /No pages on this ledge/);
      await browser.evaluate(`(() => {
        const filter = document.getElementById('phase4d-bookmark-filter');
        filter.value = 'all';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);

      await browser.evaluate("document.querySelector('#bookmarksList .dr-book').click()");
      const firstRecord = await browser.evaluate(`({
        title: document.querySelector('#dr-record-title')?.textContent,
        attribution: document.querySelector('#discoveryRecord .dr-reader')?.textContent || '',
        recordCount: document.querySelectorAll('#discoveryRecord .dr-record').length
      })`);
      assert.equal(firstRecord.title, "The Lantern at Fenwick");
      assert.match(firstRecord.attribution, /Fictional Source Reader/);
      assert.equal(firstRecord.recordCount, 1);

      await browser.evaluate("document.querySelector('#discoveryRecord .primary').click()");
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (await browser.evaluate("window.__mobileLayoutTest.writes.some(write => write.path.includes('/library/discovery_'))")) break;
        await pause(50);
      }
      const afterAdd = await browser.evaluate(`(() => {
        const data = window.__mobileLayoutTest;
        return {
          libraryCount: Object.keys(data.read(\`users/\${data.uid}/library\`) || {}).length,
          bookmarkCount: Object.keys(data.read(\`users/\${data.uid}/bookmarks\`) || {}).length,
          addedPath: data.writes.find(write => write.path.includes('/library/discovery_'))?.path || '',
          content: data.read(\`users/\${data.uid}/library\`)
        };
      })()`);
      assert.equal(afterAdd.libraryCount, 4);
      assert.equal(afterAdd.bookmarkCount, 2);
      assert.match(afterAdd.addedPath, /\/library\/discovery_/);
      assert.ok(Object.values(afterAdd.content).some(book =>
        book.title === "The Lantern at Fenwick" && book.status === "Want to Read"));

      await browser.evaluate("document.querySelector('#discoveryRecord .primary').click()");
      await pause(100);
      assert.equal(await browser.evaluate(`Object.keys(window.__mobileLayoutTest.read(
        \`users/\${window.__mobileLayoutTest.uid}/library\`) || {}).length`), 4);
      assert.equal(await browser.evaluate(`Object.keys(window.__mobileLayoutTest.read(
        \`users/\${window.__mobileLayoutTest.uid}/bookmarks\`) || {}).length`), 2);

      await browser.evaluate("document.querySelector('#discoveryRecord .dr-remove').click()");
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (await browser.evaluate("document.querySelectorAll('#bookmarksList .dr-book').length === 1")) break;
        await pause(50);
      }
      const afterRemove = await browser.evaluate(`(() => {
        const data = window.__mobileLayoutTest;
        return {
          savedCount: document.querySelectorAll('#bookmarksList .dr-book').length,
          libraryCount: Object.keys(data.read(\`users/\${data.uid}/library\`) || {}).length,
          bookmarkCount: Object.keys(data.read(\`users/\${data.uid}/bookmarks\`) || {}).length,
          sourceRecordStillThere: Object.values(data.read(\`users/\${data.uid}/library\`) || {})
            .some(book => book.title === 'The Lantern at Fenwick')
        };
      })()`);
      assert.deepEqual(afterRemove, {
        savedCount: 1,
        libraryCount: 4,
        bookmarkCount: 1,
        sourceRecordStillThere: true
      });
      await browser.evaluate("document.querySelector('#bookmarksList .dr-book').click()");
      assert.equal(await browser.evaluate("document.querySelector('#discoveryRecord .dr-reader')"), null);
      assert.equal(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), true);
      await browser.evaluate(`document.querySelector('[data-library-view="collection"]').click()`);
      assert.equal(await browser.evaluate(`document.querySelector('#collectionScreen').classList.contains('active') &&
        !document.querySelector('#collectionPane').hidden &&
        document.querySelector('#nookTab').classList.contains('active')`), true);
      assert.equal(await browser.evaluate(`getComputedStyle(
        document.querySelector('.phone-frame'), '::before').content`), "none");
      assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
    } finally {
      await browser.close();
      await new Promise(resolve => server.close(resolve));
    }
  });
}
