import type { Suit } from "@games/rules";
import type { CardFacts } from "../../lib/hanabi-visual-logic";
import { hintDisplayFor } from "../../lib/hanabi-hint-logic";
import { CARD_LAYER } from "../../lib/hanabi-layers";
import { SUIT_VISUALS, type KeepClearDisc } from "../../lib/suit-visuals";
import { SuitGlyph } from "./SuitGlyph";

export interface HintIndicatorProps {
  facts: CardFacts;
  visible: boolean;
  width: number;
  height: number;
  testId: string;
  /** Set from the keep-hints-visible preference (D-05/HINT-03). While the
   * toggle is on, the tile shows EVERY clue it has received instead of only
   * the latest — see `hintDisplayFor`'s comment for why the two modes
   * differ. Defaults to false, i.e. gap 34's latest-only display. */
  accumulate?: boolean;
  /** Panel round 2 (visual #1): on a FACE-UP tile, the face's box and the
   * discs of its rank bursts (`burstKeepClearFor`), in this overlay's own
   * pixel coordinates, which the colour-glyph chips must stay inside and
   * clear of, since burst count is the face's only rank signal. Only a teammate's face-up tile
   * passes this; a card back (the viewer's own hand, a spectator's view)
   * has nothing to keep clear and keeps the top-centre chip. */
  keepClear?: FaceKeepClear;
}

/** Ring thickness, shared by the single-colour box-shadow ring and the
 * multi-colour gradient ring so both read as the same object. */
const RING_PX = 3;

/** Multi-colour rings start at 9 o'clock so a two-colour card splits into a
 * top half and a bottom half (the owner's chosen layout) rather than left/
 * right, which reads as two separate marks rather than one ring. */
const RING_START_DEG = 270;

/** Horizontal room the glyph chip keeps clear of the tile edges (its own
 * inset plus padding on both sides). */
const GLYPH_CHIP_INSET_PX = 12;
const GLYPH_GAP_PX = 2;
const GLYPH_CHIP_TOP_PX = 3;

/**
 * Pixel size for each clued-colour glyph on a tile `width` px wide carrying
 * `count` glyphs: 20% of the card width (18px on an 88px own-hand card,
 * 13px on a 64px teammate card), never below 10px, and shrunk so a
 * row of several glyphs (keep-hints on, e.g. a rainbow tile touched by
 * several colours) still fits inside the tile instead of being clipped.
 * Exported for its unit test.
 */
export function hintGlyphSizeFor(width: number, count: number): number {
  const base = Math.max(10, Math.round(width * 0.2));
  if (count <= 1) return base;
  const fit = Math.floor((width - GLYPH_CHIP_INSET_PX - GLYPH_GAP_PX * (count - 1)) / count);
  return Math.max(10, Math.min(base, fit));
}

/** Glyph sizes tried, largest first, for the chips drawn on a face-up tile
 * (`clueGlyphChipsFor`), plus chip padding, glyph gap and edge margin. 10px
 * is the preferred size; a crowded face (a rank-1 burst filling the tile,
 * rank 4's narrow middle band) steps down to 9 or 8px rather than cover a
 * burst. */
export const FACE_GLYPH_SIZES = [10, 9, 8] as const;
const FACE_CHIP_PAD_PX = 1;
const FACE_CHIP_GAP_PX = 1;
const FACE_CHIP_MARGIN_PX = 1;
/** Clearance kept between a chip and a burst disc, for anti-aliasing. */
const FACE_CHIP_CLEARANCE_PX = 0.5;

/** What a face-up tile's chips must keep clear of, in this overlay's own
 * pixel coordinates: the face's burst discs, and the face's visible box
 * (`width` x `height` from the overlay's origin) the chips must stay in. */
export interface FaceKeepClear {
  discs: readonly KeepClearDisc[];
  width: number;
  height: number;
}

export interface ClueGlyphChip {
  left: number;
  top: number;
  width: number;
  height: number;
  /** How many of the clued colours (oldest first) this chip carries. */
  count: number;
  direction: "row" | "column";
  glyphSize: number;
}

