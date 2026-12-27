import assert from "node:assert/strict";
import test from "node:test";
import { pause, startBrowser, startLocalApp } from "./helpers/local-browser.mjs";

const longShelfName = "Long Shelf Name 1234567890 ABCDEFGHI";

async function waitFor(browser, expression, timeout = 7000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  throw new Error(`Timed out waiting for browser condition: ${expression}`);
}

async function openCollection(browser, port, query) {
  await browser.send("Page.navigate", { url: `http://127.0.0.1:${port}/?${query}` });
  await waitFor(browser, "window.__mobileLayoutTest?.authReady === true");
  await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
  await waitFor(browser, "getComputedStyle(document.querySelector('.society-entrance')).display === 'none'");
  await browser.evaluate("window.alert=()=>{}; window.showLibraryView('collection')");
  await waitFor(browser, "Boolean(document.querySelector('#collectionScreen.active .personal-shelf-compartment'))");
}

async function openShelfMenu(browser, shelfIndex = 0) {
  await browser.evaluate(`document.querySelectorAll('#collectionScreen .personal-shelf-menu summary')[${shelfIndex}]?.click()`);
  await waitFor(browser, "Boolean(document.querySelector('#collectionScreen .personal-shelf-menu[open] .personal-shelf-menu-actions'))");
  await pause(40);
}

