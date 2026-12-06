# Final Society Lounge release checkpoint

## Physical iPhone acceptance after PR #36 — 2026-12-06

**Circle entry and visual acceptance: PASSED, user-confirmed.** On the official published website, the user's existing Circle opened on a physical iPhone. The user's profile photo and membership appeared, and the approved sections rendered. The stationary navigation, masthead, artwork, and overall design were preserved. This acceptance covers Circle entry and visual preservation only; it does not mark annual-goal access or all Circle functionality as verified.

## Annual-goal permission issue — UNRESOLVED

The annual reading goal still shows the temporary unavailable message after PR #36. The previously reported production `PERMISSION_DENIED` for `readerCirclesV2/{circleId}/societyRoom/annualGoals/{year}` therefore remains unresolved. The application requests the individual year record, not the entire `annualGoals` collection. The supplied production export and tested candidate have identical `annualGoals` rule subtrees; local emulator checks allowed owner/member reads of existing and absent year records and denied outsider reads. The production denial has not been reproduced locally, so its Firebase-side cause remains unknown.

The application-side correction keeps the Circle open when this optional read fails and presents an unavailable state with retry rather than treating the goal as empty. It does not resolve the underlying Firebase permission denial. The live `society-room-members` listener remains access-critical, and production memberships, rules, and data are unchanged.

The temporary privacy-safe diagnostics remain in the official GitHub Pages application, disabled by default and activated only with `?circleDiagnostics=1`. Keep them opt-in until the annual-goal permission issue is resolved and the remaining functional verification is completed. They report only an allowlisted operation, error code, and static path pattern; do not add personal identifiers, tokens, Circle IDs, or reader data.

PR #36 was merged and published through the official GitHub Pages site at commit `3c044c1d77bbc732373aa2730ad325942a544ee5`. No Firebase rules, production data, reader records, approved design, or artwork were changed. The iPhone acceptance does not clear the separate commercial-release requirements.

## Decision summary

**Visual design: FINAL AND LOCKED. Public beta release: AUTHORIZED. Commercial launch: NOT authorized by this beta approval.**

The user approved the corrected integrated Society Lounge and individual Reading Circle after physical iPhone testing. No further cosmetic changes, artwork modifications, or artwork replacements are authorized. The visual baseline is the corrected candidate at `fb77b32cbafe56b6fcd17baea77f596fc17ebbbb`. This checkpoint changes no HTML, room CSS, room-rendering markup, or artwork.

On 2026-12-04, the user authorized merging PR #31 and publishing it through the existing official GitHub Pages site for a friends-and-family beta. The site remains public, existing email and Google account creation/sign-in remain available, and access is not restricted to invitees. The user specifically authorized preserving current profile-photo visibility and all existing account permissions. This beta authorization does not clear artwork rights, prove backup recovery, or complete the broader privacy/commercial-release audit; those remain open for later review. Do not publish through Replit, change Firebase rules/configuration, migrate data, or replace/modify approved artwork.

**Release candidate:** `agent/society-circle-followup-2026`, based on `53eb49347c6f0addf1a14d096a85b1a50d35174b`. **PR #31:** https://github.com/SpineSociety/Spine-Society/pull/31. Earlier PR #30/test reports describe the predecessor and are not the current release decision. This checkpoint preserves the existing public GitHub Pages release path; it does not authorize an official commercial launch.

PR #36's focused application correction makes secondary Society Room and archive reads nonfatal to Circle entry while retaining the access-critical membership listener. It preserves the approved visual design and leaves the production annual-goal denial unresolved.

**The Wheel of Stories is not started by this checkpoint.** This record documents the Circle acceptance and unresolved annual-goal issue only.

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

### Future improvements: replies and spoilers

- The integrated room supports flat discussion notes (up to 420 characters) and archive discussion/memory posts. It does **not** provide the prototype's per-note threaded replies.
- “SHARE WITHOUT SPOILERS” is a courtesy prompt, **not** a spoiler flag, conceal/reveal control, chapter-gated visibility rule, or content filter. Existing ritual `spoilerSafe` metadata is a separate feature and does not add spoiler controls to these discussion notes.
- Replies and spoiler controls are **not implemented** and are explicitly deferred as future improvements, not blockers for this release. Do not change the locked room design or introduce new data paths for them in this release.

