import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

const target = (selector) => `(() => {
  const node = document.querySelector(${JSON.stringify(selector)});
  if (!node) return null;
  const rect = node.getBoundingClientRect();
  return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
    width: rect.width, height: rect.height };
})()`;

async function selectValue(browser, selector, value) {
  await browser.evaluate(`(() => {
    const select = document.querySelector(${JSON.stringify(selector)});
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
}

async function waitFor(browser, expression, description, timeout = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  throw new Error(`Timed out waiting for ${description}; ${JSON.stringify(browser.exceptions)}`);
}

async function openRandom(browser) {
  await browser.evaluate(`document.querySelector("#randomizerTab").click()`);
  await waitFor(browser, `document.querySelector("#randomizerScreen").classList.contains("active")`,
    "the Shelf of Fate screen");
}

async function assertNoHorizontalOverflow(browser, width) {
  const metrics = await browser.evaluate(`(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: innerWidth,
    root: document.querySelector("#shelfOfFateRoot").getBoundingClientRect().width,
    rootTop: document.querySelector("#shelfOfFateRoot").getBoundingClientRect().top,
    scene: document.querySelector(".sf-scene").getBoundingClientRect().width,
  }))()`);
  assert.ok(metrics.scroll <= width + 1, `Horizontal overflow at ${width}px: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.root <= width + 1);
  assert.ok(metrics.rootTop < 100, `The active feature should start near the top at ${width}px: ${JSON.stringify(metrics)}`);
  assert.ok(metrics.scene <= width + 1);
}

