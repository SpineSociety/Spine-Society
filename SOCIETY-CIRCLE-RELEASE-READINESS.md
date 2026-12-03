# Society Lounge release readiness

## Decision summary

**Candidate status: preserved, isolated, and not yet ready for commercial publication.** The approved design and artwork remain unchanged. The Society Circle integration is based on `origin/main` at `857426016539c5d6e7909fbab72b7941c266b9c3`; the tested candidate is on `agent/society-circle-integration-candidate`. Draft PR #30 is open for review: https://github.com/SpineSociety/Spine-Society/pull/30. It has not been marked ready, merged, or published. No production Firebase access, rules deployment, or migration occurred.

The new feature assets are separated from the images already present in the main baseline below. “Present in main” means present in the local `origin/main` commit above; it does not by itself prove a live page served each file or clear its commercial rights.

## Society-specific asset rights

### Newly introduced by the Society candidate

These are the only image files added relative to the baseline. None has been modified during this review.

| Candidate asset | Recovered origin | Commercial-use status | Practical path |
|---|---|---|---|
| `assets/society-lounge-victorian-room.webp` | The user recovered that the original Victorian Society Lounge concept images were generated through ChatGPT for The Spine Society. This is the identified Victorian fallback; its exact mapping to the original conversation is not independently recorded in the workspace. | OpenAI’s current Terms assign the user rights in applicable Output, subject to applicable law, and do not extend that assignment to third-party output. The current terms help establish ownership of the generated image but do not prove this file’s exact output mapping, third-party reference/input rights, or the terms in force at generation time. | If the conversation is unavailable, treat this as an ownership/inputs risk for review; retain it unchanged while deciding whether to accept that risk or approve a separately sourced replacement. |
| `assets/society-lounge-intimate-english-club.jpg` | The user recovered that it was generated through Replit during prototype development. The original generation job is not in the candidate. | Replit’s image-generation guidance says images are created for the user’s use. Replit’s current public Terms and documentation do not expressly settle commercial rights in generated image outputs. | Confirm the applicable terms for the account/service at generation time. If confirmation cannot be obtained, keep publication blocked or approve a documented replacement. |
| `assets/society-circle-overhead-walnut-table.jpg` | Replit-generated for this prototype, recorded in the approved design checkpoint and confirmed by the user; the checkpoint records that no external image or third-party reference was supplied. | Replit’s current public materials do not expressly establish commercial-use rights for AI-generated outputs. | Retain the checkpoint/prompt record and confirm the applicable generation-time terms. Otherwise keep publication blocked or approve a documented replacement. |
| `assets/society-shelf-botanical-wallpaper-seamless.jpg` | A seam-corrected derivative of the botanical wallpaper supplied during design. The original is not bundled in the candidate. | The source creator and license remain unknown; the derivative inherits those unresolved rights. | Identify the source and obtain permission for commercial use and the derivative. If unavailable, keep the approved image unchanged and decide separately whether to authorize a licensed replacement. |

### Previously present in the main baseline

The following 24 image files were already present at `origin/main` and are unchanged in this candidate:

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

## Technical and functionality readiness

### Checks that passed

- **7 Society Circle checks:** shared-progress calculation, bookmark normalization and current-read scoping, safe rendering, circle identifier preservation, 375/390px browser layout, nomination dialog, and candidate rules-diff scope.
- **Local Auth and Realtime Database Emulators:** authenticated owner, member, and nonmember browser sessions passed end to end with fictional accounts. Covered private Circle entry, shared progress, own-bookmark updates, discussion, nominations, votes, deferred draw, archive ratings/reflections/memories, owner-only meeting creation, member RSVP, and preservation of existing personal and Circle data. No production database or rules were accessed.
- **Candidate Rules Emulator:** proposed rules passed with fictional Circle data. Expected denials confirmed rejected nonmember, unverified, cross-member, duplicate/invalid, and unauthorized writes.
- **25 existing-room regressions:** Nook mobile layout and scrolling, safe areas, universal fixed navigation, and My Library compatibility passed at the tested mobile widths.
- Existing integration checks documented in `SOCIETY-CIRCLE-INTEGRATION.md` also cover the Discovery Room and its 0/8/40-book layouts.
- **iPhone candidate preview:** the HTTPS development route was confirmed to load the real candidate code with an in-memory fictional Firebase adapter. The Nook-to-Lounge-to-Circle flow and bookmark dialog opened in a mobile browser. This does not replace physical Safari verification.

### Still needed before any release

1. Physically verify the integrated Circle flow in **iPhone Safari**. Chromium mobile tests do not establish Safari behavior.
2. Immediately before any rules deployment or release, obtain a fresh read-only Firebase Rules export and backup and compare it with the candidate. The user-supplied export was reviewed, but it is not a current live Rules-tab export.
3. Resolve the commercial-use rights for the new Society-specific artwork listed above. No artwork has been changed.

## Current production evidence

- A fresh remote read confirmed GitHub `main` at `857426016539c5d6e7909fbab72b7941c266b9c3`, the same baseline as this candidate.
- GitHub Pages reports a successful latest build at that same commit. The official page responds successfully at `https://spinesociety.github.io/Spine-Society/`.
- The user-supplied Firebase Rules export is structurally identical to `rules/reader-release-1-1-2-rtdb-rules.json`. It includes `readerCirclesV2` but no `societyRoom` branch. The proposed `reader-release-1-2-society-room-candidate.json` adds the isolated Circle Room paths and queued-source validation; it has not been deployed.
- Quickest practical rights path: request one written commercial-use clarification from Replit for the Lounge hero and Round Table outputs; establish the botanical wallpaper's source and permission; retain the ChatGPT output/session or confirm the terms applicable when the Victorian fallback was generated; and check source, license, or prior approval records for the inherited shelf, binding, Nook, and Society emblem files. If unresolved, keep the approved artwork intact and hold publication until a separate replacement decision is approved.

No database migration is planned. New Circle data remains additive and Circle-scoped below `readerCirclesV2/$circleId/societyRoom`; existing account, collection, profile, invitation, and Circle paths are retained. The full proposed rules are `rules/reader-release-1-2-society-room-candidate.json` (SHA-256 `7b554558d2872703d62e787fed8a0b8f0830e5b52d5196e5a98bcbc493f98962`). They have not been deployed.

## Rollback and saved checkpoint

- Rejecting this candidate: restore the local branch/tag checkpoint; do not alter `main`.
- After any future approved website release: revert the web commit. Do not delete `societyRoom` reader data.
- If rules are ever separately approved for deployment: retain the fresh live export first; any rollback must use that reviewed export and must not delete reader data.

The original checkpoint remains available as `society-circle-release-candidate-v1`. The completed emulator-test candidate is saved locally as `society-circle-release-candidate-v2` with an archive under `generated-artifacts/society-circle-release-candidate-v2/`; the original v1 checkpoint remains unchanged. The proposed rules and all approved art remain isolated from production.
