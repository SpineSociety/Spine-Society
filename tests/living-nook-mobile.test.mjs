import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { startBrowser, startLocalApp, pause, root } from "./helpers/local-browser.mjs";

const output = resolve(root, "generated-artifacts/living-nook-release");
const rect = selector => `(() => {
  const n = document.querySelector(${JSON.stringify(selector)});
  const r = n.getBoundingClientRect();
  return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right};
})()`;

async function tap(browser, selector) {
  // Wait out momentum/smooth scrolling before measuring the live touch target.
  await pause(450);
  const r = await browser.evaluate(rect(selector));
  await browser.send("Input.dispatchTouchEvent", { type: "touchStart",
    touchPoints: [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }] });
  await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await pause(140);
}
async function swipe(browser, width, direction = -1) {
  const startY = direction < 0 ? 520 : 180;
  await browser.send("Input.dispatchTouchEvent", { type: "touchStart",
    touchPoints: [{ x: width - 18, y: startY }] });
  for (let step = 1; step <= 12; step++) {
    await browser.send("Input.dispatchTouchEvent", { type: "touchMove",
      touchPoints: [{ x: width - 18, y: startY + direction * step * 30 }] });
    await pause(16);
  }
  await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await pause(200);
}
async function waitReady(browser, count) {
  for (let i = 0; i < 100; i++) {
    if (await browser.evaluate(`Boolean(window.__mobileLayoutTest?.authReady &&
      document.querySelector('#nookCurrentlyReading') &&
      document.querySelectorAll('#nookCollectionShelf .personal-shelf-book').length === ${Math.min(count, 10)})`)) return;
    await pause(100);
  }
  throw new Error(`Full app did not settle: ${JSON.stringify(browser.exceptions)}`);
}
async function capture(browser, name) {
  const image = await browser.send("Page.captureScreenshot", { format: "png" });
  await writeFile(resolve(output, `${name}.png`), Buffer.from(image.data, "base64"));
}

const mainTabs = [
  { button: "#nookTab", screen: "nookScreen" },
  { button: "#randomizerTab", screen: "randomizerScreen" },
  { button: "#stacksTab", screen: "stacksScreen" },
  { button: "#reflectionTab", screen: "reflectionScreen" },
  { button: "#profileTab", screen: "profileScreen" },
];