test("Shelf of Fate connects to fictional personal library records without touching remote services", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(done => server.close(done)));
  const browser = await startBrowser(390, 844);
  t.after(() => browser.close());
  const url = `http://127.0.0.1:${server.address().port}/?shelfFate=1&books=4`;
  await browser.send("Page.navigate", { url });
  await waitFor(browser, `Boolean(window.__mobileLayoutTest?.authReady &&
    document.querySelector("#nookCollectionShelf"))`, "fictional local sign-in");
  await browser.evaluate(`document.querySelector("#societyEntranceButton").click()`);
  await pause(250);
  await openRandom(browser);
  await assertNoHorizontalOverflow(browser, 390);
  await browser.evaluate(`document.querySelector(".sf-sound").click()`);
  assert.equal(await browser.evaluate(`document.querySelector(".sf-sound").getAttribute("aria-pressed")`), "false");
  await browser.evaluate(`document.querySelector(".sf-sound").click()`);
  assert.equal(await browser.evaluate(`document.querySelector(".sf-sound").getAttribute("aria-pressed")`), "true");

  const initial = await browser.evaluate(`(() => {
    const sceneStyle = getComputedStyle(document.querySelector(".sf-scene"));
    const railStyle = getComputedStyle(document.querySelector(".sf-rail"));
    const trackStyle = getComputedStyle(document.querySelector(".sf-track"));
    return {
      shelfOptions: [...document.querySelector(".sf-shelf-select").options].map(option => option.textContent),
      genreOptions: [...document.querySelector(".sf-genre-select").options].map(option => option.textContent),
      spines: document.querySelectorAll(".sf-slot").length,
      navLabels: [...document.querySelectorAll("#mainNav .nav-btn")].map(node => node.innerText.trim()),
      hasMasthead: Boolean(document.querySelector(".shelf-fate .lounge-masthead .gcv4-brand img")),
      hasBackToNook: document.querySelector(".shelf-fate .wheel-back")?.textContent.trim() === "Back to Nook",
      hasLampPatina: Boolean(document.querySelector(".sf-library-light .sf-lamp-patina")),
      hasSpineGrain: document.querySelectorAll(".vgl-spine-grain").length > 0,
      sceneContain: sceneStyle.contain,
      railOverflowX: railStyle.overflowX,
      trackTransformStyle: trackStyle.transformStyle,
    };
  })()`);
  assert.deepEqual(initial.shelfOptions, ["All Shelves", "In Progress", "Want to Read", "Completed"]);
  assert.deepEqual(initial.genreOptions, ["All Genres", "Book Club Pick", "Mystery", "Romance"]);
  assert.equal(initial.spines, 28);
  assert.deepEqual(initial.navLabels, ["Nook", "Random", "Stacks", "Reflect", "Reader"]);
  assert.equal(initial.hasMasthead, true, "Approved Spine Society masthead must render.");
  assert.equal(initial.hasBackToNook, true, "Back to Nook button must render in the masthead.");
  assert.equal(initial.hasLampPatina, true, "Approved brass lamp patina layer must render.");
  assert.equal(initial.hasSpineGrain, true, "Approved book spine grain overlay must render.");
  assert.ok(initial.sceneContain.includes("layout") && initial.sceneContain.includes("paint"),
    `iOS Safari containment required on .sf-scene: ${initial.sceneContain}`);
  assert.equal(initial.railOverflowX, "clip");
  assert.equal(initial.trackTransformStyle, "flat");

  await browser.evaluate(`document.querySelector(".shelf-fate .wheel-back").click()`);
  await waitFor(browser, `document.querySelector("#nookScreen").classList.contains("active")`,
    "Back to Nook navigation");
  await openRandom(browser);

  await selectValue(browser, ".sf-shelf-select", "Want to Read");
  await selectValue(browser, ".sf-genre-select", "Romance");
  assert.match(await browser.evaluate(`document.querySelector(".sf-count").textContent`), /^1 book/);
  await browser.evaluate(`document.querySelector(".sf-shuffle").click()`);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "shuffling");
  await assertNoHorizontalOverflow(browser, 390);
  await pause(4310);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "illuminating");
  await assertNoHorizontalOverflow(browser, 390);
  await pause(500);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "extracting");
  await assertNoHorizontalOverflow(browser, 390);
  await pause(820);
  const selected = await browser.evaluate(`(() => {
    const root = document.querySelector("#shelfOfFateRoot");
    const rail = document.querySelector(".sf-rail").getBoundingClientRect();
    const chosen = document.querySelector(".sf-slot.is-chosen");
    const rect = chosen.getBoundingClientRect();
    const spine = chosen.querySelector(".sf-spine");
    const matrix = new DOMMatrix(getComputedStyle(spine).transform);
    return {
      phase: root.dataset.phase,
      selectedId: root.dataset.selectedBookId,
      spineId: chosen.dataset.bookId,
      center: (rect.left + rect.right) / 2,
      railCenter: (rail.left + rail.right) / 2,
      pageEdges: document.querySelectorAll(".sf-page-edge").length,
      rotation: [matrix.m12, matrix.m13, matrix.m21, matrix.m23, matrix.m31, matrix.m32],
      forwardDepth: matrix.m43,
      scale: matrix.m11,
      rendered: document.querySelectorAll(".sf-slot").length,
    };
  })()`);
  assert.equal(selected.phase, "selected");
  assert.equal(selected.selectedId, "fictional-book-1");
  assert.equal(selected.spineId, selected.selectedId);
  assert.ok(Math.abs(selected.center - selected.railCenter) <= 1, "The actual selected book must sit beneath the lamp.");
  assert.deepEqual(selected.rotation, [0, 0, 0, 0, 0, 0], "The selected spine remains facing the reader.");
  assert.ok(selected.forwardDepth >= 13 && selected.forwardDepth <= 16,
    "Only the approved subtle forward spine adjustment should be applied.");
  assert.ok(selected.scale >= 1.02 && selected.scale <= 1.03);
  assert.equal(selected.pageEdges, 0);
  assert.equal(selected.rendered, 7, "The one-book filter result is repeated across all seven loops.");
  await assertNoHorizontalOverflow(browser, 390);

  await browser.evaluate(`document.querySelector(".sf-slot.is-chosen").click()`);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "opening");
  await assertNoHorizontalOverflow(browser, 390);
  await pause(1550);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "open");
  const detail = await browser.evaluate(`(() => ({
    title: document.querySelector(".sf-page-title").textContent,
    author: document.querySelector(".sf-page-author").textContent,
    pageMeta: [...document.querySelectorAll(".sf-book-meta dt")].map((dt, i) =>
      [dt.textContent, dt.nextElementSibling?.textContent]),
    description: document.querySelector(".sf-description").textContent,
    openingHidden: document.querySelector(".sf-opening-stage").hidden,
    spreadHidden: document.querySelector(".sf-open-book").hidden,
  }))()`);
  assert.equal(detail.title, "The Orchard Clock");
  assert.equal(detail.author, "by Nell Arbour");
  assert.ok(detail.pageMeta.some(([label, value]) => label === "Pages" && value === "276"));
  assert.ok(detail.pageMeta.some(([label, value]) => label === "Genre or category" && value === "Romance"));
  assert.equal(detail.description, "No description is recorded for this book.");
  assert.equal(detail.openingHidden, true);
  assert.equal(detail.spreadHidden, false);
  await assertNoHorizontalOverflow(browser, 390);

  await browser.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await assertNoHorizontalOverflow(browser, 375);
  await browser.evaluate(`document.querySelector('[data-action="begin"]').click()`);
  await waitFor(browser, `window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader/library/fictional-book-1")?.status === "In Progress"`,
    "the existing personal In Progress status write");
  await waitFor(browser, `window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader")?.readerProfile?.currentlyReadingBookId === "fictional-book-1"`,
    "the existing Reader current-book selection");
  assert.equal(await browser.evaluate(`document.querySelector('[data-action="begin"]').textContent`),
    "Begin This Chapter · Added");
  const statusWrite = await browser.evaluate(`window.__mobileLayoutTest.writes.find(write =>
    write.path === "users/fictional-mobile-layout-reader/library/fictional-book-1")`);
  assert.equal(statusWrite.value.status, "In Progress");
  assert.equal(await browser.evaluate(`document.querySelector(".sf-description").textContent`),
    "No description is recorded for this book.");

  await browser.evaluate(`document.querySelector('[data-action="return"]').click()`);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "returning");
  await assertNoHorizontalOverflow(browser, 375);
  await pause(800);
  await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "resting"`,
    "return to the shelf");
  await browser.send("Page.reload");
  await waitFor(browser, `Boolean(window.__mobileLayoutTest?.authReady)`, "reload of local fake session");
  await browser.evaluate(`document.querySelector("#societyEntranceButton").click()`);
  await pause(200);
  await openRandom(browser);
  assert.equal(await browser.evaluate(`window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader/library/fictional-book-1")?.status`),
    "In Progress", "The existing status record must survive a local preview reload.");

  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await selectValue(browser, ".sf-shelf-select", "Completed");
  await selectValue(browser, ".sf-genre-select", "Mystery");
  const reducedState = await browser.evaluate(`(() => ({
    phase: document.querySelector("#shelfOfFateRoot").dataset.phase,
    shelf: document.querySelector(".sf-shelf-select").value,
    genre: document.querySelector(".sf-genre-select").value,
    count: document.querySelector(".sf-count").textContent,
    disabled: document.querySelector(".sf-shuffle").disabled,
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  }))()`);
  assert.equal(reducedState.count.startsWith("1 book"), true, JSON.stringify(reducedState));
  assert.equal(reducedState.disabled, false, JSON.stringify(reducedState));
  assert.equal(reducedState.reduced, true, JSON.stringify(reducedState));
  await browser.evaluate(`document.querySelector(".sf-shuffle").click()`);
  await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "selected"`,
    "reduced-motion selection");
  await assertNoHorizontalOverflow(browser, 375);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.selectedBookId`), "fictional-book-2");
  await browser.evaluate(`document.querySelector(".sf-slot.is-chosen").click()`);
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "open");
  await browser.evaluate(`document.querySelector('[data-action="save"]').click()`);
  await waitFor(browser, `window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader/library/fictional-book-2")?.status === "Want to Read"`,
    "the existing Want to Read status write");
  assert.equal(await browser.evaluate(`document.querySelector('[data-action="save"]').textContent`),
    "Saved for Later · Added");
  await assertNoHorizontalOverflow(browser, 375);

  await browser.evaluate(`document.querySelector('[data-action="return"]').click()`);
  await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "resting"`,
    "reduced-motion return to shelf");
  await selectValue(browser, ".sf-shelf-select", "In Progress");
  await selectValue(browser, ".sf-genre-select", "Romance");
  await browser.evaluate(`document.querySelector(".sf-shuffle").click()`);
  await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "selected"`,
    "the current book's final save selection");
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.selectedBookId`),
    "fictional-book-1");
  await browser.evaluate(`document.querySelector(".sf-slot.is-chosen").click()`);
  await browser.evaluate(`document.querySelector('[data-action="save"]').click()`);
  await waitFor(browser, `window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader/library/fictional-book-1")?.status === "Want to Read" &&
    window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader")?.readerProfile?.currentlyReadingBookId === ""`,
    "saving the current book for later and clearing its current-read pointer");
  await assertNoHorizontalOverflow(browser, 375);

  await selectValue(browser, ".sf-shelf-select", "In Progress");
  await selectValue(browser, ".sf-genre-select", "Romance");
  assert.equal(await browser.evaluate(`document.querySelector(".sf-shuffle").disabled`), true);
  assert.equal(await browser.evaluate(`document.querySelector(".sf-shelf-empty").hidden`), false);
  await assertNoHorizontalOverflow(browser, 375);

  await selectValue(browser, ".sf-shelf-select", "Want to Read");
  await selectValue(browser, ".sf-genre-select", "Book Club Pick");
  await browser.evaluate(`document.querySelector(".sf-shuffle").click()`);
  await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "selected"`,
    "a record with missing author and page count");
  const missingSelection = await browser.evaluate(`(() => ({
    phase: document.querySelector("#shelfOfFateRoot").dataset.phase,
    selectedId: document.querySelector("#shelfOfFateRoot").dataset.selectedBookId,
    chosenSlots: document.querySelectorAll(".sf-slot.is-chosen").length,
    eligible: document.querySelector(".sf-count").textContent,
    shelf: document.querySelector(".sf-shelf-select").value,
    genre: document.querySelector(".sf-genre-select").value,
  }))()`);
  assert.equal(missingSelection.chosenSlots, 1, JSON.stringify(missingSelection));
  assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.selectedBookId`),
    "fictional-book-3");
  await browser.evaluate(`document.querySelector(".sf-slot.is-chosen").click()`);
  const missingDetails = await browser.evaluate(`({
    title: document.querySelector(".sf-page-title").textContent,
    author: document.querySelector(".sf-page-author").textContent,
    labels: [...document.querySelectorAll(".sf-book-meta dt")].map(node => node.textContent),
    description: document.querySelector(".sf-description").textContent,
    covers: document.querySelectorAll(".sf-cover-frame img").length,
  })`);
  assert.equal(missingDetails.title, "A Quiet Staircase");
  assert.equal(missingDetails.author, "");
  assert.deepEqual(missingDetails.labels, ["Genre or category"]);
  assert.equal(missingDetails.description, "Fictional description for the browser fixture.");
  assert.equal(missingDetails.covers, 0);
  await assertNoHorizontalOverflow(browser, 375);

  for (const width of [390, 402, 430]) {
    await browser.send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: true });
    await assertNoHorizontalOverflow(browser, width);
  }
  assert.deepEqual(browser.exceptions, []);
});