### Existing Reader / Friends limitation

Friends and Friend Requests remain paused for this release. Their existing source and historical data are preserved; this release does not restore the actions, migrate their data, or delete it. Treat Friends as explicitly deferred follow-up work, not as a Society Lounge/Circle publication blocker.

## Backup, rules, and recovery requirements

No production data, live rules, or private backup was read, exported, imported, restored, or changed during this checkpoint. Emulator tests with fictional fixtures establish application compatibility, **not** production-backup recoverability.

### Obtain the current rules without changing them

1. Sign in to the Firebase Console and select the production Firebase project and the exact Realtime Database instance used by the published app.
2. Open **Databases & Storage → Realtime Database → Rules**. Copy the complete rules document shown for the deployed instance and record the date/time, project, and database instance name separately. This is a rules snapshot, not a data export.
3. Do not edit the rules or click **Publish**. If the page indicates unpublished edits or you cannot distinguish the deployed version from a draft, stop and ask the project owner before proceeding.
4. Keep the snapshot out of GitHub. It contains rules/configuration, not reader data; provide it only through a private channel or compare it locally. Do not include access tokens or credentials.

### Structural comparison of the current production rules

On 2026-12-03 America/Los_Angeles / 2026-12-04 UTC, the owner supplied the complete current production Rules JSON directly from Firebase Console. A structural JSON comparison against the exact tested candidate (`rules/reader-release-1-2-society-room-candidate.json`, SHA-256 `7b554558d2872703d62e787fed8a0b8f0830e5b52d5196e5a98bcbc493f98962`) found an **exact match**; formatting and object-key order do not affect the comparison. The production document includes the full `readerCirclesV2["$clubId"].societyRoom` subtree and the candidate's `nextRead[".validate"]`, including the optional `startedAt` number check and the `sourceSocietyNominationId` selection-reference check. No structural differences were found.

**Release effect: Firebase rules compatibility is satisfied. No additional Firebase rules deployment is necessary.** The earlier file `Firebase_rules_1796333101866.txt` (68,543 bytes; SHA-256 `56711c5769bc3289ae8fed74a51e734d0ade29370adb44ce98f2e2379f5f78ff`) was an older snapshot and is superseded by the complete current JSON the owner supplied. Do not use that stale attachment as the production-rules baseline.

No rules, Firebase configuration, or application code were changed, and no tests were rerun for this comparison. The Society candidate rules remain unchanged and PR #31 itself changes no Firebase rules/configuration. This finding satisfies the rules-compatibility gate; it does not authorize a merge, publish, or any future rules change.