export interface ChipBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function chipSize(count: number, glyph: number, direction: ClueGlyphChip["direction"]): { width: number; height: number } {
  const long = count * glyph + (count - 1) * FACE_CHIP_GAP_PX + 2 * FACE_CHIP_PAD_PX;
  const short = glyph + 2 * FACE_CHIP_PAD_PX;
  return direction === "row" ? { width: long, height: short } : { width: short, height: long };
}

/** True when `box`, grown by `clearance` on every side, reaches into
 * `disc`. Exported for its test. */
export function boxTouchesDisc(box: ChipBox, disc: KeepClearDisc, clearance = 0): boolean {
  const nearestX = Math.max(box.left - clearance, Math.min(disc.cx, box.left + box.width + clearance));
  const nearestY = Math.max(box.top - clearance, Math.min(disc.cy, box.top + box.height + clearance));
  return Math.hypot(disc.cx - nearestX, disc.cy - nearestY) < disc.r;
}

function boxesOverlap(a: ChipBox, b: ChipBox, gap: number): boolean {
  return (
    a.left < b.left + b.width + gap &&
    b.left < a.left + a.width + gap &&
    a.top < b.top + b.height + gap &&
    b.top < a.top + a.height + gap
  );
}

type ChipPlacer = (width: number, height: number, chip: { width: number; height: number }) => { left: number; top: number };

/** Candidate chip spots in preference order: the top-right corner, the
 * top-left corner, the face's centre, the middle of the left and right
 * edges, top-centre, bottom-left, bottom-centre. Bottom-right is the
 * number-clue chip's corner and is never used. */
const CHIP_ANCHORS: ReadonlyArray<{ direction: ClueGlyphChip["direction"]; place: ChipPlacer }> = [
  { direction: "column", place: (w, _h, c) => ({ left: w - FACE_CHIP_MARGIN_PX - c.width, top: FACE_CHIP_MARGIN_PX }) },
  { direction: "column", place: () => ({ left: FACE_CHIP_MARGIN_PX, top: FACE_CHIP_MARGIN_PX }) },
  { direction: "row", place: (w, h, c) => ({ left: (w - c.width) / 2, top: (h - c.height) / 2 }) },
  { direction: "column", place: (_w, h, c) => ({ left: FACE_CHIP_MARGIN_PX, top: (h - c.height) / 2 }) },
  { direction: "column", place: (w, h, c) => ({ left: w - FACE_CHIP_MARGIN_PX - c.width, top: (h - c.height) / 2 }) },
  { direction: "row", place: (w, _h, c) => ({ left: (w - c.width) / 2, top: FACE_CHIP_MARGIN_PX }) },
  { direction: "row", place: (_w, h, c) => ({ left: FACE_CHIP_MARGIN_PX, top: h - FACE_CHIP_MARGIN_PX - c.height }) },
  { direction: "row", place: (w, h, c) => ({ left: (w - c.width) / 2, top: h - FACE_CHIP_MARGIN_PX - c.height }) },
];

/**
 * Panel round 2 (visual #1): where the colour-glyph chips go on a FACE-UP
 * tile so they never cover a rank burst. The round-1 top-centre chip sat on
 * burst ray tips at ranks 1-3 and, with two or three glyphs (a rainbow tile
 * with keep-hints on), on the inner halves of rank 4/5's corner bursts.
 * Burst count is the face's only rank signal (owner, 06.1-07), so that hid
 * rank information.
 *
 * For each glyph size (largest first): all `count` glyphs share one chip at
 * the first anchor that stays inside the face, clears every burst disc and
 * every `avoid` box (the number-clue chip); failing that, the glyphs are
 * spread one per chip over the free anchors, still oldest first. The first
 * size at which every glyph finds a free spot wins. Only when none does
 * (four or more colours on one tile) are the smallest chips placed at the
 * first anchors not already used. Pure; exported for its test.
 */
