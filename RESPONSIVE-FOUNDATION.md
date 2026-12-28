# Cross-Platform Responsive Foundation

This is the shared layout and release standard for the one Spine Society web app. It covers iPhone Safari, iOS Home Screen, Android Chrome, Android installed web app, Samsung Internet, tablets, and desktop browsers. The iOS-specific details remain in `IOS-SAFARI-STANDALONE-FOUNDATION.md`.

## Product and design boundaries

- Keep one app and one source of truth. Adapt layout to the device; do not create platform-specific room designs or native store packages.
- Preserve approved artwork, proportions, colors, typography, textures, movement, navigation, and functionality. Do not generate or substitute artwork as a responsive fix.
- Keep the approved Dog-Eared wallpaper and walnut panelling on one stationary app shell on phones; only its inner content scrolls. The physical iPhone Home Screen correction is approved.
- Do not change Firebase configuration, security rules, Reader records, or production data for compatibility work. Use local fictional records for interactive tests.
- Publish the public site only through the official GitHub Pages deployment. Do not publish it through Replit.

## Layout and interaction requirements

- Use the shared visible-viewport and safe-area values for surfaces that depend on the screen bounds. Re-measure after resize, browser toolbar changes, orientation changes, page restoration, and returning to the app.
- Keep navigation and fixed controls within safe areas. Keep page content and dialogs reachable above them.
- Keep the room shell stationary and scroll only the intended content container. Do not rely on matching computed styles between two runs as proof that a background stayed still.
- Prevent horizontal overflow, clipping, distorted artwork, accidental zoom, hidden controls, dead touch targets, and content behind navigation.
- Verify scroll, touch, pointer drag, menus, dialogs, keyboard-induced viewport shrink, and transitions. Use pixel checks for room seams and backgrounds where geometry alone cannot establish visual continuity.
- Preserve both empty and populated libraries and expanded bookshelf behavior.

## Android installation and updates

- `index.html` is the install entry point. Its manifest scope and start URL cover the complete app under the GitHub Pages project path.
- Use the browser's own install or “Add to Home screen” action. Do not add a custom install banner or automatic prompt without a separate product request.
- Reuse the existing Spine Society monogram for 180×180 Apple touch, 192×192, and 512×512 install icons. Do not create new artwork or distort the source image.
- Keep installation online-first. Do not add a service worker or cache signed-in responses, Firebase calls, or Reader data as part of responsive work.
- Version the manifest link, icons, stylesheet and script URLs, and local module import map together. GitHub Pages can cache entry HTML for up to ten minutes, so test updates from a fresh online launch after that window.
- Preserve the existing aspect-ratio-based entrance-cover selection; do not select a cover by platform or display mode.

## Browser and viewport coverage

Use the current stable browser versions available in the test environment. Record the actual engine and version; do not call viewport emulation a physical-device test.

The project should exercise these representative sizes and modes:

| Class | Representative CSS viewports |
|---|---|
| Phones | 320×700, 360×800, 375×812, 390×844, 412×915, 430×932 |
| Tablets | 768×1024 portrait, 1024×768 landscape, 820×1180 portrait, 1280×800 landscape |
| Desktop | 1280×800, 1366×768, 1440×900, 1920×1080 |

Run browser and installed-mode checks on phone sizes, tablet portrait and landscape, and desktop sizes. Include the entrance cover, Living Nook, My Collection, Dog-Eared Pages, Shelf of Fate, Circle of Fate, Society Lounge, Reflect, Reader/profile, authentication, and settings surfaces. Use the existing real-app local adapter and fictional test data rather than replacing the app with a screenshot fixture.

Run WebKit, Firefox, Chromium, and additional browser engines when they are actually available. If an engine or physical device is absent, name that limitation and leave it for the real-device plan; do not claim a pass based on a different engine.

## No-cost real-device plan

The current workspace has Chromium but no Android emulator, Android Debug Bridge, WebKit, Firefox, or Samsung Internet. Do not purchase or subscribe to a device-testing service without the user's approval.

When a volunteer device is available:

1. Record device model, OS version, browser name/version, display size, orientation, and how the app was installed.
2. On Android Chrome, open the official site and use the browser menu's install or Home Screen action. Repeat in Samsung Internet when available. Launch from the icon and confirm the app opens the main entry in its own window.
3. Check the cover, safe areas, navigation, and orientation changes. Check public rooms and populated or empty shelves only where they are accessible without signing in; use the local fictional-data suite for protected interactions.
4. Do not sign in to the public production site for device testing or modify production records. If authenticated device checks become necessary, arrange a dedicated non-production environment with fictional accounts first.
5. After a published revision, reopen online after the ten-minute HTML cache window and confirm that the installed app uses the new release and icons.
6. Capture screenshots and record each result. Report any actual-device mismatch separately from emulation findings.

This route uses a trusted volunteer device and screen sharing; it does not require a paid testing service. Authenticated interactions remain in the local fictional-data tests until a dedicated non-production environment is available.

## Release checks

- Run the responsive, room, navigation, interaction, and security regression suites that apply to changed code.
- Validate the browser-parsed manifest and each icon size; verify the project-path scope, start URL, and browser installability checks.
- Confirm the local module import map and every versioned resource use the release revision.
- After merging, verify the official Pages build references the merge commit and compare cache-busted live HTML, CSS, scripts, manifest, icons, and other changed assets to the tested source.
- Report tested engines and viewports, emulator versus physical checks, unavailable engines/devices, and the remaining no-cost real-device steps.
