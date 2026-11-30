# My Library integration assessment

## Scope and safety

This is an isolated candidate based on the checked-out Reader release source. The approved My Library prototype remains preserved in its separate preview/checkpoint. This work did not read or write live reader records, deploy rules, create a PR, merge, or publish. The candidate's Firebase tests use only a demo project and fictional records.

The checked-out source is not evidence of the current production database rules. A fresh production Rules-tab export and a reviewed release sequence are prerequisites before production use.

## Reuse and compatibility

- Reuse the approved V4 arrangement model and its shelf-layout helper byte-for-byte; an adapter maps its logical geometry to the candidate’s persisted format. The approved V4 drag thresholds and placement rules are retained in a DOM controller. No Phase 3M code is imported.
- Keep My Library as a full-page personal experience opened from Nook. `My Collection` and `Dog-Eared Pages` remain its two internal views. Stacks remains a separate main tab.
- Keep the existing `library` records and `shelfX` fields as-is. Existing books without an arrangement continue to use their current coordinates as the initial derived layout.
- The Nook miniature reads the same saved arrangement and displays its first occupied shelf, including horizontal stack direction, lean states, and saved positions. It does not write any position to a book record.
- The universal navigation, Living Nook, Reader, Reading Room, and profile/photo designs and behavior are not redesigned. The only Living Nook change is binding its miniature bookshelf to the saved arrangement, with orientation-aware miniature rendering.

## Candidate persistence format

New explicit arrangement saves go to `users/$uid/shelfArrangementV2`, separate from `users/$uid/library`.

The V2 record includes:

- `shelves`: ordered `shelf-N` keys with reader-provided names.
- `positions`: bounded slot keys mapping existing library book IDs to shelf ID, x-coordinate, orientation, optional stack ID, and explicit support identity for a lean.
- `stacks`: stack membership and original placements for safe separation.
- `bookSlots`: reverse index preventing duplicate book placement.
- `revision`, `schemaVersion`, `shelfWidth`, and `sourceLegacyRevision`.

The candidate reads V2 first, then V1, then derives from existing library coordinates. Loading does not migrate or save. V1 remains read-only and intact. A first save creates V2 in a separate transaction; deleted books are pruned only from the separate arrangement record on a later successful save. Existing book records and their metadata are never copied into the arrangement node.

## Legacy recovery and data safety

- If a saved V1 layout cannot satisfy V4 geometry, the candidate first shows the books in a read-only legacy view and offers a separate recovery review. Nothing is written merely by opening My Library.
- Recovery creates a proposed V2 copy. Unsupported legacy leaning relationships become upright in that copy; only books that actually conflict under V4 dimensions are repositioned, using the approved shelf placement helper. The review lists these changes before an explicit confirmation.
- A confirmed recovery writes V2 only. V1 and `library` records remain unchanged. The save is refused if the V1 source changes during review or if V2 already exists, preventing an older review from overwriting newer data.
- Unknown/corrupt layouts that cannot be parsed or validated remain untouched and require manual resolution; recovery does not guess. There is no bulk migration or automatic shelf compaction.
- The approved 300-book limit remains a documented cap. A future capacity increase needs a separately tested change to both client validation and Firebase rules.

## Rules and migration requirements

The candidate rules add a verified-owner-only V2 path and retain the existing V1 and library rules byte-for-byte. V2 rules reject unknown fields and node deletion, cap shelves/books, check names and coordinates, confirm referenced books belong to that account, and validate stack/support references. Exact geometry is checked by the reused client model because book dimensions are not stored in the existing library records.

The V1 revision is recorded on first V2 save. The candidate V2 rule compares that source revision during each V2 write; an older-client V1 change causes a stale save to be rejected instead of replacing either layout. Writes across V1 and V2 remain separate transactions, so production rollout still needs a coordinated client/rules sequence and monitoring for version mismatches.

Legacy V1 leaning positions may lack an explicit support ID. If current geometry resolves a valid support, the layout is retained. If not, the explicit recovery review converts only that unsupported lean to upright in the new V2 copy; the saved V1 record is retained unchanged. This avoids silently rewriting an unsupported layout.

## Remaining production gates

1. Review a fresh export of the live Firebase RTDB rules and confirm the V2 child path does not conflict with current rules.
2. Approve and apply the V2 rules before deploying any client that subscribes to the V2 path. Keep V1 readable during the compatibility window.
3. Test authenticated owner, other-reader, unverified, unauthenticated, deletion, malformed positions, support relationships, and migration cases against the exact approved rules.
4. Stage with fictional accounts, then verify real account isolation and old-client behavior before any broad release.
5. Confirm the Nook miniature and My Library layout on physical iPhone Safari after preview approval.

## Verification completed in this candidate

- Focused model, source, session, and browser tests pass; mobile flows cover 375px and 390px, approved arrangement interactions, save/reload, shelf naming, support-safe stacking, and Nook miniature position/orientation.
- The local Firebase Database Emulator tests passed with fictional data, including V1 compatibility, V2 owner access, named shelves, leaning support references, and stack limits.
- The integrated candidate is served by the existing private preview using a local Firebase Auth and Realtime Database emulator and a fictional verified account. No production Firebase project is configured.
- These checks do not establish physical iPhone Safari behavior or compatibility with a fresh production rules export. Both remain release gates.