export function clueGlyphChipsFor(
  count: number,
  face: FaceKeepClear,
  avoid: readonly ChipBox[] = [],
): ClueGlyphChip[] {
  if (count <= 0) return [];

  function chipAt(anchorIndex: number, n: number, glyph: number): ClueGlyphChip {
    const anchor = CHIP_ANCHORS[anchorIndex]!;
    const size = chipSize(n, glyph, anchor.direction);
    const { left, top } = anchor.place(face.width, face.height, size);
    return { left: Math.round(left), top: Math.round(top), ...size, count: n, direction: anchor.direction, glyphSize: glyph };
  }

  function fits(box: ChipBox, placed: readonly ChipBox[]): boolean {
    if (box.left < 0 || box.top < 0 || box.left + box.width > face.width || box.top + box.height > face.height) {
      return false;
    }
    if (face.discs.some((disc) => boxTouchesDisc(box, disc, FACE_CHIP_CLEARANCE_PX))) return false;
    if (avoid.some((other) => boxesOverlap(box, other, FACE_CHIP_GAP_PX))) return false;
    return !placed.some((other) => boxesOverlap(box, other, FACE_CHIP_GAP_PX));
  }

  for (const glyph of FACE_GLYPH_SIZES) {
    for (let i = 0; i < CHIP_ANCHORS.length; i += 1) {
      const chip = chipAt(i, count, glyph);
      if (fits(chip, [])) return [chip];
    }
    const placed: ClueGlyphChip[] = [];
    for (let i = 0; i < CHIP_ANCHORS.length && placed.length < count; i += 1) {
      const chip = chipAt(i, 1, glyph);
      if (fits(chip, placed)) placed.push(chip);
    }
    if (placed.length === count) return placed;
  }

  const smallest: number = FACE_GLYPH_SIZES[FACE_GLYPH_SIZES.length - 1]!;
  const placed: ClueGlyphChip[] = [];
  for (let i = 0; i < CHIP_ANCHORS.length && placed.length < count; i += 1) {
    const chip = chipAt(i, 1, smallest);
    if (!placed.some((other) => boxesOverlap(chip, other, 0))) placed.push(chip);
  }
  while (placed.length < count) placed.push(chipAt(0, 1, smallest));
  return placed;
}

/** The number-clue chip's box (bottom-right, `--space-xs` inset, one
 * Label-size digit), kept clear by the glyph chips on a face-up tile.
 * Exported for its test. */
export function numeralChipBox(width: number, height: number): ChipBox {
  const inset = 4;
  const chipWidth = 18;
  const chipHeight = 22;
  return { left: width - inset - chipWidth, top: height - inset - chipHeight, width: chipWidth, height: chipHeight };
}

/**
 * D-01..D-07 (HINT-01..04): replaces the deleted automatic clue-mark pip
 * rows.
 *
 * UAT sixth owner review (gaps 32/33/35, 2026-09-18) rebuilt this
 * component's colour channel:
 * - Gap 32: a colour clue's highlight is a thin inset RING drawn in that
 *   suit's own `--color-suit-*` hue — never the shared yellow
 *   `--color-card-glow` luminosity colour, which this file never
 *   references. The colourblind-safe non-colour marker (a faint suit
 *   glyph, D-04) is kept alongside the ring so colour is never the sole
 *   carrier. (It was faint, 12px at 35% opacity; it is now a full-opacity
 *   glyph on a dark chip so a colourblind player can actually read it.)
 * - Gap 33: there is no translucent colour wash across the tile face
 *   anymore — the ring is the entire highlight; it paints no fill.
 * - Gap 35: the Phase 6 luminosity frame (`data-luminosity`,
 *   `LUMINOSITY_FRAME`, `--color-card-glow` border) that used to sit
 *   underneath this overlay and never cleared is deleted entirely (see
 *   `hanabi-visual-logic.ts`'s header comment). This overlay — gated by
 *   `visible`, which the caller derives from `hintsVisibleForCard` — is now
 *   the ONLY clue-driven visual on a card, so its lifetime already is
 *   exactly the keep-hints-visible toggle's lifetime; there is nothing
 *   else left to clear.
 *
 * A number clue stamps a numeral chip on the tile back, unchanged (the
 * owner explicitly kept this one as-is).
 *
 * Two display modes, switched by the `accumulate` prop, which the board
 * sets from the keep-hints-visible preference alone:
 * - `accumulate: false` (default) — gap 34's behaviour: at most ONE of
 *   {colour, number}, the most recent clue's own channel. With the default
 *   lifetime a hint clears as soon as the next player acts, so the newest
 *   clue is the whole story.
 * - `accumulate: true` — every clue the card has received: an arc per
 *   clued colour plus the numeral, together. The owner reported that a
 *   retained hint being overwritten by the next one "isn't well-retained"
 *   (2026-09-19), which is the whole point of the toggle. This is NOT a
 *   re-reversal of gap 34 — that decision still governs the default mode,
 *   and the two branches must stay distinct.
 * No ruled-out/negative clue information is rendered here or anywhere
 * else (D-07, owner-confirmed 2026-09-17, "Let it go") — `hintDisplayFor`
 * reads only `facts.positiveClues`.
 *
 * D-15 own-hand identity boundary: this file's props type is `facts: CardFacts`
 * only — never a card object, never a bare `suit`/`rank` prop — so both
 * exported components can safely render into the viewer's own hidden hand.
 * Passing the CLUED suit into `SuitGlyph` is safe even on the own-hand path
 * (the clue itself already revealed that suit to the viewer), but the
 * glyph-identity opt-in flag `SuitGlyph` accepts must never be turned on
 * anywhere in this file — turning it on would put a suit-identity DOM
 * marker into the markup, which is a stronger signal than the clue actually
 * grants. `OwnHintIndicator` and `TeammateHintIndicator` are two thin named
 * exports over the same overlay so a source-scan-style guard can still
 * address the own-hand path directly (own-hand-source.test.ts's
 * HINT_INDICATOR_PATH scan).
 */
