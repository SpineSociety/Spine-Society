# Archived Living Nook wide-room atmosphere

The app now uses the original dark Victorian room image from
`assets/nook-living-room-masthead-extended.png`. This archive preserves the
later wide-room art, its weather/day-night CSS layers, and the photoreal
Christmas decoration derivatives without loading or rendering them.

## Contents

- `living-nook-atmosphere.css` — archived 2.5D weather, day/night, and room
  rendering styles. Its image URLs point into
  `assets/archive/living-nook-atmosphere/`.
- `living-nook-ui.mjs` retains the preference controller and gated renderer;
  `living-nook-ui.css` contains only the active Nook interface styling.
- `assets/archive/living-nook-atmosphere/` — app-ready wide-room, window-mask,
  sky-cover, and Christmas image derivatives.
- `assets/source/` — the original owner-supplied room and Christmas PNGs,
  preserved separately and byte-for-byte.

The settings and preference logic remain in the active Reader code. The live
Nook passes `visualsEnabled: false`, so weather, time, and holiday preferences
continue to save, but no overlays cover the original baked-in rainy window.
To consider these archived visuals again, obtain explicit approval, restore the
stylesheet link, set the visual-rendering option to `true`, and review the
result against the original room before activating it.
