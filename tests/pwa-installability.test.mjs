import assert from "node:assert/strict";
import test from "node:test";
import { startBrowser, startLocalApp } from "./helpers/local-browser.mjs";

test("the main entry exposes a correctly scoped install manifest and approved icons", async t => {
  const server = await startLocalApp();
  t.after(() => new Promise(resolve => server.close(resolve)));

  const browser = await startBrowser(390, 844);
  t.after(() => browser.close());

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/`,
  });
  await browser.evaluate(`new Promise(resolve => {
    if (document.readyState === "complete") resolve(true);
    else window.addEventListener("load", () => resolve(true), { once: true });
  })`);

  const result = await browser.evaluate(`(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    const appleIcon = document.querySelector('link[rel="apple-touch-icon"]');
    const favicon = [...document.querySelectorAll('link[rel="icon"]')];
    const response = await fetch(link.href, { cache: "no-store" });
    const manifest = await response.json();
    const base = new URL(link.href);
    const icons = await Promise.all(manifest.icons.map(async icon => {
      const url = new URL(icon.src, base);
      const image = new Image();
      image.src = url.href;
      await image.decode();
      return {
        sizes: icon.sizes,
        purpose: icon.purpose,
        width: image.naturalWidth,
        height: image.naturalHeight,
        revision: url.searchParams.get("v")
      };
    }));
      const apple = new Image();
      apple.src = appleIcon.href;
      await apple.decode();
    return {
      manifestType: response.headers.get("content-type"),
      manifestRevision: new URL(link.href).searchParams.get("v"),
      appRevision: window.SPINE_ASSET_REVISION,
      manifest,
      appleIcon: new URL(appleIcon.href).pathname,
        appleDimensions: { width: apple.naturalWidth, height: apple.naturalHeight },
      faviconPaths: favicon.map(item => new URL(item.href).pathname),
      icons
    };
  })()`);
  const chromeManifest = await browser.send("Page.getAppManifest");
  const installability = await browser.send("Page.getInstallabilityErrors");

  assert.match(result.manifestType, /application\/manifest\+json/u);
  assert.deepEqual(chromeManifest.errors, []);
  assert.equal(new URL(chromeManifest.url).pathname, "/manifest.webmanifest");
  assert.deepEqual(installability.installabilityErrors, []);
  assert.equal(result.appRevision, "spine-20261227-cross-platform-01");
  assert.equal(result.manifestRevision, result.appRevision);
  assert.equal(result.manifest.id, "./");
  assert.equal(result.manifest.start_url, "./");
  assert.equal(result.manifest.scope, "./");
  assert.equal(result.manifest.display, "standalone");
  assert.equal(result.manifest.orientation, "any");
  assert.equal(result.manifest.name, "Spine Society");
  assert.equal(result.manifest.prefer_related_applications, false);
  assert.deepEqual(result.icons.map(icon => icon.sizes).sort(), ["192x192", "512x512"]);
  assert.ok(result.icons.every(icon => icon.width === icon.height));
  assert.ok(result.icons.every(icon => icon.purpose === "any"));
  assert.ok(result.icons.every(icon => icon.revision === result.appRevision));
  assert.equal(result.appleIcon, "/assets/spine-society-monogram-180.png");
  assert.deepEqual(result.appleDimensions, { width: 180, height: 180 });
  assert.ok(result.faviconPaths.includes("/assets/spine-society-monogram-192.png"));
  assert.ok(result.faviconPaths.includes("/assets/spine-society-monogram-complete.png"));
  assert.equal((await browser.evaluate("navigator.serviceWorker?.getRegistrations().then(list => list.length) ?? 0")), 0);
  assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));

  await browser.send("Page.navigate", {
    url: `http://127.0.0.1:${server.address().port}/circle-of-fate.html`,
  });
  await browser.evaluate(`new Promise(resolve => {
    if (document.readyState === "complete") resolve(true);
    else window.addEventListener("load", () => resolve(true), { once: true });
  })`);
  const directManifest = await browser.send("Page.getAppManifest");
  const directInstallability = await browser.send("Page.getInstallabilityErrors");
  assert.deepEqual(directManifest.errors, []);
  assert.equal(new URL(directManifest.url).pathname, "/manifest.webmanifest");
  assert.deepEqual(directInstallability.installabilityErrors, []);
  assert.equal(await browser.evaluate(
    "document.querySelector('link[rel=\"apple-touch-icon\"]')?.href.endsWith('assets/spine-society-monogram-180.png?v=spine-20261227-cross-platform-01')"
  ), true);
  assert.equal(browser.exceptions.length, 0, JSON.stringify(browser.exceptions));
});
