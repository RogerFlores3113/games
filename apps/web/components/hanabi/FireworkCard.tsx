import type { Suit } from "@games/rules";
import { burstLayoutForRank, CARD_BACK_ART, SUIT_VISUALS } from "../../lib/suit-visuals";
import { BurstSprite } from "./BurstSprite";

/** Panel round 2 (visual #9): a 1px light hairline drawn outside a face-up
 * card's black outline (the outline colour and the wood are unchanged). */
export const CARD_FACE_HAIRLINE = "0 0 0 1px color-mix(in srgb, var(--color-text) 24%, transparent)";

export interface FireworkCardFaceProps {
  suit: Suit;
  rank: 1 | 2 | 3 | 4 | 5;
  width: number;
  height: number;
  /**
   * D-15/HIDE-01: emits `data-glyph={suit}` on the wrapper only. Defaults to
   * false — own-hand rendering code must never pass this for a card whose
   * identity the viewer is not supposed to know (same contract as
   * SuitGlyph's `exposeSuit`).
   *
   * Owner override (06.1-07 Task 3, "peel th enumber of the 64x84 cards as
   * well"): rank now reads from burst count ONLY — there is no visible
   * corner numeral at any size (48x64 or 64x84/88x112). This prop still
   * gates a `title`/`aria-label` of "{Suit} {rank}" on the wrapper, using the
   * exact same identity-leak gate as `data-glyph`: an own-hand card the
   * viewer isn't supposed to identify never gets the label, so screen
   * readers/e2e selectors can read rank+suit only where the visual identity
   * was already exposed.
   */
  exposeSuit?: boolean;
  /**
   * D-09 (owner-revised 06.1-07 Task 3): rank is shown as burst COUNT (one
   * burst per rank) only. At the smallest sizes a caller may pass `false` to
   * fall back to a single burst (suit symbol) with no count signal — rank is
   * still available via the accessible label when `exposeSuit` is true.
   */
  showBurstCount?: boolean;
}

/**
 * D-09, D-11: a face-up card's burst art. `burstLayoutForRank` drives how
 * many bursts render and where — burst count is the ONLY visible rank signal
 * (no corner numeral, per owner review). Art v2 (owner, 2026-12-05): each
 * burst is the suit's PixelLab pixel-art sprite (BurstSprite, falling back
 * to the vector SuitGlyph if the image fails). The sprites carry no
 * identity marker — only the wrapper here does, so a consumer scanning for
 * `[data-glyph]` gets exactly one match per card regardless of rank.
 */
