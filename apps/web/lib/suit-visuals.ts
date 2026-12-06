// The always-on suit identity system (UI-06), reworked for Phase 6.1 (D-08)
// into original firework-burst silhouettes. This module is the ONLY place
// burst silhouettes, rank layouts, and card-back art are defined —
// SuitGlyph.tsx / FireworkCard.tsx (and any future consumer) read from
// SUIT_VISUALS / burstLayoutForRank / CARD_BACK_ART rather than hardcoding a
// shape or a color per suit.
//
// D-08: each of the 7 suits has an original firework-burst silhouette,
// pairwise distinct with colour ignored (the `silhouette` descriptor below
// captures that colour-independent shape contract). Rainbow's SILHOUETTE
// (spike count/shape below) stays single-tone-describable and grayscale-
// distinct on its own; per owner override during the 06.1-07 art review
// ("I'd like if rainbow was actually rainbow as well"), the *rendered fill*
// is no longer a flat single tone — SuitGlyph.tsx paints Rainbow's path with
// a multicolour gradient built from the existing suit hue tokens. hueVar
// below remains the single literal fallback/base token (used as the
// gradient's final stop), so this module's shape/token contract is
// unaffected; only SuitGlyph's fill decision changed.
// D-09: rank is shown as burst COUNT (burstLayoutForRank) only; the corner
// numeral was removed by the owner (06.1-07).
// D-10: CARD_BACK_ART is a single neutral card-back motif, identical for
// every card, carrying zero suit/rank identity.
// D-11: all art is hand-authored inline SVG path data, coloured only via
// `var(--color-suit-*)` / `@theme` tokens — no hex outside globals.css.
//
// D-06 (carried forward): all seven suits (including Rainbow and Black, not
// enabled until Phase 7) are defined now so exhaustiveness is provable
// today; only their *tests* (Rainbow/Black gameplay) land in Phase 7.
//
// hueVar values are static literal `var(--color-suit-*)` strings (never
// template-interpolated) so Tailwind v4's JIT scanner and any consumer can
// treat them as plain CSS custom-property references.
import type { Suit } from "@games/rules";

export interface SuitSilhouette {
  /** Number of primary spikes/points in the burst (colour-ignored shape signal). */
  spikes: number;
  /** How many concentric rings the burst is built from. */
  rings: 0 | 1 | 2;
  /** Whether the burst has a cut-out (evenodd) hole at its center. */
  hollow: boolean;
}

export interface SuitVisual {
  label: string;
  hueVar: string;
  glyphPath: string;
  fillRule: "nonzero" | "evenodd";
  silhouette: SuitSilhouette;
}

export interface BurstPlacement {
  cx: number;
  cy: number;
  scale: number;
}

export interface CardBackLayer {
  d: string;
  fillVar: string;
  opacity: number;
  /** Defaults to "nonzero" when omitted, matching SVG's own default. */
  fillRule?: "nonzero" | "evenodd";
}

