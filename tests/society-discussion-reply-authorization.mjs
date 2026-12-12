import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(
  new URL(
    "../../../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/package.json",
    import.meta.url,
  ),
);
const { initializeTestEnvironment, assertFails, assertSucceeds } =
  require("@firebase/rules-unit-testing");
const { ref, set, update, remove, get } = require("firebase/database");

const projectId = "demo-spine-society-society-room";
const port = Number(process.env.SOCIETY_RULES_EMULATOR_PORT || 31999);
const rules = await readFile(
  new URL("../rules/reader-release-1-2-society-room-candidate.json", import.meta.url),
  "utf8",
);
const environment = await initializeTestEnvironment({
  projectId,
  database: { host: "127.0.0.1", port, rules },
});

const circleId = "v2_reply_authorization_fixture";
const ownerUid = "fictional-circle-owner";
const postAuthorUid = "fictional-post-author";
const replyAuthorUid = "fictional-reply-author";
const otherMemberUid = "fictional-other-member";
const postPath = `readerCirclesV2/${circleId}/discussion/thread-1`;
const postRef = uid => ref(databaseFor(uid), postPath);
const replyRef = (uid, replyId = "reply-by-member") =>
  ref(databaseFor(uid), `${postPath}/replies/${replyId}`);
const databaseFor = uid =>
  environment.authenticatedContext(uid, { email_verified: true }).database();

const reply = {
  message: "An original fictional reply.",
  authorId: replyAuthorUid,
  authorAlias: "Reader B",
  createdAt: Date.now(),
};
const post = {
  message: "An original fictional discussion post.",
  authorId: postAuthorUid,
  authorAlias: "Reader A",
  createdAt: Date.now(),
  replies: { "reply-by-member": reply },
};

try {
  await environment.withSecurityRulesDisabled(async context => {
    await set(ref(context.database(), `readerCirclesV2/${circleId}`), {
      schemaVersion: 2,
      name: "Fictional Circle",
      createdAt: Date.now(),
      creationRequestId: "fictional-request-0001",
      authority: {
        ownerUid,
        creationRequestId: "fictional-request-0001",
      },
      access: {
        ownerUid,
        members: {
          [ownerUid]: { role: "owner", joinedAt: Date.now() },
          [postAuthorUid]: { role: "member", joinedAt: Date.now() },
          [replyAuthorUid]: { role: "member", joinedAt: Date.now() },
          [otherMemberUid]: { role: "member", joinedAt: Date.now() },
        },
      },
      discussion: {
        "thread-1": structuredClone(post),
        "legacy-thread": {
          message: "A pre-replies fictional discussion post.",
          authorId: postAuthorUid,
          createdAt: Date.now(),
        },
      },
    });
  });

  await assertFails(
    set(ref(databaseFor(postAuthorUid), `${postPath}/replies/reply-by-member/message`),
      "Changed by the post author."),
    "A post author cannot edit another reader's reply.",
  );
  await assertFails(
    remove(replyRef(postAuthorUid)),
    "A post author cannot delete another reader's reply.",
  );
  await assertFails(
    remove(replyRef(ownerUid)),
    "A Circle owner cannot delete another reader's reply.",
  );
  await assertFails(
    remove(replyRef(otherMemberUid)),
    "An unrelated Circle member cannot delete another reader's reply.",
  );
  await assertFails(
    update(postRef(postAuthorUid), {
      "replies/reply-by-member/message": "Changed through a parent update.",
    }),
    "A parent-path update cannot edit another reader's reply.",
  );
  await assertFails(
    set(postRef(postAuthorUid), {
      ...structuredClone(post),
      replies: {},
    }),
    "Replacing the post cannot remove another reader's reply.",
  );
  await assertFails(
    set(postRef(ownerUid), {
      ...structuredClone(post),
      replies: {},
    }),
    "Replacing the post as owner cannot remove another reader's reply.",
  );
  await assertSucceeds(
    set(replyRef(otherMemberUid, "reply-by-other-member"), {
      message: "A separate member can still reply.",
      authorId: otherMemberUid,
      authorAlias: "Reader C",
      createdAt: Date.now(),
    }),
    "A Circle member can still add their own reply to another member's post.",
  );
  await assertFails(
    remove(replyRef(postAuthorUid, "reply-by-other-member")),
    "The post author cannot delete a newly added reply by another member.",
  );
  await assertSucceeds(
    remove(replyRef(otherMemberUid, "reply-by-other-member")),
    "The member who wrote the second reply can delete it.",
  );

  await assertSucceeds(
    update(postRef(postAuthorUid), {
      message: "The author can still edit their post.",
      editedAt: Date.now(),
    }),
    "The post author can edit post fields without rewriting replies.",
  );
  await assertSucceeds(
    update(postRef(ownerUid), {
      message: "The owner can still moderate post text.",
      editedAt: Date.now(),
    }),
    "The Circle owner can edit post fields without rewriting replies.",
  );
  await assertSucceeds(
    set(ref(databaseFor(replyAuthorUid), `${postPath}/replies/reply-by-member/message`),
      "Edited by the reply author."),
    "A reply author can edit their own reply.",
  );
  assert.equal(
    (await get(ref(databaseFor(replyAuthorUid), `${postPath}/replies/reply-by-member/message`))).val(),
    "Edited by the reply author.",
  );
  await assertSucceeds(
    remove(replyRef(replyAuthorUid)),
    "A reply author can delete their own reply.",
  );
  await assertSucceeds(
    remove(postRef(postAuthorUid)),
    "The author can delete a post after its replies are gone.",
  );
  await assertSucceeds(
    update(ref(databaseFor(postAuthorUid),
      `readerCirclesV2/${circleId}/discussion/legacy-thread`), {
      message: "A pre-replies post remains editable.",
      editedAt: Date.now(),
    }),
    "A pre-replies post remains editable by its author.",
  );
  await assertSucceeds(
    remove(ref(databaseFor(postAuthorUid),
      `readerCirclesV2/${circleId}/discussion/legacy-thread`)),
    "A pre-replies post remains deletable by its author.",
  );

  console.log("Discussion reply ownership checks passed against fictional Circle data.");
} finally {
  await environment.cleanup();
}
