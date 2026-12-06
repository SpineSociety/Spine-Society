import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

const dependencies = [
  "../../../artifacts/",
  "../../../../artifacts/",
].map(prefix => new URL(
  `${prefix}spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json`,
  import.meta.url,
)).find(existsSync);
if (!dependencies) throw new Error("The local rules-test dependencies are not installed in this workspace.");
const require = createRequire(dependencies);
const { initializeTestEnvironment, assertFails, assertSucceeds } =
  require("@firebase/rules-unit-testing");
const { ref, set, get, update, remove } = require("firebase/database");
const databasePort = Number(process.env.SOCIETY_RULES_EMULATOR_PORT || 9125);
const rules = await readFile(
  new URL("../rules/reader-release-1-2-society-room-candidate.json", import.meta.url),
  "utf8",
);
const environment = await initializeTestEnvironment({
  projectId: "demo-spine-society-society-room",
  database: { host: "127.0.0.1", port: databasePort, rules },
});

const clubId = "v2_society_room_fixture";
const otherClubId = "v2_other_circle_fixture";
const emptyClubId = "v2_empty_society_room_fixture";
const ownerUid = "fictional-circle-owner";
const readerUid = "fictional-circle-reader";
const secondReaderUid = "fictional-circle-reader-two";
const outsiderUid = "fictional-outsider";
const db = (uid, verified = true) =>
  environment.authenticatedContext(uid, { email_verified: verified }).database();
const clubPath = id => `readerCirclesV2/${id}`;
const roomPath = `${clubPath(clubId)}/societyRoom`;
const currentRead = { title: "A Fictional Current Read", author: "An Imaginary Author", setAt: 100 };
const initialCircle = (owner, member, additionalMember = null) => ({
  schemaVersion: 2,
  name: "Fictional Reading Circle",
  createdAt: 100,
  creationRequestId: "fictional-request-0001",
  authority: { ownerUid: owner, creationRequestId: "fictional-request-0001" },
  access: {
    ownerUid: owner,
    members: {
      [owner]: { role: "owner", joinedAt: 100 },
      [member]: { role: "member", joinedAt: 100 },
      ...(additionalMember ? {
        [additionalMember]: { role: "member", joinedAt: 100 },
      } : {}),
    },
  },
  collection: {
    "existing-shared-book": {
      title: "Existing Shared Read",
      author: "Fictional Circle Author",
    },
  },
  nextRead: structuredClone(currentRead),
  booksRead: {},
  discussion: {
    "existing-note": {
      message: "A preserved Circle discussion.",
      authorId: member,
    },
  },
  featuredVolume: {
    currentGoal: "Chapters 1–5",
  },
});

