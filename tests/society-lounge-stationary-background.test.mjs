import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp, pause } from "./helpers/local-browser.mjs";

const scenarios = [
  {
    label: "iPhone-sized viewport",
    viewport: { width: 390, height: 844 },
    modes: ["browser", "standalone-legacy", "standalone-modern"],
    safeAreaInsets: { top: 59, right: 0, bottom: 34, left: 0 },
  },
  {
    label: "Android-sized viewport",
    viewport: { width: 412, height: 915 },
    modes: ["browser"],
    safeAreaInsets: null,
  },
];
const circleLists = [
  { label: "empty", count: 0 },
  { label: "short", count: 1 },
  { label: "long", count: 12 },
];

async function until(browser, expression, message) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (await browser.evaluate(expression)) return;
    await pause(50);
  }
  assert.fail(`${message}: ${JSON.stringify(browser.exceptions)}`);
}

async function swipe(browser, x, fromY, toY, { holdMs = 0, onHold } = {}) {
  await browser.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y: fromY }],
  });
  const step = fromY < toY ? 24 : -24;
  for (let y = fromY + step; step > 0 ? y < toY : y > toY; y += step) {
    await browser.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y }],
    });
    await pause(16);
  }
  await browser.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: toY }] });
  if (holdMs > 0) await pause(holdMs);
  const held = onHold ? await onHold() : null;
  await browser.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await pause(120);
  return held;
}

async function shellPixel(browser, x, y) {
  const { data } = await browser.send("Page.captureScreenshot", { format: "png" });
  return browser.evaluate(`(async () => {
    const image = new Image();
    image.src = "data:image/png;base64,${data}";
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixel = context.getImageData(${x}, ${y}, 1, 1).data;
    return [pixel[0], pixel[1], pixel[2], pixel[3]];
  })()`);
}

async function backgroundAtDock(browser) {
  const point = await browser.evaluate(`(() => {
    const dock = document.querySelector("#mainNav").getBoundingClientRect();
    return { x: 2, y: Math.min(innerHeight - 2, Math.floor(dock.top + 2)) };
  })()`);
  await browser.evaluate(`(() => {
    const style = document.createElement("style");
    style.id = "societyLoungeBackgroundOnly";
    style.textContent = "#mainApp > *, #mainNav, #toast { visibility: hidden !important; } #mainApp > * * { visibility: hidden !important; }";
    document.head.append(style);
  })()`);
  try {
    return await shellPixel(browser, point.x, point.y);
  } finally {
    await browser.evaluate("document.querySelector('#societyLoungeBackgroundOnly')?.remove()");
  }
}

async function metrics(browser) {
  return browser.evaluate(`(() => {
    const rect = node => {
      const box = node.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, height: box.height };
    };
    const frame = document.querySelector(".phone-frame");
    const content = document.querySelector(".app-content");
    const app = document.querySelector("#mainApp");
    const screen = document.querySelector("#societyLoungeScreen");
    const page = document.querySelector(".society-lounge-page");
    const hero = document.querySelector(".society-lounge-hero");
    const header = document.querySelector("#societyLoungeScreen > .society-section-masthead");
    const dock = document.querySelector("#mainNav");
    const style = node => getComputedStyle(node);
    return {
      mode: document.documentElement.dataset.ssDisplayMode,
      viewport: { width: innerWidth, height: innerHeight },
      html: {
        position: style(document.documentElement).position,
        overflowY: style(document.documentElement).overflowY,
        overscroll: style(document.documentElement).overscrollBehaviorY,
      },
      body: {
        position: style(document.body).position,
        overflowY: style(document.body).overflowY,
        overscroll: style(document.body).overscrollBehaviorY,
      },
      document: {
        bodyHeight: document.body.clientHeight,
        bodyScrollHeight: document.body.scrollHeight,
        bodyScrollTop: document.body.scrollTop,
        rootScrollTop: document.documentElement.scrollTop
      },
      frame: { ...rect(frame), clientHeight: frame.clientHeight, scrollHeight: frame.scrollHeight,
        overflowY: style(frame).overflowY, display: style(frame).display,
        position: style(frame).position,
        background: style(frame).backgroundImage,
        backgroundColor: style(frame).backgroundColor,
        backgroundSize: style(frame).backgroundSize,
        backgroundRepeat: style(frame).backgroundRepeat },
      content: { ...rect(content), clientHeight: content.clientHeight,
        overflowY: style(content).overflowY, background: style(content).backgroundColor },
      app: { ...rect(app), clientHeight: app.clientHeight, scrollHeight: app.scrollHeight,
        overflowY: style(app).overflowY, background: style(app).backgroundImage },
      screen: { ...rect(screen), clientHeight: screen.clientHeight, scrollHeight: screen.scrollHeight,
        scrollTop: screen.scrollTop, overflowY: style(screen).overflowY,
        overscroll: style(screen).overscrollBehaviorY,
        background: style(screen).backgroundImage,
        backgroundColor: style(screen).backgroundColor },
      pageBackground: style(page).backgroundImage,
      pageBackgroundColor: style(page).backgroundColor,
      pageShadow: style(page).boxShadow,
      hero: rect(hero),
      header: { ...rect(header), position: style(header).position,
        background: style(header).backgroundImage, backdrop: style(header).backdropFilter },
      dock: { ...rect(dock), position: style(dock).position },
      circleCount: document.querySelector("#societyLoungeCircleCount").textContent.trim(),
      circleCards: document.querySelectorAll("#societyLoungeCircleList .society-lounge-circle-open").length
    };
  })()`);
}

