# Spine Society — Library Restoration Candidate

This isolated candidate integrates the physically iPhone-approved My Library design and arrangement interactions. Its current visuals and behavior are locked for release preparation. See `MY-LIBRARY-RELEASE.md` for preservation evidence, remaining live-rules/backup gates, the proposed rules-first release sequence, and rollback. A draft PR does not deploy production Firebase or authorize merging or publication.

## Permanent responsive foundation

All Spine Society screens must keep one responsive foundation across supported browsers, installed modes, phones, tablets, and desktops. See `RESPONSIVE-FOUNDATION.md` for the shared standard and `IOS-SAFARI-STANDALONE-FOUNDATION.md` for iPhone-specific requirements.

The current Society follow-up candidate is `agent/society-circle-followup-2026`,
draft PR #31. The corrected Lounge and individual Reading Circle were visually
approved after physical iPhone testing and are locked against further cosmetic
changes. See `SOCIETY-CIRCLE-RELEASE-READINESS.md` for current verification and
release blockers; the older integration assessment describes the original
integration, not authorization to publish.

## Arrangement data and migration

- The existing `users/$uid/library` book records are not rewritten or deleted. With no saved arrangement, the first layout is derived from each book's existing `shelfX` and order; opening the page does not save or migrate it.
- V1 is dual-read but never written by this candidate. New explicit saves go to the separate `users/$uid/shelfArrangementV2` node. That record contains only book IDs, positions, orientations, explicit leaning-support references, stack origins, named shelves, and revision metadata.
- The first V2 save records the V1 revision it read. The V2 rule checks that source revision during each V2 write, so an older-client V1 change rejects a stale V2 save rather than replacing either layout. V1 is retained for rollback and older clients.
- A successful V2 save is a verified-owner Firebase transaction with a revision check. Opening, browsing, filtering, and failed edits do not write. Deleted library books are pruned from a separate arrangement record only on the next successful explicit save.
- Candidate V2 rules add one owner-only node, preserve V1 and the existing library rules, reject deleting the V2 node, and validate name bounds, book membership, unique position slots, shelf bounds, stack membership, and support references. They are local candidate rules only and have not been deployed.
- Unsupported V1 layouts remain browseable and read-only. A recovery preview lists each change; only after explicit confirmation is a separate V2 copy written. Unsupported legacy leans become upright only in that copy, and only actual geometry conflicts move. A changed V1 source or existing V2 record aborts recovery; original V1 and book records stay untouched.
- Arrangement editing is capped at 300 books and 300 shelves. Larger libraries remain browseable and searchable with arrangement controls disabled. Shelf positions use the approved prototype's variable book dimensions and collision model.

## Restored interactions

Browse and Arrange modes support upright books, both supported lean directions, horizontal books, stacks up to three, cross-shelf movement and stacking, separating, intentional gaps, keyboard movement, named shelves, and collision checks. The Nook miniature renders the first occupied shelf from the same saved coordinates, orientations, and stack membership instead of rebuilding a linear row.

## Verification

For the **complete serial regression suite**, start its loopback-only profile-photo
Auth/Database emulators for the duration of the run (Firebase CLI and Java 21
must already be installed):

```sh
firebase emulators:exec \
  --config tests/firebase/firebase.json \
  --project demo-spine-society-r112-photo --only auth,database \
  'node --test --test-concurrency=1 tests/*.test.mjs'
```

Running the wildcard suite without that fixture is incomplete: the profile-photo
emulator test requires local ports 19099 and 19000. Never substitute a production
project. The V4 source-identity check also requires the existing approved prototype
source in the surrounding workspace; it checks both the normal candidate and nested
Git worktree layouts and fails explicitly when the reference is absent.

The signed-in Circle journey is a separate check, with its own fictional project
and loopback ports 31998/31999:

```sh
firebase emulators:exec \
  --config firebase.society-e2e.json \
  --project demo-spine-society-circle-e2e --only auth,database \
  'node tests/society-room-authenticated-e2e.mjs'
```

See `SOCIETY-CIRCLE-RELEASE-READINESS.md` for the final checkpoint, locked visual
approval, test results, and remaining release gates. These commands load local
emulator rules only; they must not be replaced with a deploy command.

Run the focused unit, source, and mobile-browser tests from this directory:

```sh
node --test tests/library*.test.mjs tests/profile-photo-unit.test.mjs tests/discovery-room-*.test.mjs
```

Run the Society Circle rendering, progress, and rules-scope tests:

```sh
node --test tests/society-circle-experience.test.mjs tests/society-room-rules-diff.test.mjs
```

The browser fixture emulates 375px and 390px in Chromium and uses an in-memory save adapter. It does not verify physical iPhone Safari or production authentication/database integration.

The actual integrated application is also available through the existing private preview workflow at `/my-library-candidate/`. It uses a fictional verified account and local Auth/Realtime Database emulators. Do not enter real personal data; this demo account is shared between preview sessions. The 300-book limit remains a future-improvement item.

Run the full candidate rules against the local Firebase Database Emulator CLI, with fictional data only:

```sh
firebase emulators:exec --only database \
  --project demo-spine-society-library-arrangement \
  --config firebase.arrangement.json \
  'node tests/library-arrangement-rules-emulator.mjs'
```

Run the Society Room additive rules on the same local-only emulator:

```sh
firebase emulators:exec --only database \
  --project demo-spine-society-society-room \
  --config firebase.arrangement.json \
  'node tests/society-room-rules-emulator.mjs'
```

The Circle rules script explicitly loads the local Society candidate rules into
its demo namespace, overriding the emulator's initial Library rules there only.
Run these rules checks serially; do not run multiple checks sharing an emulator
namespace in parallel. The rules-unit-testing dependencies must exist in the
surrounding security-test workspace.

Capture six full-app viewport screenshots (fictional data, no Firebase connection):

```sh
node tests/capture-library-screenshots.mjs
```

Outputs are in the ignored `generated-artifacts/library-restoration/` directory. The capture uses the current app HTML/CSS and the integrated shelf module; a local-only fixture hides the sign-in/entrance screens and supplies fictional books.

## Release limitations

The local rules emulator uses fictional data and passed owner authorization, V1 compatibility, V2 named-shelf and support checks, invalid-record rejection, and stack limits. No live Firebase rules, data, or production export were accessed or changed. Before any production integration, a fresh live Rules-tab export is still required; the workspace's older export does not establish the current production baseline.

Mobile tests use fictional local records at 375px and 390px. They do not verify a physical iPhone or production authentication/database behavior. V1-to-V2 writes remain separate transactions; the V2 rule checks the V1 source revision to reject stale saves, and a production rollout still needs an older-client coordination plan.