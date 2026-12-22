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
  assert.match(dock, /background-color:\s*#2B1C14/i,
    "The leather should retain the approved deep espresso-brown base");
  assert.match(dock, /url\("assets\/alcove-cinematic-leather-v1\.jpg"\)/,
    "The dock should use the approved natural leather grain");
  assert.match(dock, /background-blend-mode:\s*normal,\s*soft-light,\s*soft-light;/,
    "Texture and highlights should remain soft rather than glossy or streaked");
  assert.match(dock, /background-size:\s*auto,\s*100% 100%,\s*170% auto;/,
    "The texture should keep the approved grain scale without stretching the shelf image");
  assert.match(dock, /-webkit-mask:\s*url\("data:image\/svg\+xml/,
    "The leather fill should remain clipped to the existing curved silhouette");
  assert.match(css, /--ln-art-size: min\(100vw, 640px\)/,
    "Room art should use the approved preview's original 100vw scale");
  assert.match(css, /--ln-art-top: max\(60px, calc\(env\(safe-area-inset-top, 0px\) \+ 42px\)\)/,
    "Room art should preserve the preview's 60px position while respecting the safe area");
  assert.match(css, /--ln-art-extra: min\(27\.34375vw, 175px\)/,
    "The added upper band should scale with the unchanged room width");
  assert.match(css, /mask-image: linear-gradient\(180deg, black 0, black calc\(var\(--ln-art-top\) \+ var\(--ln-art-size\) - 160px\), transparent calc\(var\(--ln-art-top\) \+ var\(--ln-art-size\)\)\)/,
    "Room artwork should remain visible behind the full masthead and keep the approved 160px fade");
  const roomLayer = css.slice(css.indexOf(".app-content:has(#mainApp[style*=\"block\"] #nookScreen.active)::after {"), css.indexOf(".app-content:has(#mainApp[style*=\"block\"] #nookScreen.active) > #mainApp"));
  const masthead = css.slice(css.indexOf("#nookScreen .living-nook-masthead {"), css.indexOf("/* Full-bleed"));
  assert.match(roomLayer, /position: absolute;/,
    "The single room layer should belong to the stationary app shell");
  assert.match(roomLayer, /background-attachment: scroll, scroll;/,
    "The room image should remain anchored to the stationary shell");
  assert.equal((css.match(/url\("assets\/nook-living-room-masthead-extended\.png"\)/g) || []).length, 1,
    "The full room composition should appear only once");
  assert.doesNotMatch(css, /nook-living-room-walnut-wall\.jpg/,
    "The enlarged walnut crop should not remain behind the lower Nook");
  assert.match(css, /background-image: linear-gradient\(180deg, #30241c 0%, #17110e 100%\) !important;/,
    "The room should fade into the previous smooth espresso-brown gradient");
  assert.doesNotMatch(masthead, /nook-living-room-masthead-extended\.png/,
    "Masthead must not carry a duplicate room image");
  assert.match(masthead, /rgba\(28, 19, 14, \.64\)/,
    "Masthead should retain a translucent espresso overlay for readability");
  assert.match(masthead, /backdrop-filter: blur\(2px\)/,
    "Masthead should use only a subtle blur");
  assert.match(css, /font: 500 clamp\(2\.25rem, 10vw, 2\.75rem\)\/\.94 "Cormorant Garamond", Georgia, serif !important/,
    "Welcome title should match the approved preview's Cormorant styling");
  assert.match(css, /font: italic 400 12px\/1\.38 "Cormorant Garamond", Georgia, serif/,
    "Welcome subtitle should use the approved italic serif sizing");
  assert.match(css, /letter-spacing: \.045em;/,
    "Private-corner label should use the approved tracking");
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
        const shell = document.querySelector('.app-content');
        const art = getComputedStyle(shell, '::after');
        const headStyle = getComputedStyle(head);
        const nav = document.querySelector('#mainNav');
        const navStyle = getComputedStyle(nav);
        const navFillStyle = getComputedStyle(nav, '::before');
        const bg = headStyle.backgroundImage;
        const welcome = document.querySelector('.living-nook-welcome').getBoundingClientRect();
        const greeting = document.querySelector('.living-nook-private-mark').getBoundingClientRect();
        const journey = document.querySelector('#nookJourney').getBoundingClientRect();
        const reading = document.querySelector('#nookCurrentlyReading').getBoundingClientRect();
        const readingHeading = document.querySelector('.nook-current-reading-heading').getBoundingClientRect();
        const collection = document.querySelector('.living-nook-shelf .living-nook-section-heading').getBoundingClientRect();
        const title = document.querySelector('#phase4b1-nook-title');
        const titleStyle = getComputedStyle(title);
        const emStyle = getComputedStyle(title.querySelector('em'));
        const subtitle = document.querySelector('.living-nook-welcome-copy');
        const subtitleStyle = getComputedStyle(subtitle);
        const subtitleRange = document.createRange();
        subtitleRange.selectNodeContents(subtitle);
        const kickerStyle = getComputedStyle(document.querySelector('.living-nook-welcome .living-nook-kicker'));
        const privateMarkStyle = getComputedStyle(document.querySelector('.living-nook-private-mark'));
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, brandTop: brand.top,
          navTop: nav.getBoundingClientRect().top,
          room: art.backgroundPosition,
          artSize: document.querySelector('.nook-atmosphere-art')
            ? Math.round(document.querySelector('.nook-atmosphere-art').getBoundingClientRect().width) + 'px auto'
            : (art.backgroundSize.split(',').at(-1) || art.backgroundSize).trim(),
          artBackground: document.querySelector('.nook-room-art--day')?.getAttribute('src') || art.backgroundImage, bg,
          blur: headStyle.backdropFilter,
          navBackgroundColor: navStyle.backgroundColor,
          navBackgroundImage: navStyle.backgroundImage,
          navBoxShadow: navStyle.boxShadow,
          navFilter: navStyle.filter,
          navPaddingBottom: navStyle.paddingBottom,
          navFillColor: navFillStyle.backgroundColor,
          navFillImage: navFillStyle.backgroundImage,
          navFillBlend: navFillStyle.backgroundBlendMode,
          navFillMask: navFillStyle.maskImage,
          artPosition: art.position, artAttachment: art.backgroundAttachment,
          shellTop: shell.getBoundingClientRect().top,
          artOffset: art.backgroundPosition,
          shellBackground: getComputedStyle(shell).backgroundImage,
          shellBackgroundSize: getComputedStyle(shell).backgroundSize,
          welcomeTop: welcome.top, welcomeBottom: welcome.bottom, welcomeHeight: welcome.height,
          greetingBottom: greeting.bottom, journeyTop: journey.top, journeyBottom: journey.bottom, readingTop: reading.top, readingHeadingTop: readingHeading.top,
          readingBottom: reading.bottom,
          collectionTop: collection.top, docWidth: document.documentElement.scrollWidth,
          titleFont: titleStyle.fontFamily, titleWeight: titleStyle.fontWeight, titleSize: titleStyle.fontSize,
          titleColor: titleStyle.color,
          titleLineHeight: titleStyle.lineHeight, titleTracking: titleStyle.letterSpacing,
          emStyle: emStyle.fontStyle, emWeight: emStyle.fontWeight, emColor: emStyle.color,
          subtitleFont: subtitleStyle.fontFamily, subtitleSize: subtitleStyle.fontSize,
          subtitleLineHeight: subtitleStyle.lineHeight, subtitleStyle: subtitleStyle.fontStyle,
          subtitleWeight: subtitleStyle.fontWeight, subtitleColor: subtitleStyle.color,
          subtitleLines: subtitleRange.getClientRects().length,
          kickerFont: kickerStyle.fontFamily, kickerSize: kickerStyle.fontSize,
          kickerLineHeight: kickerStyle.lineHeight, kickerWeight: kickerStyle.fontWeight,
          kickerTracking: kickerStyle.letterSpacing, kickerColor: kickerStyle.color,
          privateFont: privateMarkStyle.fontFamily, privateSize: privateMarkStyle.fontSize,
          privateLineHeight: privateMarkStyle.lineHeight, privateWeight: privateMarkStyle.fontWeight,
          privateTracking: privateMarkStyle.letterSpacing, privateColor: privateMarkStyle.color };
      })()`);
      assert.ok(m.brandTop >= 59, "Brand must clear the iPhone status-bar safe area");
      assert.ok(m.top <= 0.5 && m.left <= 0.5 && m.right >= width - 0.5, "Masthead must fill the top edge");
      // The original room continues seamlessly behind the status area and masthead from the top edge.
      assert.match(m.artBackground, /nook-living-room-masthead-extended\.png/,
        "The one stationary room layer should use the original dark Victorian room");
      assert.doesNotMatch(m.bg, /nook-living-room-masthead-extended\.png/,
        "Masthead should reveal the existing room layer rather than painting another image");
      assert.match(m.bg, /rgba\(28, 19, 14, 0\.64\)/, "Masthead should keep the translucent espresso tint");
      assert.equal(m.blur, "blur(2px)", "Masthead should keep only a subtle blur");
      assert.equal(m.navBackgroundColor, "rgba(0, 0, 0, 0)",
        "The navigation container should be transparent outside its curved fill");
      assert.equal(m.navBackgroundImage, "none",
        "The navigation container should not paint a background outside the curved fill");
      assert.equal(m.navBoxShadow, "none",
        "The navigation container should not cast an exterior box shadow");
      assert.equal(m.navFilter, "none",
        "The navigation wrapper should not cast a drop shadow beyond the gold outline");
      assert.equal(m.navPaddingBottom, "34px",
        "The navigation should retain the iPhone bottom safe-area inset");
      assert.equal(m.navFillColor, "rgb(43, 28, 20)",
        "The curved leather fill should use the approved espresso base");
      assert.match(m.navFillImage, /alcove-cinematic-leather-v1\.jpg/,
        "The curved fill should use the leather texture");
      assert.equal(m.navFillBlend, "normal, soft-light, soft-light");
      assert.notEqual(m.navFillMask, "none",
        "The leather texture should remain clipped to the curved silhouette");
      assert.equal(m.artPosition, "absolute");
      assert.equal(m.artAttachment, "scroll, scroll",
        "The single source-art layer should remain anchored to the stationary app shell");
      assert.match(m.shellBackground, /linear-gradient\(rgb\(48, 36, 28\) 0%, rgb\(23, 17, 14\) 100%\)/,
        "The room should fade into the smooth espresso-brown shell");
      assert.doesNotMatch(m.shellBackground, /url\(/,
        "No enlarged wall image should remain behind the lower Nook");
      assert.equal(Math.round(m.bottom), 110, "Masthead height should stay unchanged with the iPhone safe area");
      assert.ok(parseFloat(m.artSize) >= width && m.artSize.includes("auto"), `Original room art should preserve responsive framing without shrinking below viewport width: ${m.artSize}`);
      assert.equal(Math.round(m.welcomeHeight), 355, "Welcome section should match the approved preview height");
      assert.ok(m.greetingBottom <= m.welcomeBottom, "Welcome and personalized greeting must remain inside the intro");
      assert.ok(Math.abs(m.journeyTop - m.welcomeBottom - 4) <= 1, "Your Reading Journey should follow the welcome");
      assert.ok(m.readingTop >= m.journeyBottom - 1, "Currently Reading section should stay after the Reading Journey");
      assert.ok(Math.abs(m.readingHeadingTop - m.readingTop - 12) <= 2,
        "Currently Reading heading should keep the approved breathing space after the welcome");
      assert.ok(m.collectionTop > m.readingBottom && m.collectionTop - m.readingBottom <= 18, "My Collection should stay in order with a tighter section gap");
      assert.ok(m.docWidth <= width + 1, "Full-bleed masthead caused horizontal overflow");
      assert.match(m.titleFont, /Cormorant Garamond/);
      assert.equal(m.titleWeight, "500");
      assert.equal(m.titleSize, `${width / 10}px`);
      assert.ok(Math.abs(parseFloat(m.titleLineHeight) / parseFloat(m.titleSize) - .94) < .01);
      assert.ok(Math.abs(parseFloat(m.titleTracking) / parseFloat(m.titleSize) + .025) < .001);
      assert.equal(m.titleColor, "rgb(251, 241, 226)");
      assert.equal(m.emStyle, "italic");
      assert.equal(m.emWeight, "500");
      assert.equal(m.emColor, "rgb(239, 209, 154)");
      assert.match(m.subtitleFont, /Cormorant Garamond/);
      assert.equal(m.subtitleSize, "12px");
      assert.ok(Math.abs(parseFloat(m.subtitleLineHeight) / 12 - 1.38) < .01);
      assert.equal(m.subtitleStyle, "italic");
      assert.equal(m.subtitleWeight, "400");
      assert.equal(m.subtitleColor, "rgb(245, 234, 216)");
      assert.match(m.kickerFont, /DM Sans/);
      assert.equal(m.kickerSize, "9px");
      assert.equal(m.kickerLineHeight, "13.5px");
      assert.equal(m.kickerWeight, "700");
      assert.equal(m.kickerTracking, "1.8px");
      assert.equal(m.kickerColor, "rgb(240, 211, 155)");
      assert.match(m.privateFont, /DM Sans/);
      assert.equal(m.privateSize, "9px");
      assert.equal(m.privateLineHeight, "13.5px");
      assert.equal(m.privateWeight, "400");
      assert.equal(m.privateTracking, "0.405px");
      assert.equal(m.privateColor, "rgb(241, 227, 202)");
      assert.equal(m.subtitleLines, 1, `Welcome subtitle should fit on one line at ${width}px`);
      const positions = await browser.evaluate(`(() => {
        const n = document.querySelector('#nookScreen'), max = n.scrollHeight - n.clientHeight;
        return [0, Math.min(50, max), Math.floor(max / 2), Math.max(0, max - 2)];
      })()`);
      for (const position of positions) {
        await browser.evaluate(`document.querySelector('#nookScreen').scrollTop = ${position}`);
        await pause(250);
        const state = await browser.evaluate(`(() => ({
          scrollTop: document.querySelector('#nookScreen').scrollTop,
          headerTop: document.querySelector('.living-nook-masthead').getBoundingClientRect().top,
          shellTop: document.querySelector('.app-content').getBoundingClientRect().top,
          roomPosition: getComputedStyle(document.querySelector('.app-content'), '::after').position,
          roomOffset: getComputedStyle(document.querySelector('.app-content'), '::after').backgroundPosition,
          shellBackground: getComputedStyle(document.querySelector('.app-content')).backgroundImage,
          navTop: document.querySelector('#mainNav').getBoundingClientRect().top,
          welcomeTop: document.querySelector('.living-nook-welcome').getBoundingClientRect().top
        }))()`);
        assert.ok(Math.abs(state.scrollTop - position) <= 1, `Nook should reach scroll position ${position}`);
        assert.ok(Math.abs(state.headerTop) <= .5, `Masthead should remain sticky at scroll position ${position}`);
        assert.equal(state.roomPosition, "absolute", "The single room layer should stay anchored to the app shell");
        assert.equal(state.shellTop, m.shellTop, "The artwork's shell should remain stationary as Nook content scrolls");
        assert.equal(state.roomOffset, m.artOffset, "The room artwork position should not follow the scrolling content");
        assert.equal(state.shellBackground, m.shellBackground, "The espresso gradient should persist through the lower sections");
        assert.equal(state.navTop, m.navTop, "The transparent navigation should stay fixed while page content scrolls");
        assert.ok(Math.abs(state.welcomeTop - (m.welcomeTop - position)) <= 1,
          "Nook content should move naturally beneath the stationary masthead");
      }
    } finally { await browser.close(); server.close(); }
  });
}