async function assertUniversalNavigation(browser, width) {
  const originalMarkup = await browser.evaluate(
    "Array.from(document.querySelectorAll('#mainNav .nav-btn'), button => button.innerHTML)"
  );
  let reference = null;
  for (const tab of mainTabs) {
    await tap(browser, tab.button);
    const state = await browser.evaluate(`(() => {
      const nav = document.querySelector('#mainNav');
      const screen = document.querySelector('#${tab.screen}');
      const probe = document.createElement('div');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'height:2000px;min-height:2000px;visibility:hidden;pointer-events:none;';
      screen.appendChild(probe);
      let scroller = screen;
      while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY)
        && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
      scroller ??= document.scrollingElement;
      const originalScroll = scroller.scrollTop;
      scroller.scrollTo({ top: 0, behavior: 'instant' });
      const topBefore = nav.getBoundingClientRect().top;
      scroller.scrollTo({ top: 100, behavior: 'instant' });
      const scrollTop = scroller.scrollTop;
      const topAfter = nav.getBoundingClientRect().top;
      const navStyle = getComputedStyle(nav);
      const buttons = [...nav.querySelectorAll('.nav-btn')];
      const selected = buttons.filter(button => button.classList.contains('active')).map(button => button.id);
      const current = buttons.find(button => button.getAttribute('aria-current') === 'page')?.id ?? null;
      const result = {
        activeScreen: document.querySelector('.screen.active')?.id,
        selected,
        current,
        position: navStyle.position,
        background: navStyle.backgroundColor,
        shadow: navStyle.boxShadow,
        width: nav.getBoundingClientRect().width,
        height: nav.getBoundingClientRect().height,
        top: nav.getBoundingClientRect().top,
        topBefore,
        topAfter,
        scrollTop,
        texture: getComputedStyle(nav, '::before').backgroundImage,
        crest: getComputedStyle(nav, '::after').backgroundImage,
        markup: buttons.map(button => button.innerHTML),
        labels: buttons.map(button => button.innerText.trim())
      };
      probe.remove();
      scroller.scrollTo({ top: originalScroll, behavior: 'instant' });
      return result;
    })()`);
    assert.equal(state.activeScreen, tab.screen, `${tab.screen} should be the only active main screen`);
    assert.deepEqual(state.selected, [tab.button.slice(1)], `${tab.button} should be the only highlighted tab`);
    assert.ok(["fixed", "relative"].includes(state.position), "Keep the existing fixed dock or stationary reserved navigation row");
    assert.equal(state.background, "rgba(0, 0, 0, 0)", "The approved curved dock should retain its transparent surround");
    assert.equal(state.shadow, "none", "The deferred exterior navigation background issue must remain untouched");
    assert.ok(state.scrollTop > 0, `${tab.screen} should have a working scroll container`);
    assert.ok(Math.abs(state.topBefore - state.topAfter) < 1, "The dock should not move while the active screen scrolls");
    assert.ok(state.texture.includes("alcove-cinematic-leather-v1.jpg"), "The approved leather texture should remain on every tab");
    assert.ok(state.crest.includes("spine-society-monogram-complete.png"), "The raised SS crest should remain on every tab");
    assert.deepEqual(state.markup, originalMarkup, "The shared navigation icons and labels must not be replaced");
    assert.deepEqual(state.labels, ["Nook", "Random", "Stacks", "Reflect", "Reader"]);
    if (tab.screen === "profileScreen") {
      assert.equal(state.current, "profileTab", "Reader should keep its accessible current-tab marker");
    }
    const dimensions = { width: state.width, height: state.height, top: state.top };
    if (!reference) reference = dimensions;
    else {
      assert.ok(Math.abs(dimensions.width - reference.width) < 1, "Dock width should stay consistent across tabs");
      assert.ok(Math.abs(dimensions.height - reference.height) < 1, "Dock height should stay consistent across tabs");
      assert.ok(Math.abs(dimensions.top - reference.top) < 1, "Dock position should stay consistent across tabs");
    }
    await capture(browser, `universal-nav-${width}-${tab.screen}`);
  }
  await tap(browser, "#nookTab");
}

