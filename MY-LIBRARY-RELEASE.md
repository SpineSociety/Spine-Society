# Approved My Library — release preparation

## Approval and scope lock

The owner physically tested the integrated application on iPhone and approved the current My Library design and arrangement behavior for release preparation. No further cosmetic changes or new features are included.

This candidate preserves the Living Nook artwork, masthead, typography, spacing, bookshelf furniture, hidden scrollbar, and shared universal navigation. The Nook miniature consumes the library's saved arrangement. The deferred exterior-navigation background issue and Phase 3M remain excluded.

**Release remains blocked until final owner authorization and the operational gates below are complete. A draft PR is not permission to deploy rules, merge, or publish.**

## Rules comparison and security boundary

- Latest supplied production rules export: SHA-256 `e92ab8979f5a10dcc509dbb14481e44ac2a9c6ed3931079fb55cee81c3ab40a1`.
- Complete candidate rules: `rules/reader-release-1-1-2-rtdb-rules.json`, SHA-256 `a783222faeeb5f741d390d15e7248bf6d969ff1d4794f7adebf1a8a439da0ae1`.
- Structural comparison: the sole addition is `rules.users.$uid.shelfArrangementV2`. Existing V1, books, bookmarks, profiles, Friends, Circles, and default-deny rules are unchanged.
- The upload lacks server/project-version metadata. It is not an independently authenticated current Firebase fetch. A fresh Rules-tab export from the confirmed production project is still required immediately before release; stop if any unrelated drift exists.
- V2 access requires the verified account owner. V2 node deletion, unknown fields, foreign book references, invalid slots, excessive stack members, and stale V1 source revisions are rejected in emulator tests.
- Database rules enforce account isolation and structural bounds, not exact polygon collision geometry. The unchanged approved V4 model enforces geometry in the client. An account owner can damage their own V2 layout through a custom client; the rules do not grant access to other accounts or their books.
- Old clients can still write V1. If V1 changes after a V2 save, V2 editing fails closed rather than silently replacing either layout. Existing V2 edits are retained, but arrangement editing may require a reviewed reconciliation; no automatic conflict merge is included.

## Data preservation and migration

There is no bulk migration and no write merely from opening, browsing, or searching.

Arrangement saves use an owner-scoped transaction at `users/$uid/shelfArrangementV2`. They do not replace the account, `library`, bookmarks, profile, Circle membership, or V1 nodes. Original book metadata and `shelfX` coordinates remain intact.

The first V2 save records the V1 revision it read. Concurrent V2 revision changes abort rather than overwrite another saved arrangement. Account/session changes invalidate the save context; server rules remain the final authorization boundary.

Unsupported legacy arrangements stay accessible in a read-only fallback. An explicit recovery review lists proposed changes and requires consent before writing a separate V2 copy. Unsupported leaning relationships may become upright only in that copy; only conflicting placements may move. Original V1 and library records remain untouched. If recovery cannot produce a valid layout, it refuses to save.

Synthetic emulator preservation checks compared the complete fictional account before and after a V2 save, excluding only the new V2 subtree: book records, V1, bookmarks, profile fields, and Circle-list data remained equal. This is not an inspection or guarantee of every real production record.

## Verification

Passed during final preparation:

- 46 focused arrangement/model/session/view/security-preservation checks, including drag interactions at 375px and 390px.
- Full-app mobile journeys at 375px and 390px with 0, 1, and 14 fictional books; the single-book journey saved/reloaded its arrangement. No uncaught browser errors.
- iPhone safe-area, hidden-scrollbar, shared-navigation, source-preservation, save-wiring, and logout checks.
- Exact candidate Firebase Database Emulator rules tests, including explicit V2 unauthenticated/other-reader/unverified denials, node-deletion denial, invalid/duplicate/foreign positions, out-of-range slots, three-book acceptance and fourth-book rejection.
- Real SDK/local-emulator V1-to-V2 save/reload, consent-only legacy recovery, full fictional-account preservation, stranger denial, and stale-V1 rejection.
- The owner separately completed physical iPhone testing of this integrated candidate.

Test fixture repairs in this preparation pass only update stale test dependencies/section boundaries and pin preservation comparisons to the pre-release revision; no runtime appearance or behavior was changed.

