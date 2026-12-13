# Unified Society Shelf & Circle of Fate — Phase 4 Release Report

## Scope and Preservation

- **Approved baseline:** Commit `c24fe34` on branch `feature/circle-of-fate-layout-refinement` (ahead of `origin/main` commit `8a4826cf5596ac3ab03f471c9c1efe7e3d5658db`).
- **UI & client preservation:** The approved design, layout, assets, and client functionality at `c24fe34` are preserved unchanged. No HTML, CSS, or production JavaScript files were modified during Phase 4 release preparation.
- **Official website:** `https://spinesociety.github.io/Spine-Society/`
- **Candidate rules file:** `rules/reader-release-1-4-unified-nominations-candidate.json`
  - SHA-256: `c200eb872673b6371756bb3b2a2d0e1dd3a136f1448e116c26d79ecf9cdb7678`
- **Previous candidate baseline (`main`):** `rules/reader-release-1-3-circle-of-fate-candidate.json`
  - SHA-256: `a594e0b7f39813abba248a9834ae96371eeca0ac539d394e1b067503c67b985f`

## Main-Branch Compatibility

- `origin/main` (`8a4826cf5596ac3ab03f471c9c1efe7e3d5658db`) is a direct ancestor of `c24fe34` and this release-preparation commit.
- `git diff --check origin/main...HEAD` reported no whitespace or conflict-marker issues.

## Final Security Review of Firebase RTDB Rule Changes

The uploaded production export contains only the top-level `rules` object, with no Reader data. It matches `rules/reader-release-1-3-circle-of-fate-candidate.json` exactly. Export SHA-256: `70448897ccdab6349eb478d0270c126da6d3335a84c18a0b67d102ad987c6959`.

Comparing that production export to `rules/reader-release-1-4-unified-nominations-candidate.json`:

- **Total changed leaf paths:** 79 (57 added leaf rules and 22 modified leaf rules; no leaf rules were removed). This full path-based count supersedes the earlier 61 count, which missed nested rule leaves.
- **Changes outside `readerCirclesV2/$clubId/`:** 0. Personal libraries (`users/$uid/...`), shelf arrangements, profile photos, root `.read`/`.write`, and all other Reading Circles are completely untouched.
- **Preserved restrictions inside `readerCirclesV2/$clubId/`:** Production discussion rules (`discussion/$postId/.write`), annual goals, finished book ratings, rituals, and existing role checks (`owner|member`, `email_verified === true`) are preserved verbatim.

### Rules Hardening Applied in Phase 4 Audit

During adversarial testing against the local Realtime Database emulator, rules-only issues in `tests/build-unified-rules.mjs` were identified and fixed without touching any client code:

1. **Closed unkeyed read bypasses:** Legacy `societyRoom/nextSharedRead` writes are delete-only. New unkeyed `nextRead` records are denied, except exact promotion of an already-existing legacy queued Society read with its existing selection marker. Existing legacy current reads can still be deleted/finished. This prevents modified clients from bypassing `bookClaims` or `confirmNextRead` by omitting `bookKey`.
2. **Fixed cross-user `beginQueuedRead()` transition:** When `confirmNextRead` is `allMembers`, an Owner (or second member) starting a queued read originally confirmed by another member previously failed `nextRead/.validate` because `selections/$nominationId/selectedBy` was compared to `auth.uid` even during queue promotion. Queue promotion now validates that the existing selection record has a valid `selectedBy` string while fresh confirmations still require `selectedBy === auth.uid`.
3. **Preserved first-bookmark `startedAt`:** Saving the first reading bookmark on a unified current read atomically writes `societyRoom/bookmarks/$uid` and `nextRead/startedAt`. A narrow write-once child rule lets members set `startedAt` once without gaining write access to other fields.
4. **Preserved existing progress controls:** Members can update only the typed `nextRead/progress` and `nextRead/updatedAt` fields on existing reads; title and other identity/provenance fields remain protected.

### Identity, Claims, Concurrency, and Isolation Verification

All verified against the local Firebase Realtime Database emulator with fictional data only:

- **Normalized identity parity:** Special characters (`%`, `.`, `$`, `#`, `[`, `]`, `/`, `|`), uppercase/lowercase variants, spaces, tabs, and newlines produce identical `bookKey` values in `circle-fate-unified.mjs` and the RTDB security rules.
- **Anti-tampering:** Forged `bookKey` values, standalone `bookClaims` writes (reserved, selected, or finished), standalone selection markers, forged draws, and key-stripping overwrites/deletes of unified `nextRead` or `nextSharedRead` are all denied.
- **Voting, Fate, and reservation serialization:** Voting is blocked on any claimed book or its normalized alias. Simultaneous voting and Fate confirmations, reservation and confirmation attempts on the same title, and competing selections racing for a queue produce exactly one winner without overwriting the active or queued read.
- **Reservations, transitions, and backward compatibility:** Only the reserver or Circle Owner can release a reservation, restoring eligibility. Finishing a read atomically archives it once under `booksRead/unified_<bookId>`, clears `nextRead`, and marks `bookClaims/<bookKey>` as `finished`. Legacy Fate nominations/reservations, exact promotion of an already-existing legacy queued Society read, legacy current-read progress and clearing, and existing `booksRead` archives remain compatible.
- **Protection of other data:** Outsiders, anonymous users, unverified accounts, and members of other Reading Circles are denied. Personal libraries (`users/$uid/books`, `shelfArrangementV2`) and profile photos remain protected.

