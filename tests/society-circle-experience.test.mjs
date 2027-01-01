import assert from "node:assert/strict";
import test from "node:test";

import {
  calculateSharedProgress,
  filterCircleBookmarks,
  getCircleReadKey,
  normalizeCircleBookmark,
  renderSocietyCircleExperience,
  renderSocietyLoungeCircleCards,
} from "../society-circle-experience.mjs";

test("shared progress averages only valid participating reader percentages", () => {
  assert.deepEqual(calculateSharedProgress({
    readerA: { percent: 25 },
    readerB: { percent: 60 },
    readerC: { percent: null },
    readerD: { percent: 101 },
  }), { percent: 43, participants: 2 });
  assert.deepEqual(calculateSharedProgress({}), { percent: 0, participants: 0 });
});

test("shared progress includes Circle members who have not submitted a bookmark", () => {
  assert.deepEqual(calculateSharedProgress({
    readerA: { percent: 60 },
  }, ["readerA", "readerB", "readerC"]), { percent: 20, participants: 3 });
});

test("bookmark progress is scoped to the current Circle read", () => {
  const currentRead = {
    title: "A Fictional Read",
    author: "Fictional Author",
    sourceCollectionBookId: "current-book",
  };
  assert.equal(getCircleReadKey(currentRead), "collection:current-book");
  assert.deepEqual(filterCircleBookmarks({
    current: { percent: 41, readKey: "collection:current-book" },
    older: { percent: 88, readKey: "collection:previous-book" },
  }, currentRead), {
    current: { percent: 41, readKey: "collection:current-book" },
  });
  assert.deepEqual(filterCircleBookmarks({
    stale: { percent: 88, readKey: "collection:previous-book" },
  }, null), {});
});

test("bookmark values normalize percentage, page and chapter positions", () => {
  const percentage = normalizeCircleBookmark({ unit: "percentage", value: 42, total: 100 });
  assert.equal(percentage.unit, "percentage");
  assert.equal(percentage.value, 42);
  assert.equal(percentage.total, 100);
  assert.equal(percentage.percent, 42);
  assert.ok(Number.isFinite(percentage.updatedAt));
  const page = normalizeCircleBookmark({ unit: "page", value: "90", total: "360" });
  assert.equal(page.unit, "page");
  assert.equal(page.value, 90);
  assert.equal(page.total, 360);
  assert.equal(page.percent, 25);
  const chapter = normalizeCircleBookmark({ unit: "chapter", value: 3, total: 8 });
  assert.equal(chapter.percent, 38);
  assert.throws(() => normalizeCircleBookmark({ unit: "page", value: 5, total: "" }), /total/i);
  assert.throws(() => normalizeCircleBookmark({ unit: "percentage", value: 101 }), /between 0 and 100/i);
  assert.throws(() => normalizeCircleBookmark({ unit: "chapter", value: 2.5, total: 10 }), /position/i);
});

test("circle experience renders independent shelf rows, records, and only self-edit actions", () => {
  const html = renderSocietyCircleExperience({
    circleName: "The <Readers>",
    currentUid: "reader-one",
    members: [{ uid: "reader-one", name: "Ada" }, { uid: "reader-two", name: "Mina" }],
    bookmarks: {
      "reader-one": { unit: "percentage", value: 30, total: 100, percent: 30 },
      "reader-two": { unit: "page", value: 120, total: 300, percent: 40 },
    },
    circles: [
      { id: "circle-one", name: "First Fictional Circle" },
      { id: "circle-two", name: "Second Fictional Circle" },
    ],
    isOwner: true,
    goalYear: "2026",
    goalCount: 2,
    goalTarget: 12,
    nextRead: { title: "A Fictional Book", author: "An Author" },
    discussions: [{
      id: "note-1",
      authorAlias: "Reader",
      message: "A single note.",
      chapter: "Chapter 4",
      spoiler: true,
      replies: { "reply-1": { authorAlias: "Mina", message: "A thoughtful reply.", createdAt: 1 } },
    }],
    nominations: Array.from({ length: 7 }, (_, index) => ({
      id: `nom-${index}`,
      title: `Fictional Title ${index}`,
      author: "Fictional Author",
      votes: index,
      hasVoted: index === 0,
    })),
    archiveBooks: [{ id: "archive-1", title: "A Former Story", author: "An Author", ratingAverage: 4.5 }],
  });
  assert.match(html, /The &lt;Readers&gt;/);
  assert.match(html, /Shared progress · 2 participating/);
  assert.match(html, /Update my bookmark/);
  assert.match(html, /cr-shared-shelf/);
  assert.match(html, /archive-record/);
  assert.match(html, /data-action="nomination-record"/);
  assert.match(html, /data-action="toggle-vote"/);
  assert.match(html, /data-action="reader-profile"/);
  assert.match(html, /data-action="invite-reader"/);
  assert.match(html, /data-action="switch-circle"/);
  assert.match(html, /data-action="open-goal"/);
  assert.match(html, /data-society-form="discussion-reply"/);
  assert.match(html, /Open spoiler/);
  assert.match(html, /A thoughtful reply/);
  assert.match(html, /books towards your 2026 Circle goal/);
  assert.match(html, /Every reader, at their own pace\./);
  assert.match(html, /Some stories end\. The memories remain\./);
  assert.match(html, />1 note</);
  assert.match(html, />1 finished book</);
  assert.doesNotMatch(html, /1 notes|1 finished books/);
  assert.match(html, /sa-archive-rating-row/);
  assert.doesNotMatch(html, /arrange|drag and drop/i);
});

test("Society Lounge escapes names and ignores unverified Circle member counts", () => {
  const html = renderSocietyLoungeCircleCards([{ id: "v2_fictional", name: "<Novel Club>", memberCount: 3 }]);
  assert.match(html, /data-circle-id="v2_fictional"/);
  assert.match(html, /&lt;Novel Club&gt;/);
  assert.match(html, /Reader count unavailable/);
  assert.doesNotMatch(html, /3 readers/);
});

test("Society Lounge does not turn an unavailable member count into zero", () => {
  const html = renderSocietyLoungeCircleCards([{
    id: "v2_fictional",
    name: "Fictional Circle",
    memberCount: null,
  }]);
  assert.match(html, /Reader count unavailable/);
  assert.doesNotMatch(html, />0 readers</);
});

test("an unavailable annual goal is distinct from an empty goal and can be retried", () => {
  const html = renderSocietyCircleExperience({
    circleName: "Fictional Circle",
    members: [],
    annualGoalStatus: "unavailable",
    goalYear: "2026",
    goalCount: 0,
    goalTarget: 12,
  });

  assert.match(html, /The shared annual goal is temporarily unavailable/);
  assert.match(html, /Circle access is unaffected/);
  assert.match(html, /data-action="retry-annual-goal"/);
  assert.doesNotMatch(html, /books towards your 2026 Circle goal/);
  assert.doesNotMatch(html, /data-action="goal-step"/);
  assert.doesNotMatch(html, /data-action="open-goal"/);
});

test("an absent annual goal keeps the existing default goal controls", () => {
  const html = renderSocietyCircleExperience({
    circleName: "Fictional Circle",
    members: [],
    annualGoalStatus: "empty",
    goalYear: "2026",
    goalCount: 0,
    goalTarget: 12,
  });

  assert.match(html, /0<small> \/ 12<\/small>/);
  assert.match(html, /books towards your 2026 Circle goal/);
  assert.match(html, /data-action="goal-step"/);
  assert.match(html, /data-action="open-goal"/);
  assert.doesNotMatch(html, /temporarily unavailable/);
});