function HintOverlay({ facts, visible, width, height, testId, accumulate = false, keepClear }: HintIndicatorProps) {
  if (!visible) return null;

  const { colorHints, numberHints } = hintDisplayFor(facts, { accumulate });
  const suit = colorHints[0] ?? null;
  const rank = numberHints[0] ?? null;
  if (suit === null && rank === null) return null;

  /* One arc per clued colour, oldest first, clockwise from the top. Built
     with hard stops (each colour's start and end angle are identical
     between neighbouring stops) so the ring reads as N solid arcs, never a
     blend — a blended blue/red would invent a purple that means nothing. */
  const arcSize = colorHints.length > 0 ? 360 / colorHints.length : 0;
  const conicStops = colorHints
    .map((hinted, i) => `${SUIT_VISUALS[hinted].hueVar} ${i * arcSize}deg ${(i + 1) * arcSize}deg`)
    .join(", ");
  /* Gap 33 (no wash across the tile face) applies to the gradient ring too:
     a conic gradient paints the whole box, so the centre is masked out and
     only the RING_PX padding band survives. Two mask layers — the full box
     and the content box — composited with `exclude` leaves the border band
     alone. `WebkitMaskComposite: "xor"` is the older Safari spelling of the
     same operation and is harmless where the standard property applies.
     The mask layers are spelled `black`, not a hex literal: this file is
     source-scanned for hex colours (hint-render.test.ts). A mask reads only
     alpha, so the keyword is equivalent. */
  const gradientRingStyle = {
    padding: RING_PX,
    background: `conic-gradient(from ${RING_START_DEG}deg, ${conicStops})`,
    mask: "linear-gradient(black 0 0) content-box, linear-gradient(black 0 0)",
    maskComposite: "exclude",
    WebkitMask: "linear-gradient(black 0 0) content-box, linear-gradient(black 0 0)",
    WebkitMaskComposite: "xor",
  } as const;

  return (
    <span
      data-testid={testId}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-md"
      // Above the card art and the tile-colour tint (lib/hanabi-layers.ts):
      // without an explicit z-index this overlay painted UNDER a teammate
      // card's z-indexed art, hiding the clue ring entirely.
      style={{ width, height, zIndex: CARD_LAYER.hint }}
    >
      {suit !== null && (
        <>
          {/* UAT gap 32/33: a ring in the clue's own suit colour, painted
              with an inset box-shadow so it never fills the tile face —
              highlight only, no wash. Never `--color-card-glow`.
              One clued colour keeps exactly this ring; several (only
              reachable while keep-hints is on, and in practice a rainbow
              tile touched by two colour clues) split it into one arc each,
              which is what makes a rainbow readable as rainbow. */}
          {colorHints.length === 1 ? (
            <span
              data-testid="hint-color-ring"
              className="absolute inset-0 rounded-md"
              style={{
                boxShadow: `inset 0 0 0 ${RING_PX}px ${SUIT_VISUALS[suit].hueVar}`,
              }}
            />
          ) : (
            <span
              data-testid="hint-color-ring"
              data-ring-colors={colorHints.length}
              className="absolute inset-0 rounded-md"
              style={gradientRingStyle}
            />
          )}
          {/* One glyph per clued colour, in the same oldest-first order as
              the arcs, so colour is never the sole carrier of a retained
              clue (D-04). The glyph used to be 12px at 35% opacity, which
              left a red-green colourblind player reading the ring hue
              alone; it is now drawn at full opacity on a dark chip, so the
              suit SHAPE carries the clue. Facts only: these are the
              colours the clue itself named. Panel round 2: the round-1
              comment claimed top-centre was free of bursts on a face-up
              card; it is not (ranks 1-3 ray tips, rank 4/5 corner bursts
              with several glyphs), so a face-up tile places its chips with
              clueGlyphChipsFor instead. */}
          {keepClear === undefined ? (
            <span
              data-testid="hint-color-glyphs"
              className="absolute flex items-center rounded-full"
              // A card back (own hand, spectator) is empty, so the chip sits
              // top-centre and is sized to the card for legibility.
              style={{
                top: GLYPH_CHIP_TOP_PX,
                left: "50%",
                transform: "translateX(-50%)",
                gap: GLYPH_GAP_PX,
                padding: 2,
                backgroundColor: "var(--color-bg)",
                boxShadow: "0 0 0 1px var(--color-border)",
              }}
            >
              {colorHints.map((hinted) => (
                <SuitGlyph key={hinted} suit={hinted} size={hintGlyphSizeFor(width, colorHints.length)} />
              ))}
            </span>
          ) : (
            <FaceGlyphChips
              colors={colorHints}
              width={width}
              height={height}
              keepClear={keepClear}
              avoidNumeral={rank !== null}
            />
          )}
        </>
      )}
      {rank !== null && (
        <span
          data-testid="hint-numeral"
          className="absolute rounded px-[length:var(--space-xs)] text-[length:var(--text-label)] font-semibold"
          style={{
            bottom: "var(--space-xs)",
            right: "var(--space-xs)",
            backgroundColor: "var(--color-surface)",
            color: "var(--color-text)",
            lineHeight: "var(--text-label--line-height)",
          }}
        >
          {rank}
        </span>
      )}
    </span>
  );
}