test("Society Lounge background stays stationary through scroll and edge bounce gestures", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));

  /*
   * The previous touch checks used headless Chromium and sampled only after
   * touchEnd. Chromium does not reproduce iOS Safari's native rubber-band
   * displacement, so those checks could not reveal a held WebKit edge bounce.
   * These checks now inspect held edge pulls and require explicit root/scroll
   * containment; physical iPhone WebKit still needs its own confirmation.
   */
  for (const scenario of scenarios) {
    for (const mode of scenario.modes) {
      for (const circleList of circleLists) {
        await t.test(`${circleList.label} Circle list in ${mode} mode at ${scenario.viewport.width}px`, async () => {
          const { viewport } = scenario;
          const browser = await startBrowser(viewport.width, viewport.height, {
          mobile: true,
          displayMode: mode,
          safeAreaInsets: scenario.safeAreaInsets,
        });
        try {
          await browser.send("Page.navigate", {
            url: `http://127.0.0.1:${server.address().port}/?books=0&loungeCircles=${circleList.count}`,
          });
          await until(browser, "Boolean(window.__mobileLayoutTest?.authReady)",
            "The fictional local account did not finish signing in");
          await browser.evaluate("document.querySelector('#societyEntranceButton').click()");
          await pause(1250);
          await browser.evaluate("window.showScreen('societyLounge')");
          await until(browser, `document.querySelector("#societyLoungeCircleCount")?.textContent.trim() === "${circleList.count}" &&
            document.querySelectorAll("#societyLoungeCircleList .society-lounge-circle-open").length === ${circleList.count}`,
          "The requested fictional Circle list did not load");
          await pause(80);

          const initial = await metrics(browser);
          const expectedMode = mode === "browser" ? "browser" : "standalone";
          assert.equal(initial.mode, expectedMode);
          assert.equal(initial.frame.display, "flex");
          assert.equal(initial.frame.overflowY, "hidden");
          assert.equal(initial.frame.position, "fixed");
          assert.equal(initial.frame.top, 0);
          assert.equal(initial.frame.height, viewport.height);
          assert.equal(initial.html.overflowY, "hidden");
          assert.equal(initial.html.overscroll, "none");
          assert.equal(initial.body.position, "fixed");
          assert.equal(initial.body.overflowY, "hidden");
          assert.equal(initial.body.overscroll, "none");
          assert.equal(initial.app.height, viewport.height);
          assert.equal(initial.app.scrollHeight, initial.app.clientHeight,
            "The stationary room shell must not grow with the Circle list.");
          assert.equal(initial.content.background, "rgba(0, 0, 0, 0)",
            "The app-content filler must not paint a second background.");
          assert.equal(initial.screen.overflowY, "auto",
            "The Lounge screen must be the foreground scroll container.");
          assert.equal(initial.screen.overscroll, "none");
          assert.ok(initial.screen.scrollHeight > initial.screen.clientHeight,
            "The Lounge foreground must have a real scroll range.");
          assert.equal(initial.pageBackground, "none",
            "The Lounge page must not carry a scrolling background.");
          assert.equal(initial.pageShadow, "none",
            "The Lounge page must not cast a bottom-edge shade over the shared wall.");
          assert.match(initial.frame.background, /linear-gradient/,
            "The original Lounge gradient must remain on the stationary shell.");
          assert.equal(initial.frame.backgroundColor, "rgb(19, 14, 12)");
          assert.equal(initial.frame.backgroundSize, "100% 100%, 100% 100%");
          assert.equal(initial.frame.backgroundRepeat, "no-repeat, no-repeat");
          assert.equal(initial.app.background, "none",
            "The foreground app must not carry a second moving wall.");
          assert.equal(initial.screen.backgroundColor, "rgba(0, 0, 0, 0)");
          assert.equal(initial.pageBackgroundColor, "rgba(0, 0, 0, 0)");
          assert.equal(initial.dock.position, "fixed",
            "The dock must retain its existing fixed navigation behavior.");
          assert.equal(initial.dock.bottom, viewport.height);
          assert.equal(initial.header.position, "fixed");
          assert.equal(initial.header.top, 0);
          assert.match(initial.header.background, /rgba\(28, 19, 14, 0\.48\)/);
          assert.match(initial.header.background, /rgba\(28, 19, 14, 0\.64\)/);
          assert.equal(initial.header.backdrop, "blur(2px)");
          assert.equal(initial.document.bodyScrollHeight, initial.document.bodyHeight,
            "The page must not scroll behind the stationary room shell.");

          const backgroundAtRest = await backgroundAtDock(browser);
          assert.ok(backgroundAtRest[0] > 12 && backgroundAtRest[1] > 8,
            `The Lounge gradient should continue into the dock area, got ${backgroundAtRest}`);

          const screenBox = await browser.evaluate(`(() => {
            const box = document.querySelector("#societyLoungeScreen").getBoundingClientRect();
            return { top: box.top, bottom: box.bottom };
          })()`);
          await swipe(browser, Math.floor(viewport.width / 2), Math.min(620, screenBox.bottom - 40), 260);
          await until(browser, "document.querySelector('#societyLoungeScreen').scrollTop > 20",
            "A real touch swipe did not scroll the Lounge foreground");
          const afterScroll = await metrics(browser);
          assert.equal(afterScroll.document.bodyScrollTop, 0);
          assert.equal(afterScroll.document.rootScrollTop, 0);
          assert.deepEqual(afterScroll.frame, initial.frame,
            "The stationary outer shell moved during normal scrolling.");
          assert.deepEqual(afterScroll.app, initial.app,
            "The stationary background shell moved during foreground scrolling.");
          assert.ok(afterScroll.hero.top < initial.hero.top,
            "The hero must remain ordinary foreground content during normal scrolling.");
          assert.deepEqual(await backgroundAtDock(browser), backgroundAtRest,
            "The background behind the dock changed during normal scrolling.");

          await browser.evaluate("document.querySelector('#societyLoungeScreen').scrollTop = 0");
          const topHeld = await swipe(browser, Math.floor(viewport.width / 2), 260, 520, {
            holdMs: 180,
            onHold: async () => ({
              state: await metrics(browser),
              dockBackground: await backgroundAtDock(browser),
            }),
          });
          assert.deepEqual(topHeld.state.frame, initial.frame,
            "The fixed shell moved during a held top-edge pull.");
          assert.equal(topHeld.state.hero.top, initial.hero.top,
            "The Lounge artwork shifted during a held top-edge pull.");
          assert.equal(topHeld.state.document.bodyScrollTop, 0);
          assert.equal(topHeld.state.document.rootScrollTop, 0);
          assert.deepEqual(topHeld.dockBackground, backgroundAtRest);
          const afterTopBounce = await metrics(browser);
          assert.equal(afterTopBounce.document.bodyScrollTop, 0,
            "A top-edge pull must not move the document behind the room.");
          assert.equal(afterTopBounce.document.rootScrollTop, 0);
          assert.deepEqual(afterTopBounce.app, initial.app);
          assert.deepEqual(await backgroundAtDock(browser), backgroundAtRest,
            "The background behind the dock changed during a top-edge pull.");

          await browser.evaluate(`(() => {
            const screen = document.querySelector("#societyLoungeScreen");
            screen.scrollTop = screen.scrollHeight;
          })()`);
          const bottomLimit = await metrics(browser);
          const bottomHeld = await swipe(browser, Math.floor(viewport.width / 2), 560, 230, {
            holdMs: 180,
            onHold: async () => ({
              state: await metrics(browser),
              dockBackground: await backgroundAtDock(browser),
            }),
          });
          assert.deepEqual(bottomHeld.state.frame, initial.frame,
            "The fixed shell moved during a held bottom-edge pull.");
          assert.equal(bottomHeld.state.screen.scrollTop, bottomLimit.screen.scrollTop,
            "A held bottom-edge pull must not move the scroll range past its limit.");
          assert.equal(bottomHeld.state.document.bodyScrollTop, 0);
          assert.equal(bottomHeld.state.document.rootScrollTop, 0);
          assert.deepEqual(bottomHeld.dockBackground, backgroundAtRest);
          const afterBottomBounce = await metrics(browser);
          assert.equal(afterBottomBounce.document.bodyScrollTop, 0,
            "A bottom-edge pull must not move the document behind the room.");
          assert.equal(afterBottomBounce.document.rootScrollTop, 0);
          assert.deepEqual(afterBottomBounce.app, initial.app);
          assert.deepEqual(await backgroundAtDock(browser), backgroundAtRest,
            "The background behind the dock changed during a bottom-edge pull.");
          assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));

          await browser.evaluate("window.showScreen('nook')");
          await until(browser, "document.querySelector('#nookScreen').classList.contains('active')",
            "Leaving the Lounge did not restore the Nook.");
          const afterExit = await browser.evaluate(`({
            bodyPosition: getComputedStyle(document.body).position,
            bodyOverflow: getComputedStyle(document.body).overflowY,
            htmlOverflow: getComputedStyle(document.documentElement).overflowY,
          })`);
          assert.equal(afterExit.bodyPosition, "static",
            "The Lounge viewport lock must not leak into the Nook.");
          assert.equal(afterExit.bodyOverflow, "auto");
          assert.equal(afterExit.htmlOverflow, "auto");
        } finally {
          await browser.close();
        }
        });
      }
    }
  }
});
