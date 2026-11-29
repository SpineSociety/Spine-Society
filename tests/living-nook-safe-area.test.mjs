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
  assert.match(css, /--ln-art-size: min\(120vw, 640px\)/,
    "Room art should scale proportionally to extend below the phone-width crop");
  assert.match(css, /mask-image: linear-gradient\(180deg, black 0, black calc\(var\(--ln-art-size\) - 160px\), transparent var\(--ln-art-size\)\)/,
    "Room artwork should feather naturally into the Nook background");
});

for (const [width, height] of [[375, 812], [390, 844]]) {
  test(`${width}px Nook spacing and masthead respect iPhone safe areas`, async () => {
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
        const art = getComputedStyle(document.querySelector('.app-content'), '::after');
        const bg = getComputedStyle(head).backgroundImage;
        const welcome = document.querySelector('.living-nook-welcome').getBoundingClientRect();
        const greeting = document.querySelector('.living-nook-greeting').getBoundingClientRect();
        const reading = document.querySelector('#nookCurrentlyReading').getBoundingClientRect();
        const readingHeading = document.querySelector('.nook-current-reading-heading').getBoundingClientRect();
        const collection = document.querySelector('.living-nook-shelf .living-nook-section-heading').getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, brandTop: brand.top,
          room: art.backgroundPosition, artSize: art.backgroundSize, bg, blur: getComputedStyle(head).backdropFilter,
          welcomeTop: welcome.top, welcomeBottom: welcome.bottom, welcomeHeight: welcome.height,
          greetingBottom: greeting.bottom, readingTop: reading.top, readingHeadingTop: readingHeading.top,
          readingBottom: reading.bottom,
          collectionTop: collection.top, docWidth: document.documentElement.scrollWidth };
      })()`);
      assert.ok(m.brandTop >= 59, "Brand must clear the iPhone status-bar safe area");
      assert.ok(m.top <= 0.5 && m.left <= 0.5 && m.right >= width - 0.5, "Masthead must fill the top edge");
      // The room artwork continues behind the status-area and masthead.
      assert.match(m.room, /0% 0%/, `room should start at the top edge: ${m.room}`);
      assert.match(m.bg, /0\.94\)/, "Masthead should stay strongly tinted over scrolled content");
      assert.equal(m.blur, "blur(12px)", "Warm tint should blur content behind the sticky header");
      assert.ok(m.artSize.includes(`${Math.round(width * 1.2)}px auto`), `Room art should scale uniformly: ${m.artSize}`);
      assert.equal(Math.round(m.welcomeHeight), 355, "Welcome section should match the approved preview height");
      assert.ok(m.greetingBottom <= m.welcomeBottom, "Welcome and personalized greeting must remain inside the intro");
      assert.ok(Math.abs(m.readingTop - m.welcomeBottom) <= 1, "Currently Reading section should stay after the welcome");
      assert.ok(Math.abs(m.readingHeadingTop - m.welcomeBottom - 12) <= 2,
        "Currently Reading heading should keep the approved breathing space after the welcome");
      assert.ok(m.collectionTop > m.readingBottom && m.collectionTop - m.readingBottom <= 18, "My Collection should stay in order with a tighter section gap");
      assert.ok(m.docWidth <= width + 1, "Full-bleed masthead caused horizontal overflow");
      await browser.evaluate("document.querySelector('#nookScreen').scrollTop = 520");
      await pause(300);
      assert.equal(await browser.evaluate("Math.round(document.querySelector('.living-nook-masthead').getBoundingClientRect().top)"), 0);
    } finally { await browser.close(); server.close(); }
  });
}