Official console guidance: [Firebase Realtime Database data export](https://firebase.google.com/docs/database/manage-data-console) (Data tab) and [Firebase Security Rules management](https://firebase.google.com/docs/rules/manage-deploy). For a rules snapshot, use the **Rules** tab, not the Data-tab JSON export.

### Verify the private backup on the owner's computer

The simplest private recovery check keeps the raw database file on the owner's own encrypted computer, outside synced folders, Replit, GitHub, and shared workspaces:

1. In Firebase Console, open **Databases & Storage → Realtime Database → Data**, select the database root, then use **⋮ → Export JSON**. Firebase documents this console export in [View and edit Realtime Database data](https://firebase.google.com/docs/database/manage-data-console). The download contains private reader data; keep it local and restrict file permissions.
2. On that same computer, start only the Realtime Database Emulator bound to `127.0.0.1`, using a demo-only project ID beginning `demo-` (for example `demo-society-backup`). Do not start the app, use production credentials, or point any command at the live database.
3. Restore the private JSON into the emulator's local root endpoint—not a Firebase URL—using the emulator's local REST interface. For the default emulator port:

   ```sh
   curl --fail --silent --show-error -X PUT \
     'http://127.0.0.1:9000/.json?ns=demo-society-backup' \
     --data-binary @"/path/on/this-computer/private-reader-backup.json" \
     -o /dev/null
   ```

   The demo project ID, loopback address, and local port are safety boundaries. Stop if the command does not target `127.0.0.1` or any real Firebase project. Do not paste the backup contents into a terminal command or log.
4. Verify locally that import returned success, the expected top-level roots and representative account/library/bookmark/arrangement/Circle records exist, and counts/relationships are plausible. Keep the comparison output local; share only the backup date, database identifier (redacted if desired), local checksum, approximate size, and pass/fail result—not records, emails, names, photos, tokens, or the JSON file.
5. Delete temporary working copies securely when the recovery check is complete, while retaining the owner's encrypted backup under the owner's retention policy.

Realtime Database data export does not include Firebase Authentication users, identity-provider settings, or recovery credentials. Record the owner's separate Auth recovery route; do not export or send credentials, refresh tokens, or account dumps to this workspace. A database-only restore is not a complete sign-in recovery test.

Before a later commercial launch, record who can recover, an acceptable recovery point/time, the pre-change web revision/rules, and an approved rollback sequence. Restore exercises must never send emails or other external notifications. The user has explicitly deferred this audit for the beta; recovery is not demonstrated or marked complete.

The proposed Society rules remain local and unchanged; the current production Rules JSON was structurally confirmed to match them. No rules deployment is needed for this release. If production rules are changed later, take a new Rules-tab snapshot and compare it with the reviewed candidate before any separate deployment decision. The `nextRead` validator extension remains an intentional change within the candidate, not a claim that the candidate is literally append-only at every existing rule.

New Circle room data is scoped under `readerCirclesV2/$circleId/societyRoom`; existing account, collection, profile, invitation, and Circle data paths are retained. No production migration is performed or authorized.

## Beta release decision and remaining commercial-release requirements

| Gate | State at this checkpoint | Required evidence / decision |
|---|---|---|
| Visual approval | **Satisfied and locked** | User's physical iPhone approval; no cosmetic work authorized. |
| Technical verification | **Circle entry and visual acceptance passed on iPhone; annual goal unresolved** | The user confirmed access, profile photo, membership, approved sections, navigation, masthead, artwork, and design. Remaining functional verification is separate and still required before commercial release. |
| Public beta access | **Authorized as-is** | GitHub Pages is publicly accessible and the existing email/Google sign-up flow remains open. Friends-and-family is the intended audience, not a technical access boundary. |
| Artwork rights | **Unresolved; deferred commercial audit** | Generation-time evidence/terms or permissions for the Society images, botanical derivative, and inherited Nook/shelf/binding/brand assets. Beta authorization is not commercial-use clearance. |
| Production backup recovery | **Not demonstrated; deferred commercial audit** | A privately held recoverable backup and isolated restore, including separate Auth/configuration recovery inventory, remain outstanding. |
| Live rules compatibility | **Satisfied** | Owner-provided current production Rules JSON structurally matches the tested candidate; no additional Firebase deployment is required. |
| Photo privacy | **Current behavior accepted for beta; audit open** | Preserve verified-reader-wide photo visibility and legacy external URL behavior. Comprehensive privacy review remains for commercial release. |
| Merge/publication | **Completed for beta** | PRs #31, #32, and #36 are merged and the official GitHub Pages site is live. Do not publish through Replit or deploy Firebase rules. |

## One owner checklist

- [x] **Artwork provenance investigation:** reviewed saved prompts/history, design checkpoints, provenance registers, Git history, image metadata, and copy hashes. Origins and evidence limits are recorded in `ASSET_PROVENANCE.md`; file identity does not establish commercial rights.
- [ ] **Rights evidence:** provide/confirm the following:
  - Society art: `assets/society-lounge-victorian-room.webp`, `assets/society-lounge-intimate-english-club.jpg`, `assets/society-circle-overhead-walnut-table.jpg`, `assets/society-shelf-botanical-wallpaper-seamless.jpg`.
  - Reused shelf/binding/brand: `assets/walnut-shelf-ledge.jpg`, `assets/alcove-binding-material.jpg`, `assets/alcove-cloth-binding-v2.jpg`, `assets/alcove-cinematic-leather-v1.jpg`, `assets/spine-society-monogram-complete.png`, `public/images/library-realism/spine-society-official-emblem.png`.
  - Existing Nook/library art: `assets/nook-living-room-continuous-v1.jpg`, `assets/nook-living-room-masthead-extended.png`, `assets/nook-rainy-afternoon-raw.jpg`, `assets/nook-rainy-sanctuary-blend-final.jpg`, `assets/alcove-cinematic-cloth-v1.jpg`, `assets/alcove-cinematic-shelf-v1-trimmed.png`, `assets/alcove-cinematic-wall-v1.jpg`, `assets/alcove-wall-panel-v2.jpg`, `assets/library-architectural-walnut-v1.jpg`, `assets/nook-antique-side-table-empty.jpg`, and `assets/nook-built-in-walnut-empty.jpg`.

  - Replit Lounge hero: the generation origin is user-reported, but the original job/prompt is not in the workspace. Provide its generation record and applicable commercial-use terms, or written confirmation from Replit for the service/account at generation time; confirm whether any third-party reference was used.
  - Replit Round Table: its December 2, 2026 text-prompt origin and no-external-reference note are recorded in the design checkpoint and confirmed by the user. Provide/confirm the applicable commercial-use terms for that generation.
  - ChatGPT Victorian fallback: provide the original conversation/output record to map this exact file to the generated output, the generation date/terms, and confirmation of whether any third-party reference/input was used.
  - Botanical wallpaper: identify the original creator/source and provide ownership or license/permission covering commercial use and the seamless derivative. The supplied upload and prototype copy match byte-for-byte; that does not establish who created it.
  - Reused shelf, binding, Nook, and Society-brand assets listed above: provide the source/creator and commercial-use license, commission, or prior written permission for each. The retained register found no matching receipt or creation log.
  - The Victorian inspiration upload is not in the candidate. Its rights are only needed if it was used as a third-party input to the Victorian output or is later reused/distributed.
  - Cormorant Garamond, DM Sans, Courier Prime, and Inter are covered by the recorded SIL Open Font License 1.1; no owner evidence is currently needed for those fonts. Circle portraits are inline SVG/CSS, not separate image files.

- [x] **Live rules:** current production Rules JSON structurally matches the tested candidate; no additional Firebase deployment is required.
- [x] **Physical iPhone Circle entry and visual acceptance:** existing Circle access, profile photo, membership, approved sections, navigation, masthead, artwork, and overall design confirmed by the user after PR #36.
- [ ] **Annual-goal permission:** production `PERMISSION_DENIED` remains unresolved. Keep the unavailable state and opt-in diagnostics; investigate separately without changing Firebase rules or production data without authorization.
- [ ] **Remaining Circle functionality:** verify separately before commercial release; the physical iPhone acceptance above does not mark every interaction as tested.
- [ ] **Commercial artwork audit:** the exact assets and required evidence are listed above. Keep this open; do not treat beta authorization as rights clearance or modify/replace approved artwork.
- [ ] **Commercial backup recovery:** private export/restore and separate Auth/provider recovery remain unverified and are deferred until the commercial-release audit.
- [x] **Beta photo decision:** retain current verified-reader-wide visibility and legacy external-image behavior. This accepts the current behavior for beta only; the comprehensive privacy audit remains open.
- [x] **Beta publication and iPhone acceptance:** PRs #31, #32, and #36 were published through the public GitHub Pages site, and the user confirmed physical iPhone Circle entry and visual preservation. Existing public registration and account permissions remain unchanged. Do not publish through Replit or deploy Firebase rules.

Friends remain paused/deferred, and threaded replies/spoiler controls are future improvements—not checklist items or publication blockers. No data migration is planned.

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

- This beta release changes the website only. No Firebase rules deployment, account migration, or production data migration is authorized or required by PR #31.
- Reverting the web changes must not delete Circle rooms, personal library records, profile photos, bookmarks, arrangements, discussions, invitations, or historical Friends data.
- If rules are separately approved later: preserve the fresh pre-deployment rules and privately verified backup first, and review whether reverting rules would temporarily deny access to new room records. Never delete those records as a shortcut.
- A bulk production data restore is not a web rollback. It can overwrite writes made after backup capture and requires its own explicit approval and reconciliation plan.
- This beta authorization does not close the artwork, backup-recovery, or comprehensive privacy audit for a later commercial release. Begin The Wheel of Stories only after the Pages beta is verified live.