test("empty and single-book personal libraries have safe, usable shelf states", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(done => server.close(done)));
  for (const count of [0, 1]) {
    await t.test(`${count} books`, async t => {
      const browser = await startBrowser(375, 812);
      t.after(() => browser.close());
      await browser.send("Page.navigate", {
        url: `http://127.0.0.1:${server.address().port}/?shelfFate=1&books=${count}`,
      });
      await waitFor(browser, `Boolean(window.__mobileLayoutTest?.authReady &&
        document.querySelector("#nookCollectionShelf"))`, "fictional local sign-in");
      await browser.evaluate(`document.querySelector("#societyEntranceButton").click()`);
      await pause(150);
      await openRandom(browser);
      await assertNoHorizontalOverflow(browser, 375);
      await browser.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      if (count === 0) {
        assert.equal(await browser.evaluate(`document.querySelector(".sf-shelf-empty").hidden`), false);
        assert.equal(await browser.evaluate(`document.querySelector(".sf-shuffle").disabled`), true);
        assert.match(await browser.evaluate(`document.querySelector(".sf-count").textContent`), /^0 books/);
      } else {
        assert.equal(await browser.evaluate(`document.querySelector(".sf-shuffle").disabled`), false);
        await browser.evaluate(`document.querySelector(".sf-shuffle").click()`);
        await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "selected"`,
          "the only eligible book");
        assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.selectedBookId`),
          "fictional-book-0");
        await browser.evaluate(`document.querySelector(".sf-slot.is-chosen").click()`);
        assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.phase`), "open");
        assert.equal(await browser.evaluate(`document.querySelector(".sf-page-title").textContent`),
          "The Lantern at Fenwick");
        await waitFor(browser, `(() => {
          const image = document.querySelector(".sf-cover-frame img");
          return Boolean(image?.complete && image.naturalWidth > 0);
        })()`, "the selected book's recorded local cover");
        assert.equal(await browser.evaluate(`document.querySelector(".sf-page-author").textContent`), "by Mara Vale");
        assert.equal(await browser.evaluate(`document.querySelector(".sf-description").textContent`),
          "A fictional test synopsis.");
        await browser.evaluate(`document.querySelector('[data-action="again"]').click()`);
        await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "selected"`,
          "Shuffle Again to return to the shelf and select");
        assert.equal(await browser.evaluate(`document.querySelector("#shelfOfFateRoot").dataset.selectedBookId`),
          "fictional-book-0");
        await browser.evaluate(`document.querySelector(".sf-slot.is-chosen").click()`);
        await browser.evaluate(`window.__mobileLayoutTest.setVerified(false)`);
        await browser.evaluate(`document.querySelector('[data-action="save"]').click()`);
        await pause(120);
        assert.equal(await browser.evaluate(`window.__mobileLayoutTest.read("users/fictional-mobile-layout-reader/library/fictional-book-0")?.status`),
          "In Progress", "An unverified session must not mutate personal library records.");
        assert.equal(await browser.evaluate(`window.__mobileLayoutTest.writes.some(write =>
          write.path?.startsWith("users/fictional-mobile-layout-reader/library/"))`), false);
      }
      await assertNoHorizontalOverflow(browser, 375);
      assert.deepEqual(browser.exceptions, []);
    });
  }
});

