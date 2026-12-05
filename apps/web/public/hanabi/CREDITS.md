# Hanabi pixel art credits

Generated with PixelLab (https://pixellab.ai) on the project owner's own subscription, 2026-12-05,
then hand-cleaned (palette remap and crop only) by `apps/web/art/hanabi/clean-sprites.cjs`. The raw
PixelLab outputs are kept next to that script in `apps/web/art/hanabi/source/`. Used under PixelLab's
Terms of Service (https://pixellab.ai/termsofservice), which grant the subscriber the use of what
they generate.

## back/night-sky-32.png

- Tool: PixelLab `create_image_pixen`, 32x32, low detail
- Prompt: "dark navy night sky, mostly empty, only six tiny faint single-pixel silver stars far apart
  near the edges, calm, minimal"
- Job: 6499d231-84ce-4f9b-88d0-3d3ccd83a209
- Cleaning: every pixel remapped by brightness to three navy sky shades and three muted silver star
  shades (no suit hue), saved as a 6-colour indexed PNG.
- Used by: `FireworkCardBack` (components/hanabi/FireworkCard.tsx), the picture inside the card
  back's mat line, drawn at 2x.

## tokens/clue-token-27.png

- Tool: PixelLab `create_image_pixen`, 28x28, transparent background, low detail
- Prompt: "round black game token coin with a thick blue outline ring and a bold blue question mark
  in the center, flat, front view"
- Job: 9e335377-9c0c-4615-a4b6-f87cda07ff60
- Cleaning: the 24px disc cropped into a 27x27 canvas at (1,1) (the board's token size); the grey
  face darkened toward black and the grey rim highlight recoloured light blue so the whole rim reads
  as the blue outline (UAT gap 4).
- Used by: `ClueTokenArt` (components/hanabi/ClueTokenArt.tsx).

## tokens/fuse-token-27.png

- Tool: PixelLab `create_image_pixen`, 28x28, transparent background, low detail
- Prompt: "perfectly round black coin game token, symmetric, thick orange outline ring, a bright
  yellow eight-pointed explosion star in the exact center, flat colors, front view"
- Job: f6247c2e-9a16-45ec-82e5-0153a5ca11b3
- Cleaning: the 24px disc cropped into a 27x27 canvas at (1,1); the dark grey face darkened toward
  black.
- Used by: `FuseTokenArt` (components/hanabi/FuseTokenArt.tsx).
