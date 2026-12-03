# Society Lounge integration candidate

## Scope and checkpoint

This is a local, isolated release candidate based on the approved Society Lounge and Reading Circle prototypes. The visual reference remains the approved artifact checkpoint at `artifacts/mockup-sandbox/SOCIETY_LOUNGE_DESIGN_CHECKPOINT.md`; this candidate does not alter its artwork or styles. The Society Room additions are scoped to the existing static GitHub Pages application, with no production files, remote branch, Firebase service, or live data changed.

The candidate preserves the existing Nook entry and adds a compact Society Lounge list that opens the same private Circle space. Existing Circle tools remain reachable from the new room. The approved Round Table, Current Read, Readers’ Bookmarks, Society Shelf, and Archives are rendered using the existing approved assets copied unchanged into this candidate.

## Production capability comparison

Already implemented and reused:

- Verified-account sign-in and existing Circle invitation, canonical membership, owner/member roles, member list, and per-circle membership checks.
- Nook Circle list and counts, Circle current read, shared collection, finished reads, reviews, ratings, discussion, reading goals/rituals, and existing Circle tools.
- Existing book ratings and reader reviews remain in their current per-book, per-member paths.
- Existing `nextRead` remains the active read; the new draw flow stores a queued selection separately and only promotes it after an explicit action when no current read exists.

New, additive Society Room features in this candidate:

- Per-Circle `societyRoom/bookmarks` with page, chapter, or percentage entries, scoped to the active book so a finished read’s progress cannot carry into the next one.
- Shared nominations, one vote record per member and nomination, and a deferred next-read queue.
- Personal archive reflections plus Circle-scoped archive memories and meeting RSVPs.
- Owner-managed Circle meeting details.

No existing collection, profile, bookmark, invitation, authentication, or Circle node is renamed, rewritten, or migrated. New Circle data is namespaced below `readerCirclesV2/$circleId/societyRoom`. Existing `nextRead` receives only optional `startedAt` and `sourceSocietyNominationId` fields when those values apply. Old clients can ignore those fields; existing records remain valid.

## Security and data review

- The app confirms verified-account status and canonical membership before listening to Circle data; the rules require verified active members for Circle reads and writes.
- Bookmark and archive-note writes are restricted to the authenticated member’s own UID. Votes and meeting attendance have one member-owned UID path; duplicate taps address that same path rather than creating additional vote records.
- Nominations are create-only. Meeting details are owner-managed. Circle nomination, bookmark, archive, and meeting paths are isolated by Circle ID.
- Existing V2 Circle nodes and rules remain intact in the candidate ruleset. Only an additive `societyRoom` branch and validation for the optional queued-book source are introduced.
- No production rules were deployed. Before any release, compare a fresh live rules export with the complete proposed ruleset and review it separately.

## Verification completed

- Society Circle unit and mobile-browser tests passed, including page/chapter/percentage calculations, scoping bookmarks to the current read, safe text rendering, and the nomination dialog at 375px and 390px.
- The candidate rules passed the local Realtime Database Emulator suite using fictional verified members. Checks cover own-record writes, unverified/non-member rejection, one vote per reader, no voting after selection, Circle isolation, queued draws not replacing an active read, archive and meeting permissions, and preservation of existing shared and personal records.
- The full-app Nook suite passed at 375px and 390px, including touch/wheel scroll, plus safe-area and Nook-layout checks.
- Discovery Room browser, model, and 0/8/40-book wainscoting checks passed at 375px and 390px. My Library compatibility and shared fixed-dock regression checks also passed at both widths.
- Physical iPhone Safari has not been verified for this new Circle candidate; the local Chromium checks do not stand in for a device review.

## Rollback

The candidate is isolated on a local branch. If it is rejected, discard that branch without touching `main`. If a later approved release is rolled back, revert the web commit and keep any additive `societyRoom` records intact; do not delete reader data. Any rules rollback must use the separately saved live export and an independently approved rules operation.

## Remaining release gates

- **Artwork rights are not cleared.** See `ASSET_PROVENANCE.md`; the botanical wallpaper and prototype artwork need source/usage-rights confirmation before publication.
- The current user-supplied export and checked-in candidate are evidence only, not a fresh live Rules-tab export.
- No PR, merge, Firebase deployment, or GitHub Pages publication has been made from this branch.
- Before any release, compare a fresh live Rules export, obtain an export/backup, and resolve the asset-rights gate. Merging, deploying rules, and publishing still require separate approval.
