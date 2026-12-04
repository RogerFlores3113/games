import type { Suit } from "@games/rules";
import { burstLayoutForRank, CARD_BACK_ART, SUIT_VISUALS } from "../../lib/suit-visuals";
import { SuitGlyph } from "./SuitGlyph";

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
 * (no corner numeral, per owner review). Inner `SuitGlyph` instances never
 * receive `exposeSuit` — only the wrapper here carries the identity marker,
 * so a consumer scanning for `[data-glyph]` gets exactly one match per card
 * regardless of rank.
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
            <SuitGlyph suit={suit} size={burstSize} />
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

/**
 * Pixel-art card-back assets, authored at exactly half of each size the
 * board renders a back at, so `image-rendering: pixelated` scales them by a
 * clean integer 2x: 44x50 for the 88x100 own hand, 32x39 for the 64x78
 * teammate/spectator backs, 10x14 for the 20x28 deck counter. Same design
 * at every size: a light frame line, a dark bevel, the inset picture-frame
 * mat line and an empty navy interior (owner override 06.1-07, "tile-like",
 * "like a picture frame", nothing drawn inside). The art carries no
 * identity: one asset per render SIZE, never per card.
 */
export const CARD_BACK_ASSETS = [
  { minWidth: 80, src: "/hanabi/card-back-44x50.png" },
  { minWidth: 40, src: "/hanabi/card-back-32x39.png" },
  { minWidth: 0, src: "/hanabi/card-back-10x14.png" },
] as const;

export function cardBackAssetForWidth(width: number): string {
  return (CARD_BACK_ASSETS.find((asset) => width >= asset.minWidth) ?? CARD_BACK_ASSETS[2]).src;
}

/**
 * D-10: a single neutral card back — no suit/rank/facts props at all
 * (structural guarantee: this component cannot leak identity because it
 * receives none). Markup is deterministic/byte-identical across renders.
 *
 * The pixel-art PNG (CARD_BACK_ASSETS) paints over the CARD_BACK_ART SVG,
 * which stays underneath as the fallback while the image loads or if it
 * fails to load. Small backs (the 20x28 deck counter) use a 2px corner
 * radius so the square frame's corners are not clipped away.
 */
export function FireworkCardBack({ width, height }: FireworkCardBackProps) {
  const src = cardBackAssetForWidth(width);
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
      <span
        aria-hidden="true"
        data-card-back-art=""
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `url("${src}")`,
          backgroundSize: "100% 100%",
          backgroundRepeat: "no-repeat",
          imageRendering: "pixelated",
        }}
      />
    </span>
  );
}
