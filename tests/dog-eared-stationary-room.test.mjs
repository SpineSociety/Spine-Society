// Pixel checks for the Dog-Eared room background.
//
// Why this exists: the earlier checks compared computed styles between a
// "browser" run and a spoofed "standalone" run. Both are the same Chromium
// layout, so they could only agree, and they asserted that the panelling was
// position:fixed rather than that it met the wallpaper's box. On iOS the screen
// edge and the room shell can disagree, so this test forces that disagreement.
// It still cannot run iOS WebKit; a physical iPhone check remains necessary.
import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

async function until(browser, expression) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`Timed out: ${expression}`);
}

// Screenshot the room with every foreground element hidden, then average a
// clear column of each pixel row.
async function roomRows(browser) {
  await browser.evaluate(`(() => {
    const style = document.createElement("style");
    style.id = "roomOnly";
    style.textContent = "#mainApp > *, #mainNav, #toast { visibility:hidden !important } #mainApp > * * { visibility:hidden !important }";
    document.head.append(style);
  })()`);
  await pause(120);
  const { data } = await browser.send("Page.captureScreenshot", { format: "png" });
  const rows = await browser.evaluate(`(async () => {
    const image = new Image();
    image.src = "data:image/png;base64,${data}";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    return Array.from({ length: image.height }, (_, y) => {
      let red = 0, blue = 0, sum = 0, squares = 0;
      for (let x = 0; x < image.width; x += 1) {
        const at = (y * image.width + x) * 4;
        const light = pixels[at] + pixels[at + 1] + pixels[at + 2];
        red += pixels[at]; blue += pixels[at + 2]; sum += light; squares += light * light;
      }
      const mean = sum / image.width;
      return { warmth: (red - blue) / image.width, texture: Math.sqrt(Math.max(0, squares / image.width - mean * mean)) };
    });
  })()`);
  await browser.evaluate("document.querySelector('#roomOnly').remove()");
  return rows;
}

async function assertOneRoom(browser, label) {
  const box = await browser.evaluate(`(() => {
    const app = document.querySelector("#mainApp");
    const rect = app.getBoundingClientRect();
    return { bottom: rect.bottom, width: rect.width, position: getComputedStyle(app, "::after").position,
      scrolls: app.scrollHeight > app.clientHeight };
  })()`);
  assert.equal(box.position, "absolute", `${label}: panelling must belong to the room shell`);
  assert.equal(box.scrolls, false, `${label}: the room shell itself must never scroll`);
  const rows = await roomRows(browser);
  const rail = box.bottom - box.width * 358 / 684;
  // Wood from the chair rail to the bottom of the shell.
  for (let y = Math.ceil(rail) + 1; y < box.bottom - 1; y += 1) {
    assert.ok(rows[y].warmth > 8, `${label}: row ${y} below the rail is not wood (${rows[y].warmth.toFixed(1)})`);
  }
  // Textured blue damask right down to the rail: no wood gap, no flat strip.
  for (let y = Math.floor(rail) - 40; y < Math.floor(rail) - 1; y += 1) {
    assert.ok(rows[y].warmth < 0, `${label}: row ${y} above the rail is not the blue wall`);
    assert.ok(rows[y].texture > 2, `${label}: row ${y} above the rail is a flat strip (${rows[y].texture.toFixed(1)})`);
  }
  return rows;
}

for (const [width, height] of [[320, 700], [375, 667], [390, 844], [430, 932]]) {
  test(`Dog-Eared wallpaper and panelling are one stationary room at ${width}x${height}`, async () => {
    const server = await startLocalApp();
    const browser = await startBrowser(width, height, {
      displayMode: "standalone", safeAreaInsets: { top: 47, right: 0, bottom: 34, left: 0 },
    });
    try {
      await browser.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/?books=3&bookmarks=60` });
      await until(browser, "Boolean(window.__mobileLayoutTest?.authReady)");
      await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
      await pause(1300);
      await browser.evaluate("window.showLibraryView('bookmarks')");
      await pause(900);

      const before = await assertOneRoom(browser, "at rest");
      const scrollTop = await browser.evaluate(`(() => {
        const screen = document.querySelector("#collectionScreen");
        screen.scrollTop = 400;
        return screen.scrollTop;
      })()`);
      assert.ok(scrollTop > 100, "The foreground must really scroll.");
      await pause(200);
      assert.deepEqual(await assertOneRoom(browser, "scrolled"), before, "The room moved while scrolling.");

      // The room shell shorter than the screen edge, as iOS can size them.
      const shellBottom = await browser.evaluate(`(() => {
        // Inline, so the app's own !important height rules cannot undo it.
        document.querySelector(".phone-frame").style.setProperty("height", "${height - 47}px", "important");
        const app = document.querySelector("#mainApp");
        app.style.setProperty("min-height", "0", "important");
        return app.getBoundingClientRect().bottom;
      })()`);
      assert.ok(Math.abs(shellBottom - (height - 47)) < 1, `The mismatch was not created: ${shellBottom}`);
      await pause(200);
      await assertOneRoom(browser, "shell shorter than screen");
      assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
    } finally {
      await browser.close();
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  });
}
