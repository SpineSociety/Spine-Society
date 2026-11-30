import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("..", import.meta.url));
const baselineText = execFileSync(
  "git",
  ["show", "392409ffad1cc836a2aa9b191dc8f1cf655df71e:rules/reader-release-1-1-2-rtdb-rules.json"],
  { cwd: root, encoding: "utf8" },
);
const candidateText = await readFile(new URL("../rules/reader-release-1-1-2-rtdb-rules.json", import.meta.url), "utf8");
const baseline = JSON.parse(baselineText).rules;
const candidate = JSON.parse(candidateText).rules;

function diff(before, after, path = "", changes = []) {
  if (JSON.stringify(before) === JSON.stringify(after)) return changes;
  if (before && after &&
      typeof before === "object" && typeof after === "object" &&
      !Array.isArray(before) && !Array.isArray(after)) {
    for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
      const childPath = path ? `${path}/${key}` : key;
      if (!(key in before)) changes.push(`+ ${childPath}`);
      else if (!(key in after)) changes.push(`- ${childPath}`);
      else diff(before[key], after[key], childPath, changes);
    }
  } else {
    changes.push(`~ ${path}`);
  }
  return changes;
}

test("candidate rules preserve all existing rules and add only the version 2 arrangement node", () => {
  assert.deepEqual(diff(baseline, candidate), ["+ users/$uid/shelfArrangementV2"]);
  assert.deepEqual(candidate.users.$uid.shelfArrangementV1, baseline.users.$uid.shelfArrangementV1);
  assert.deepEqual(candidate.users.$uid.displayName, baseline.users.$uid.displayName);
  assert.deepEqual(candidate.users.$uid.avatarStyle, baseline.users.$uid.avatarStyle);
  assert.deepEqual(candidate.users.$uid.avatarPhoto, baseline.users.$uid.avatarPhoto);
});