test("full-collection shuffle remains smooth and the selected spine opens from mobile touch", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(done => server.close(done)));

  for (const count of [4, 20, 40]) {
    await t.test(`${count} fictional books`, async t => {
      const browser = await startBrowser(390, 844);
      t.after(() => browser.close());
      await browser.send("Page.navigate", {
        url: `http://127.0.0.1:${server.address().port}/?shelfFate=1&books=${count}`,
      });
      await waitFor(browser, `Boolean(window.__mobileLayoutTest?.authReady &&
        document.querySelector("#nookCollectionShelf"))`, "fictional local sign-in");
      await browser.evaluate(`document.querySelector("#societyEntranceButton").click()`);
      await pause(150);
      await openRandom(browser);

      const initial = await browser.evaluate(`(() => {
        const slots = [...document.querySelectorAll(".sf-slot")];
        const uniqueIds = [...new Set(slots.slice(0, ${count}).map(slot => slot.dataset.bookId))];
        let cycleWidth = 0;
        for (const slot of slots.slice(0, ${count})) cycleWidth += slot.getBoundingClientRect().width;
        const main = document.querySelector("#mainApp");
        return {
          books: document.querySelectorAll("#mainApp .sf-slot").length,
          uniqueIds,
          cycleWidth,
          hiddenReaderHost: getComputedStyle(document.querySelector("#profileScreen")).display === "none",
          renderedCount: document.querySelector(".sf-count").textContent,
        };
      })()`);
      assert.equal(initial.books, count * 7, JSON.stringify(initial));
      assert.equal(initial.uniqueIds.length, count, "Each eligible book must appear in the animation loop.");
      assert.equal(initial.hiddenReaderHost, true, "The hidden Reader host must not overlap the active room.");
      assert.ok(initial.renderedCount.startsWith(`${count} books`), initial.renderedCount);

      await browser.evaluate(`(() => {
        window.__shelfFateTransformSamples = [];
        window.__shelfFateSampler = setInterval(() => {
          const track = document.querySelector(".sf-track");
          if (!track) return;
          window.__shelfFateTransformSamples.push(new DOMMatrix(getComputedStyle(track).transform).m41);
        }, 40);
        Math.random = () => 0.999999;
        document.querySelector(".sf-shuffle").click();
      })()`);
      await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "selected"`,
        "the full-collection shuffle and spine extraction", 9000);
      const motion = await browser.evaluate(`(() => {
        clearInterval(window.__shelfFateSampler);
        const samples = window.__shelfFateTransformSamples;
        const deltas = samples.slice(1).map((value, index) => value - samples[index]);
        const rail = document.querySelector(".sf-rail").getBoundingClientRect();
        const chosen = document.querySelector(".sf-slot.is-chosen");
        const slotRect = chosen.getBoundingClientRect();
        return {
          selectedId: document.querySelector("#shelfOfFateRoot").dataset.selectedBookId,
          chosenId: chosen.dataset.bookId,
          samples: samples.length,
          firstX: samples[0],
          lastX: samples.at(-1),
          travel: samples[0] - samples.at(-1),
          maxFrameDelta: Math.max(...deltas.map(value => Math.abs(value))),
          centerError: Math.abs((slotRect.left + slotRect.right) / 2 - (rail.left + rail.right) / 2),
          enabled: !chosen.disabled,
          phase: document.querySelector("#shelfOfFateRoot").dataset.phase,
        };
      })()`);
      assert.equal(motion.selectedId, `fictional-book-${count - 1}`,
        "A selected book beyond the first visible spines must remain eligible.");
      assert.equal(motion.chosenId, motion.selectedId);
      assert.equal(motion.phase, "selected");
      assert.equal(motion.enabled, true, "The selected spine becomes interactive after settling.");
      assert.ok(motion.centerError <= 1, `Selected spine is not centered: ${JSON.stringify(motion)}`);
      assert.ok(motion.samples >= 70, `Expected smooth motion samples across the full animation: ${JSON.stringify(motion)}`);
      assert.ok(motion.travel >= initial.cycleWidth * 1.5,
        `The animation should travel through the eligible collection: ${JSON.stringify({ motion, cycleWidth: initial.cycleWidth })}`);
      assert.ok(motion.maxFrameDelta < 450,
        `The track transform jumped during animation: ${JSON.stringify(motion)}`);

      const touchTarget = await browser.evaluate(`(() => {
        const spine = document.querySelector(".sf-slot.is-chosen .sf-spine").getBoundingClientRect();
        const x = (spine.left + spine.right) / 2;
        const y = (spine.top + spine.bottom) / 2;
        const hit = document.elementFromPoint(x, y);
        return {
          x, y,
          hitClass: hit?.className ?? "",
          selectedSlot: Boolean(hit?.closest(".sf-slot.is-chosen")),
        };
      })()`);
      assert.equal(touchTarget.selectedSlot, true,
        `Touch hit testing should reach the selected spine, not an invisible overlay: ${JSON.stringify(touchTarget)}`);
      await browser.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: touchTarget.x, y: touchTarget.y, radiusX: 1, radiusY: 1, force: 1, id: 1 }],
      });
      await browser.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "opening"`,
        "the hardcover opening started by mobile touch");
      await waitFor(browser, `document.querySelector("#shelfOfFateRoot").dataset.phase === "open"`,
        "the open-book spread after mobile touch");
      assert.equal(await browser.evaluate(`document.querySelector(".sf-open-book[hidden]") === null`), true);
      const expectedTitle = count === 4
        ? "A Quiet Staircase"
        : `Fictional Volume ${String(count).padStart(2, "0")}`;
      assert.equal(await browser.evaluate(`document.querySelector(".sf-page-title").textContent`),
        expectedTitle, "The far-end fictional book’s detail view should open from touch.");
      assert.deepEqual(browser.exceptions, []);
    });
  }
});
