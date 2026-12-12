import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const baseline = JSON.parse(readFileSync(
  new URL("../rules/reader-release-1-1-2-rtdb-rules.json", import.meta.url),
  "utf8",
));
const candidate = JSON.parse(readFileSync(
  new URL("../rules/reader-release-1-2-society-room-candidate.json", import.meta.url),
  "utf8",
));

function changedPaths(before, after, path = "") {
  const paths = [];
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const key of [...keys].sort()) {
    const nextPath = `${path}/${key}`;
    if (!(key in (before || {}))) {
      paths.push(`added ${nextPath}`);
    } else if (!(key in (after || {}))) {
      paths.push(`removed ${nextPath}`);
    } else if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      const a = before[key], b = after[key];
      if (a && b && typeof a === "object" && typeof b === "object"
        && !Array.isArray(a) && !Array.isArray(b)) {
        paths.push(...changedPaths(a, b, nextPath));
      } else {
        paths.push(`changed ${nextPath}`);
      }
    }
  }
  return paths;
}

test("candidate rules preserve baseline and add only Circle interaction paths", () => {
  assert.deepEqual(changedPaths(baseline, candidate), [
    "changed /rules/readerCirclesV2/$clubId/discussion/$postId/.validate",
    "changed /rules/readerCirclesV2/$clubId/discussion/$postId/.write",
    "added /rules/readerCirclesV2/$clubId/discussion/$postId/bookId",
    "added /rules/readerCirclesV2/$clubId/discussion/$postId/bookTitle",
    "added /rules/readerCirclesV2/$clubId/discussion/$postId/chapter",
    "added /rules/readerCirclesV2/$clubId/discussion/$postId/editedAt/.write",
    "added /rules/readerCirclesV2/$clubId/discussion/$postId/message/.write",
    "added /rules/readerCirclesV2/$clubId/discussion/$postId/replies",
    "added /rules/readerCirclesV2/$clubId/discussion/$postId/spoiler",
    "changed /rules/readerCirclesV2/$clubId/finishedBookRatings/$bookKey/$uid/.validate",
    "changed /rules/readerCirclesV2/$clubId/finishedBookRatings/$bookKey/$uid/rating/.validate",
    "changed /rules/readerCirclesV2/$clubId/nextRead/.validate",
    "added /rules/readerCirclesV2/$clubId/societyRoom",
  ]);
});
