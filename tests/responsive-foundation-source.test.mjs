import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import test from "node:test";

const root = resolve(new URL("..", import.meta.url).pathname);
const revisionPattern = /const APP_ASSET_REVISION = "([^"]+)";/;

async function readProjectFile(path) {
  return readFile(resolve(root, path), "utf8");
}

function versionedLocalReferences(markup, label) {
  const references = [...markup.matchAll(/(?:src|srcset|href)="([^"]+)"/g)]
    .map(match => match[1])
    .filter(reference => !/^(?:https?:|data:|#)/i.test(reference))
    .filter(reference => /\.(?:css|js|mjs)(?:\?|$)/i.test(reference));
  assert.ok(references.length > 0, `${label} should reference local application assets.`);
  for (const reference of references) {
    assert.match(reference, /\?v=[^&"]+(?:&[^"]+)*$/, `${label} asset is not cache-versioned: ${reference}`);
  }
  return references;
}

test("the cache version covers the local module graph and both public entry pages", async () => {
  const [foundation, index, circlePage, styles, responsiveStyles, mainScript, requirements, readme] = await Promise.all([
    readProjectFile("responsive-foundation.js"),
    readProjectFile("index.html"),
    readProjectFile("circle-of-fate.html"),
    readProjectFile("styles.css"),
    readProjectFile("responsive-foundation.css"),
    readProjectFile("script.js"),
    readProjectFile("IOS-SAFARI-STANDALONE-FOUNDATION.md"),
    readProjectFile("README.md"),
  ]);
  const revision = foundation.match(revisionPattern)?.[1];
  assert.ok(revision, "The foundation must expose one app asset revision.");

  const pathsBlock = foundation.match(/const MODULE_ASSET_PATHS = \[([\s\S]*?)\];/)?.[1];
  assert.ok(pathsBlock, "The foundation must list versioned local modules.");
  const configuredModules = [...pathsBlock.matchAll(/"([^"]+)"/g)]
    .map(match => match[1])
    .sort();

  const entry = resolve(root, "script.js");
  const visited = new Set();
  const pending = [entry];
  while (pending.length) {
    const file = pending.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    const source = await readFile(file, "utf8");
    const specifiers = [
      ...[...source.matchAll(/^\s*import\s+(?:[^'";]*?\s+from\s+)?["']([^"']+)["']/gm)]
        .map(match => match[1]),
      ...[...source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/gm)]
        .map(match => match[1]),
    ];
    for (const specifier of specifiers) {
      if (!specifier.startsWith(".")) continue;
      const dependency = resolve(dirname(file), specifier);
      await access(dependency);
      pending.push(dependency);
    }
  }

  const importedModules = [...visited]
    .filter(file => file !== entry && /\.(?:mjs|js)$/.test(file))
    .map(file => file.slice(root.length + 1))
    .sort();
  assert.deepEqual(configuredModules, importedModules,
    "Every local module must be mapped, and the cache map must not drift from script.js imports.");
  assert.ok(configuredModules.every(path => basename(path)[0] !== "_"),
    "GitHub Pages must not omit an underscore-prefixed runtime module.");

  const indexAssets = versionedLocalReferences(index, "index.html");
  const circleAssets = versionedLocalReferences(circlePage, "circle-of-fate.html");
  for (const reference of [...indexAssets, ...circleAssets]) {
    assert.equal(new URL(reference, "https://spinesociety.github.io/Spine-Society/").searchParams.get("v"), revision);
  }
  assert.match(index, /<script type="module" src="script\.js\?v=/);
  const loungeStylesheet = indexAssets.find(reference =>
    reference.startsWith("society-circle-integration.css?")
  );
  assert.ok(loungeStylesheet, "index.html must load the Society Lounge stylesheet.");
  assert.equal(new URL(loungeStylesheet, "https://spinesociety.github.io/Spine-Society/").searchParams.get("lounge-bg"),
    "20261227-02", "The Lounge-only background correction must have its own cache key.");
  assert.match(index, /src="spine-society-cover-safari\.jpg\?v=/);
  assert.match(index, /<source media="\(max-aspect-ratio: 51\/100\)" srcset="Spine-Society-Cover\.png\?v=/);
  assert.doesNotMatch(mainScript, /navigator\.standalone|display-mode: standalone/,
    "The entrance artwork must not switch by display mode.");
  assert.doesNotMatch(foundation, /home-screen-app/);
  assert.doesNotMatch(responsiveStyles, /home-screen-app/);
  assert.doesNotMatch(styles, /\.home-screen-app\s+\.society-cover-image\s*\{[^}]*object-fit:\s*fill/s);
  assert.match(foundation, /visualViewport\?\.addEventListener\("resize"/);
  assert.match(foundation, /visualViewport\?\.addEventListener\("scroll"/);
  assert.match(foundation, /addEventListener\("pageshow"/);
  assert.match(requirements, /up to ten minutes/);
  assert.match(requirements, /physical iPhone/);
  assert.match(readme, /IOS-SAFARI-STANDALONE-FOUNDATION\.md/);
});
