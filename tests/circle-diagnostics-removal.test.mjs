import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../script.js", import.meta.url), "utf8");
const experience = await readFile(
  new URL("../society-circle-experience.mjs", import.meta.url),
  "utf8",
);

test("temporary Circle diagnostics are removed from the application", () => {
  assert.doesNotMatch(
    source,
    /circleDiagnostics|circleDiagnostic|readCircleOpeningPath|Diagnostic:/i,
  );
});

test("permanent Circle authentication and optional-read recovery remain", () => {
  assert.match(source, /readCircleWithVerifiedTokenRefresh/);
  assert.match(source, /refreshVerifiedCircleUser/);
  assert.match(source, /markOptionalCircleListenerUnavailable/);
  assert.match(experience, /data-action="retry-annual-goal"/);
  assert.match(experience, /The shared annual goal is temporarily unavailable/);
});
