# The Circle of Fate release candidate — artwork provenance

This register records the source and rights status of the visual assets included in
the official-site release candidate. The website has not been merged, published, or
connected to production data as part of this candidate.

## Planned artwork and source

| Artwork | Creation source | Generation service | Third-party material |
| --- | --- | --- | --- |
| Oxblood damask wallpaper | Original CSS and inline SVG authored for this prototype | None; no image-generation service | None planned |
| Carved mahogany architecture and arched crown | Original CSS and inline SVG authored for this prototype | None | None planned |
| Antique brass sconces and lighting | Original CSS and inline SVG authored for this prototype | None | None planned |
| Leather, cloth, and gold book-spine details | Original CSS and inline SVG authored for this prototype | None | None planned |
| Parchment, open-book spread, and decorative society seal | Original CSS and inline SVG authored for this prototype | None | None planned |

The original plan was not to import existing Society or My Library artwork, external
images, textures, fonts, icons, or other third-party visual files. This keeps the new
prototype artwork distinct from assets whose provenance is still under review.

## Usage-rights record

The source of these planned visuals is original code authored specifically for this
prototype; no third-party image or texture license is expected to apply if the
implementation follows the table above. This source record is not a legal opinion or
confirmation of commercial clearance. The applicable Replit Agent/code-output terms
have not been independently reviewed here. Keep commercial-use status **unverified**
until that review is completed; do not treat this prototype as a final licensing
determination.

## Evidence to retain

- The CSS/SVG source in the Circle of Fate design checkpoint is the creation
  record for code-drawn details.
- The development branch history records when the source was added.
- The release candidate has no runtime image-generation calls or external image URLs.


## Realism refinement — December 11, 2026

The realism pass added raster artwork in `assets/circle-of-fate/`. The original CSS/SVG record
above still covers the code-drawn details: the moldings, drawer panels, brass bail
pulls, spine shading, raised bands, the parchment spread and the lighting.

| File | Creation source | Generation service | Processing | Rights status |
| --- | --- | --- | --- | --- |
| `assets/circle-of-fate/oxblood-damask-tile.jpg` | AI-generated oxblood Victorian floral damask texture, created for the approved design | Replit Agent image generation (`generateImage`), Dec 11, 2026 | Resized to 480px (ImageMagick) | Commercial use unverified |
| `assets/circle-of-fate/mahogany-arched-crown.webp` | AI-generated carved mahogany arched crown | Replit Agent image generation, background removed by the same service | Trimmed, resized, converted to WebP | Commercial use unverified |
| `assets/circle-of-fate/antique-brass-sconce.webp` | AI-generated antique brass sconce; the right sconce is a CSS mirror | Replit Agent image generation, background removed | Trimmed, resized, WebP | Commercial use unverified |
| `assets/circle-of-fate/mahogany-grain.jpg` | AI-generated mahogany grain texture | Replit Agent image generation | Resized | Commercial use unverified |
| `assets/circle-of-fate/aged-leather.jpg` | AI-generated aged binding-leather texture, tinted per spine in CSS | Replit Agent image generation | Center-cropped, greyscale, resized | Commercial use unverified |
| `assets/circle-of-fate/book-cloth.jpg` | AI-generated antique book-cloth texture | Replit Agent image generation | Center-cropped, greyscale, resized | Commercial use unverified |
| `assets/circle-of-fate/wax-seal-blank.webp` | AI-generated blank oxblood wax seal; the monogram impression is a CSS mask of the official monogram | Replit Agent image generation, background removed | Trimmed, resized, WebP | Commercial use unverified |
| `assets/circle-of-fate/spine-society-monogram.png` | **Inherited** official Spine Society monogram, copied from the live site's `assets/spine-society-monogram-complete.png` at the user's request to use approved official branding | Not created for this design | Resized to 256px | Owner's official brand art. No creator/license record found in prior reviews; remains **unverified** like the other inherited emblem files |

No Shelf of Fate assets (walnut crown, pilaster, shelf, bindings, wallpaper) were
copied or referenced. The generated art is mahogany and oxblood rather than walnut
so the room does not duplicate the Shelf of Fate.

The prompts asked for generic Victorian furniture and materials, with no named
artists, brands or reference images. This record is not a legal opinion. Commercial
clearance for the generated art (applicable Replit output terms) and for the inherited
monogram must be confirmed before any public release.