test("Living Nook full-app mobile flows, fictional local records only", async t => {
  await mkdir(output, { recursive: true });
  const server = await startLocalApp();
  t.after(() => new Promise(done => server.close(done)));
  for (const [width, height] of [[375, 812], [390, 844]]) {
    for (const count of [0, 1, 14]) {
      if (process.env.NOOK_TEST_BOOKS && count !== Number(process.env.NOOK_TEST_BOOKS)) continue;
      await t.test(`${width}px with ${count} real-shaped local records`, async () => {
        const browser = await startBrowser(width, height);
        try {
          await browser.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/?books=${count}` });
          await waitReady(browser, count);
          await tap(browser, "#societyEntranceButton");
          await pause(1300);
          const prefix = `${width}-${count}`;
          await capture(browser, `${prefix}-nook-top`);
          const orders = await browser.evaluate(`(() => {
            const n=document.querySelector('#nookScreen');
            return [...n.children].map(node=>node.id || node.className);
          })()`);
          assert.ok(orders.indexOf("nookCurrentlyReading") < orders.indexOf("phase4b1-nook-home"));
          assert.equal(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), true);
          assert.equal(await browser.evaluate(`getComputedStyle(document.querySelector('#profileScreen')).display === 'none'`), true);
           const scrollbar = await browser.evaluate(`(() => {
             const nook = document.querySelector('#nookScreen');
             const style = getComputedStyle(nook);
             return { width: style.scrollbarWidth, overflowY: style.overflowY,
               webkitDisplay: getComputedStyle(nook, '::-webkit-scrollbar').display,
               scrollHeight: nook.scrollHeight, clientHeight: nook.clientHeight };
           })()`);
           assert.equal(scrollbar.width, "none", "The Nook should hide the standard vertical scrollbar");
           assert.equal(scrollbar.webkitDisplay, "none", "The Nook should hide the WebKit scrollbar during scrolling");
           assert.notEqual(scrollbar.overflowY, "hidden", "Scrollbar hiding must not disable vertical scrolling");
           assert.ok(scrollbar.scrollHeight > scrollbar.clientHeight, "The Nook should remain vertically scrollable");
          if (count === 14) await assertUniversalNavigation(browser, width);
          const actualPreview = await browser.evaluate(`(() => {
            const nodes=[...document.querySelectorAll('#nookCollectionShelf .personal-shelf-book')].filter(n=>!n.hidden);
            const track=document.querySelector('#nookCollectionShelf .personal-shelf-track').getBoundingClientRect();
            return {count:nodes.length,ids:nodes.map(n=>n.dataset.bookId),
              fits:nodes.every(n=>n.getBoundingClientRect().right <= track.right+1),
              text:document.querySelector('#nookShelfCount').textContent};
          })()`);
          assert.ok(actualPreview.count <= Math.min(count, 10));
          if (count) assert.ok(actualPreview.count > 0);
          assert.equal(new Set(actualPreview.ids).size, actualPreview.count);
          assert.equal(actualPreview.fits, true);
          if (count > actualPreview.count) assert.match(actualPreview.text, new RegExp(`${count - actualPreview.count} more`));
          if (!count) assert.equal(await browser.evaluate("document.querySelectorAll('#nookCurrentlyReading .nook-current-book').length"), 0);
           if (count > 0) {
             const panel = await browser.evaluate(`(() => {
               const details = document.querySelector('.nook-current-reading-details');
               const panelStyle = getComputedStyle(details, '::before');
               const detailsRect = details.getBoundingClientRect();
               const panel = { left: detailsRect.left - 9, top: detailsRect.top - 9,
                 right: detailsRect.right + 9, bottom: detailsRect.bottom + 9 };
               const cover = document.querySelector('.nook-current-book').getBoundingClientRect();
               const title = details.querySelector('h3').getBoundingClientRect();
               const author = details.querySelector('p').getBoundingClientRect();
               const controls = details.querySelector('.nook-reading-controls');
               const controlsRect = controls?.getBoundingClientRect();
               const arrowStyle = controls?.querySelector('button') && getComputedStyle(controls.querySelector('button'));
               const inside = r => r.left >= panel.left && r.right <= panel.right && r.top >= panel.top && r.bottom <= panel.bottom;
               return { display: panelStyle.display, borderWidth: panelStyle.borderTopWidth,
                 borderStyle: panelStyle.borderTopStyle, radius: panelStyle.borderTopLeftRadius,
                 background: panelStyle.backgroundImage, boxShadow: panelStyle.boxShadow,
                 coverOutside: cover.right < panel.left, titleInside: inside(title), authorInside: inside(author),
                 hasControls: Boolean(controls), controlsInside: controlsRect ? inside(controlsRect) : null,
                 arrowBorder: arrowStyle?.borderTopWidth + ' ' + arrowStyle?.borderTopStyle + ' ' + arrowStyle?.borderTopColor,
                 arrowRadius: arrowStyle?.borderRadius };
             })()`);
             assert.equal(panel.display, "block", "Book details should retain a panel with one or multiple books");
             assert.equal(panel.borderWidth, "0px", "The translucent panel should have no outer border");
             assert.equal(panel.borderStyle, "none");
             assert.equal(panel.radius, "12px", "The panel should keep softly rounded corners");
             assert.ok(panel.background.includes("rgba(30, 21, 16, 0.58)"),
               "The panel should use the approved translucent espresso fill");
             assert.equal(panel.boxShadow, "none", "The panel should not cast an exterior shadow");
             assert.equal(panel.coverOutside, true, "The cover should remain outside the information panel");
             assert.equal(panel.titleInside, true);
             assert.equal(panel.authorInside, true);
             assert.equal(panel.hasControls, count > 1, "Single-book state omits controls; multi-book state keeps them");
             if (count > 1) {
               assert.equal(panel.controlsInside, true, "Carousel controls should remain inside the panel");
               assert.equal(panel.arrowBorder, "1px solid rgba(220, 194, 147, 0.38)",
                 "Individual arrow buttons should keep their antique-gold outline");
               assert.equal(panel.arrowRadius, "50%");
             }
           }
          if (count > 1) {
            const original = await browser.evaluate("document.querySelector('.nook-current-reading-details h3').textContent");
            await browser.evaluate("document.querySelector('[aria-label=\"Next currently reading book\"]').click()");
            assert.notEqual(await browser.evaluate("document.querySelector('.nook-current-reading-details h3').textContent"), original);
          }
          const initial = await browser.evaluate("document.querySelector('#nookScreen').scrollTop");
          for (let i = 0; i < 5; i++) await swipe(browser, width);
           const activeScroll = await browser.evaluate(`(() => {
             const nook = document.querySelector('#nookScreen');
             return { top: nook.scrollTop, webkitDisplay: getComputedStyle(nook, '::-webkit-scrollbar').display };
           })()`);
           assert.ok(activeScroll.top > initial + 100, "Touch scrolling must continue to work with the scrollbar hidden");
           assert.equal(activeScroll.webkitDisplay, "none", "The WebKit scrollbar should remain hidden while scrolling");
          await capture(browser, `${prefix}-nook-circles`);
          await browser.evaluate("document.querySelector('.nook-circles-section').scrollIntoView({block:'end'})");
          await pause(100);
          const circles = await browser.evaluate(rect(".nook-circles-section"));
          const nav = await browser.evaluate(rect("#mainNav"));
          assert.ok(circles.bottom <= nav.y + 1, "Dock covers circles");
          assert.equal(await browser.evaluate(`document.elementFromPoint(innerWidth/2,300)?.closest('#profileScreen') === null`), true);
          const nookSocialEntry = await browser.evaluate(`(() => ({
            eyebrow: document.querySelector('#nook-circles-title')?.previousElementSibling?.textContent.trim(),
            heading: document.querySelector('#nook-circles-title')?.textContent.trim(),
            subtitle: document.querySelector('#nook-circles-title')?.nextElementSibling?.textContent.trim(),
            entrance: document.querySelector('#societyLoungeEnterButton')?.textContent.trim(),
            hasNookManagement: Boolean(document.querySelector('#nookScreen #societyLoungeCircleToggle, #nookScreen #societyLoungeCircleForm, #nookScreen #circleInvitationInbox'))
          }))()`);
          assert.deepEqual(nookSocialEntry, {
            eyebrow: "Read together",
            heading: "Your Circles",
            subtitle: "Small company for good stories.",
            entrance: "Enter the Lounge →",
            hasNookManagement: false,
          });
          await tap(browser, "#societyLoungeEnterButton");
          assert.equal(await browser.evaluate("document.querySelector('#societyLoungeScreen').classList.contains('active')"), true);
          await tap(browser, "#societyLoungeCircleToggle");
          assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog').open"), true);
          await tap(browser, ".nook-circle-dialog-choice");
          assert.equal(await browser.evaluate("document.activeElement.id"), "newClubName");
          await capture(browser, `${prefix}-circle-create`);
          await tap(browser, ".nook-circle-dialog-back");
          await browser.evaluate("document.querySelectorAll('.nook-circle-dialog-choice')[1].click()");
          await pause(60);
          assert.equal(await browser.evaluate("document.activeElement.id"), "joinClubId");
          await capture(browser, `${prefix}-circle-join`);
          await tap(browser, ".nook-circle-dialog-close");
          assert.equal(await browser.evaluate("document.querySelector('#nookCircleDialog').open"), false);
          await browser.evaluate("window.showScreen('nook')");
          await browser.evaluate("document.querySelector('.living-nook-text-link').scrollIntoView({block:'center'})");
          await pause(100);
          await tap(browser, ".living-nook-text-link");
          assert.equal(await browser.evaluate("document.querySelector('#collectionScreen').classList.contains('active')"), true);
           assert.equal(await browser.evaluate("document.querySelector('#nookTab').classList.contains('active')"), true,
             "My Library remains a full page reached from Nook, not a sixth tab or Stacks");
           assert.equal(await browser.evaluate("document.querySelector('#stacksTab').classList.contains('active')"), false);
          assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('#profileScreen')).display === 'none'"), true);
          await capture(browser, `${prefix}-collection-top`);
          const beforeScroll = await browser.evaluate("document.querySelector('#collectionScreen').scrollTop");
          await swipe(browser, width);
          await swipe(browser, width);
          const afterScroll = await browser.evaluate("document.querySelector('#collectionScreen').scrollTop");
          assert.ok(afterScroll > beforeScroll, "Collection vertical touch scroll is trapped");
          if (count === 14) {
            assert.equal(await browser.evaluate(`Boolean(
              document.querySelector('#collectionScreen .personal-shelf-status')?.textContent.includes('could not be loaded') &&
              [...document.querySelectorAll('#collectionScreen button')].some(b=>b.textContent==='Review a safe recovery copy') &&
              ![...document.querySelectorAll('#collectionScreen button')].some(b=>b.textContent==='Arrange'))`),
            true, "Incompatible saved coordinates stay browseable and require explicit recovery review");
          } else {
            assert.equal(await browser.evaluate(`(() => {
              const row=document.querySelector('#collectionScreen [data-arrangement-shelf]');
              return Boolean(row && row.clientHeight >= 158 &&
                row.getBoundingClientRect().height >= 158);
            })()`), true, "The approved bookcase row must have its full V4 height after the screen is revealed");
          }
          await capture(browser, `${prefix}-collection-shelves`);
          // Browse horizontal navigation targets the shelf row, not the page.
          if (count >= 14) {
            await browser.evaluate("document.querySelector('#collectionScreen .personal-shelf-viewport').scrollLeft=120");
            assert.ok(await browser.evaluate(`document.querySelector('#collectionScreen .personal-shelf-viewport').scrollLeft`) > 0,
              "The browse-only legacy view scrolls horizontally without editing source records");
          } else {
            await browser.evaluate("document.querySelector('#collectionScreen [aria-label=\"Scroll bookshelf right\"]').click()");
            assert.equal(await browser.evaluate("document.querySelector('#collectionScreen [data-arrangement-shelf]').scrollLeft"), 0,
              "A short row should not create unnecessary horizontal scrolling");
          }
          if (count === 1) {
            await browser.evaluate(`document.querySelector('#collectionScreen [data-arrangement-shelf]').scrollLeft=0;
              const menu=document.querySelector('#libraryGrid .personal-shelf-menu');
              menu.querySelector('summary').click();
              [...menu.querySelectorAll('.personal-shelf-menu-action')].find(n=>n.textContent==='Arrange').click();
              document.querySelector('#libraryGrid [data-book-id]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));`);
            await pause(150);
            assert.equal(await browser.evaluate("window.__mobileLayoutTest.writes.filter(w=>w.path.endsWith('/shelfArrangementV2')).length"), 1);
            await browser.evaluate("document.querySelector('#collectionScreen [data-arrangement-shelf]').scrollIntoView({block:'end'})");
            await pause(500);
            const bookRect = await browser.evaluate(rect("#libraryGrid [data-book-id]"));
            const navRect = await browser.evaluate(rect("#mainNav"));
            assert.ok(bookRect.bottom <= navRect.y + 1, "Scroll must reveal the complete book above the dock");
            // Genuine hold/drag through the production controller and saver.
            const from = { x: bookRect.x + bookRect.width / 2, y: bookRect.y + bookRect.height / 2 };
            await browser.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
            await pause(460);
            for (let dx = 8; dx <= 48; dx += 8) {
              await browser.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + dx, y: from.y }] });
              await pause(20);
            }
            await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
            await pause(200);
            assert.equal(await browser.evaluate("window.__mobileLayoutTest.writes.filter(w=>w.path.endsWith('/shelfArrangementV2')).length"), 2);
            const savedLeft = await browser.evaluate("document.querySelector('#libraryGrid [data-book-id]').style.left");
            await capture(browser, `${prefix}-arrange`);
            await browser.send("Page.reload", { ignoreCache: true });
            await waitReady(browser, count);
            assert.equal(await browser.evaluate("JSON.parse(sessionStorage.getItem('living-nook-local-only-1')).revision"), 2);
            await browser.evaluate("document.querySelector('#societyEntranceButton').click(); window.showScreen('collection')");
            await pause(200);
            assert.equal(await browser.evaluate("document.querySelector('#libraryGrid [data-book-id]').style.left"), savedLeft);
             assert.equal(await browser.evaluate("document.querySelector('#nookTab').classList.contains('active')"), true);
             assert.equal(await browser.evaluate("Boolean(document.querySelector('#nookCollectionShelf [data-book-id]'))"), true);
          } else if (count === 14) {
            await browser.evaluate("document.querySelector('#collectionScreen .personal-shelf-host > .personal-shelf-action').scrollIntoView({block:'center'})");
            await tap(browser, "#collectionScreen .personal-shelf-host > .personal-shelf-action");
            assert.equal(await browser.evaluate(`Boolean(document.querySelector('#collectionScreen .personal-shelf-recovery') &&
              document.querySelector('#collectionScreen .personal-shelf-recovery input[type=checkbox]') &&
              [...document.querySelectorAll('#collectionScreen .personal-shelf-recovery li')].length > 0)`), true,
            "Derived-layout recovery shows a separate per-book review before saving");
            assert.equal(await browser.evaluate("document.querySelector('#collectionScreen .personal-shelf-recovery button').disabled"), true);
            await browser.evaluate("document.querySelector('#collectionScreen .personal-shelf-recovery input[type=checkbox]').scrollIntoView({block:'center'})");
            await tap(browser, "#collectionScreen .personal-shelf-recovery input[type=checkbox]");
            await browser.evaluate("document.querySelector('#collectionScreen .personal-shelf-recovery button').scrollIntoView({block:'center'})");
            await tap(browser, "#collectionScreen .personal-shelf-recovery button");
            await pause(250);
            const recovery = await browser.evaluate(`(() => {
              const saved=JSON.parse(sessionStorage.getItem('living-nook-local-only-14'));
              const row=document.querySelector('#collectionScreen [data-arrangement-shelf]');
              const nook=[...document.querySelectorAll('#nookCollectionShelf [data-book-id]')];
              const first=nook[0];
              const slot=Object.entries(saved?.positions||{}).find(([,p])=>p.bookId===first?.dataset.bookId)?.[1];
              return {saved,hasRow:Boolean(row),first:first?.dataset.bookId,
                nookLeft:first?.style.left,expectedLeft:slot?.x*.5*.56,
                recoveryPanel:Boolean(document.querySelector('#collectionScreen .personal-shelf-recovery')),
                originalBooksUntouched:!window.__mobileLayoutTest.writes.some(w=>
                  w.path.endsWith('/library')||w.path.endsWith('/shelfArrangementV1'))};
            })()`);
            assert.ok(recovery.saved?.schemaVersion === 2 && recovery.hasRow,
              "An explicitly reviewed copy should become the V2 arrangement");
            assert.equal(recovery.recoveryPanel, false,
              "The recovery review should close after its confirmed copy is saved");
            assert.equal(recovery.originalBooksUntouched, true);
            assert.ok(Math.abs(parseFloat(recovery.nookLeft)-recovery.expectedLeft)<.1,
              "Nook miniature follows the saved first-shelf position");
            await capture(browser, `${prefix}-collection-recovered-v2`);
            await tap(browser, "#nookTab");
            assert.equal(await browser.evaluate("document.querySelector('#nookScreen').classList.contains('active')"), true);
            await capture(browser, `${prefix}-nook-recovered-v2`);
            await tap(browser, ".living-nook-text-link");
            assert.equal(await browser.evaluate("document.querySelector('#collectionScreen').classList.contains('active')"), true);
          }
          await browser.evaluate("window.showLibraryView('bookmarks')");
          await pause(100);
          assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('#profileScreen')).display === 'none'"), true);
          await capture(browser, `${prefix}-dog-eared`);
          await swipe(browser, width);
          await tap(browser, "#nookTab");
          assert.equal(await browser.evaluate("document.querySelector('#nookScreen').classList.contains('active')"), true);
          await tap(browser, "#profileTab");
          assert.equal(await browser.evaluate(`document.body.classList.contains('golden-reader-active') &&
            getComputedStyle(document.querySelector('#profileScreen')).display !== 'none' &&
            Boolean(document.querySelector('#goldenReaderHost').shadowRoot.querySelector('.room-document'))`), true);
          await capture(browser, `${prefix}-reader-unchanged`);
          await tap(browser, "#nookTab");
          assert.equal(await browser.evaluate("document.querySelectorAll('#mainNav > button').length"), 5);
          assert.equal(await browser.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), true);
          assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
          // Existing logout must clear both the new private presentation and app.
          await browser.evaluate("window.logoutUser()");
          assert.equal(await browser.evaluate("document.querySelector('#mainApp').style.display"), "none");
          assert.equal(await browser.evaluate("document.querySelector('#nookCurrentlyReading').children.length"), 0);
          console.log(JSON.stringify({width,count,shown:actualPreview.count,collectionTouchScroll:afterScroll,
            exceptions:browser.exceptions.length,arrangementSaveReload:count===1?"passed":"covered in single-book case"}));
        } finally { await browser.close(); }
      });
    }
  }
});