try {
  await environment.withSecurityRulesDisabled(async context => {
    await set(ref(context.database(), clubPath(clubId)), initialCircle(ownerUid, readerUid, secondReaderUid));
    await set(ref(context.database(), clubPath(otherClubId)), initialCircle(secondReaderUid, outsiderUid));
    await set(ref(context.database(), clubPath(emptyClubId)), {
      schemaVersion: 2,
      name: "Fictional New Empty Circle",
      createdAt: 101,
      creationRequestId: "fictional-empty-request-01",
      authority: { ownerUid, creationRequestId: "fictional-empty-request-01" },
      access: {
        ownerUid,
        members: {
          [ownerUid]: { role: "owner", joinedAt: 101 },
          [readerUid]: { role: "member", joinedAt: 102 },
        },
      },
    });
    await set(ref(context.database(), `users/${readerUid}/library`), {
      preservedBook: { title: "Existing Personal Book", author: "Fictional Author" },
    });
    await set(ref(context.database(), `users/${readerUid}/bookmarks`), {
      personalBookmark: { title: "Existing Personal Bookmark" },
    });
  });

  const roomRef = ref(db(readerUid), roomPath);
  const nominationsRef = ref(db(readerUid), `${roomPath}/nominations`);
  const bookmark = {
    unit: "page",
    value: 90,
    total: 360,
    percent: 25,
    readKey: "collection:fictional-current-book",
    updatedAt: Date.now(),
  };

  await assertSucceeds(get(nominationsRef), "Verified members can read their own Circle shelf.");
  await assertFails(get(ref(db(outsiderUid), `${roomPath}/nominations`)),
    "A nonmember cannot read this Circle’s nominations.");
  await assertFails(get(ref(db(readerUid, false), `${roomPath}/nominations`)),
    "An unverified account cannot read Circle content.");
  await assertFails(get(ref(environment.unauthenticatedContext().database(), `${roomPath}/nominations`)),
    "Unauthenticated visitors cannot read Circle content.");
  await assertFails(get(ref(db(outsiderUid), `${clubPath(otherClubId)}/societyRoom`)),
    "A member of another Circle cannot read this Circle’s private room.");

  const goalPath = `${roomPath}/annualGoals/2026`;
  const annualGoalsPath = `${roomPath}/annualGoals`;
  const absentGoalPath = `${roomPath}/annualGoals/${new Date().getFullYear()}`;
  const emptyRoomAnnualGoalPath =
    `${clubPath(emptyClubId)}/societyRoom/annualGoals/${new Date().getFullYear()}`;
  const absentMemberGoal = await get(ref(db(readerUid), absentGoalPath));
  assert.equal(absentMemberGoal.exists(), false,
    "An authorized Circle member can read an absent annual goal as empty data.");
  await assertSucceeds(get(ref(db(ownerUid), annualGoalsPath)),
    "The checked-in rule grants Circle owners parent collection reads.");
  await assertSucceeds(get(ref(db(readerUid), annualGoalsPath)),
    "The checked-in rule grants Circle members parent collection reads.");
  await assertFails(get(ref(db(outsiderUid), annualGoalsPath)),
    "An outsider cannot read the annual-goal collection.");
  const emptyOwnerGoal = await get(ref(db(ownerUid), emptyRoomAnnualGoalPath));
  assert.equal(emptyOwnerGoal.exists(), false,
    "An owner can read an absent goal in a newly created Circle with no societyRoom node.");
  const emptyMemberGoal = await get(ref(db(readerUid), emptyRoomAnnualGoalPath));
  assert.equal(emptyMemberGoal.exists(), false,
    "A member can read an absent goal in a newly created Circle with no societyRoom node.");
  await assertFails(get(ref(db(outsiderUid), emptyRoomAnnualGoalPath)),
    "An unauthorized reader cannot read an absent goal in a newly created Circle.");

  const annualGoal = {
    target: 18,
    updatedBy: readerUid,
    updatedAt: Date.now(),
  };
  await assertSucceeds(set(ref(db(readerUid), goalPath), annualGoal),
    "A Circle member can set the annual reading goal.");
  await assertSucceeds(get(ref(db(secondReaderUid), goalPath)),
    "The annual target is shared with the other Circle member.");
  assert.equal((await get(ref(db(ownerUid), goalPath))).val()?.target, annualGoal.target,
    "The Circle owner can read an existing annual goal.");
  await assertFails(get(ref(db(outsiderUid), goalPath)),
    "An outsider cannot read the Circle annual goal.");
  await assertFails(set(ref(db(outsiderUid), goalPath), {
    ...annualGoal, updatedBy: outsiderUid,
  }), "An outsider cannot edit the Circle annual goal.");
  await assertFails(set(ref(db(readerUid, false), goalPath), annualGoal),
    "An unverified member cannot edit the Circle annual goal.");
  await assertFails(set(ref(db(readerUid), `${roomPath}/annualGoals/1999`), annualGoal),
    "Annual goals are restricted to supported calendar years.");
  await assertFails(set(ref(db(readerUid), goalPath), { ...annualGoal, target: 0 }),
    "Annual targets must be between 1 and 100.");
  await assertFails(set(ref(db(readerUid), goalPath), { ...annualGoal, updatedBy: secondReaderUid }),
    "A member cannot attribute an update to another reader.");
  await assertFails(set(ref(db(readerUid), goalPath), { ...annualGoal, extra: true }),
    "Annual goal records reject unknown fields.");
  await assertFails(remove(ref(db(readerUid), goalPath)),
    "The annual goal cannot be deleted through this UI path.");

  const archiveRatingPath = `${clubPath(clubId)}/finishedBookRatings/Fictional Archive Title/${readerUid}`;
  const archiveRating = {
    userId: readerUid,
    name: "Reader One",
    rating: 4.5,
    createdAt: Date.now(),
  };
  await assertSucceeds(set(ref(db(readerUid), archiveRatingPath), archiveRating),
    "A Circle member can save a half-star rating.");
  await assertFails(set(ref(db(readerUid), archiveRatingPath), {
    ...archiveRating, rating: 4.25,
  }), "Archive ratings accept half-star increments only.");
  await assertFails(set(ref(db(secondReaderUid),
    `${clubPath(clubId)}/finishedBookRatings/Fictional Archive Title/${readerUid}`), archiveRating),
  "A reader cannot edit another member's archive rating.");

  await assertSucceeds(set(ref(db(readerUid), `${roomPath}/bookmarks/${readerUid}`), bookmark),
    "A reader can save their own bookmark.");
  await assertFails(set(ref(db(readerUid), `${roomPath}/bookmarks/${secondReaderUid}`), bookmark),
    "A reader cannot edit another member’s progress.");
  await assertFails(set(ref(db(readerUid, false), `${roomPath}/bookmarks/${readerUid}`), bookmark),
    "An unverified account cannot save a bookmark.");
  await assertFails(set(ref(db(readerUid), `${roomPath}/bookmarks/${readerUid}`), {
    ...bookmark, percent: 250,
  }), "Progress is bounded to 0–100 percent.");

  const nominationId = "fictional-nomination-1";
  const nomination = {
    title: "The Orchard at Dusk",
    author: "M. Fiction",
    nominatedBy: readerUid,
    nominatedByName: "Reader One",
    note: "A quiet novel for our next gathering.",
    createdAt: Date.now(),
  };
  await assertSucceeds(set(ref(db(readerUid), `${roomPath}/nominations/${nominationId}`), nomination));
  await assertFails(set(ref(db(readerUid), `${roomPath}/nominations/${nominationId}`), {
    ...nomination, title: "A changed title",
  }), "Nominations cannot be overwritten after creation.");
  await assertFails(set(ref(db(outsiderUid), `${roomPath}/nominations/outsider-nomination`), {
    ...nomination, nominatedBy: outsiderUid,
  }), "Nonmembers cannot nominate books.");

  const discussionId = "fictional-thread-0001";
  const newDiscussion = {
    message: "The hidden garden changed how I read the opening.",
    authorId: readerUid,
    authorAlias: "Reader One",
    chapter: "Chapter 8",
    spoiler: true,
    bookId: "fictional-current-book",
    bookTitle: "A Fictional Current Read",
    createdAt: Date.now(),
  };
  await assertSucceeds(set(ref(db(readerUid), `${clubPath(clubId)}/discussion/${discussionId}`), newDiscussion),
    "A member can add book and chapter context and mark spoilers.");
  const replyId = "fictional-reply-0001";
  const reply = {
    message: "I noticed that passage too.",
    authorId: secondReaderUid,
    authorAlias: "Reader Two",
    createdAt: Date.now(),
  };
  await assertSucceeds(set(ref(db(secondReaderUid),
    `${clubPath(clubId)}/discussion/${discussionId}/replies/${replyId}`), reply),
  "A Circle member can reply in the thread.");
  await assertFails(set(ref(db(outsiderUid),
    `${clubPath(clubId)}/discussion/${discussionId}/replies/forged`), {
    ...reply, authorId: outsiderUid,
  }), "A nonmember cannot reply to Circle discussion.");
  await assertFails(set(ref(db(secondReaderUid),
    `${clubPath(clubId)}/discussion/${discussionId}/replies/forged-author`), {
    ...reply, authorId: readerUid,
  }), "A reader cannot forge a reply author.");
  await assertFails(set(ref(db(readerUid),
    `${clubPath(clubId)}/discussion/${discussionId}/replies/${replyId}/message`),
  "Edited by another reader"), "A reader cannot edit another member's reply.");
  await assertFails(set(ref(db(readerUid), `${clubPath(clubId)}/discussion/invalid-thread`), {
    ...newDiscussion,
    chapter: "x".repeat(81),
  }), "Discussion chapter context is length-limited.");
  const readDiscussion = (await get(ref(db(readerUid),
    `${clubPath(clubId)}/discussion/${discussionId}`))).val();
  assert.equal(readDiscussion.spoiler, true);
  assert.equal(readDiscussion.replies[replyId].message, reply.message);

  const ownVote = ref(db(readerUid), `${roomPath}/votes/${nominationId}/${readerUid}`);
  await assertSucceeds(set(ownVote, true));
  await assertSucceeds(set(ownVote, true), "A repeated tap retains one vote at the reader’s unique vote path.");
  await assertFails(set(ref(db(secondReaderUid), `${roomPath}/votes/${nominationId}/${readerUid}`), true),
    "A reader cannot cast or withdraw another member’s vote.");
  await assertSucceeds(set(ref(db(secondReaderUid), `${roomPath}/votes/${nominationId}/${secondReaderUid}`), true));
  const votes = (await get(ref(db(readerUid), `${roomPath}/votes/${nominationId}`))).val();
  assert.deepEqual(Object.keys(votes).sort(), [readerUid, secondReaderUid].sort());
  await assertSucceeds(remove(ownVote), "Readers can withdraw only their own vote.");

  const currentReadBeforeDraw = (await get(ref(db(readerUid), `${clubPath(clubId)}/nextRead`))).val();
  const selection = {
    selectedBy: readerUid,
    selectedAt: Date.now(),
  };
  const queued = {
    sourceNominationId: nominationId,
    title: nomination.title,
    author: nomination.author,
    selectedBy: readerUid,
    selectedAt: selection.selectedAt,
  };
  await assertSucceeds(update(ref(db(readerUid), clubPath(clubId)), {
    [`societyRoom/selections/${nominationId}`]: selection,
    "societyRoom/nextSharedRead": queued,
  }), "The draw records one Circle-scoped queued book and selection.");
  assert.deepEqual(
    (await get(ref(db(readerUid), `${clubPath(clubId)}/nextRead`))).val(),
    currentReadBeforeDraw,
    "Drawing a book must not replace the current read.",
  );
  await assertFails(set(ownVote, true), "A nomination cannot be voted after it is selected.");
  await assertFails(set(ref(db(readerUid), `${clubPath(clubId)}/nextRead`), {
    title: "Unselected Forgery", author: "No Selection", setAt: Date.now(),
    sourceSocietyNominationId: "missing-nomination",
  }), "A queued nomination must be backed by its Circle selection.");

  const nextRead = {
    title: queued.title,
    author: queued.author,
    setAt: Date.now(),
    startedAt: Date.now(),
    sourceSocietyNominationId: nominationId,
  };
  await assertSucceeds(update(ref(db(readerUid), clubPath(clubId)), {
    nextRead,
    "societyRoom/nextSharedRead": null,
  }), "Starting a queued read is an explicit later action.");

  const bookId = "finished-fictional-book";
  await environment.withSecurityRulesDisabled(async context => {
    await set(ref(context.database(), `${clubPath(clubId)}/booksRead/${bookId}`), {
      title: "A Story We Finished",
      author: "A Fictional Author",
      finishedAt: Date.now(),
      finishedBy: ownerUid,
    });
  });
  const personalMemory = {
    reflection: "The quiet ending stayed with me.",
    favoriteMemory: "Our discussion about the garden.",
    milestone: "First book finished together.",
    updatedAt: Date.now(),
  };
  await assertSucceeds(set(ref(db(readerUid), `${roomPath}/archiveNotes/${bookId}/${readerUid}`), personalMemory));
  await assertFails(set(ref(db(readerUid), `${roomPath}/archiveNotes/${bookId}/${secondReaderUid}`), personalMemory),
    "Readers can edit only their own archive reflection.");
  const archivePostId = "fictional-memory-post";
  await assertSucceeds(set(ref(db(secondReaderUid), `${roomPath}/archiveDiscussions/${bookId}/${archivePostId}`), {
    authorUid: secondReaderUid,
    authorName: "Reader Two",
    message: "We all remembered that rain-soaked chapter.",
    createdAt: Date.now(),
  }));
  await assertFails(set(ref(db(secondReaderUid), `${roomPath}/archiveDiscussions/${bookId}/forged`), {
    authorUid: readerUid,
    authorName: "Reader One",
    message: "Forged identity",
    createdAt: Date.now(),
  }), "Archive discussion authorship is tied to the signed-in member.");

  const meetingId = "fictional-meeting-1";
  await assertSucceeds(set(ref(db(ownerUid), `${roomPath}/meetings/${meetingId}/details`), {
    title: "A Chapter by the Fire",
    place: "The Society Lounge",
    startsAt: Date.now() + 86400000,
    createdAt: Date.now(),
    createdBy: ownerUid,
  }));
  await assertFails(set(ref(db(readerUid), `${roomPath}/meetings/${meetingId}/details/title`), "Changed by member"),
    "Only the Circle Owner can schedule or edit gathering details.");
  await assertSucceeds(set(ref(db(readerUid), `${roomPath}/meetings/${meetingId}/attendance/${readerUid}`), true));
  await assertFails(set(ref(db(readerUid), `${roomPath}/meetings/${meetingId}/attendance/${ownerUid}`), true),
    "Members can RSVP only for themselves.");

  const personalLibrary = (await get(ref(db(readerUid), `users/${readerUid}/library`))).val();
  const personalBookmarks = (await get(ref(db(readerUid), `users/${readerUid}/bookmarks`))).val();
  assert.deepEqual(personalLibrary, {
    preservedBook: { title: "Existing Personal Book", author: "Fictional Author" },
  });
  assert.deepEqual(personalBookmarks, {
    personalBookmark: { title: "Existing Personal Bookmark" },
  });
  assert.deepEqual((await get(ref(db(readerUid), `${clubPath(clubId)}/collection`))).val(), {
    "existing-shared-book": {
      title: "Existing Shared Read",
      author: "Fictional Circle Author",
    },
  });
  assert.deepEqual((await get(ref(db(readerUid), `${clubPath(clubId)}/featuredVolume`))).val(), {
    currentGoal: "Chapters 1–5",
  });
  assert.deepEqual((await get(ref(db(readerUid), `${clubPath(clubId)}/discussion`))).val(), {
    "existing-note": {
      message: "A preserved Circle discussion.",
      authorId: readerUid,
    },
    [discussionId]: {
      ...newDiscussion,
      replies: { [replyId]: reply },
    },
  });
  assert.equal(roomRef.toString().includes(clubId), true);
  console.log("Society Room candidate rules passed against local fictional Circle data.");
} finally {
  await environment.cleanup();
}
