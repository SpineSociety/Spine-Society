# iPhone Safari and Home Screen standalone foundation

This is the iOS-specific companion to `RESPONSIVE-FOUNDATION.md`. Regular iPhone Safari and the iOS Home Screen standalone version must use the same responsive foundation and preserve the same approved rooms, artwork, typography, spacing, navigation, scrolling, transitions, and interactions. Display-mode detection may support native safe-area behavior, but it must not create a second visual design.

## Layout requirements

- Use the shared visible-viewport height and safe-area values for viewport-sized surfaces. Update the visible height after `visualViewport` resize/scroll, orientation changes, page restoration, and visibility changes.
- Keep the shared navigation attached to the visible viewport and inside the appropriate safe area. Keep scrollable room content reachable above it.
- On phones, paint a room's wallpaper and panelling on the room shell (`#mainApp`), which never scrolls, and let only the inner screen scroll. Do not pin room artwork to the viewport with `position: fixed` or `background-attachment: fixed`: iOS Home Screen mode can size the viewport and the shell differently.
- Avoid exposed root backgrounds, black gaps, zoomed shells, layout shifts, horizontal overflow, and content behind the dock. Do not cover a gap with a filler color or extra spacing.
- Preserve each room’s approved colors, textures, proportions, artwork, and arrangement. Do not add display-mode-specific room redesigns or replace approved artwork with fills or gradients.
- Keep each room’s existing interaction and data behavior. Responsive work must not change Firebase rules, production data, or Reader records.

## Cover artwork

The entrance cover is one design drawn for two screen shapes: `Spine-Society-Cover.png` for full-height screens and `spine-society-cover-safari.jpg` for shorter ones, such as Safari with its toolbars showing. `index.html` chooses by viewport aspect ratio. Never choose by display mode.

## Asset updates

GitHub Pages currently serves the official entry HTML and static assets with a ten-minute cache lifetime. Versioned stylesheet and script URLs, plus the local-module import map, give updated code distinct cache URLs after the latest entry page is loaded.

- When app markup, styles, or JavaScript change, update `APP_ASSET_REVISION` in `responsive-foundation.js` and keep the revision query on both HTML entry pages in sync.
- Add every local module imported by `script.js` to `MODULE_ASSET_PATHS`. The source test compares this list with the actual local import graph.
- When replacing an image referenced by CSS, add the current revision to that image URL too; a stylesheet’s query does not version its nested `url()` assets.
- Do not add a service worker or cache signed-in responses, Firebase calls, or Reader data as part of responsive work.
- After publication, reload the Home Screen app while online. The entry HTML can remain in the browser’s existing cache for up to ten minutes.

## Required verification

- Comparing computed styles between a normal run and a spoofed standalone run proves nothing about iOS rendering: both use the same desktop layout engine. Check pixels, and force the shell and viewport to disagree, as `tests/dog-eared-stationary-room.test.mjs` does.
- Run `node --test --test-concurrency=1 tests/safari-standalone-rendering.test.mjs` to compare browser and standalone signals at 320, 375, 390, and 430 CSS pixels, with iPhone safe-area emulation.
- Run the relevant room-specific mobile, navigation, scrolling, and interaction regression suites with fictional local records.
- Confirm the complete local JavaScript import graph and all versioned styles load in the local browser tests.
- After a GitHub merge, verify the official Pages build reports the merge commit as built and request live CSS and runtime modules with a cache-busting query.
- Clearly state which behaviors still need a physical iPhone check. Chromium display-mode and safe-area emulation do not prove real iOS WebKit, browser-toolbar, keyboard, or Home Screen cache behavior.

## Physical iPhone checklist

Check each item in Safari and again from the Home Screen icon:

1. The entrance cover shows the whole book, and tapping it opens the app smoothly.
2. Dog-Eared Pages has no black gap above, below, or behind the dock, including after an elastic bounce at the top and bottom.
3. The dock stays above the home indicator while scrolling and while Safari's toolbars collapse and expand.
4. Opening and closing the keyboard on the account, search, and Reader screens leaves no shifted or zoomed layout.
5. Rotating the phone and returning from another app restores the layout.
6. After a release, reopening the Home Screen app shows the new version within about ten minutes.

The user has confirmed the shell-anchored Dog-Eared Pages correction passed physical iPhone Home Screen testing and is approved. That confirmation does not establish physical-device coverage for the other rooms or platforms.

Publish only through the official GitHub Pages site after checks pass. Do not publish Spine Society through Replit.
