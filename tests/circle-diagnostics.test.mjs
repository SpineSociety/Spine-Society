import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../script.js", import.meta.url), "utf8");
const helperStart = source.indexOf("const CIRCLE_DIAGNOSTICS_ENABLED =");
const helperEnd = source.indexOf("const circleAuthRefreshes =", helperStart);
assert.notEqual(helperStart, -1, "diagnostic helpers should exist");
assert.notEqual(helperEnd, -1, "diagnostic helpers should end before auth refresh state");
const helperSource = source.slice(helperStart, helperEnd);

function loadHelpers(search, get = async databaseRef => databaseRef) {
  const logs = [];
  const context = {
    URLSearchParams,
    WeakMap,
    window:{location:{search}},
    console:{error:(...args) => logs.push(args)},
    get
  };
  vm.runInNewContext(
    `${helperSource}\nglobalThis.circleDiagnosticsTestApi = { circleDiagnostic, readCircleOpeningPath, circleDiagnosticByError };`,
    context
  );
  return {api:context.circleDiagnosticsTestApi, logs};
}

test("diagnostics do nothing unless explicitly enabled", () => {
  const {api, logs} = loadHelpers("");
  const error = Object.assign(new Error("private data must not be shown"), {
    code:"PERMISSION_DENIED: private message"
  });

  assert.equal(api.circleDiagnostic("circle-open-read", error), null);
  assert.equal(logs.length, 0);
});

test("enabled diagnostics expose only an allowlisted code and fixed path pattern", () => {
  const {api, logs} = loadHelpers("?circleDiagnostics=1");
  const error = Object.assign(new Error("private data must not be shown"), {
    code:"PERMISSION_DENIED: private message",
    uid:"private-uid"
  });

  const diagnostic = api.circleDiagnostic(
    "circle-open-read",
    error,
    "readerCirclesV2/{circleId}/access/members/{currentUid}"
  );

  assert.deepEqual(JSON.parse(JSON.stringify(diagnostic)), {
    operation:"circle-open-read",
    pathPattern:"readerCirclesV2/{circleId}/access/members/{currentUid}",
    code:"PERMISSION_DENIED"
  });
  assert.equal(logs.length, 1);
  assert.equal(JSON.stringify(logs), JSON.stringify([
    ["Circle diagnostic", diagnostic]
  ]));
  assert.doesNotMatch(JSON.stringify(logs), /private data|private-uid/);
});

test("opening read failures retain only a fixed path pattern until reported", async () => {
  const error = Object.assign(new Error("sensitive message"), {code:"NETWORK_ERROR"});
  const {api, logs} = loadHelpers(
    "?circleDiagnostics=1",
    async () => { throw error; }
  );
  const {readCircleOpeningPath, circleDiagnosticByError} = api;

  await assert.rejects(
    readCircleOpeningPath("private-database-reference",
      "readerCirclesV2/{circleId}/name"),
    error
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(circleDiagnosticByError.get(error))),
    {
      operation:"circle-open-read",
      pathPattern:"readerCirclesV2/{circleId}/name"
    }
  );
  assert.equal(logs.length, 0);
});

test("iPhone toast includes the safe operation and code long enough to capture", () => {
  assert.match(
    source,
    /Diagnostic: \$\{diagnostic\.operation\} \| \$\{diagnostic\.code\} \| \$\{diagnostic\.pathPattern\}/
  );
  assert.match(
    source,
    /document\.getElementById\("toast"\)\?\.classList\.remove\("show"\)[\s\S]{0,80}30000/
  );
});
