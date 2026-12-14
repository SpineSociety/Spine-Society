# The Spine Society — Permanent Asset & Dependency Registry

**Policy:** Every image, texture, font, icon, sound, code-drawn visual layer, and third-party runtime dependency used by The Spine Society is tracked here for commercial release (web, Apple App Store, and Google Play). Assets with unidentified sources or unresolved commercial-use permissions must not ship in public commercial releases without owner-verified clearance or replacement.

This registry complements `ASSET_PROVENANCE.md` (which preserves the Society Lounge / Circle file-hash audit) and `CIRCLE-OF-FATE-ARTWORK-PROVENANCE.md`.

---

## 1. Living Nook Finalization & Layered 2.5D Environment Additions (December 14, 2026)

All atmosphere overlays, animated teacup steam, seasonal accents, and the notification bell are original CSS/SVG authored directly in this repository; live weather uses MET Norway under CC BY 4.0; and the Living Nook 2.5D layered environment uses the owner-supplied ChatGPT-generated antique English reading-room daytime and nighttime artwork (with both untouched originals retained in `assets/source/` and derived production WebP/PNG layers prepared locally via deterministic ImageMagick/Python processing — zero AI regeneration or third-party artwork).

| Asset / Dependency | Type | Source | Creation Date | Original Prompt | Licensing Terms | Modifications | Rights-Review Status |
|---|---|---|---|---|---|---|---|
| `assets/source/living-nook-english-reading-room-source.png` (`1448×1086`, 2.5 MB, SHA-256 `1062041583771b435696d3f0539bc5a15a8e378ed78c10f3752e228a131cfd45`) | Archival wide-room daytime source PNG | Owner-supplied approved Living Nook wide-room daytime artwork (`2B48DEFA-3084-4B7B-B76E-315E1398F5E2`) | Integrated 2026-12-14 | Owner-supplied wide-room antique English reading room (owner to retain original generation/session record prior to App Store / Google Play launch) | Subject to applicable provider Terms of Use at generation time (owner owns Output; retain generation record & verify no third-party reference inputs) | None — untouched original source retained | **Owner-supplied artwork — retain original generation record before commercial store launch** |
| `assets/source/living-nook-nighttime-source.png` (`1448×1086`, 2.4 MB, SHA-256 `570a4fb910cbcbc7b9c64d7a2101e2de6cd73ccc9f7e35076d2e1015bc2ee06b`) | Archival wide-room nighttime source PNG | Owner-supplied approved Living Nook wide-room nighttime artwork (`70F8D22B-D723-472B-8929-A8A1D086D68B`) | Integrated 2026-12-14 | Owner-supplied wide-room antique English reading room nighttime counterpart (owner to retain original generation/session record prior to App Store / Google Play launch) | Same as daytime source | None — untouched original source retained | **Owner-supplied artwork — retain original generation record before commercial store launch** |
| `assets/nook-living-room-final.webp` (`1448×1086`, 359 KB, SHA-256 `f7b8a7f216fe6bbd120d29abbb017c05cb22db5036eb870905d4417c04563315`) | Production wide-room daytime WebP base | Derived locally from `assets/source/living-nook-english-reading-room-source.png` | 2026-12-14 | Same as daytime source | Same as daytime source | Embedded static teacup steam cleanly removed above mug rim via deterministic local background sampling; metadata stripped and WebP-compressed (`-strip -quality 92 -define webp:method=6`); complete room, bookshelves, armchair, window, and open right-hand space preserved | **Derived from owner-supplied source (same rights status)** |
| `assets/nook-living-room-night.webp` (`1448×1086`, 356 KB, SHA-256 `27548e7bf3a8b9a920617896f99f4431912e321640dbbc097fea29cdc698acbe`) | Production wide-room nighttime WebP base | Derived locally from `assets/source/living-nook-nighttime-source.png` | 2026-12-14 | Same as nighttime source | Same as nighttime source | Aligned +1px horizontally to match daytime interior architecture at 0px shift; static teacup steam removed above mug rim via deterministic local processing; original photographic outdoor trees, midnight sky, moon, and stars preserved untouched; metadata stripped and WebP-compressed (`-strip -quality 92 -define webp:method=6`) | **Derived from owner-supplied source (same rights status)** |
| `assets/nook-night-sky-cover.webp` (`1448×1086`, 15 KB, SHA-256 `5515654fe6bb1a21b25725d50daa0b12ea2177c85aefdf5b8ee962d130acaa09`) | Soft upper-sky nighttime cloud cover | Derived locally from `assets/source/living-nook-nighttime-source.png` | 2026-12-14 | Same as nighttime source | Same as nighttime source | Softly feathered midnight-sky veil over only the upper moon and star pixels so cloudy/rainy/snowy/foggy nights hide moon/stars while keeping Clear Night 100% faithful and preserving outdoor tree silhouettes | **Derived from owner-supplied source (same rights status)** |
| `assets/nook-window-mask.png` (`1448×1086`, 48 KB, SHA-256 `e0a19af9fad582d8a10270b35473cb96257f399405c24cceb8bc7d5eb91cfd29`) | Full 8-bit alpha-channel window glass occlusion mask | Derived locally from continuous soft-alpha day/night segmentation plus architectural muntin guards on the aligned 1448×1086 wide-room pair | 2026-12-14 | N/A (algorithmic alpha mask) | Same as source artwork (geometric occlusion mask) | Encoded as full 256-level smooth-alpha `PNG32` with 0.9px Gaussian feather so Safari `-webkit-mask-image` and standard `mask-image` preserve fine curtain, lamp fringe, flower, vase, and wooden muntin edges cleanly | **Cleared / derived occlusion mask** |
| `living-nook-atmosphere.css` & `living-nook-ui.mjs` (sky tints, drifting clouds, rain, snow, fog, subtle room lighting, steady lamplight, animated SVG teacup steam) | Code-drawn CSS/SVG visual layers | Original code authored for The Spine Society | 2026-12-14 | N/A (hand-authored CSS/SVG) | Project-owned source code | Shared 1086×1448 coordinate system; GPU-composited `transform`/`opacity` animations; visibility pause & reduced-motion support | **Cleared** (original code) |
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