## Complete Test Suite Results

All tests ran locally against fictional data and local Firebase emulators only (no production data accessed):

- **Full emulator-independent regression suite (32 `.test.mjs` files):** 129/129 passed (0 failed, 0 skipped).
- **Auth-backed regression tests:** `tests/profile-photo-emulator.test.mjs` and `tests/shelf-fate-rules-emulator.test.mjs` both passed with their matching isolated local Auth and Realtime Database demo projects.
- **`tests/unified-nominations-emulator.mjs` (1.4 candidate rules):** 16/16 functionality and security scenarios passed.
- **`tests/circle-of-fate-concurrency-emulator.mjs` (1.4 candidate rules):** Passed.
- **`tests/society-room-rules-emulator.mjs`:** Passed.
- **`tests/society-discussion-reply-authorization.mjs`:** Passed.
- **`tests/library-arrangement-rules-emulator.mjs`:** Passed.
- **Authenticated Society Shelf and Circle of Fate browser E2E:** Passed with fictional Owner, Member, and visitor accounts in a separate local Auth/Database emulator project. It follows the current approved interface without changing product code.
- The browser E2E covers nominations and two-member voting; shelf/genre filters including an empty result; shuffle and book details; owner/member permission controls; confirmation, queued reads, reservations, release, finish/archive transitions; legacy Reader records; cross-Circle isolation; and preservation of personal library and bookmark records.
- Modified-client checks deny forged normalized identities, standalone `bookClaims`, unauthorized permission changes, reservations, confirmations, and claim removal. Existing Reader/account, My Library, mobile, and GitHub Pages exclusion checks also pass.

## GitHub Pages Exclusions

`_config.yml` excludes all development configs, rules, tests, and release reports from the public GitHub Pages build:
- `rules`
- `tests`
- `firebase.arrangement.json`
- `firebase.circle-of-fate-release.json`
- `firebase.society-e2e.json`
- `CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md`
- `CIRCLE-OF-FATE-PHASE-4-RELEASE-REVIEW.md`
- `UNIFIED-CIRCLE-OF-FATE-PHASE-4-RELEASE-REPORT.md`

Verified by `tests/circle-of-fate-production.test.mjs`, which also verifies `script.js` ships no Firebase emulator bootstrap.

## Release Gates (Must Complete Before Deployment / Merge)

1. **Fresh Production Rules Comparison (COMPLETE):** The uploaded Rules-only export exactly matches the `1.3` main-branch baseline. Candidate `1.4` changes 79 leaf paths, all within `readerCirclesV2/$clubId/`, with no unrelated production restrictions changed.
2. **Explicit Approval (REQUIRED):** Do not deploy Firebase rules, merge this PR, or publish until the user explicitly approves those actions.

## Deployment Order (Once Approved)

Deployment order is strict because the updated client reads `societyRoom/circleOfFate/bookClaims`:

1. Save a timestamped backup of the live production Rules JSON export from Firebase Console.
2. Confirm the diff between live production rules and `rules/reader-release-1-4-unified-nominations-candidate.json` contains only the expected `readerCirclesV2/$clubId/` changes.
3. Publish `rules/reader-release-1-4-unified-nominations-candidate.json` in Firebase Console first.
4. Merge the approved pull request into `main` to publish `https://spinesociety.github.io/Spine-Society/` via GitHub Pages.
5. Verify the GitHub Pages build completes cleanly and live assets load without errors.

## Rollback Instructions

If an issue is discovered after release, roll back in **reverse order** so active clients do not receive `PERMISSION_DENIED` on `bookClaims`:

1. **Revert the frontend first:** Revert the merge commit on `main` (via GitHub's Revert button or `git revert -m 1 <merge-sha>`) and wait for GitHub Pages to finish publishing `https://spinesociety.github.io/Spine-Society/`.
2. **Restore Firebase rules second:** In Firebase Console -> Realtime Database -> Rules, paste and publish the pre-deployment production Rules JSON backup saved in step 1 of Deployment Order.
3. **Data impact:** This rollback changes frontend code and RTDB rules only; it does not delete or modify any Reader records.