/** A face-up tile's glyph chips (see `clueGlyphChipsFor`): small, placed
 * clear of every rank burst and of the number-clue chip, on a slightly
 * translucent ground so the face still reads around them. */
function FaceGlyphChips({
  colors,
  width,
  height,
  keepClear,
  avoidNumeral,
}: {
  colors: readonly Suit[];
  width: number;
  height: number;
  keepClear: FaceKeepClear;
  avoidNumeral: boolean;
}) {
  const chips = clueGlyphChipsFor(colors.length, keepClear, avoidNumeral ? [numeralChipBox(width, height)] : []);
  let start = 0;
  return (
    <>
      {chips.map((chip) => {
        const glyphs = colors.slice(start, start + chip.count);
        start += chip.count;
        return (
          <span
            key={glyphs.join("-")}
            data-testid="hint-color-glyphs"
            data-chip-box={`${chip.left},${chip.top},${chip.width},${chip.height}`}
            className="absolute flex items-center justify-center rounded-[3px]"
            style={{
              left: chip.left,
              top: chip.top,
              width: chip.width,
              height: chip.height,
              flexDirection: chip.direction,
              gap: FACE_CHIP_GAP_PX,
              backgroundColor: "color-mix(in srgb, var(--color-bg) 78%, transparent)",
              boxShadow: "0 0 0 1px var(--color-border)",
            }}
          >
            {glyphs.map((hinted) => (
              <SuitGlyph key={hinted} suit={hinted} size={chip.glyphSize} />
            ))}
          </span>
        );
      })}
    </>
  );
}

/** Own-hand variant — facts only, D-15 boundary, see file header. */
export function OwnHintIndicator(props: HintIndicatorProps) {
  return <HintOverlay {...props} />;
}

/** Teammate variant — same facts-only inputs and composition (teammates
 * already see their own facts too, per Phase 6's existing precedent). */
export function TeammateHintIndicator(props: HintIndicatorProps) {
  return <HintOverlay {...props} />;
}
