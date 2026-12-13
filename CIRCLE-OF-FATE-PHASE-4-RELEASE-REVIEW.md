# Circle of Fate — Phase 4 release review

## Status

This is an isolated development-branch candidate for review. It has not been merged,
published, or connected to production Reader data. The Firebase rules file is a
candidate only; it has not been deployed.

The official website remains on GitHub Pages. This work does not use Replit publishing.

## Frozen design

The implementation reuses the approved Circle of Fate artwork, typography, layout,
cabinetry, controls, hardcover and parchment spread, and animation sequence. The
HTML/CSS compare to the approved design after normalizing only the asset and script
paths. All eight included raster assets match the approved checkpoint hashes.

The preserved visual set includes the footer and sconce corrections. No changes were
made to the bookcase, crown, wallpaper, book spines, cabinetry, wax seal, or the
prototype's other typography. The parent-page navigation is hidden while the
full-screen room is active so it cannot cover the bookcase on mobile.

## Integration architecture

The Society Room has a separate Circle of Fate doorway. It does not replace the
existing Society Shelf, personal Shelf of Fate, or the older Fate Decides flow.

The feature opens only for the active, verified V2 Reading Circle session. It uses
the existing `clubs/v2_*` database-path router, which resolves to that Circle's own
`readerCirclesV2/{clubId}` branch. It does not read or write a personal library path.

Each Circle stores its independent feature state at:

- `societyRoom/circleOfFate/permissions`
- `societyRoom/circleOfFate/nominations/{bookId}`
- `societyRoom/circleOfFate/draws/{drawId}`
- `societyRoom/circleOfFate/reservations/{bookId}`

Shared reading continues to use the existing Circle-level `nextRead`,
`societyRoom/nextSharedRead`, and `booksRead` paths. Fate-created entries carry a
source draw ID so the rules can distinguish them from existing Society reads. A
confirmed read uses the current-read slot when empty; otherwise it uses the queue.
Transactions prevent simultaneous confirmations from overwriting one another.

## Roles and permissions

The integration uses only the existing `Owner` and `Member` roles.

| Action | Initial setting |
| --- | --- |
| Nominate books | All Members |
| Shuffle books | All Members |
| Confirm next read | Owner Only |
| Reserve books | Owner Only |

The owner must explicitly initialize the settings before Circle of Fate writes are
allowed. Only the owner can change settings. Members can see the settings, but the
controls are disabled; Realtime Database rules enforce the same restriction.
Existing Society permissions and the current Society Shelf remain separate.

Nominations use a stable collection book ID, so duplicate submissions cannot create
extra entries. The shuffle pool contains one item per unique eligible book ID.
Repeated visual spines are only part of the animation and do not change selection
probability. The selector uses rejection sampling to avoid modulo bias.

Client-side randomness is accepted for this initial release. A modified client can
change or predict its own random choice; the server does not prove that the choice
was random. The server-side rules still verify Circle membership, the configured
shuffle permission, nomination, source collection eligibility, and every persistent
write. Moving the draw to a trusted server would remove this randomness limitation.

## Candidate Realtime Database rules changes

The proposed rules file is based on the current official Society Room candidate and
does not add broad `.read` or `.write` access at the database root, Circle root,
Society Room root, or Circle of Fate root.

The candidate adds per-record authorization and validation for the Circle of Fate
settings, nominations, draws, and reservations. These checks bind each write to the
current verified Owner or Member, the current Circle, the configured permission,
and the eligible source book.

The candidate also makes narrow changes to existing paths:

- Collection deletion checks protect books still referenced by Fate nominations,
  reservations, current/queued Fate reads, or Fate history. Existing non-Fate
  collection cleanup remains available.
- `nextRead` and `societyRoom/nextSharedRead` validate Fate source fields and enforce
  the `confirmNextRead` permission for Fate transitions. Existing non-Fate reads
  keep their previous rules.
- `booksRead/{entryId}` validates and authorizes Fate completion records without
  changing personal reading history.

The candidate does not modify the existing Society discussion, finished-book
ratings, annual-goal validation, or collection validation rules. The static rule
diff test rejects changes outside the listed paths.

The complete candidate file is `rules/reader-release-1-3-circle-of-fate-candidate.json`;
the comparison baseline is `rules/reader-release-1-2-society-room-candidate.json`.
The exact changed leaf paths are:

```text
readerCirclesV2/$clubId/collection/$bookId/.write
readerCirclesV2/$clubId/nextRead/.write
readerCirclesV2/$clubId/nextRead/.validate
readerCirclesV2/$clubId/booksRead/$entryId/.write
readerCirclesV2/$clubId/booksRead/$entryId/.validate
readerCirclesV2/$clubId/societyRoom/nextSharedRead/.write
readerCirclesV2/$clubId/societyRoom/nextSharedRead/.validate
readerCirclesV2/$clubId/societyRoom/nextSharedRead/sourceCollectionBookId
readerCirclesV2/$clubId/societyRoom/nextSharedRead/sourceCircleOfFateDrawId
readerCirclesV2/$clubId/societyRoom/nextSharedRead/sourceCircleFateNominationBookId
readerCirclesV2/$clubId/societyRoom/nextSharedRead/addedBy
readerCirclesV2/$clubId/societyRoom/nextSharedRead/nominatedByUid
readerCirclesV2/$clubId/societyRoom/nextSharedRead/nominatedByName
readerCirclesV2/$clubId/societyRoom/nextSharedRead/setBy
readerCirclesV2/$clubId/societyRoom/nextSharedRead/setAt
readerCirclesV2/$clubId/societyRoom/circleOfFate
```

The full expressions for each changed rule are in the candidate JSON file; the
static test compares the entire parsed rule trees and fails if any other path changes.
There are no changes under `rituals/suggestions`.

### Future deployment and rollback procedure

No production rules were read or changed for this review. Before any separately
authorized production deployment:

1. Export the authoritative currently deployed Realtime Database rules. Do not use
   this repository's 1.2 candidate as a substitute for that export.
2. Compare that export with both candidate files and review every difference,
   including the 16 paths listed above. Resolve any production-only rule changes
   before preparing a release.
3. Save the exact pre-deployment rules export and its checksum in the approved
   release record. Re-run the emulator suite against the final reviewed candidate.
4. Only after separate approval, deploy the reviewed rules candidate and verify the
   deployed rules version and the authorized/denied fictional-account cases.

If deployment must be rolled back, redeploy the exact saved pre-deployment export,
then verify the deployed rules match that export. Do not assume the repository's
1.2 candidate is the rollback version unless the authoritative comparison proves
that it is identical. This rollback changes rules only; it does not restore or modify
Reader records.

## Verification

- Six Circle of Fate unit/static tests passed, including defaults, role checks,
  unique eligible IDs, unbiased selection, frozen asset references, and the narrow
  rules diff.
- Sixteen Society Circle and Lounge compatibility tests passed.
- Local Realtime Database emulator tests passed for membership and cross-Circle
  isolation, verified versus unverified users, owner-only settings, explicit
  permission defaults, duplicate nominations, eligible-book checks, reservation
  conflicts, current-read preservation, queue overwrite protection, concurrent
  queue transactions, and preservation of personal libraries, personal shelves,
  another Circle, and legacy Society nominations.
- The candidate-rules concurrency test ran two confirmed Fate selections at once.
  Exactly one queued; the losing attempt reported a conflict, and the active shared
  read remained unchanged.
- The existing personal Shelf of Fate model, mobile-browser, and isolated local
  rules tests passed. Its legacy rules fixture confirmed owner-scoped updates and
  continued denial of other readers, unverified owners, anonymous writes, and
  deletion of the selected book; this test did not access production.
- The full tracked app ran against local Auth and Realtime Database emulators with
  fictional Owner, Member, and outsider accounts. It exercised the real
  `rituals/suggestions` listener, active ritual suggestion/response flow, Circle of
  Fate setup, nomination, shuffle animation, hardcover, owner-only confirmation and
  reservation, and the existing Society Room flows without skipping a listener.
- The browser verified Owner aggregate suggestion reads, Member own-suggestion reads,
  denial of member-wide enumeration, outsider access, and post-removal access. It
  also verified member denial for settings changes, confirmation, and reservations;
  duplicate nomination denial; the four permission defaults; and Circle isolation.
- The app was rendered at a 390 × 844 mobile viewport with fictional data. The
  authenticated integrated screenshot is generated at
  `generated-artifacts/circle-of-fate-integrated-preview.png` and is excluded from
  Git and deployment output.
- The design comparison confirmed the eight raster asset hashes and normalized
  HTML/CSS parity with the approved checkpoint.

The earlier preview's permission failure came from a fictional Circle fixture that
did not satisfy the complete V2 Owner authority checks. The app listener uses the
existing `clubs/v2_*` path router, and the rules grant a verified Owner the aggregate
suggestion read while limiting each Member to their own branch. After seeding an
app-shaped V2 Circle with matching `authority.ownerUid`, `access.ownerUid`, and Owner
membership, the full app passed the authenticated emulator run with the listener
active and no suppression or bypass. No ritual rule change was needed. Expected
permission-denied responses for members, outsiders, and removed members are asserted,
not hidden.

The user-reported physical iPhone acceptance checks for the frozen prototype remain
the prior acceptance evidence; this release-candidate pass did not repeat them on a
physical device.

## Release gates

1. Review the draft pull request and candidate rules.
2. Compare the rules candidate against an authoritative deployed-rules export before
   any future production deployment.
3. Confirm commercial-use rights for the generated artwork and inherited Society
   monogram, as documented in `CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md`.
4. Repeat physical iPhone acceptance checks before any public release.

No production Reader data was queried, no production Firebase rules were exported or
deployed, and this branch was not merged or published.
