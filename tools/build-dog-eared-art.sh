#!/usr/bin/env bash
# Rebuilds the Dog-Eared Pages artwork from the two untouched ChatGPT uploads.
# The uploads are privately archived, not in this repository:
#   ORIGINALS=/path/to/uploads tools/build-dog-eared-art.sh
# No generation or repainting: alpha cleanup, cropping, resizing and re-encoding only.
set -euo pipefail
cd "$(dirname "$0")/.."
d=assets/dog-eared-room
o=${ORIGINALS:?set ORIGINALS to the private folder holding the two uploads}
t=$(mktemp -d)
# Drop the faint background speckles: keep alpha only inside solid (>60%) shapes plus a 1px edge.
magick $o/chatgpt-walnut-set-upload.png -alpha extract $t/alpha.png
magick $t/alpha.png -threshold 60% -morphology Dilate Disk:1 $t/mask.png
magick $t/alpha.png $t/mask.png -compose Multiply -composite $t/clean-alpha.png
magick $o/chatgpt-walnut-set-upload.png $t/clean-alpha.png -alpha off -compose CopyOpacity -composite $t/sheet.png
cut() { magick $t/sheet.png -crop "$2" +repage -strip -quality 92 -define webp:alpha-quality=100 "$d/$1.webp"; }
cut walnut-crown          1340x278+186+15
cut walnut-shelf-front    936x61+171+348
cut walnut-plinth         938x129+171+442
# Three whole panel bays, cut at stile centres so the strip repeats sideways.
cut walnut-wainscoting    684x358+436+634
cut walnut-column-capital 160x125+25+19
# Below the capital, clear the neighbouring pieces before cutting the column.
magick $t/clean-alpha.png -fill black -draw 'rectangle 171,189 200,1023' $t/column-alpha.png
magick $o/chatgpt-walnut-set-upload.png $t/column-alpha.png -alpha off -compose CopyOpacity -composite $t/sheet.png
cut walnut-column-shaft   160x600+19+189
cut walnut-column-foot    160x145+18+864
# The lamp keeps only solid metal and diffuser; the soft glow is drawn in CSS.
magick $t/alpha.png -threshold 92% $t/solid.png
magick $o/chatgpt-walnut-set-upload.png $t/solid.png -alpha off -compose CopyOpacity -composite $t/sheet.png
cut aged-brass-lamp         382x258+1122+364
magick $o/chatgpt-damask-upload.png -strip -resize 900x900 -quality 84 $d/damask-wallpaper.webp
rm -r "$t"
