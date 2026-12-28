# Asset registry: Dog-Eared Pages room

Artwork the room loads. Complements `ASSET_PROVENANCE.md`. A visual approval is not commercial-use clearance.

## ChatGPT-generated artwork

- **Provider:** OpenAI ChatGPT, through the project owner's own account (as stated by the owner).
- **Received:** 2026-12-26. Generation date, ChatGPT plan and image model were not supplied.
- **Prompts:** the agent supplied suggested prompts for six assets (damask wallpaper; crown with blank medallion; column; shelf edge and base; wainscoting; aged-brass picture lamp). The owner returned two files, so the exact prompts and reference inputs actually used are **not on record**. Owner to save the ChatGPT conversation.
- **Terms:** [OpenAI Terms of Use](https://openai.com/policies/terms-of-use/) (effective 2026-01-01, checked 2026-12-26) for individual accounts: as between the user and OpenAI, and to the extent permitted by law, the user owns Output. Output may not be unique, and this does not guarantee non-infringement or copyright protection.
- **Rights status:** source declared by the owner; final rights sign-off is the owner's.
- **Processing:** no generation or repainting. Reproducible from the archived uploads with `tools/build-dog-eared-art.sh` (ImageMagick).

### Source files (privately archived)

The untouched high-resolution uploads are kept by the project owner outside this repository and are not published.

| Archived file | Contents | SHA-256 |
|---|---|---|
| `chatgpt-damask-upload.png` | Wallpaper, 1254×1254 | `92ddf15821a333e2a247b20368608b064253ccb121d7ab2f69d56bc7ed7fd01c` |
| `chatgpt-walnut-set-upload.png` | Crown, column, two mouldings, panelling and lamp on one 1536×1024 sheet | `64bfa44c357a0ea4d919ae1c354e9e5e487cb476fcb4a0c332b7727c76454321` |

### Files the room loads

| File | Use and processing | SHA-256 |
|---|---|---|
| `assets/dog-eared-room/damask-wallpaper.webp` | Wallpaper. Wallpaper upload resized to 900×900, WebP quality 84. A dark gradient is applied over it in CSS. | `ca47f1932d64772fd12532f33f48e961a6ee152d60de52148742b6c7ba05e170` |
| `assets/dog-eared-room/walnut-crown.webp` | Crown. Walnut sheet: speckle alpha removed, cropped, WebP | `89835168da3b7e42a1a2d9d58edcb4af4cceb3d9bd08204eac81bdb14978fb17` |
| `assets/dog-eared-room/walnut-column-capital.webp` | Column top. Walnut sheet: speckle alpha removed, cropped, WebP | `3f05df5ed336692e50cc417b4f8112998428161d9f680d75fdeeff0462afdcf6` |
| `assets/dog-eared-room/walnut-column-shaft.webp` | Column shaft. Walnut sheet: speckle alpha removed, cropped, WebP; neighbouring pieces masked out. Stretched vertically in CSS. | `fff34ee7e5d9477d221cefde6acbe0d6ba9c5f4541ff17695dba73d47d518fcc` |
| `assets/dog-eared-room/walnut-column-foot.webp` | Column foot. Walnut sheet: speckle alpha removed, cropped, WebP; neighbouring pieces masked out | `48d07eff734eae2e70d040a6a14f29cad4558b30260cd922e611e0044dab0ed9` |
| `assets/dog-eared-room/walnut-shelf-front.webp` | Shelf edges. Walnut sheet: speckle alpha removed, cropped, WebP. Middle stretched in CSS. | `14c95b61bdc9d7c529e27e1ce85950ead4d6ce8b27bdf3f9a148a916c81cc858` |
| `assets/dog-eared-room/walnut-plinth.webp` | Finished bookcase base, restored unchanged from the published PR #42 artwork. | `227e5a30985bf34cb243300533b160d5ef496ce480284c31d9a177fd2ae99af8` |
| `assets/dog-eared-room/walnut-wainscoting.webp` | Wall panelling with its own chair rail and bottom board. Walnut sheet: speckle alpha removed, cropped, WebP; on phones, a single instance at native proportions is anchored to the non-scrolling room shell behind navigation. | `30f85da17134937c8b796649fab7fa1104b176deade3a1d0b1194759efc5e27c` |
| `assets/dog-eared-room/antique-picture-lamp.svg` | Original project-authored, front-facing vector picture lamp with aged brass, mirrored botanical engraving, decorative end caps and mounting plate. No image-generation service used. Rebuilt with `tools/build-antique-lamp.py`. | `11d6f2c56e728a35390a2bc058a752f2865918c909ccc8c330abcec1da209222` |

## Official monogram: rights unresolved (commercial-release review)

| File | Use | SHA-256 |
|---|---|---|
| `assets/spine-society-monogram-complete.png` | Official monogram in the crown (CSS brightness and shadow) | `58493060305baa4e7eeb7d5cd2e6a5f7b7ba5ab131c9ec8569170fc763079442` |

No creation record, tool or licence is on file for the monogram. The owner chose to retain it for brand consistency. **Resolve before commercial release.**

## Reused My Collection artwork: rights unresolved (commercial-release review)

Both files were already published for My Collection and the shared library; this release reuses them unchanged. No creator, source or licence record is on file (see `ASSET_PROVENANCE.md`). **Resolve before commercial release.**

| File | Use in Dog-Eared Pages | SHA-256 |
|---|---|---|
| `assets/alcove-wall-panel-v2.jpg` | Wood grain behind each shelf, with My Collection's layer values | `2561be26c496d37d9ab69ba0a86529a5247c21601f94712a2c6cbb3a4fb0e749` |
| `assets/grand-collectors-room-wall-v2.jpg` | Visible through the translucent top banner only | `766addcc283eedc4b25bc80f5f9d8889e8d1ec5e860fa2ba35601e477dd0f190` |

## Code-drawn elements

The front-facing symmetrical brass picture lamp is original vector artwork (rosette mounting plate, scroll brackets, engraved vines, beaded bands, turned end caps, procedural patina), with a soft feathered glow in CSS. No image-generation service was used or charged. The owner approved it for this release. The documented walnut wainscoting is an independent viewport-wide layer behind the bookcase that does not move when shelves expand. The bookcase woodwork (crown, columns, shelf edges, base) is toned to antique walnut with a CSS filter; the files are unchanged.

Book-spine leather and cloth textures (procedural SVG noise written inside the stylesheet), ribbons, wallpaper shading and the opening book are original project CSS. The room no longer loads the earlier leather and cloth image textures. The angled lamp from the supplied composite is intentionally not used.

The shared header and navigation dock are unchanged and are not covered here. Fonts are listed in `ASSET_PROVENANCE.md` (SIL OFL 1.1).
