# Spine Society — Library Restoration Candidate

This isolated candidate integrates the physically iPhone-approved My Library design and arrangement interactions. Its current visuals and behavior are locked for release preparation. See `MY-LIBRARY-RELEASE.md` for preservation evidence, remaining live-rules/backup gates, the proposed rules-first release sequence, and rollback. A draft PR does not deploy production Firebase or authorize merging or publication.

The local `agent/society-circle-integration-candidate` branch also contains an isolated Society Lounge integration assessment and additive Circle-room candidate. See `SOCIETY-CIRCLE-INTEGRATION.md` and `ASSET_PROVENANCE.md`; no Circle change has been pushed or published.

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
ROOT="$PWD"
TEMP_RUN="$(mktemp -d)"
(
  cd "$TEMP_RUN"
  "$ROOT/../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/node_modules/.bin/firebase" \
    emulators:exec --only database --project demo-spine-society-library-arrangement \
    --config "$ROOT/firebase.arrangement.json" \
    "node $ROOT/tests/library-arrangement-rules-emulator.mjs"
)
rm -rf "$TEMP_RUN"
```

Run the Society Room additive rules on the same local-only emulator:

```sh
ROOT="$PWD"
TEMP_RUN="$(mktemp -d)"
(
  cd "$TEMP_RUN"
  "$ROOT/../../artifacts/spine-society-phase3-integration/security-testing-rtdb-rules-2026-11-11/node_modules/.bin/firebase" \
    emulators:exec --only database --project demo-spine-society-society-room \
    --config "$ROOT/firebase.arrangement.json" \
    "node $ROOT/tests/society-room-rules-emulator.mjs"
)
rm -rf "$TEMP_RUN"
```

Capture six full-app viewport screenshots (fictional data, no Firebase connection):

```sh
node tests/capture-library-screenshots.mjs
```

Outputs are in the ignored `generated-artifacts/library-restoration/` directory. The capture uses the current app HTML/CSS and the integrated shelf module; a local-only fixture hides the sign-in/entrance screens and supplies fictional books.

## Release limitations

The local rules emulator uses fictional data and passed owner authorization, V1 compatibility, V2 named-shelf and support checks, invalid-record rejection, and stack limits. No live Firebase rules, data, or production export were accessed or changed. Before any production integration, a fresh live Rules-tab export is still required; the workspace's older export does not establish the current production baseline.

Mobile tests use fictional local records at 375px and 390px. They do not verify a physical iPhone or production authentication/database behavior. V1-to-V2 writes remain separate transactions; the V2 rule checks the V1 source revision to reject stale saves, and a production rollout still needs an older-client coordination plan.