test("My Collection keeps books clear, shelf actions usable, and layouts saved", async t => {
  const server = await startLocalApp();
  const browser = await startBrowser(390, 844);
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  });

  await browser.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: 59, bottom: 34, left: 0, right: 0 },
  });
  await openCollection(browser, server.address().port, "books=14&spacedShelves=1");

  const initial = await browser.evaluate(`(() => {
    const first = document.querySelector('#collectionScreen .personal-shelf-compartment');
    const row = first.querySelector('.personal-shelf-row-scroll');
    const plate = first.querySelector('.personal-shelf-nameplate');
    const frame = parseFloat(getComputedStyle(first, '::before').height);
    const books = [...first.querySelectorAll('.personal-shelf-book')].map(node => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: rect.height };
    });
    const allHeights = [...document.querySelectorAll('#libraryGrid .personal-shelf-book')]
      .map(node => node.getBoundingClientRect().height);
    const lamp = document.querySelector('.my-library-antique-light img');
    const canvas = document.createElement('canvas');
    canvas.width = lamp.naturalWidth;
    canvas.height = lamp.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(lamp, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let visibleBottom = -1;
    for (let y = canvas.height - 1; y >= 0 && visibleBottom < 0; y--) {
      for (let x = 0; x < canvas.width; x++) {
        if (pixels[(y * canvas.width + x) * 4 + 3] > 12) { visibleBottom = y; break; }
      }
    }
    const imageRect = lamp.getBoundingClientRect();
    const firstShelfTop = first.getBoundingClientRect().top;
    const menu = first.querySelector('.personal-shelf-menu summary').getBoundingClientRect();
    return {
      shelves: document.querySelectorAll('#collectionScreen .personal-shelf-compartment').length,
      books: document.querySelectorAll('#libraryGrid .personal-shelf-book').length,
      hasOldModeGroup: Boolean(document.querySelector('#collectionScreen .personal-shelf-mode-group')),
      firstShelfTop,
      frameBottom: first.getBoundingClientRect().top + frame,
      plateTop: plate.getBoundingClientRect().top,
      booksOnFirst: books,
      minBookHeight: Math.min(...allHeights),
      maxBookHeight: Math.max(...allHeights),
      lampLoaded: lamp.complete && lamp.naturalWidth > 0,
      lampCenter: imageRect.left + imageRect.width / 2,
      lampWidth: imageRect.width,
      lampHeight: imageRect.height,
      visibleLampBottom: imageRect.top + (visibleBottom + 1) * imageRect.height / canvas.height,
      lampGap: firstShelfTop - (imageRect.top + (visibleBottom + 1) * imageRect.height / canvas.height),
      menuTarget: { width: menu.width, height: menu.height },
      rowHeight: row.getBoundingClientRect().height,
      windowWidth: innerWidth,
    };
  })()`);

  assert.equal(initial.books, 14, "The fictional populated fixture should render all books.");
  assert.equal(initial.shelves, 3, "The fixture should include multiple shelves.");
  assert.equal(initial.hasOldModeGroup, false, "The large Browse/Arrange segment should be gone.");
  assert.equal(initial.lampLoaded, true);
  assert.ok(Math.abs(initial.lampCenter - initial.windowWidth / 2) < 1, "The brass lamp remains centered.");
  assert.equal(initial.lampWidth, 160, "The brass lamp artwork keeps its approved width.");
  assert.equal(initial.lampHeight, 160, "The brass lamp artwork keeps its approved height.");
  assert.ok(initial.lampGap >= 27 && initial.lampGap <= 30,
    `The lamp should keep the approved Dog-Eared spacing; measured ${initial.lampGap}px.`);
  assert.ok(initial.maxBookHeight - initial.minBookHeight > 20, "Books retain natural height variations.");
  assert.ok(initial.booksOnFirst.length > 0);
  for (const book of initial.booksOnFirst) {
    assert.ok(book.top >= initial.frameBottom + 4, "Every first-shelf spine clears the upper frame.");
    assert.ok(Math.abs(book.bottom - initial.plateTop) < 1, "Every first-shelf book rests on its wooden ledge.");
  }
  assert.equal(initial.menuTarget.width, 40);
  assert.equal(initial.menuTarget.height, 40);

  await openShelfMenu(browser);
  const menuBounds = await browser.evaluate(`(() => {
    const menu = document.querySelector('#collectionScreen .personal-shelf-menu[open]');
    const panel = menu.querySelector('.personal-shelf-menu-actions');
    const r = panel.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const safeProbe = document.createElement('div');
    safeProbe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.append(safeProbe);
    const topInset = parseFloat(getComputedStyle(safeProbe).paddingTop) || 0;
    const bottomInset = parseFloat(getComputedStyle(safeProbe).paddingBottom) || 0;
    safeProbe.remove();
    return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:innerWidth, height:innerHeight,
      topInset, bottomInset, hitInside:panel.contains(hit), labels:[...panel.querySelectorAll('button')].map(button=>button.textContent),
      browsePressed:panel.querySelector('button')?.getAttribute('aria-pressed') };
  })()`);
  assert.ok(menuBounds.left >= 8 && menuBounds.right <= menuBounds.width - 8, "The shelf menu stays within the screen edges.");
  assert.ok(menuBounds.top >= menuBounds.topInset + 8, "The shelf menu stays below the iPhone top safe area.");
  assert.ok(menuBounds.bottom <= menuBounds.height - menuBounds.bottomInset - 8,
    "The shelf menu stays above the iPhone bottom safe area.");
  assert.equal(menuBounds.hitInside, true, "The menu appears above the bookshelf and accepts taps.");
  assert.deepEqual(menuBounds.labels, ["Browse", "Arrange", "Rename shelf"]);
  assert.equal(menuBounds.browsePressed, "true", "Browse remains the default mode.");

  await browser.evaluate(`document.querySelector('#collectionScreen .personal-shelf-menu-actions button:nth-child(2)').click()`);
  await waitFor(browser, "!document.querySelector('#collectionScreen .personal-shelf-menu[open]')");
  await waitFor(browser, "!document.querySelector('#libraryGrid .personal-shelf-tools').hidden");
  assert.equal(await browser.evaluate("document.querySelector('.personal-shelf-done').hidden"), false);
  assert.equal(await browser.evaluate("document.querySelector('.personal-shelf-arrangement-actions').hidden"), false);

  const leaningBookId = "fictional-book-1";
  const movingBookId = "fictional-book-2";
  await browser.evaluate(`(() => {
    document.querySelector('#libraryGrid [data-book-id="fictional-book-1"]').click();
    [...document.querySelectorAll('.personal-shelf-arrangement-actions button')]
      .find(button => button.textContent === 'Lean right').click();
  })()`);
  await waitFor(browser, `Object.values(window.__mobileLayoutTest.read('users/'+window.__mobileLayoutTest.uid+'/shelfArrangementV2')?.positions || {}).some(position => position.bookId === '${leaningBookId}' && position.orientation === 'lean-right')`);
  const beforeMove = await browser.evaluate(`(() => {
    const saved = window.__mobileLayoutTest.read('users/'+window.__mobileLayoutTest.uid+'/shelfArrangementV2');
    return Object.values(saved.positions).find(position => position.bookId === '${movingBookId}').shelfId;
  })()`);
  await browser.evaluate(`document.querySelector('#libraryGrid [data-book-id="${movingBookId}"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}))`);
  await waitFor(browser, `(() => {
    const saved = window.__mobileLayoutTest.read('users/'+window.__mobileLayoutTest.uid+'/shelfArrangementV2');
    return Object.values(saved?.positions || {}).find(position => position.bookId === '${movingBookId}')?.shelfId !== '${beforeMove}';
  })()`);
  const persistence = await browser.evaluate(`(() => ({
    position:Object.values(window.__mobileLayoutTest.read('users/'+window.__mobileLayoutTest.uid+'/shelfArrangementV2').positions)
      .find(value=>value.bookId==='${movingBookId}'),
    leaning:Object.values(window.__mobileLayoutTest.read('users/'+window.__mobileLayoutTest.uid+'/shelfArrangementV2').positions)
      .find(value=>value.bookId==='${leaningBookId}'),
    writes:window.__mobileLayoutTest.writes.map(write=>write.path)
  }))()`);
  assert.notEqual(persistence.position.shelfId, beforeMove, "Keyboard movement saves a book onto a different shelf.");
  assert.equal(persistence.leaning.orientation, "lean-right", "The saved leaning orientation remains intact.");
  assert.ok(persistence.writes.some(path => path.endsWith("/shelfArrangementV2")));

  await browser.evaluate("document.querySelector('.personal-shelf-done').click()");
  await waitFor(browser, "document.querySelector('.personal-shelf-done').hidden");
  assert.equal(await browser.evaluate("document.querySelector('.personal-shelf-arrangement-actions').hidden"), true);

  await openShelfMenu(browser);
  await browser.evaluate(`document.querySelector('#collectionScreen .personal-shelf-menu-actions button:nth-child(3)').click()`);
  await waitFor(browser, "!document.querySelector('.personal-shelf-rename-form').hidden");
  assert.equal(longShelfName.length, 36);
  await browser.evaluate(`(() => {
    const input=document.querySelector('.personal-shelf-rename-form input');
    input.value=${JSON.stringify(longShelfName)};
    document.querySelector('.personal-shelf-rename-form button[type="submit"]').click();
  })()`);
  await waitFor(browser, `document.querySelector('#collectionScreen .personal-shelf-nameplate span')?.textContent === ${JSON.stringify(longShelfName)}`);
  const renamedGeometry = await browser.evaluate(`(() => {
    const plate=document.querySelector('#collectionScreen .personal-shelf-nameplate');
    const label=plate.querySelector('span').getBoundingClientRect();
    const parent=plate.getBoundingClientRect();
    const menu=plate.querySelector('.personal-shelf-menu summary').getBoundingClientRect();
    return {centerX:label.left+label.width/2, centerY:label.top+label.height/2,
      shelfCenterX:parent.left+parent.width/2, shelfCenterY:parent.top+parent.height/2,
      labelRight:label.right, menuLeft:menu.left, textOverflow:getComputedStyle(plate.querySelector('span')).textOverflow};
  })()`);
  assert.ok(Math.abs(renamedGeometry.centerX - renamedGeometry.shelfCenterX) < 1);
  assert.ok(Math.abs(renamedGeometry.centerY - renamedGeometry.shelfCenterY) < 1);
  assert.ok(renamedGeometry.labelRight < renamedGeometry.menuLeft - 4, "Long shelf names do not overlap the three-dot menu.");
  assert.equal(renamedGeometry.textOverflow, "ellipsis");

  await browser.evaluate("document.querySelector('.personal-shelf-new-shelf').click()");
  await waitFor(browser, "!document.querySelector('.personal-shelf-create-form').hidden");
  await browser.evaluate(`(() => {
    document.querySelector('.personal-shelf-create-form input').value='Freshly Added Shelf';
    document.querySelector('.personal-shelf-create-form button[type="submit"]').click();
  })()`);
  await waitFor(browser, "Boolean([...document.querySelectorAll('#collectionScreen .personal-shelf-nameplate span')].find(node=>node.textContent==='Freshly Added Shelf'))");
  const newShelf = await browser.evaluate(`(() => {
    const section=[...document.querySelectorAll('#collectionScreen .personal-shelf-compartment')]
      .find(node=>node.querySelector('.personal-shelf-nameplate span')?.textContent==='Freshly Added Shelf');
    const plate=section.querySelector('.personal-shelf-nameplate').getBoundingClientRect();
    const label=section.querySelector('.personal-shelf-nameplate span').getBoundingClientRect();
    return {menu:!!section.querySelector('.personal-shelf-menu'), centerX:label.left+label.width/2,
      shelfCenterX:plate.left+plate.width/2, height:plate.height};
  })()`);
  assert.equal(newShelf.menu, true, "A newly created shelf receives the same shelf menu.");
  assert.ok(Math.abs(newShelf.centerX - newShelf.shelfCenterX) < 1);
  assert.equal(newShelf.height, 40);

  const newMenu = await browser.evaluate(`(() => {
    const sections=[...document.querySelectorAll('#collectionScreen .personal-shelf-compartment')];
    const summary=sections.at(-1).querySelector('.personal-shelf-menu summary');
    summary.scrollIntoView({block:'center'});
    summary.click();
    return true;
  })()`);
  assert.equal(newMenu, true);
  await waitFor(browser, "Boolean(document.querySelector('#collectionScreen .personal-shelf-menu[open] .personal-shelf-menu-actions'))");
  await pause(40);
  const lastMenu = await browser.evaluate(`(() => {
    const r=document.querySelector('#collectionScreen .personal-shelf-menu[open] .personal-shelf-menu-actions').getBoundingClientRect();
    const safe=document.createElement('div');
    safe.style.cssText='position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.append(safe);
    const top=parseFloat(getComputedStyle(safe).paddingTop)||0, bottom=parseFloat(getComputedStyle(safe).paddingBottom)||0;
    safe.remove();
    return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,topInset:top,bottomInset:bottom,width:innerWidth,height:innerHeight};
  })()`);
  assert.ok(lastMenu.left >= 8 && lastMenu.right <= lastMenu.width - 8, "The last shelf menu also stays inside the viewport.");
  assert.ok(lastMenu.top >= lastMenu.topInset + 8 && lastMenu.bottom <= lastMenu.height - lastMenu.bottomInset - 8,
    "The last shelf menu adapts its direction to the safe screen area.");
});

