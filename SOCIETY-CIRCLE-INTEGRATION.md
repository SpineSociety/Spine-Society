# Current release checkpoint

This is the historical integration assessment. For the physically approved,
cosmetically locked Lounge/Circle candidate, final verification, draft PR #31,
and remaining release blockers, use `SOCIETY-CIRCLE-RELEASE-READINESS.md`.
Older references below to a pending visual review or original integration branch
are not the current approval status. No merge, Firebase rules deployment, or
publication is authorized.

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
- The user-supplied Firebase Rules export matches the candidate's checked-in 1.1.2 baseline exactly; it has no `societyRoom` branch. This confirms the proposed delta is based on that supplied snapshot, not that the live Rules tab is unchanged today.
- No production rules were deployed. Before any release, compare a fresh live rules export with the complete proposed ruleset and review it separately.

## Verification completed

- Latest local rerun: all 7 Society Circle unit, browser, and rules-scope tests passed, including page/chapter/percentage calculations, current-read scoping, safe text rendering, and the nomination dialog at 375px and 390px.
- The candidate rules passed the local Realtime Database Emulator suite using fictional verified members. Expected `permission_denied` results verified blocked writes; checks cover own-record writes, unverified/non-member rejection, one vote per reader, no voting after selection, Circle isolation, queued draws not replacing an active read, archive and meeting permissions, and preservation of existing shared and personal records.
- An authenticated browser end-to-end run passed against local Auth and Realtime Database emulators with fictional owner, member, and nonmember accounts. It exercised private Circle entry, shared progress, self-only bookmarks, discussion, nomination, voting, deferred draw, archive rating/reflection/memory, owner-only meeting creation, member RSVP, and preservation of existing personal and Circle data.
- Latest local rerun: all 25 targeted Nook, safe-area, shared-navigation, and My Library compatibility tests passed at the checked mobile widths, including touch/wheel scrolling and the existing fixed dock.
- Discovery Room browser, model, and 0/8/40-book wainscoting checks passed at 375px and 390px. My Library compatibility and shared fixed-dock regression checks also passed at both widths.
- A direct HTTPS candidate preview has been confirmed to load the integrated Nook-to-Lounge-to-Circle flow using an in-memory fictional Firebase adapter. No production Firebase requests are made from that route. The preview is ready for physical iPhone Safari review; Chromium and proxy checks do not establish Safari behavior.

## Rollback

The candidate is isolated on a local branch. If it is rejected, discard that branch without touching `main`. If a later approved release is rolled back, revert the web commit and keep any additive `societyRoom` records intact; do not delete reader data. Any rules rollback must use the separately saved live export and an independently approved rules operation.

## Remaining release gates

- **Artwork origin and rights are distinct.** The user recovered that the Victorian Lounge concepts were generated through ChatGPT for The Spine Society and that the softer Lounge image was generated through Replit; the Round Table's Replit origin is also recorded in the design checkpoint and user-confirmed. See `ASSET_PROVENANCE.md` for the reviewed terms and evidence limits. OpenAI's current Terms assign rights in applicable Output to the user, subject to law, but the original session, exact asset mapping, and any third-party reference inputs still need to be retained/confirmed. Replit's current public Terms and docs do not expressly settle commercial rights for generated image outputs, so confirm the terms applicable at generation time.
- The botanical wallpaper's creator/source/license remains unknown. Reused Nook, bookshelf, binding, and Society branding assets also lack source/permission records. These rights gates must be resolved before commercial publication; preserve approved artwork and do not replace it without approval.
- The user-supplied rules file is structurally identical to the checked-in baseline; a fresh, read-only live Rules-tab export and backup are still required immediately before any rules deployment or release.
- Quickest practical rights path: request one written commercial-use clarification from Replit covering the Lounge hero and Round Table outputs; verify the botanical wallpaper's source and permission; and retain the ChatGPT output/session or confirm the applicable generation-time terms for the Victorian fallback. For inherited shelf, binding, Nook, and emblem files, check existing source, license, or prior approval records as one inventory. If any item cannot be cleared, keep this approved art unchanged and hold publication until the user separately approves a documented alternative.
- Draft PR #30 is open for review: https://github.com/SpineSociety/Spine-Society/pull/30. It has not been marked ready, merged, or published; no Firebase rules were deployed.
- GitHub `main` and the latest Pages build were checked together: both are at `857426016539c5d6e7909fbab72b7941c266b9c3`, and the official Pages URL returns the site. This candidate has not been published.
- Before any release, complete the physical iPhone Safari review, obtain a fresh live Rules export/backup, and resolve the asset-rights gate. Merging, deploying rules, and publishing still require separate approval.