export function FireworkCardFace({
  suit,
  rank,
  width,
  height,
  exposeSuit = false,
  showBurstCount = true,
}: FireworkCardFaceProps) {
  const layout = showBurstCount ? burstLayoutForRank(rank) : [{ cx: 0.5, cy: 0.5, scale: 1 }];
  const minDimension = Math.min(width, height);
  const accessibleLabel = exposeSuit ? `${SUIT_VISUALS[suit].label} ${rank}` : undefined;

  return (
    <span
      data-glyph={exposeSuit ? suit : undefined}
      role={accessibleLabel ? "img" : undefined}
      aria-label={accessibleLabel}
      title={accessibleLabel}
      // UAT gap 26 (fourth owner review): every face-up tile gets a thin 2px
      // pitch-black outline. `--color-token-disc` is already the pure-black
      // token declared in @theme (clue/fuse token art) — reused here rather
      // than a new raw hex literal, per D-11. This component only ever
      // renders a card whose identity the viewer is already allowed to see
      // (own-hand code renders FireworkCardBack, never this component), so a
      // constant outline colour cannot become a per-card identity signal.
      className="relative inline-block overflow-hidden rounded-md"
      style={{
        width,
        height,
        backgroundColor: "var(--color-surface)",
        // Panel round 2 (visual #9): a faint light hairline just outside the
        // black outline, so a face-up card separates from the dark wood.
        // A box-shadow, so it takes no layout space; outside this span's
        // overflow clip; identical for every card (no identity signal).
        boxShadow: CARD_FACE_HAIRLINE,
      }}
    >
      {layout.map((placement, index) => {
        const burstSize = minDimension * placement.scale;
        return (
          <span
            key={index}
            aria-hidden="true"
            className="absolute"
            style={{
              left: placement.cx * width - burstSize / 2,
              top: placement.cy * height - burstSize / 2,
            }}
          >
            <BurstSprite suit={suit} size={burstSize} />
          </span>
        );
      })}

      {/* Owner report (2026-09-19, "the bursts are a little off-centre on
          the play and discard pile areas"): the burst spans above are
          absolutely positioned using `width`/`height` as their containing
          block's own dimensions. When this wrapper carried its own 2px
          border directly (Tailwind's global `box-sizing: border-box`
          preflight), the CSS spec's containing-block rule for an
          absolutely-positioned descendant (the PADDING edge of the nearest
          positioned ancestor, i.e. inside the border) made the true
          containing block `width - 4` / `height - 4`, shifted 2px in from
          this span's own border-box origin on every axis — every burst
          rendered 2px right and 2px down of the mathematically-centred
          position the layout above computes. Root cause, not a cosmetic
          nudge: the border now lives on its own borderless-parent overlay
          (absolutely positioned, `inset: 0`, drawn AFTER the bursts so it
          paints on top), so the burst wrapper above is border-free and its
          border-box width/height exactly match the coordinate space the
          burst placement math already assumes — no manual offset needed. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-md"
        style={{ border: "2px solid var(--color-token-disc)" }}
      />
    </span>
  );
}

export interface FireworkCardBackProps {
  width: number;
  height: number;
}

/** PixelLab night-sky sprite for the card back's interior (see
 * FireworkCardBack). Credited in public/hanabi/CREDITS.md. */
export const CARD_BACK_SKY_SRC = "/hanabi/back/night-sky-32.png";
/** The 32x32 sky sprite's drawn size: a fixed 2x, the same on every back. */
export const CARD_BACK_SKY_TILE_PX = 64;

const CARD_BACK_SKY_STYLE = {
  left: "18%",
  top: "18%",
  width: "64%",
  height: "64%",
  backgroundImage: `url(${CARD_BACK_SKY_SRC})`,
  backgroundSize: `${CARD_BACK_SKY_TILE_PX}px ${CARD_BACK_SKY_TILE_PX}px`,
  backgroundPosition: "center",
  backgroundRepeat: "no-repeat",
  imageRendering: "pixelated",
} as const;

/**
 * D-10: a single neutral card back — no suit/rank/facts props at all
 * (structural guarantee: this component cannot leak identity because it
 * receives none). Markup is deterministic/byte-identical across renders.
 *
 * The frame is the CARD_BACK_ART SVG, whose frame lines are already raised
 * to `--color-text-muted` contrast (suit-visuals.ts). Panel round 2 removed
 * a pixel-art PNG overlay that duplicated this frame: at the board's
 * non-integer zoom its `pixelated` lines rendered unevenly and the rounded
 * clip cut its corners, while the vector frame stays crisp at every zoom.
 * Small backs (the 20x28 deck counter) use a 2px corner radius so the
 * square frame's corners are not clipped away.
 *
 * 2026-12-05 (owner: "So you didnt use pixellab for the art of the tiles"):
 * the picture inside the frame is now a PixelLab night sky, a 32x32 sprite
 * of deep navy with a few faint silver stars and no suit hue, painted only
 * inside the inner mat line (18%..82% on each axis, the SVG mat ring's own
 * inner edge). That keeps both problems above away: the frame lines stay
 * vector and crisp, and the sky never reaches a rounded corner. The sprite
 * is drawn at a fixed 2x (a 64px tile, `pixelated`) so every back shows
 * stars at the same size, centred and cropped by the interior. It is a CSS
 * background, so if the PNG fails to load the plain SVG back (the previous
 * default) is what shows. The stars are faint and the centre is empty, so
 * the hint rings, clue chips and slot index drawn over an own-hand back
 * stay legible. One sprite for every back and still no props: identity-free.
 */
export function FireworkCardBack({ width, height }: FireworkCardBackProps) {
  return (
    <span
      className={"relative inline-block overflow-hidden " + (width >= 40 ? "rounded-md" : "rounded-[2px]")}
      style={{ width, height, backgroundColor: "transparent" }}
    >
      {/* UAT gap 26: `preserveAspectRatio="none"` maps the normalized 0..100
          viewBox independently onto width/height (no uniform-scale
          letterboxing), so the picture-frame inset reads as even on all
          four sides at every card-back render size, not just a single
          aspect ratio. */}
      <svg
        viewBox={CARD_BACK_ART.viewBox}
        width={width}
        height={height}
        preserveAspectRatio="none"
        focusable="false"
        aria-hidden="true"
      >
        {CARD_BACK_ART.layers.map((layer, index) => (
          <path key={index} d={layer.d} fill={layer.fillVar} opacity={layer.opacity} fillRule={layer.fillRule} />
        ))}
      </svg>
      <span aria-hidden="true" className="pointer-events-none absolute" style={CARD_BACK_SKY_STYLE} />
    </span>
  );
}
