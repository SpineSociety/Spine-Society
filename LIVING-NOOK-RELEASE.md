# Living Nook release candidate

## Source and scope

- Base: official GitHub Pages main `d482aeaf09e52a667494363cb48c1154ab1eb699`.
- Approved visual source: `RainyAfternoonNook.tsx` in the isolated
  `library-nook-rainy` prototype, including the continuous Library Crest.
- Production serves only real authenticated reader/library/circle records.
  Fictional records and Firebase replacements live in `tests/` and are injected
  only by the local test server; the public index never imports them.
- Welcome, Currently Reading, My Collection, Your Circles. Use existing
  profile-selected and In Progress books; carousel changes are local selection,
  not profile updates. Up to ten actual books fit on the Nook preview without
  stretching or filler; the remaining count follows the visible capacity.
- Existing Circle create/join/access handlers are retained inside a bounded
  native dialog. No new Circle backend, permissions, or claimed demo features.
- Existing five navigation destinations remain. Reading Room markup/styles,
  photo handling and private data protections are unchanged.
- Arrange uses the **arrangement** lifecycle token, not the independent library
  token. Transaction/revision/session checks, data format and geometry are unchanged.

## Checks

Run source/model/session/profile/rules checks and the actual-app local browser
flows in `tests/living-nook-mobile.test.mjs`. These load the real HTML, scripts,
routes and CSS with a deterministic local Firebase adapter, not the old static
screenshot fixture. The browser blocks remote hosts. Test 375×812 and 390×844,
empty/one/many records, scroll, Circle dialogs, shelf preview counts, original
Reader navigation, logout cleanup, and arrangement save/reload.

Passing simulated browser checks are not proof of physical iPhone Safari.
After the official Pages release, check the same scroll/navigation journey on a
physical iPhone without changing existing data.

## Firebase and rollout

No rules publish, schema migration or production data edit is part of this
release. The checked-in rules file stays byte-identical:
`a21a0362756290853c9e36c08024d63f6e8fc7c57258e315a98a9ed707d303c4`.
This hash is **not** an assertion about currently deployed Firebase rules.
Compare a fresh production rules export before any separately approved rules
publish. Existing permissions may still reject an arrangement save; show the
existing explicit error rather than claiming success.

Use a dedicated PR to main, never merge unrelated PR #1 or Phase 3M. GitHub Pages
builds automatically from main/root. No separate Replit publication.
If a release regression appears, revert only this PR through the normal review
flow; no library/profile/arrangement records need migration or deletion.

## Future Living Nook roadmap — not implemented here

Keep the permanent room architecture and optional, independently controlled
live weather/animations, morning/afternoon/sunset/night lighting, seasons and
holiday decorations. Ambient sound stays off by default. Weather must not
require precise GPS. Future effects require reduced-motion support, mobile
performance budgets and a complete static fallback; no weather APIs,
permissions, preferences schema or automation are introduced by this release.
