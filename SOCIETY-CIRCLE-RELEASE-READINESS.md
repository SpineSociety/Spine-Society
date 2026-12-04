# Final Society Lounge release checkpoint

## Decision summary

**Visual design: FINAL AND LOCKED. Release authorization: NOT GIVEN.**

The user approved the corrected integrated Society Lounge and individual Reading Circle after physical iPhone testing. No further cosmetic changes, artwork modifications, or artwork replacements are authorized. The visual baseline is the corrected candidate at `fb77b32cbafe56b6fcd17baea77f596fc17ebbbb`. This checkpoint changes no HTML, room CSS, room-rendering markup, or artwork.

**Current candidate:** `agent/society-circle-followup-2026`, based on `53eb49347c6f0addf1a14d096a85b1a50d35174b`. **Draft PR #31:** https://github.com/SpineSociety/Spine-Society/pull/31. Earlier PR #30/test reports describe the predecessor and are not the current release decision. No merge, publication, production data access, Firebase configuration/rules deployment, or migration was performed for this checkpoint.

The only application behavior correction in this checkpoint ignores an obsolete native dialog-close event if the same dialog has reopened. Otherwise that delayed event can clear the new archive record and detach its listeners. Regression coverage checks both a delayed close and normal close cleanup.

**The Wheel of Stories is not started.** It is the next design phase only after this release checkpoint is finalized. Finalizing verification does not itself authorize publishing.

## Society-specific asset rights

### Newly introduced by the Society candidate

The following is the retained provenance review from the original Society integration. It is not a new license clearance or a repeated rights audit. These files were introduced by the original integration relative to its earlier baseline; none is added, replaced, or modified by PR #31 or this checkpoint.

| Candidate asset | Recovered origin | Commercial-use status | Practical path |
|---|---|---|---|
| `assets/society-lounge-victorian-room.webp` | The user recovered that the original Victorian Society Lounge concept images were generated through ChatGPT for The Spine Society. This is the identified Victorian fallback; its exact mapping to the original conversation is not independently recorded in the workspace. | OpenAI’s current Terms assign the user rights in applicable Output, subject to applicable law, and do not extend that assignment to third-party output. The current terms help establish ownership of the generated image but do not prove this file’s exact output mapping, third-party reference/input rights, or the terms in force at generation time. | If the conversation is unavailable, treat this as an ownership/inputs risk for review; retain it unchanged while deciding whether to accept that risk or approve a separately sourced replacement. |
| `assets/society-lounge-intimate-english-club.jpg` | The user recovered that it was generated through Replit during prototype development. The original generation job is not in the candidate. | Replit’s image-generation guidance says images are created for the user’s use. Replit’s current public Terms and documentation do not expressly settle commercial rights in generated image outputs. | Confirm the applicable terms for the account/service at generation time. If confirmation cannot be obtained, keep publication blocked or approve a documented replacement. |
| `assets/society-circle-overhead-walnut-table.jpg` | Replit-generated for this prototype, recorded in the approved design checkpoint and confirmed by the user; the checkpoint records that no external image or third-party reference was supplied. | Replit’s current public materials do not expressly establish commercial-use rights for AI-generated outputs. | Retain the checkpoint/prompt record and confirm the applicable generation-time terms. Otherwise keep publication blocked or approve a documented replacement. |
| `assets/society-shelf-botanical-wallpaper-seamless.jpg` | A seam-corrected derivative of the botanical wallpaper supplied during design. The original is not bundled in the candidate. | The source creator and license remain unknown; the derivative inherits those unresolved rights. | Identify the source and obtain permission for commercial use and the derivative. If unavailable, keep the approved image unchanged and decide separately whether to authorize a licensed replacement. |

### Previously present in the main baseline

The following 24 image files were present before the original Society integration (baseline `857426016539c5d6e7909fbab72b7941c266b9c3`) and remain unchanged:

```text
assets/alcove-binding-material.jpg
assets/alcove-cinematic-cloth-v1.jpg
assets/alcove-cinematic-leather-v1.jpg
assets/alcove-cloth-binding-v2.jpg
assets/alcove-wall-panel-v2.jpg
assets/antique-parchment-surface.png
assets/book-cover-emboss.jpg
assets/discovery-room/discovery-room-antiquarian-carved-shelf.png
assets/discovery-room/discovery-room-antiquarian-cloth-weave.jpg
assets/discovery-room/discovery-room-antiquarian-continuous-wainscoting.jpg
assets/discovery-room/discovery-room-antiquarian-leather-grain.jpg
assets/discovery-room/discovery-room-antiquarian-panel-extension.jpg
assets/discovery-room/discovery-room-antiquarian-victorian-dome-lamp.png
assets/discovery-room/discovery-room-antiquarian-wallpaper-only.jpg
assets/glass-vase-cream-flowers-cutout.png
assets/glass-vase-cream-flowers.png
assets/grand-collectors-brass-light-v2.webp
assets/grand-collectors-room-wall-v2.jpg
assets/leather-reading-ledger.jpg
assets/library-corner.jpg
assets/nook-living-room-continuous-v1.jpg
assets/nook-living-room-masthead-extended.png
assets/spine-society-monogram-complete.png
assets/walnut-shelf-ledge.jpg
```

The Circle/Nook integration reuses a subset of these existing materials and keeps all existing rooms. The Society-specific provenance register identifies the inherited Nook, binding, shelf, and brand files whose creator/license records remain unknown. The other existing My Library/Discovery images above were not introduced or changed by this candidate; this Society-focused check does not claim to have verified their licenses. Their presence in main is not, by itself, proof of commercial rights.

Practical options for inherited assets: locate their original creation records, stock receipts, or licenses; document any existing commercial-use approval; or, only with separate approval, replace an individual asset with commissioned or appropriately licensed artwork. No replacements are authorized by this checkpoint.

The earlier uploaded Victorian inspiration image `attached_assets/0_D38DA32C-878B-4697-8642-2562FF4EE4D2_1796195828561.png` is distinct from the ChatGPT-generated fallback and is not included in the candidate. Its own rights matter only if it is reused or redistributed; confirm that it was not a reference input to the generated image if relying on the output-rights assignment.

See `ASSET_PROVENANCE.md` for the detailed source evidence, confidence, OpenAI/Replit terms, and font licenses. This is not legal advice or commercial-use clearance.

## Profile-photo privacy and discussion limitations

### Profile photos: owner-only writes are not Circle-only visibility

- The checked-in baseline and candidate allow **any email-verified account** to read profile avatar/photo fields, not only fellow Circle members or Friends. The authenticated emulator test explicitly confirms that a verified nonmember can read the fictional member's photo while still being denied the private Circle.
- Owner-only photo upload/replacement/deletion, rejected cross-account writes, bounded JPEG uploads, preservation of legacy values, and hiding email-shaped display names are tested. These controls do not mean photos are private to the Circle.
- Legacy HTTPS photo references remain renderable. `referrerpolicy="no-referrer"` on Circle photo images suppresses the referrer but does not prevent an external image host from receiving a request/IP address. Existing inline images and externally hosted copies cannot be recalled from another reader's device by deleting the saved reference.
- Profile editing crops and compresses new uploads; do not describe that as a comprehensive content, metadata, or privacy audit. Private biography/reading-profile data have separate owner-only rules.
- **Decision required before release:** explicitly accept and communicate verified-reader-wide photo visibility and legacy external-image behavior, or authorize a separately reviewed privacy change. This checkpoint changes neither photo visibility nor Firebase rules.

### Replies and spoilers

- The integrated room supports flat discussion notes (up to 420 characters) and archive discussion/memory posts. It does **not** provide the prototype's per-note threaded replies.
- “SHARE WITHOUT SPOILERS” is a courtesy prompt, **not** a spoiler flag, conceal/reveal control, chapter-gated visibility rule, or content filter. Existing ritual `spoilerSafe` metadata is a separate feature and does not add spoiler controls to these discussion notes.
- Replies and spoiler controls are **not implemented or verified as available**. Releasing the current flat-discussion scope needs explicit acceptance of these limitations; otherwise they remain feature-scope blockers. Do not change the locked room design or introduce new data paths without approval.

### Existing Reader / Friends limitation

The inherited candidate has `FRIENDS_ACTIONS_ENABLED = false`: historical Friends code/data are preserved, but Friends reads/writes/actions are paused pending their separate rules review and approval. This checkpoint does not enable Friends or delete its data. Any release that leaves Friends or Friend Requests unavailable requires explicit user approval of that impact; successful Circle tests do not clear that separate gate.

