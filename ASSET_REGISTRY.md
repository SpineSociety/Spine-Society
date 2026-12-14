# The Spine Society — Permanent Asset & Dependency Registry

**Policy:** Every image, texture, font, icon, sound, code-drawn visual layer, and third-party runtime dependency used by The Spine Society is tracked here for commercial release (web, Apple App Store, and Google Play). Assets with unidentified sources or unresolved commercial-use permissions must not ship in public commercial releases without owner-verified clearance or replacement.

This registry complements `ASSET_PROVENANCE.md` (which preserves the Society Lounge / Circle file-hash audit) and `CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md`.

---

## 1. Living Nook Finalization Additions (December 14, 2026)

No AI-generated images or third-party raster assets were created or added for Living Nook Finalization. All new visual layers and icons are original CSS/SVG authored directly in this repository, and live weather uses MET Norway under CC BY 4.0.

| Asset / Dependency | Type | Source | Creation Date | Original Prompt | Licensing Terms | Modifications | Rights-Review Status |
|---|---|---|---|---|---|---|---|
| `living-nook-atmosphere.css` (sky tints, sun/moon glow, drifting clouds, rain, snow, fog, room lighting, lamp glow) | Code-drawn CSS visual layers | Original code authored for The Spine Society | 2026-12-14 | N/A (hand-authored CSS) | Project-owned source code | N/A | **Cleared** (original code; underlying room image remains tracked separately below) |
| `living-nook-ui.mjs` seasonal SVG accents (`winter-holidays` garland & wreath, `autumn` leaves & pumpkins, `halloween` jack-o'-lantern, `spring` blossom garland & vase) | Original inline SVG | Original vector markup authored for The Spine Society | 2026-12-14 | N/A (hand-authored SVG) | Project-owned source code | N/A | **Cleared** (original code) |
| `index.html` antique notification bell (`#nookNotificationBell` inline SVG) | Original inline SVG icon | Original vector markup authored for The Spine Society | 2026-12-14 | N/A (hand-authored SVG) | Project-owned source code | N/A | **Cleared** (original code) |
| MET Norway Locationforecast 2.0 Compact API (`https://api.met.no/weatherapi/locationforecast/2.0/compact`) | External weather data service | Norwegian Meteorological Institute (MET Norway) | Integrated 2026-12-14 | N/A | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) / [NLOD 2.0](https://api.met.no/doc/License) — commercial use permitted with attribution; free, no API key required. Must respect `Expires` header and avoid excessive polling. | Rounded 2-decimal coordinates only; in-app attribution link included in Reader Settings › Nook Atmosphere when Live Weather is enabled. | **Cleared for commercial use** (attribution displayed in UI; `Expires` header honored) |

---

## 2. Fonts & Runtime Dependencies

| Asset / Dependency | Type | Source | Licensing Terms | Rights-Review Status |
|---|---|---|---|---|
| Google Fonts: Cormorant Garamond, DM Sans, Courier Prime, Inter | Web fonts | Google Fonts / upstream OFL repositories | SIL Open Font License 1.1 (`OFL.txt` verified in `ASSET_PROVENANCE.md`) — commercial use permitted; retain license notices if bundled/self-hosted for mobile apps | **Cleared** (retain OFL notices when bundling) |
| Firebase JS SDK 10.12.2 (`firebase-app`, `firebase-auth`, `firebase-database`) | Client SDK | Google / Firebase (gstatic CDN) | Apache License 2.0 | **Cleared** |
| Cropper.js 1.6.2 (Reader profile photo editor) | Client library | Fengyuan Chen / Cropper.js | MIT License | **Cleared** |

---

## 3. Inherited Raster Artwork (Pre-existing in Repository — Unchanged)

These files predate Living Nook Finalization and were preserved unchanged to avoid breaking approved layouts. Their commercial-use rights remain **open release blockers** until replaced with owner-supplied cleared artwork or documented with verified license records.

| Asset Path | Used In | Known Origin | Rights-Review Status |
|---|---|---|---|
| `assets/nook-living-room-masthead-extended.png` | Living Nook stationary room background (1024×1304) | Pre-existing repository asset; no verified creator/license record in repo | **Unverified — replace with owner-supplied cleared artwork before commercial launch** |
| `assets/nook-living-room-continuous-v1.jpg`, `assets/nook-rainy-afternoon-raw.jpg`, `assets/nook-rainy-sanctuary-blend-final.jpg`, `assets/nook-antique-side-table-empty.jpg`, `assets/nook-built-in-walnut-empty.jpg` | Legacy/existing Nook art | Pre-existing repository assets; no verified creator/license record | **Unverified** |
| `assets/walnut-shelf-ledge.jpg`, `assets/alcove-binding-material.jpg`, `assets/alcove-cloth-binding-v2.jpg`, `assets/alcove-cinematic-leather-v1.jpg`, `assets/alcove-cinematic-cloth-v1.jpg`, `assets/alcove-cinematic-shelf-v1-trimmed.png`, `assets/alcove-cinematic-wall-v1.jpg`, `assets/alcove-wall-panel-v2.jpg`, `assets/library-architectural-walnut-v1.jpg` | My Collection / shelf textures | Pre-existing repository assets; no verified creator/license record | **Unverified** |
| `assets/spine-society-monogram-complete.png` | Brand emblem / shelf plaque | Pre-existing project brand art; no creation/assignment record in repo | **Unverified** (confirm owner/commission copyright) |
| `assets/society-lounge-intimate-english-club.jpg`, `assets/society-circle-overhead-walnut-table.jpg` | Society Lounge & Circle table | Replit image generation (see `ASSET_PROVENANCE.md`) | **Unverified** (Replit public terms do not expressly confirm commercial AI-image grant) |
| `assets/society-lounge-victorian-room.webp` | Society Lounge fallback | User-reported ChatGPT generation (see `ASSET_PROVENANCE.md`) | **Needs generation record** |
| `assets/society-shelf-botanical-wallpaper-seamless.jpg` | Society Shelf wallpaper | Derived from user upload `IMG_8685` (creator/license unknown) | **Unverified** |
| Circle of Fate / Shelf of Fate assets | Circle of Fate / Shelf of Fate | Tracked in `CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md` | **Tracked separately — open** |

---

## 4. Specification for Owner-Supplied Living Nook Artwork

When you supply commercially cleared replacement artwork for the Living Nook (e.g., from a verified commercial provider or commissioned illustrator), no layout rewrite is needed:

1. **Base room image:** Replace `assets/nook-living-room-masthead-extended.png` with a `1024×1304` (or same `1024:1304` aspect ratio) neutral/clear-window Victorian reading-room image (no animals). Using a neutral-glass base image (without baked-in raindrops) will make the live clear, partly cloudy, overcast, rain, snow, and fog window layers look even cleaner.
2. **Window & lamp alignment variables:** If the arched window or table lamp moves slightly in the replacement artwork, adjust only the seven percentage custom properties at the top of `living-nook-atmosphere.css`:
   - `--nw-left` (currently `28.15%`), `--nw-top` (currently `27.15%`), `--nw-width` (currently `30.37%`), `--nw-height` (currently `31.13%`), `--nw-arch` (currently `33.5%`)
   - `--lamp-x` (currently `44.8%`), `--lamp-y` (currently `57.6%`)
3. **My Collection decorative shelf slots:** Three non-obstructive, `pointer-events: none` slots are prepared on `.living-nook-bookshelf` in `index.html` and `living-nook-atmosphere.css`:
   - `.nook-shelf-decor-greenery` (`data-decor-slot="greenery"`, left edge)
   - `.nook-shelf-decor-lantern` (`data-decor-slot="lantern"`, inner right edge)
   - `.nook-shelf-decor-globe` (`data-decor-slot="globe"`, outer right edge)
   Assign transparent PNG/WebP `background-image` assets to those classes once commercially cleared artwork is supplied, and log each asset in Section 1 of this registry.
4. **Optional holiday art layers:** Replace or augment the inline SVG decorations in `living-nook-ui.mjs` (`DECOR`) with transparent PNG/WebP overlays aligned to the same `1024×1304` room canvas, and log each file in Section 1 of this registry with its provider, creation date, prompt, and license terms.
