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

Review the candidate against a fresh authoritative rules export before any future
production rules deployment. This branch does not establish what rules are live.

## Verification

- Six Circle of Fate unit/static tests passed, including defaults, role checks,
  unique eligible IDs, unbiased selection, frozen asset references, and the narrow
  rules diff.
- Sixteen existing Society Circle and Lounge tests passed.
- Local Realtime Database emulator tests passed for membership and cross-Circle
  isolation, verified versus unverified users, owner-only settings, explicit
  permission defaults, duplicate nominations, eligible-book checks, reservation
  conflicts, current-read preservation, queue overwrite protection, concurrent
  queue transactions, and preservation of personal libraries, personal shelves,
  another Circle, and legacy Society nominations.
- A local browser preview used fictional verified Owner and Member accounts and two
  fictional Circles. The Owner initialized the defaults, nominated a book, shuffled
  it, and opened the hardcover. The Member could nominate but could not edit settings.
  The second Circle had no leaked nominations or settings. The browser reported no
  runtime exceptions.
- The design comparison confirmed the eight raster asset hashes and normalized
  HTML/CSS parity with the approved checkpoint.

The browser preview used a temporary, local-only adapter to point the app at the
isolated emulators. It also skipped the unrelated existing `rituals/suggestions`
listener because the current baseline candidate rules deny that read, which causes
the broader Circle screen to close before Circle of Fate opens. No tracked production
source or rule was changed for this preview. This baseline behavior needs a separate
review before an end-to-end Circle launch using that same rules candidate.

The user-reported physical iPhone acceptance checks for the frozen prototype remain
the prior acceptance evidence; this release-candidate pass did not repeat them on a
physical device.

## Release gates

1. Review the draft pull request and candidate rules.
2. Resolve the existing `rituals/suggestions` rules/read mismatch without broadening
   unrelated access.
3. Confirm commercial-use rights for the generated artwork and inherited Society
   monogram, as documented in `CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md`.
4. Before a later public release, verify the authoritative production rules and
   follow the approved backup and deployment procedure. No production data or rules
   were accessed or changed during this work.