## Backup, rules, and recovery requirements

No production data, live rules, or private backup was read, exported, imported, restored, or changed during this checkpoint. Emulator tests with fictional fixtures establish application compatibility, **not** production-backup recoverability.

Before a separately authorized release:

1. Retain a fresh, timestamped production RTDB rules export and relevant configuration snapshot privately. The earlier user-supplied export was compared previously; it does not establish what is live at a later release time. Do not redeploy or overwrite Firebase configuration during verification.
2. Obtain a complete recoverable RTDB data backup under the owner's private control. Record only non-sensitive evidence (capture date, source project confirmation, size/checksum, covered roots, access/storage controls, and restore outcome). Never attach reader records, credentials, signed links, or backup contents to this repository, PR, preview, or shared test fixture.
3. Verify the private backup in an owner-controlled, isolated non-production environment with networking restricted to emulators; do not restore it into production or the shared workspace. Check parse/import integrity and expected account/library/bookmark/arrangement/Circle/discussion/invitation roots, cross-record relationships, counts, and representative legacy records. Reconcile only intentionally absent roots; do not invent a successful restore.
4. RTDB exports do not include Firebase Authentication identities/provider settings. Inventory and protect the separately required Auth/configuration recovery material through the owner's authorized process; a database-only backup is not a full account-system recovery plan.
5. Record who can recover, an acceptable recovery point/time, the pre-change web revision/rules, and an approved rollback sequence. Restore exercises must never send emails or other external notifications.

The proposed Society rules remain local and unchanged. Candidate permission tests do not prove deployed rule coverage. Before any later rules deployment, compare the fresh live export against the candidate while preserving all existing roots; review the additive Society Room paths and the intentional optional queued-source validator extension on the existing `nextRead` record. Do not describe the candidate as literally append-only at every existing rule.

New Circle room data is scoped under `readerCirclesV2/$circleId/societyRoom`; existing account, collection, profile, invitation, and Circle data paths are retained. No production migration is performed or authorized.

## Release blockers and decisions

| Gate | State at this checkpoint | Required evidence / decision |
|---|---|---|
| Visual approval | **Satisfied and locked** | User's physical iPhone approval; no cosmetic work authorized. |
| Technical verification | See results below | Complete serial suite, authenticated journey, and isolated rules checks must pass. |
| Artwork rights | **Unresolved release gate** | Generation-time evidence/terms or permissions for the Society images, botanical derivative, and inherited Nook/shelf/binding/brand assets; retain all approved artwork unchanged. |
| Production backup recovery | **Not demonstrated** | Private recoverable backup and isolated restore evidence, including separate Auth/configuration recovery inventory. |
| Live rules compatibility | **Requires release-time confirmation** | Fresh live export/diff and explicit authorization for any future changes. No deployment is authorized by these tests. |
| Photo privacy | **Decision required** | Accept/disclose existing verified-reader-wide photo access and legacy external URLs, or authorize separate privacy work. |
| Replies/spoiler controls | **Decision required** | Accept flat discussion without these controls, or authorize separate functional work. |
| Friends availability | **Decision required** | Explicitly approve the temporary unavailable features or separately review/enable them. |
| Merge/rules deployment/publication | **Blocked pending final authorization** | Separate explicit user authorization; PR #31 stays draft. |

## Technical verification results

Checkpoint date: **2026-12-03 America/Los_Angeles / 2026-12-04 UTC**.
Earlier reports of 90/94, 91, or 93 passing tests are historical, not the final verification verdict.

| Check | Result / scope |
|---|---|
| Complete serial regression suite | **95 passed, 0 failed, 0 skipped, 0 cancelled**; `node --test --test-concurrency=1 tests/*.test.mjs` with the local profile-photo emulators running; exit 0, 173.38 seconds. |
| Authenticated Circle browser journey | **Passed**, real application with fictional verified owner/member/nonmember accounts against loopback-only Auth/RTDB emulators. |
| Library arrangement rules | **Passed**, fictional owner/nonowner records, legacy layouts, saved arrangements, and invalid-write rejection. |
| Society Room candidate rules | **Passed**, fictional member/nonmember/unverified/anonymous reads, self-only writes, Circle isolation, nomination/vote/queue validation, archive records, and owner-only meeting details. |
| Expanded navigation/masthead checks | **4/4 passed** at 375px and 390px, including the Lounge, Circle entry, all five main tabs, Library/Discovery, other subpages, and viewport-height changes. |
| Preview startup | Candidate preview restarted successfully; screenshot confirms its entrance loads at 390×844. The screenshot alone is not authenticated verification. |
| Source preservation | All artwork, HTML, room CSS/renderer, and checked-in Firebase rules/configuration match the approved visual checkpoint byte-for-byte; production Firebase configuration is untouched. |