export interface CardBackArt {
  viewBox: string;
  layers: readonly CardBackLayer[];
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function polarPoint(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/**
 * Pure helper: builds a star-polygon path string alternating outer/inner
 * vertices around (cx, cy). `outerR` may be a single radius (uniform spikes)
 * or an array of radii cycled across the outer vertices (asymmetric spikes,
 * e.g. blue's 4-long/4-short cross-star). Reproducible and deterministic —
 * the resulting strings are frozen into SUIT_VISUALS below, never
 * recomputed at render time.
 */
function starBurstPath(
  spikeCount: number,
  outerR: number | readonly number[],
  innerR: number,
  rotationDeg = 0,
  cx = 12,
  cy = 12,
): string {
  const totalVertices = spikeCount * 2;
  const step = 360 / totalVertices;
  const outerArr = Array.isArray(outerR) ? outerR : null;
  const segments: string[] = [];
  for (let i = 0; i < totalVertices; i++) {
    const angle = -90 + rotationDeg + i * step;
    const isOuter = i % 2 === 0;
    const r = isOuter ? (outerArr ? outerArr[(i / 2) % outerArr.length]! : (outerR as number)) : innerR;
    const { x, y } = polarPoint(cx, cy, r, angle);
    segments.push(`${i === 0 ? "M" : "L"} ${round(x)} ${round(y)}`);
  }
  return `${segments.join(" ")} Z`;
}

/** Pure helper: a circle expressed as a two-arc path, used as an evenodd hole. */
function circlePath(r: number, cx = 12, cy = 12): string {
  return `M ${round(cx + r)} ${round(cy)} A ${r} ${r} 0 1 0 ${round(cx - r)} ${round(cy)} A ${r} ${r} 0 1 0 ${round(cx + r)} ${round(cy)} Z`;
}

/**
 * Pure helper: a hollow ring burst — an outer star silhouette with a
 * circular hole cut from its center via the evenodd fill rule (green's
 * "willow-trail" ring, black's double-ring uses two of these).
 */
function ringBurstPath(
  spikeCount: number,
  outerR: number,
  innerR: number,
  holeR: number,
  rotationDeg = 0,
): string {
  return `${starBurstPath(spikeCount, outerR, innerR, rotationDeg)} ${circlePath(holeR)}`;
}

export const SUIT_VISUALS: Readonly<Record<Suit, SuitVisual>> = {
  red: {
    label: "Red",
    hueVar: "var(--color-suit-red)",
    // Radiating 12-spike uniform chrysanthemum burst.
    glyphPath: starBurstPath(12, 10.5, 4.5, 0),
    fillRule: "nonzero",
    silhouette: { spikes: 12, rings: 0, hollow: false },
  },
  yellow: {
    label: "Yellow",
    hueVar: "var(--color-suit-yellow)",
    // Dense round-petal burst: more, fatter petals (inner radius closer to
    // outer than red's) so the silhouette reads distinctly in grayscale.
    glyphPath: starBurstPath(16, 9.5, 7, 11.25),
    fillRule: "nonzero",
    silhouette: { spikes: 16, rings: 0, hollow: false },
  },
  green: {
    label: "Green",
    hueVar: "var(--color-suit-green)",
    // Hollow ring of short trailing spikes (evenodd hole) — a donut-like
    // outline, structurally distinct from red/yellow's solid radial fills.
    glyphPath: ringBurstPath(10, 10, 8, 5, 0),
    fillRule: "evenodd",
    silhouette: { spikes: 10, rings: 1, hollow: true },
  },
  blue: {
    label: "Blue",
    hueVar: "var(--color-suit-blue)",
    // 4 long + 4 short asymmetric cross-star (alternating outer radii).
    glyphPath: starBurstPath(8, [11, 7], 3, 0),
    fillRule: "nonzero",
    silhouette: { spikes: 8, rings: 0, hollow: false },
  },
  white: {
    label: "White",
    hueVar: "var(--color-suit-white)",
    // Sparse, wide-angle "sparkler" burst: fewer, longer, thinner spikes.
    glyphPath: starBurstPath(6, 11, 2, 15),
    fillRule: "nonzero",
    silhouette: { spikes: 6, rings: 0, hollow: false },
  },
  rainbow: {
    label: "Rainbow",
    hueVar: "var(--color-suit-rainbow)",
    // Largest burst silhouette, many thin rays — deliberately more/thinner
    // points than every other suit so its SILHOUETTE never reads alike in
    // grayscale. Owner override (06.1-07 Task 3): the *fill* is rendered as
    // an actual multicolour rainbow gradient by SuitGlyph.tsx, not the flat
    // single tone originally proposed in D-08/UI-SPEC — hueVar here is kept
    // as the gradient's final stop / non-SVG fallback.
    glyphPath: starBurstPath(20, 11.5, 3, 0),
    fillRule: "nonzero",
    silhouette: { spikes: 20, rings: 0, hollow: false },
  },
  black: {
    label: "Black",
    hueVar: "var(--color-suit-black)",
    // Compact double ring of short spikes (two concentric hollow rings).
    // "Blackness" is name/shape only — rendered light silver via the hue
    // token, never literal darkness (carried forward from Phase 6).
    glyphPath: `${ringBurstPath(8, 9, 7.2, 6, 0)} ${ringBurstPath(8, 5, 3.8, 2.5, 22.5)}`,
    fillRule: "evenodd",
    silhouette: { spikes: 8, rings: 2, hollow: true },
  },
};

export function suitVisual(suit: Suit): SuitVisual {
  return SUIT_VISUALS[suit];
}

/**
 * Art v2 (owner, 2026-12-05: "So you didnt use pixellab for the art of the
 * tiles"): the default card-FACE burst is now a PixelLab-made pixel-art
 * sprite per suit, one image per burst position (rank = number of sprites,
 * D-09 unchanged). Each sprite keeps its suit's D-08 silhouette idea, so
 * the seven stay distinct with colour ignored: red a compact 12-spike star,
 * yellow a scalloped round dahlia, green a thick hollow ring, blue a 4-long
 * 4-short cross star, white a sparse 6-ray sparkle, rainbow a dense
 * multicolour ray disc (still "actually rainbow", 06.1-07), black a silver
 * ring with a crown of sparks (silver-ish, never literal dark). The SVG
 * silhouettes above stay as the fallback when an image fails to load, and
 * as the suit glyph everywhere else (headers, clue chips, popovers).
 *
 * Each PNG is cropped to a square centred on its art (1px transparent
 * margin), so `nativePx` is its real width/height. Paths are static
 * literals (no interpolation) so a test can check every file exists.
 */
export interface BurstSprite {
  src: string;
  nativePx: number;
}

export const BURST_SPRITES: Readonly<Record<Suit, BurstSprite>> = {
  red: { src: "/hanabi/bursts/red.png", nativePx: 28 },
  yellow: { src: "/hanabi/bursts/yellow.png", nativePx: 34 },
  green: { src: "/hanabi/bursts/green.png", nativePx: 34 },
  blue: { src: "/hanabi/bursts/blue.png", nativePx: 34 },
  white: { src: "/hanabi/bursts/white.png", nativePx: 31 },
  rainbow: { src: "/hanabi/bursts/rainbow.png", nativePx: 32 },
  black: { src: "/hanabi/bursts/black.png", nativePx: 34 },
};

export function burstSpriteFor(suit: Suit): BurstSprite {
  return BURST_SPRITES[suit];
}

/**
 * How a sprite drawn `renderedPx` wide should be resampled. Enlarged, it
 * keeps hard pixel edges (`pixelated`); shrunk below its own size (the
 * ~11px corner bursts on a 33px discard tile), nearest-neighbour would drop
 * whole rays, so the browser's smooth downscale keeps the silhouette.
 */
export function burstImageRenderingFor(renderedPx: number, nativePx: number): "pixelated" | "auto" {
  return renderedPx >= nativePx ? "pixelated" : "auto";
}

/**
 * D-09: box-game-style burst arrangements per rank, in unit (0..1) card
 * coordinates — callers scale/position against their own card box.
 */
const BURST_LAYOUTS: Readonly<Record<1 | 2 | 3 | 4 | 5, readonly BurstPlacement[]>> = {
  1: [{ cx: 0.5, cy: 0.5, scale: 1 }],
  2: [
    { cx: 0.28, cy: 0.28, scale: 0.55 },
    { cx: 0.72, cy: 0.72, scale: 0.55 },
  ],
  3: [
    { cx: 0.22, cy: 0.22, scale: 0.45 },
    { cx: 0.5, cy: 0.5, scale: 0.45 },
    { cx: 0.78, cy: 0.78, scale: 0.45 },
  ],
  4: [
    { cx: 0.26, cy: 0.26, scale: 0.4 },
    { cx: 0.74, cy: 0.26, scale: 0.4 },
    { cx: 0.26, cy: 0.74, scale: 0.4 },
    { cx: 0.74, cy: 0.74, scale: 0.4 },
  ],
  // Owner review (06.1-07 Task 3): center burst enlarged ~1.5x (0.35 -> 0.525)
  // per the owner's explicit request; the four corner bursts are nudged
  // outward (0.24/0.76 -> 0.22/0.78) so they stay clear of the larger center
  // burst instead of clipping into it.
  5: [
    { cx: 0.22, cy: 0.22, scale: 0.35 },
    { cx: 0.78, cy: 0.22, scale: 0.35 },
    { cx: 0.5, cy: 0.5, scale: 0.525 },
    { cx: 0.22, cy: 0.78, scale: 0.35 },
    { cx: 0.78, cy: 0.78, scale: 0.35 },
  ],
};

export function burstLayoutForRank(rank: 1 | 2 | 3 | 4 | 5): readonly BurstPlacement[] {
  return BURST_LAYOUTS[rank];
}

/** A circle, in a card's own pixel coordinates, that an overlay must not
 * cover. */
export interface KeepClearDisc {
  cx: number;
  cy: number;
  r: number;
}

/** The farthest any suit's silhouette reaches from its glyph's centre, as
 * a fraction of half the glyph box (rainbow's rays reach 11.5 of the 24-unit
 * viewBox's 12). Every burst fits inside a disc of this radius. */
export const BURST_REACH_FRACTION = 11.5 / 12;

/**
 * Panel round 2 (visual #1): the discs a face-up card's rank bursts occupy
 * on a `width` x `height` face, using exactly FireworkCardFace's placement
 * maths (`minDimension * scale` burst boxes centred on the layout points).
 * Burst count is the card's ONLY rank signal (owner, 06.1-07: no numerals),
 * so an overlay drawn on a face-up card (the clue glyph chip) keeps out of
 * these discs. Only ever computed for a card whose face the viewer can see.
 */
export function burstKeepClearFor(
  rank: 1 | 2 | 3 | 4 | 5,
  width: number,
  height: number,
  /** Added to both coordinates, for an overlay whose origin is not the
   * face's own (e.g. one inset by a tile border). */
  offset = 0,
): KeepClearDisc[] {
  const minDimension = Math.min(width, height);
  return BURST_LAYOUTS[rank].map((placement) => ({
    cx: placement.cx * width + offset,
    cy: placement.cy * height + offset,
    r: ((minDimension * placement.scale) / 2) * BURST_REACH_FRACTION,
  }));
}

/**
 * D-10: single neutral card-back motif, identical for every own-hand card
 * regardless of true identity — zero suit/rank signal. Coloured exclusively
 * via existing @theme tokens.
 *
 * Owner override (06.1-07 Task 3): the original unlit-shell emblem plus soft
 * glow arc read as too "card-like" to the owner ("make it the outline of a
 * rectangle - this is too cardlike, it should be tilelike"), so a first pass
 * replaced it with a single rectangular outline. The owner then asked for a
 * second, inset outline as well ("the cards have the outline, then the back
 * has another outline inside it. like a picture frame") — so the final back
 * is a flat near-background tile fill plus TWO concentric rectangular
 * outlines (the outer edge outline, and an evenly-inset inner outline,
 * picture-frame-mat style), with an empty interior — no inner emblem, no
 * glow garnish, nothing else. Each outline is expressed as its own evenodd
 * "ring" layer (an outer rect minus a slightly smaller inner rect) since
 * this module's art is fill-only path data with no separate stroke
 * primitive; square corners (not rounded) read more "tile" than "card".
 * Still identical for every card and structurally incapable of leaking
 * identity (CARD_BACK_ART takes no suit/rank input).
 *
 * UAT gap 26 (fourth owner review, "you see how there's awkward margin to
 * the right and left of the outer rectangle shade"): the viewBox is now a
 * normalized 0..100 square, rendered with `preserveAspectRatio="none"`
 * (FireworkCard.tsx) so x and y each scale independently to the caller's
 * actual width/height — no more fixed 24x32 (0.75 aspect) viewBox getting
 * letterboxed inside a wider card box (own-hand's 88x100 is 0.88 aspect),
 * which is exactly what produced the uneven left/right dead space. Every
 * inset below is expressed as an equal-percentage margin from its own axis
 * (e.g. 2 units off both left/right, 2 units off both top/bottom), so the
 * frame reads as evenly inset on all four sides at every render size (own
 * hand, deck counter) instead of a fixed-pixel inset that only happened to
 * look even at one specific aspect ratio.
 *
 * Contrast (2026-12 polish pass, visual/accessibility review): both frame
 * lines used to be `--color-border` on `--color-bg`, about 1.4:1, so the
 * frame was effectively invisible and every hidden card read as a blank dark
 * box. They are now `--color-text-muted` at partial opacity: the outer edge
 * at 0.7 (about 3.5:1 on `--color-bg`, above the 3:1 non-text UI bar) and
 * the inner mat line at 0.45 (about 2:1), so the mat still reads as the
 * quieter of the two. Shape, square corners and empty interior unchanged.
 */
export const CARD_BACK_ART: CardBackArt = {
  viewBox: "0 0 100 100",
  layers: [
    { d: "M0 0H100V100H0Z", fillVar: "var(--color-bg)", opacity: 1 },
    // Outer edge outline (the card's own outline) — evenly inset 2 units
    // from every edge.
    {
      d: "M0 0H100V100H0Z M2 2H98V98H2Z",
      fillVar: "var(--color-text-muted)",
      opacity: 0.7,
      fillRule: "evenodd",
    },
    // Inset inner outline, evenly inset from the outer edge on all sides —
    // the "picture frame" mat line, with nothing drawn inside it.
    {
      d: "M14 14H86V86H14Z M18 18H82V82H18Z",
      fillVar: "var(--color-text-muted)",
      opacity: 0.45,
      fillRule: "evenodd",
    },
  ],
};