The mobile browser tests use Chromium and synthetic local/emulator data. They do not prove live Firebase authentication, every existing account shape, or real two-device/offline/reconnect timing. Controlled-account checks after separately authorized rules deployment remain mandatory.

## Backup gate — must be completed before live writes

Prepared local materials:

- Frozen candidate source archive and checksum manifest.
- Known-good official website source archive from `392409ffad1cc836a2aa9b191dc8f1cf655df71e` (approved universal navigation release).
- Exact supplied rules export and proposed V2 rules, retained separately with checksums.

These are **code/rules recovery materials, not a production reader-data backup**.

Still required from a Firebase project administrator:

1. Confirm production project `spine-society-b2a3c` and its intended Realtime Database instance in Firebase Console.
2. Export current RTDB data from the database root to secure, access-restricted storage outside Git and the public website. Do not upload reader data to the PR or chat.
3. Retain a current full Rules-tab export with project identity, instance, capture time, and checksum in the release record.
4. Confirm Firebase Authentication account-recovery/export coverage as a separate backup; RTDB JSON does not back up Authentication users. This release makes no Auth-account changes.
5. Verify the RTDB export parses and can be restored in a secured non-production environment, and record who can perform restoration. Record backup location privately, not in this public repository.

No production data backup or authenticated current rules fetch has been performed by this preparation pass. Do not mark those gates complete without evidence.

## Authorized deployment sequence — proposed, not executed

1. Keep the application PR in draft. Confirm its final source/rules checksums, completed backups, fresh production rules diff, approved iPhone result, and absence of concurrent main-branch changes.
2. Obtain the owner's final authorization for the precise rules/client pair and controlled-account validation.
3. Deploy only the reviewed full additive ruleset to the explicitly confirmed production RTDB instance. Do not deploy emulator fixtures, Auth configuration, Hosting, or unrelated Firebase resources.
4. Read back the deployed rules, compare their structural hash/content, and use a controlled verified account to confirm V1 reads/writes remain compatible, V2 saves/reloads work, strangers/unverified users remain denied, and preserved data is unchanged.
5. Only after those checks pass, mark the application PR ready and merge through the official GitHub process. GitHub Pages is a legacy build from `main` at repository root: **merging publishes**. There is no separate safe post-merge approval window.
6. Confirm the GitHub Pages build is `built` for the merge commit and fetch live HTML/CSS/modules with cache-busting URLs. Verify My Library save/reload and Nook miniature behavior with the controlled account, then request the owner's final physical-iPhone live check.
7. Monitor permission/conflict/save failures. Never perform a bulk destructive migration.

No Firebase deploy command is run by application startup, the PR, or the GitHub Pages build.

## Rollback

- Do not erase or restore the entire production database as a routine website rollback.
- Revert only this application PR through an explicitly authorized GitHub PR/main change; that triggers Pages publication of the known-good client. Leave other approved releases intact.
- Retain both V1 and V2 records. Old clients may display the earlier V1 arrangement rather than later V2 changes; V2 changes remain stored but may be temporarily unavailable in that older UI. Disclose that impact before release.
- Normally retain compatible additive V2 rules during a client rollback so already-open V2 clients are not abruptly denied.
- If a data-safety incident requires stopping V2 writes, obtain authorization for a narrowly reviewed temporary V2 read-only policy, retain verified-owner reads and all records, then revert the client. Do not blindly restore an old rules file while V2 clients remain open.
- Restore reader data only for confirmed corruption, with a separately approved, scoped recovery from the verified backup. Preserve newer valid records, perform a read-only comparison first, and never blindly copy V2 over V1.
- Reconcile any older-client V1 edits explicitly before re-enabling V2 editing. No last-writer-wins reconciliation or automatic layout reset is authorized.

## Accepted limitations

- Arrangement editing supports up to 300 books and 300 shelves; Browse/search remain available for larger collections.
- Stacks support up to three books.
- Minor visual/usability imperfections are deferred. No remaining failed regression is accepted as a security or data-preservation guarantee.
- The exterior navigation background polishing issue and Phase 3M fix are excluded.
