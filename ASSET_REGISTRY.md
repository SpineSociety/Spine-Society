# The Spine Society — Permanent Asset & Dependency Registry

**Policy:** Every image, texture, font, icon, sound, code-drawn visual layer, and third-party runtime dependency used by The Spine Society is tracked here for commercial release (web, Apple App Store, and Google Play). Assets with unidentified sources or unresolved commercial-use permissions must not ship in public commercial releases without owner-verified clearance or replacement.

This registry complements `ASSET_PROVENANCE.md` (which preserves the Society Lounge / Circle file-hash audit) and `CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md`.

---

## 1. Living Nook Finalization Additions (December 14, 2026)

All atmosphere overlays, seasonal accents, and the notification bell are original CSS/SVG authored directly in this repository; live weather uses MET Norway under CC BY 4.0; and the finalized Living Nook background uses the owner-supplied antique English reading-room artwork (with the untouched original retained in `assets/source/` and a visually lossless WebP optimized for production).

| Asset / Dependency | Type | Source | Creation Date | Original Prompt | Licensing Terms | Modifications | Rights-Review Status |
|---|---|---|---|---|---|---|---|
| `assets/source/living-nook-english-reading-room-source.png` (`1086×1448`, 2.4 MB, SHA-256 `dafd5d0659544be520a56d564d7215eafd5b83bd7db763b6a59262848363ffd1`) | Archival source PNG | Owner-supplied finalized Living Nook artwork (`97622ED3-808D-4D7E-ABCA-5DD6DB77B724`) | Integrated 2026-12-14 | Owner-supplied (record creator/tool provenance if AI-generated prior to App Store / Google Play launch) | Owner-supplied; confirm commercial rights/provider grant before public store launch | None — untouched original source retained | **Owner-supplied — confirm commercial grant record before public store launch** |
| `assets/nook-living-room-final.webp` (`1086×1448`, 283 KB, SHA-256 `1a5e6f527cca248f02e7c928b2da13ea94ccaf3c3ffee4d21afe2fd7bc820c27`) | Production WebP background | Derived from `assets/source/living-nook-english-reading-room-source.png` | 2026-12-14 | Same as source | Same as source | Metadata stripped and WebP-compressed via ImageMagick (`-strip -quality 90 -define webp:method=6`); no visual redesign or cropping | **Derived from owner-supplied source (same rights status)** |
| `living-nook-atmosphere.css` (sky tints, sun/moon glow, drifting clouds, rain, snow, fog, room lighting, lamp glow) | Code-drawn CSS visual layers | Original code authored for The Spine Society | 2026-12-14 | N/A (hand-authored CSS) | Project-owned source code | Window/lamp alignment coordinates calibrated to `1086×1448` finalized room art | **Cleared** (original code) |
| `living-nook-ui.mjs` seasonal SVG accents (`winter-holidays` garland & wreath, `autumn` leaves & pumpkins, `halloween` jack-o'-lantern, `spring` blossom garland & vase) | Original inline SVG | Original vector markup authored for The Spine Society | 2026-12-14 | N/A (hand-authored SVG) | Project-owned source code | Positioned for the rectangular English window frame and sill | **Cleared** (original code) |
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

## 4. Finalized Living Nook Artwork & Alignment Reference

1. **Base room image:** `assets/nook-living-room-final.webp` (`1086×1448`, 3:4 aspect ratio, optimized from `assets/source/living-nook-english-reading-room-source.png`). Contains the warm antique English reading room, velvet wingback armchair, sheer linen curtain, rectangular multi-pane window, fringed brass lamp, and steaming vintage teacup on the side table — with no permanently embedded rain, snow, or holiday decorations.
2. **Window & lamp alignment variables** (`living-nook-atmosphere.css`):
   - `--nw-left: 55.5%`, `--nw-top: 0%`, `--nw-width: 44.5%`, `--nw-height: 54.5%`, `--nw-arch: 0%`
   - `--lamp-x: 85.5%`, `--lamp-y: 35%`
3. **My Collection shelf:** Simple, realistic walnut shelf focused on the Reader's actual books (no lanterns, globes, plants/ivy, letters, keys, or décor customization menus). The vintage steaming teacup remains naturally part of the supplied room artwork.
4. **Optional holiday art layers:** Hand-authored inline SVG accents in `living-nook-ui.mjs` (`DECOR`) aligned to the rectangular window frame and sill; disabled unless the Reader enables Holiday Themes in Reader Settings › Nook Atmosphere.