### Resolved failures and test reliability

- The V4 source-identity assertion assumed only one candidate directory depth. The reference now resolves in both the original candidate and nested worktree layouts, still failing explicitly if the approved reference is missing.
- The profile-photo test requires local Auth/RTDB emulators at 19099/19000. It is run with that fixture, not skipped or redirected to production. `README.md` now documents the complete-suite command.
- The navigation fixture previously waited only for `showScreen` to exist. It now waits for the fictional account callback to complete before inserting its cards, preventing startup from clearing the test scene.
- A native dialog's queued `close` event can arrive after it has reopened. Cleanup now ignores that stale event while a current dialog is open; a normal close still clears the pending record and detaches listeners. A unit test and the authenticated archive-save flow exercise this case.
- Extended masthead assertions respect the existing Library architecture: its header is a stationary flex sibling outside the scrolling screen, not a `position: fixed` element. Tests verify measured stationarity rather than changing the approved CSS to satisfy an incorrect assertion.

### Counts, persistence, permissions, and existing records

The authenticated run verifies confirmed membership counts, exclusion of a forged per-user Circle index, pending invitations without premature membership, accepting invitations, creating a second Circle, and independent Circle content. It verifies bookmark saves in the database and visible shared/personal progress after a full page reload, plus a second member's self-only update without overwriting the owner's progress.

The same run covers reading-goal edits without deleting member check-ins, flat discussion creation, nomination/voting/draw without replacing the current read, completion/archive, explicit queued-read start, ratings/reflections/memories (including the stale-close regression), owner-only meeting creation, and member-only self-RSVP. Existing personal library/bookmark and Circle collection records are checked for preservation; the rules run also compares prior discussion and goal data. These are representative fictional legacy-compatibility fixtures, **not** an audit or restore of real production records.

The fixed Society masthead remains stationary on Lounge/Circle scroll and entry resets. The Nook safe-area checks retain its approved stationary treatment; Library/Discovery retain the external stationary header. The same leather dock stays fixed at the visible bottom across all five main tabs, Lounge/Circle, Library/Discovery, and tested subpages. Existing main-tab screens without a Society masthead are not redesigned to add one.

### Reproduction and evidence

Use the complete-suite, separate authenticated journey, and isolated rules commands in `README.md`, with the installed Firebase CLI/Java 21 and existing workspace test dependencies. Execute database tests serially within any shared namespace. The checkpoint used separate loopback-only emulator fixtures for profile photos, signed-in Circle flows, and rule tests.

For the approved visual source, SHA-256:

```text
society-circle-integration.css  4de999c335c166abb0cf3a4efd0ebe1d612bbb8294f71703a702f56d86f4a94a
society-circle-experience.mjs   f2e184183e0eb14c5631360f82338435ad22ff158b9fdec0092e76212b6be4f9
index.html                      5b26adf3d2e4dfce0eff0ba3c51d8fbddb3f9752b4a7614e92b00774f6871ba0
```

Candidate rules SHA-256 (unchanged, not deployed):
`7b554558d2872703d62e787fed8a0b8f0830e5b52d5196e5a98bcbc493f98962`.
Raw local Auth Emulator logs can contain fictional verification tokens; they are not attached to the PR or used as public release evidence.

## Rollback and preservation

- Before release: the candidate stays on its draft branch; rejecting it does not require any production rollback.
- After a future separately authorized web release: reverting the web changes must not delete Circle rooms, personal library records, profile photos, bookmarks, arrangements, discussions, invitations, or historical Friends data.
- If rules are separately approved later: preserve the fresh pre-deployment rules and privately verified backup first, and review whether reverting rules would temporarily deny access to new room records. Never delete those records as a shortcut.
- A bulk production data restore is not a web rollback. It can overwrite writes made after backup capture and requires its own explicit approval and reconciliation plan.
- No merge, Firebase rules deployment, publishing, or Wheel of Stories work is included in this checkpoint.
