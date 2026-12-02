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
        upperControls: (() => {
          const search = document.querySelector('.phase4d-search').getBoundingClientRect();
          const filter = document.querySelector('.phase4d-filter').getBoundingClientRect();
          const searchInput = document.querySelector('#phase4d-bookmark-search').getBoundingClientRect();
          const statusSelect = document.querySelector('#phase4d-bookmark-filter').getBoundingClientRect();
          return {
            searchHeight: search.height,
            filterHeight: filter.height,
            inputHeight: searchInput.height,
            selectHeight: statusSelect.height,
            topDifference: Math.abs(search.top - filter.top),
          };
        })(),
        mastheadTop: document.querySelector('#libraryV4Masthead').getBoundingClientRect().top,
        roomBackground: (() => {
          const app = getComputedStyle(document.querySelector('#mainApp'));
          const collection = getComputedStyle(document.querySelector('#collectionScreen'));
          const masthead = getComputedStyle(document.querySelector('#libraryV4Masthead'));
          return {
            image: app.backgroundImage,
            size: app.backgroundSize,
            attachment: app.backgroundAttachment,
            collectionImage: collection.backgroundImage,
            masthead: masthead.backgroundImage,
          };
        })(),
        heading: {
          eyebrow: document.querySelector('#phase4d-library-eyebrow')?.textContent.trim(),
          pageTitle: document.querySelector('#phase4d-library-page-title')?.textContent.trim(),
          pageTitleHidden: document.querySelector('#phase4d-library-page-title')?.hidden,
          subtitle: document.querySelector('#phase4d-library-subtitle')?.textContent.trim(),
          topCount: document.querySelector('#phase3g-book-count')?.textContent.trim(),
        },
        infoPanel: {
          text: document.querySelector('#bookmarksScreen .phase4d-discovery-card')?.textContent.trim(),
          count: document.querySelector('#phase3g-bookmark-count')?.textContent.trim(),
        },
        shelfContact: (() => {
          const books = [...document.querySelectorAll('#bookmarksList .dr-book')];
          const shelf = document.querySelector('#bookmarksList .antiquarian-shelf-art');
          if (!books.length || !shelf?.complete || !shelf.naturalWidth) return null;
          const canvas = document.createElement('canvas');
          canvas.width = shelf.naturalWidth;
          canvas.height = shelf.naturalHeight;
          const context = canvas.getContext('2d');
          context.drawImage(shelf, 0, 0);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          let firstVisibleRow = canvas.height;
          for (let y = 0; y < canvas.height && firstVisibleRow === canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
              if (pixels[(y * canvas.width + x) * 4 + 3] > 12) {
                firstVisibleRow = y;
                break;
              }
            }
          }
          const shelfRect = shelf.getBoundingClientRect();
          const visibleShelfTop = shelfRect.top + firstVisibleRow * shelfRect.height / canvas.height;
          const bookBottom = Math.max(...books.map(book => book.getBoundingClientRect().bottom));
          return {
            bookMargin: getComputedStyle(books[0]).margin,
            visibleGap: visibleShelfTop - bookBottom,
          };
        })(),
        dockBackdrop: (() => {
          const frame = document.querySelector('.phone-frame');
          const style = getComputedStyle(frame, '::before');
          const nav = document.querySelector('#mainNav');
          const navStyle = getComputedStyle(nav);
          return {
            display: style.display,
            content: style.content,
            backgroundImage: style.backgroundImage,
            position: navStyle.position,
            navBottom: navStyle.bottom,
            navZIndex: navStyle.zIndex,
            rectBottom: nav.getBoundingClientRect().bottom,
            viewportBottom: window.visualViewport?.height || innerHeight,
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
      assert.match(initial.roomBackground.image, /discovery-room-antiquarian-wallpaper-only/);
      assert.match(initial.roomBackground.size, /100%/);
      assert.equal(initial.roomBackground.attachment, "fixed");
      assert.equal(initial.roomBackground.collectionImage, "none");
      assert.match(initial.roomBackground.masthead, /rgba\(22, 14, 9, 0\.98\)/);
      assert.equal(initial.heading.eyebrow, "THE PAGES WORTH RETURNING TO");
      assert.equal(initial.heading.pageTitle, "Dog-Eared Pages");
      assert.equal(initial.heading.pageTitleHidden, false);
      assert.equal(initial.heading.subtitle, "Stories discovered in the libraries of others.");
      assert.equal(initial.heading.topCount, "2 SAVED");
      assert.equal(initial.upperControls.searchHeight, 44);
      assert.equal(initial.upperControls.filterHeight, 44);
      assert.equal(initial.upperControls.inputHeight, initial.upperControls.selectHeight);
      assert.equal(initial.upperControls.topDifference, 0);
      assert.equal(initial.mastheadTop, 0);
      assert.match(initial.infoPanel.text, /A shelf of borrowed discoveries/);
      assert.match(initial.infoPanel.text, /Keep a story close/);
      assert.equal(initial.infoPanel.count, "2");
      assert.equal(initial.shelfContact.bookMargin, "0px");
      assert.ok(Math.abs(initial.shelfContact.visibleGap) < 1.5,
        `books should rest on the shelf; measured gap ${initial.shelfContact.visibleGap}px`);
      assert.equal(initial.dockBackdrop.display, "none");
      assert.equal(initial.dockBackdrop.backgroundImage, "none");
      assert.equal(initial.dockBackdrop.position, "fixed");
      assert.equal(initial.dockBackdrop.navBottom, "0px");
      assert.equal(initial.dockBackdrop.navZIndex, "50");
      assert.ok(Math.abs(initial.dockBackdrop.rectBottom - initial.dockBackdrop.viewportBottom) < 1,
        `dock should touch the visible viewport bottom: ${JSON.stringify(initial.dockBackdrop)}`);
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
      await browser.evaluate(`(() => {
        const search = document.getElementById('phase4d-bookmark-search');
        search.value = 'no matching title';
        search.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await pause(60);
      assert.equal(await browser.evaluate("document.querySelectorAll('#bookmarksList .dr-book').length"), 0);
      await browser.evaluate(`(() => {
        const screen = document.querySelector('#collectionScreen');
        screen.scrollTop = screen.scrollHeight;
      })()`);
      await pause(50);
      const roomBottom = await browser.evaluate(`(() => {
        const screen = document.querySelector('#collectionScreen');
        const wall = document.querySelector('#discoveryWainscoting');
        const nav = document.querySelector('#mainNav');
        const navRect = nav.getBoundingClientRect();
        const wallRect = wall.getBoundingClientRect();
        return {
          gap: screen.getBoundingClientRect().bottom - wall.getBoundingClientRect().bottom,
          paddingBottom: getComputedStyle(screen).paddingBottom,
          dockDisplay: getComputedStyle(document.querySelector('.phone-frame'), '::before').display,
          dockPosition: getComputedStyle(nav).position,
          dockBottom: navRect.bottom,
          viewportBottom: window.visualViewport?.height || innerHeight,
          wallTop: wallRect.top,
          wallBottom: wallRect.bottom,
          wallHeight: wallRect.height,
          wallBackground: getComputedStyle(wall).backgroundImage,
          wallBackgroundSize: getComputedStyle(wall).backgroundSize,
          wallExtensionPosition: getComputedStyle(wall, "::after").position,
          wallExtensionTop: getComputedStyle(wall, "::after").top,
          wallExtensionBackground: getComputedStyle(wall, "::after").backgroundImage,
          wallExtensionSize: getComputedStyle(wall, "::after").backgroundSize,
          dockTop: navRect.top,
          mastheadTop: document.querySelector('#libraryV4Masthead').getBoundingClientRect().top,
        };
      })()`);
      assert.ok(Math.abs(roomBottom.gap) < 1.5, `wainscoting should reach the screen end; gap ${roomBottom.gap}px`);
      assert.equal(roomBottom.paddingBottom, "0px");
      assert.equal(roomBottom.dockDisplay, "none");
      assert.equal(roomBottom.dockPosition, "fixed");
      assert.ok(Math.abs(roomBottom.dockBottom - roomBottom.viewportBottom) < 1,
        `dock should remain attached to the visible viewport: ${JSON.stringify(roomBottom)}`);
      assert.ok(roomBottom.wallTop < roomBottom.dockTop && roomBottom.wallBottom >= roomBottom.dockBottom - 1,
        `the real in-flow wainscoting should remain behind the dock curves: ${JSON.stringify(roomBottom)}`);
      assert.ok(roomBottom.wallHeight >= 308);
      assert.match(roomBottom.wallBackground, /discovery-room-antiquarian-continuous-wainscoting/);
      assert.equal(roomBottom.wallBackgroundSize, "100% 308px");
      assert.equal(roomBottom.wallExtensionPosition, "absolute");
      assert.equal(roomBottom.wallExtensionTop, "308px");
      assert.match(roomBottom.wallExtensionBackground, /discovery-room-antiquarian-panel-extension/);
      assert.equal(roomBottom.wallExtensionSize, "100% 163px");
      assert.equal(roomBottom.mastheadTop, initial.mastheadTop,
        "the library masthead should stay stationary while the room scrolls");

      await browser.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 1200,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await pause(100);
      const tallRoom = await browser.evaluate(`(() => {
        const screen = document.querySelector('#collectionScreen');
        const wall = document.querySelector('#discoveryWainscoting');
        const rect = wall.getBoundingClientRect();
        return {
          height: rect.height,
          minHeight: wall.style.getPropertyValue('--discovery-wainscoting-height'),
          wallBottom: rect.bottom,
          screenBottom: screen.getBoundingClientRect().bottom,
          viewportBottom: window.visualViewport?.height || innerHeight,
          background: getComputedStyle(wall).backgroundImage,
          extension: getComputedStyle(wall, "::after").backgroundImage,
          extensionTop: getComputedStyle(wall, "::after").top,
          extensionHeight: parseFloat(getComputedStyle(wall, "::after").height),
        };
      })()`);
      assert.ok(tallRoom.height > 308,
        `the lower wood section should extend into available tall-screen space: ${JSON.stringify(tallRoom)}`);
      assert.match(tallRoom.background, /discovery-room-antiquarian-continuous-wainscoting/);
      assert.match(tallRoom.extension, /discovery-room-antiquarian-panel-extension/);
      assert.equal(tallRoom.extensionTop, "308px");
      assert.ok(Math.abs(tallRoom.extensionHeight - (tallRoom.height - 308)) < 1,
        `the panel continuation should fill only the lower section: ${JSON.stringify(tallRoom)}`);
      assert.ok(Math.abs(tallRoom.wallBottom - tallRoom.screenBottom) < 2,
        `extended woodwork should fill the remaining viewport: ${JSON.stringify(tallRoom)}`);

      await browser.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: 700,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await pause(80);
      const resizedViewport = await browser.evaluate(`(() => {
        const nav = document.querySelector('#mainNav');
        return {
          position: getComputedStyle(nav).position,
          bottom: getComputedStyle(nav).bottom,
          rectBottom: nav.getBoundingClientRect().bottom,
          visualBottom: window.visualViewport?.height || innerHeight,
        };
      })()`);
      assert.equal(resizedViewport.position, "fixed");
      assert.equal(resizedViewport.bottom, "0px");
      assert.ok(Math.abs(resizedViewport.rectBottom - resizedViewport.visualBottom) < 1,
        `dock should follow a changing visible viewport: ${JSON.stringify(resizedViewport)}`);

      await browser.send("Emulation.setDeviceMetricsOverride", {
        width,
        height: width === 390 ? 844 : 812,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await browser.evaluate(`document.querySelector('[data-library-view="collection"]').click()`);
      assert.equal(await browser.evaluate(`document.querySelector('#collectionScreen').classList.contains('active') &&
        !document.querySelector('#collectionPane').hidden &&
        document.querySelector('#nookTab').classList.contains('active')`), true);
      assert.equal(await browser.evaluate(`getComputedStyle(
        document.querySelector('.phone-frame'), '::before').content`), "none");
      assert.equal(await browser.evaluate(`document.querySelector('#phase4d-library-page-title').hidden`), true);
      assert.match(await browser.evaluate(`getComputedStyle(document.querySelector('#mainApp')).backgroundImage`),
        /grand-collectors-room-wall-v2/);
      assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
    } finally {
      await browser.close();
      await new Promise(resolve => server.close(resolve));
    }
  });
}
