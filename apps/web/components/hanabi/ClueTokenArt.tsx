import { PixelTokenSprite, TOKEN_FALLBACK_INSET_PX } from "./PixelTokenSprite";

export interface ClueTokenArtProps {
  size: number;
}

/** PixelLab-made pixel token (2026-12-05, owner: "So you didnt use pixellab
 * for the art of the tiles"). Credited in public/hanabi/CREDITS.md. */
export const CLUE_TOKEN_SPRITE_SRC = "/hanabi/tokens/clue-token-27.png";

/**
 * D-18/D-20/BOARD-02: a clue token's art — the owner's literal description
 * is the spec. A black disc (`--color-token-disc`) with a centered blue
 * question mark (`--color-suit-blue`, reusing the existing suit-hue token
 * rather than minting a new blue literal). Inline SVG in the `suit-visuals.ts`
 * style (D-20) — never an image asset (until 2026-12-05: see below).
 *
 * Owner review (06.2-14, UAT gap 4 — "make the clues have a blue outline
 * like the fuses do"): the disc now carries a `--color-suit-blue` rim
 * stroke, matching `FuseTokenArt`'s rim treatment (`r="10.25"`,
 * `strokeWidth={1.5}`) so the two token types read as one family.
 *
 * 2026-12-05 (owner asked for PixelLab art on the board): the visible
 * art is now a PixelLab pixel token (black bevelled disc, blue rim, blue
 * "?", the same owner spec and UAT gap 4 rim), drawn by `PixelTokenSprite`
 * over this SVG. The SVG stays underneath, inset so the opaque pixel disc
 * covers it fully, purely as the fallback if the PNG fails to load.
 *
 * `aria-hidden`/`focusable="false"`: the accessible fact this token
 * contributes is the remaining COUNT, rendered as an sr-only span by
 * `TokenColumn` beside the column — never this art.
 */
export function ClueTokenArt({ size }: ClueTokenArtProps) {
  return (
    <PixelTokenSprite size={size} src={CLUE_TOKEN_SPRITE_SRC}>
      <ClueTokenVector size={size - TOKEN_FALLBACK_INSET_PX * 2} />
    </PixelTokenSprite>
  );
}

/** The original vector clue token: the image-failure fallback. */
export function ClueTokenVector({ size }: ClueTokenArtProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} focusable="false" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="10.25"
        style={{ fill: "var(--color-token-disc)", stroke: "var(--color-suit-blue)" }}
        strokeWidth={1.5}
      />
      <path
        d="M12.4 6.6C10.6 6.6 9.3 7.9 9.3 9.6L10.9 9.5C11 8.6 11.5 8.1 12.3 8.1C13.1 8.1 13.6 8.6 13.6 9.3C13.6 10 13.2 10.4 12.4 10.9C11.4 11.5 10.8 12.2 10.8 13.6V14.1H12.6V13.7C12.6 12.9 12.9 12.5 13.8 11.9C14.7 11.3 15.4 10.6 15.4 9.4C15.4 7.8 14.1 6.6 12.4 6.6Z"
        style={{ fill: "var(--color-suit-blue)" }}
      />
      <path d="M11.5 15.4H13.4V17.3H11.5V15.4Z" style={{ fill: "var(--color-suit-blue)" }} />
    </svg>
  );
}
