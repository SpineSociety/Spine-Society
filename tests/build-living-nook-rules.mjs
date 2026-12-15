// Reproducible, narrowly scoped candidate for Living Nook annual reading goals.
// Builds on the frozen 1.4 unified-nominations candidate and adds ONLY
// users/$uid/readerProfile/annualGoal. Never deployed automatically.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const baselinePath = new URL("rules/reader-release-1-4-unified-nominations-candidate.json", root);
const candidatePath = new URL("rules/reader-release-1-5-living-nook-candidate.json", root);

const rules = JSON.parse(await readFile(baselinePath, "utf8"));
const readerProfile = rules.rules.users.$uid.readerProfile;

readerProfile.annualGoal = {
  ".write": "auth != null && auth.uid === $uid && auth.token.email_verified === true",
  ".validate": "newData.hasChildren(['year', 'target', 'updatedAt'])",
  "year": {
    ".validate": "newData.isNumber() && newData.val() >= 2000 && newData.val() <= 2100 && newData.val() % 1 === 0",
  },
  "target": {
    ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 500 && newData.val() % 1 === 0",
  },
  "updatedAt": {
    ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now",
  },
  "$other": {
    ".validate": false,
  },
};

const libraryBook = rules.rules.users.$uid.library.$bookId;
libraryBook.currentPage = {
  ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 20000 && newData.val() % 1 === 0 && (!newData.parent().child('totalPages').exists() || newData.val() <= newData.parent().child('totalPages').val())",
};
libraryBook.totalPages = {
  ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 20000 && newData.val() % 1 === 0",
};
libraryBook.progressUpdatedAt = {
  ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= now",
};

const output = `${JSON.stringify(rules, null, 2)}\n`;
await writeFile(candidatePath, output, "utf8");
const sha = createHash("sha256").update(output).digest("hex");
console.log(`Wrote rules/reader-release-1-5-living-nook-candidate.json (sha256: ${sha})`);
