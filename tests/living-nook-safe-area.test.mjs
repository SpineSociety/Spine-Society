// Local-only check of the Nook masthead and Library Crest dock with an emulated
// iPhone top/bottom safe area. Fictional records; no network or Firebase.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

test("dock finish is not a stretched ledge photo", async () => {
  const css = await readFile(new URL("../living-nook.css", import.meta.url), "utf8");
  const dock = css.slice(css.indexOf("#mainNav::before {"), css.indexOf("/* gilt outline"));
  assert.equal(dock.includes("walnut-shelf-ledge.jpg"), false);
  assert.match(css, /mask-image: linear-gradient\(180deg, black 0, black calc\(var\(--ln-room-w\) - 120px\), transparent var\(--ln-room-w\)\)/,
    "Room artwork should feather into the Nook background before its image ends");
});

for (const [width, height] of [[375, 812], [390, 844]]) {
  test(`${width}px Nook masthead respects safe area without a plain band`, async () => {
    const server = await startLocalApp();
    const browser = await startBrowser(width, height);
    try {
      await browser.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34, left: 0, right: 0 } });
      await browser.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/?books=6` });
      await pause(2500);
      await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
      await pause(1500);
      const m = await browser.evaluate(`(() => {
        const head = document.querySelector('.living-nook-masthead');
        const brand = document.querySelector('.living-nook-brand').getBoundingClientRect();
        const r = head.getBoundingClientRect();
        const room = getComputedStyle(document.querySelector('.app-content'), '::after').backgroundPosition;
        const bg = getComputedStyle(head).backgroundImage;
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, brandTop: brand.top, room, bg,
          docWidth: document.documentElement.scrollWidth };
      })()`);
      assert.ok(m.brandTop >= 59, "Brand must clear the iPhone status-bar safe area");
      assert.ok(m.top <= 0.5 && m.left <= 0.5 && m.right >= width - 0.5, "Masthead must fill the top edge");
      // The room artwork continues behind the status-area and masthead.
      assert.match(m.room, /0% 0%/, `room should start at the top edge: ${m.room}`);
      assert.match(m.bg, /0\.96\)/, "Masthead must stay readable over scrolled content");
      assert.ok(m.docWidth <= width + 1, "Full-bleed masthead caused horizontal overflow");
      await browser.evaluate("document.querySelector('#nookScreen').scrollTop = 520");
      await pause(300);
      assert.equal(await browser.evaluate("Math.round(document.querySelector('.living-nook-masthead').getBoundingClientRect().top)"), 0);
    } finally { await browser.close(); server.close(); }
  });
}