test("empty My Collection keeps Add Book beside search and filter at phone widths", async t => {
  const server = await startLocalApp();
  const browser = await startBrowser(320, 740);
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  });

  for (const [width, height] of [[320, 740], [375, 812], [390, 844], [430, 932]]) {
    await browser.send("Emulation.setDeviceMetricsOverride", {
      width, height, deviceScaleFactor: 1, mobile: true,
    });
    await browser.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 59, bottom: 34, left: 0, right: 0 },
    });
    await openCollection(browser, server.address().port, "books=0&addBook=1");

    const layout = await browser.evaluate(`(() => {
      const add=document.querySelector('#collectionScreen .gcv4-button');
      const search=document.querySelector('#collectionScreen .gcv4-search');
      const filter=document.querySelector('#collectionScreen .gcv4-filter');
      const nav=document.querySelector('#mainNav');
      const brand=document.querySelector('#libraryV4Masthead .gcv4-brand').getBoundingClientRect();
      const r=node=>{const x=node.getBoundingClientRect();return {left:x.left,right:x.right,top:x.top,bottom:x.bottom,width:x.width,height:x.height}};
      return {width:innerWidth,height:innerHeight,docWidth:document.documentElement.scrollWidth,
        add:r(add),search:r(search),filter:r(filter),nav:r(nav),navPaddingBottom:parseFloat(getComputedStyle(nav).paddingBottom)||0,
        brandTop:brand.top,empty:document.querySelector('.personal-shelf-empty')?.textContent||'',
        bookCount:document.querySelectorAll('#libraryGrid .personal-shelf-book').length,
        addLabel:add.getAttribute('aria-label'),shelves:document.querySelectorAll('#collectionScreen .personal-shelf-compartment').length};
    })()`);
    assert.equal(layout.bookCount, 0, `${width}px should show the empty collection.`);
    assert.ok(layout.empty.includes("waiting for its books"), `${width}px should show the empty shelf message.`);
    assert.ok(layout.shelves >= 1, `${width}px should show at least one shelf when the collection is empty.`);
    assert.equal(layout.addLabel, "Add Book");
    assert.ok(layout.docWidth <= width, `${width}px document should not scroll horizontally (${layout.docWidth}px).`);
    assert.ok(Math.max(layout.add.top, layout.search.top, layout.filter.top) -
      Math.min(layout.add.top, layout.search.top, layout.filter.top) <= 2,
    `${width}px Add Book, search, and filter should share one compact row.`);
    assert.ok(layout.search.right < layout.filter.left && layout.filter.right < layout.add.left,
      `${width}px compact controls should not overlap.`);
    assert.ok(layout.navPaddingBottom >= 34, "The dock keeps the iPhone bottom safe-area padding.");
    assert.ok(layout.brandTop >= 59, "The brand stays below the iPhone top safe area.");

    await openShelfMenu(browser);
    const menu = await browser.evaluate(`(() => {
      const panel=document.querySelector('#collectionScreen .personal-shelf-menu[open] .personal-shelf-menu-actions');
      const r=panel.getBoundingClientRect();
      const safe=document.createElement('div');
      safe.style.cssText='position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
      document.body.append(safe);
      const top=parseFloat(getComputedStyle(safe).paddingTop)||0,bottom=parseFloat(getComputedStyle(safe).paddingBottom)||0;
      safe.remove();
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,topInset:top,bottomInset:bottom,width:innerWidth,height:innerHeight};
    })()`);
    assert.ok(menu.left >= 8 && menu.right <= width - 8, `${width}px shelf menu should stay inside the screen.`);
    assert.ok(menu.top >= menu.topInset + 8 && menu.bottom <= height - menu.bottomInset - 8,
      `${width}px shelf menu should respect safe areas.`);
    await browser.evaluate(`document.querySelector('#collectionScreen .personal-shelf-menu-actions button').click()`);
    await waitFor(browser, "!document.querySelector('#collectionScreen .personal-shelf-menu[open]')");

    if (width === 320) {
      await openShelfMenu(browser);
      await browser.evaluate("document.querySelector('#collectionScreen .personal-shelf-menu-actions button:nth-child(3)').click()");
      await waitFor(browser, "!document.querySelector('.personal-shelf-rename-form').hidden");
      await browser.evaluate(`(() => {
        document.querySelector('.personal-shelf-rename-form input').value=${JSON.stringify(longShelfName)};
        document.querySelector('.personal-shelf-rename-form button[type="submit"]').click();
      })()`);
      await waitFor(browser, `document.querySelector('#collectionScreen .personal-shelf-nameplate span')?.textContent === ${JSON.stringify(longShelfName)}`);
      const narrowLabel = await browser.evaluate(`(() => {
        const plate=document.querySelector('#collectionScreen .personal-shelf-nameplate');
        const label=plate.querySelector('span').getBoundingClientRect();
        const menu=plate.querySelector('.personal-shelf-menu summary').getBoundingClientRect();
        return {labelRight:label.right,menuLeft:menu.left,overflow:getComputedStyle(plate.querySelector('span')).textOverflow,
          docWidth:document.documentElement.scrollWidth};
      })()`);
      assert.ok(narrowLabel.labelRight < narrowLabel.menuLeft - 4, "A long name also clears the menu at 320px.");
      assert.equal(narrowLabel.overflow, "ellipsis");
      assert.ok(narrowLabel.docWidth <= width, "A long name does not create horizontal page overflow.");
    }

    if (width === 390) {
      await browser.evaluate("document.querySelector('#collectionScreen .gcv4-button').click()");
      await waitFor(browser, "document.querySelector('#addLibraryBookModal').style.display === 'flex'");
      await browser.evaluate(`(() => {
        document.querySelector('#libraryBookTitle').value='Fictional Added Volume';
        document.querySelector('#libraryBookAuthor').value='Test Author';
        window.addBookToPersonalLibrary();
      })()`);
      await waitFor(browser, "document.querySelectorAll('#libraryGrid .personal-shelf-book').length === 1");
      assert.equal(await browser.evaluate("document.querySelector('#addLibraryBookModal').style.display"), "none");
      assert.ok(await browser.evaluate("window.__mobileLayoutTest.writes.some(write=>write.path.endsWith('/library/fictional-added-1'))"),
        "Add Book should save only the fictional local fixture record.");
    }
  }
});
