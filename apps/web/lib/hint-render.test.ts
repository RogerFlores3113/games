// HINT-01/02/04 (D-02..D-07): render-contract guards for the tile-borne hint
// overlay. Mirrors firework-card-render.test.ts's renderToStaticMarkup +
// countOccurrences scaffold since this is the exact same "server-render,
// string-assert the DOM, source-scan for hex" discipline.
//
// UAT sixth owner review (gaps 32-35, 2026-09-18) rewrote this contract:
// - gap 32/33: a colour clue renders a suit-coloured RING (inset box-shadow
//   referencing the suit's own `--color-suit-*` hue token) instead of a
//   translucent `color-mix` wash across the tile face.
// - gap 34 (D-06 overturned): a card carries at most ONE channel at a time
//   — the most recent clue's own type — never both a colour ring and a
//   numeral simultaneously from two different clues.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CardFacts } from "./hanabi-visual-logic";
import {
  boxTouchesDisc,
  clueGlyphChipsFor,
  FACE_GLYPH_SIZES,
  type FaceKeepClear,
  hintGlyphSizeFor,
  numeralChipBox,
  OwnHintIndicator,
  TeammateHintIndicator,
} from "../components/hanabi/HintIndicator";
import { burstKeepClearFor } from "./suit-visuals";

const SOURCE_PATH = fileURLToPath(new URL("../components/hanabi/HintIndicator.tsx", import.meta.url));
const source = readFileSync(SOURCE_PATH, "utf-8");

function factsFor(partial: Partial<CardFacts> = {}): CardFacts {
  return {
    possibleSuits: [],
    possibleRanks: [],
    positiveClues: [],
    negativeClues: [],
    ...partial,
  };
}

const COLOR_ONLY = factsFor({ positiveClues: [{ type: "color", value: "red" }] });
const NUMBER_ONLY = factsFor({ positiveClues: [{ type: "rank", value: 3 }] });
// D-06 overturned (gap 34): a card told colour then rank shows ONLY the
// rank — the most recent clue — never both.
const COLOR_THEN_RANK = factsFor({
  positiveClues: [
    { type: "color", value: "blue" },
    { type: "rank", value: 4 },
  ],
});
// The reverse order shows only the colour.
const RANK_THEN_COLOR = factsFor({
  positiveClues: [
    { type: "rank", value: 4 },
    { type: "color", value: "blue" },
  ],
});
const NO_HINTS = factsFor();
// A rainbow tile touched by two different colour clues — impossible to show
// at all under latest-only, and the case the accumulating display exists for.
const TWO_COLORS = factsFor({
  positiveClues: [
    { type: "color", value: "blue" },
    { type: "color", value: "red" },
  ],
});

describe("hint-render", () => {
  it("with a colour hint present, renders a suit-coloured ring (not the shared yellow luminosity colour) and a faint SuitGlyph marker, no numeral", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: COLOR_ONLY, visible: true, width: 88, height: 100, testId: "hint-1" }),
    );
    expect(markup).toContain('data-testid="hint-color-ring"');
    expect(markup).toContain("var(--color-suit-red)");
    expect(markup).not.toContain("var(--color-card-glow)");
    expect(markup).not.toContain("color-mix");
    expect(markup.match(/<svg/g)?.length).toBe(1);
    expect(markup).not.toContain("hint-numeral");
  });

  it("with a number hint present, renders a numeral chip in the bottom-right carrying data-testid=hint-numeral and the numeral text, no ring", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: NUMBER_ONLY, visible: true, width: 88, height: 100, testId: "hint-2" }),
    );
    expect(markup).toContain('data-testid="hint-numeral"');
    expect(markup).toMatch(/data-testid="hint-numeral"[^<]*>3</);
    expect(markup).not.toContain('data-testid="hint-color-ring"');
  });

  it("D-06 overturned (gap 34): a card told colour then rank shows only the rank — no ring, no glyph, numeral only", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: COLOR_THEN_RANK, visible: true, width: 88, height: 100, testId: "hint-3" }),
    );
    expect(markup).not.toContain('data-testid="hint-color-ring"');
    expect(markup).not.toContain("var(--color-suit-blue)");
    expect(markup).toContain('data-testid="hint-numeral"');
    expect(markup).toMatch(/data-testid="hint-numeral"[^<]*>4</);
  });

  it("D-06 overturned (gap 34): a card told rank then colour shows only the colour — ring present, no numeral", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: RANK_THEN_COLOR, visible: true, width: 88, height: 100, testId: "hint-4" }),
    );
    expect(markup).toContain('data-testid="hint-color-ring"');
    expect(markup).toContain("var(--color-suit-blue)");
    expect(markup).not.toContain("hint-numeral");
  });

  it("with no hints, the component renders nothing", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: NO_HINTS, visible: true, width: 88, height: 100, testId: "hint-5" }),
    );
    expect(markup).toBe("");
  });

  it("with visible=false, renders nothing regardless of hints", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: RANK_THEN_COLOR, visible: false, width: 88, height: 100, testId: "hint-6" }),
    );
    expect(markup).toBe("");
  });

  it("the own-hand variant's props type has no card/suit/rank member; passing the same facts twice renders byte-identical markup", () => {
    const first = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: RANK_THEN_COLOR, visible: true, width: 88, height: 100, testId: "hint-7" }),
    );
    const second = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: factsFor({ ...RANK_THEN_COLOR }), visible: true, width: 88, height: 100, testId: "hint-7" }),
    );
    expect(first).toBe(second);
  });

  it("the teammate variant renders the same ring/marker/numeral composition from the same hint inputs", () => {
    const ownMarkup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: RANK_THEN_COLOR, visible: true, width: 64, height: 78, testId: "hint-8" }),
    );
    const teammateMarkup = renderToStaticMarkup(
      createElement(TeammateHintIndicator, { facts: RANK_THEN_COLOR, visible: true, width: 64, height: 78, testId: "hint-8" }),
    );
    expect(teammateMarkup).toBe(ownMarkup);
  });

  // Owner report 2026-09-19: with keep-hints on, a new clue was overwriting
  // the previous one. These guard the accumulating display the toggle now
  // switches on; every test above still covers the default mode unchanged.
  it("accumulate: a card told blue then 4 renders the ring AND the numeral together", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, {
        facts: COLOR_THEN_RANK,
        visible: true,
        width: 88,
        height: 100,
        testId: "hint-acc-1",
        accumulate: true,
      }),
    );
    expect(markup).toContain('data-testid="hint-color-ring"');
    expect(markup).toContain("var(--color-suit-blue)");
    expect(markup).toContain('data-testid="hint-numeral"');
    expect(markup).toContain(">4<");
  });

  it("accumulate: two colour clues render one split ring carrying both suit hues and a glyph each", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, {
        facts: TWO_COLORS,
        visible: true,
        width: 88,
        height: 100,
        testId: "hint-acc-2",
        accumulate: true,
      }),
    );
    expect(markup).toContain('data-ring-colors="2"');
    expect(markup).toContain("conic-gradient");
    expect(markup).toContain("var(--color-suit-blue)");
    expect(markup).toContain("var(--color-suit-red)");
    // Gap 33 still holds: the gradient is masked to the border band, so the
    // ring paints no fill across the tile face.
    expect(markup).toContain("content-box");
  });

  it("accumulate: a single colour keeps the plain inset box-shadow ring, no gradient", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, {
        facts: COLOR_ONLY,
        visible: true,
        width: 88,
        height: 100,
        testId: "hint-acc-3",
        accumulate: true,
      }),
    );
    expect(markup).toContain("inset 0 0 0 3px var(--color-suit-red)");
    expect(markup).not.toContain("conic-gradient");
  });

  it("accumulate defaults to off: the same facts render gap 34's latest-only display", () => {
    const withoutFlag = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: COLOR_THEN_RANK, visible: true, width: 88, height: 100, testId: "hint-acc-4" }),
    );
    const explicitlyOff = renderToStaticMarkup(
      createElement(OwnHintIndicator, {
        facts: COLOR_THEN_RANK,
        visible: true,
        width: 88,
        height: 100,
        testId: "hint-acc-4",
        accumulate: false,
      }),
    );
    expect(withoutFlag).toBe(explicitlyOff);
    expect(withoutFlag).not.toContain('data-testid="hint-color-ring"');
  });

  it("accumulate: the teammate variant composes identically to the own-hand one", () => {
    const own = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: TWO_COLORS, visible: true, width: 64, height: 78, testId: "hint-acc-5", accumulate: true }),
    );
    const teammate = renderToStaticMarkup(
      createElement(TeammateHintIndicator, { facts: TWO_COLORS, visible: true, width: 64, height: 78, testId: "hint-acc-5", accumulate: true }),
    );
    expect(teammate).toBe(own);
  });

  it("HintIndicator.tsx source contains no hex colour literal", () => {
    const withoutComments = source
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
      .join("\n");
    const hexMatches = withoutComments.match(/#[0-9A-Fa-f]{3,8}/g) ?? [];
    expect(hexMatches.length).toBe(0);
  });
});

// 2026-12 polish pass (visual/accessibility review): the colourblind-safe
// glyph that rides with a colour clue was 12px at 35% opacity, so a
// red-green colourblind player effectively read the ring hue alone.
describe("hint colour glyph legibility", () => {
  it("renders the clued colour's glyph at full opacity on a dark chip, sized to the card", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: COLOR_ONLY, visible: true, width: 88, height: 100, testId: "hint-glyph-1" }),
    );
    expect(markup).toContain('data-testid="hint-color-glyphs"');
    expect(markup).not.toMatch(/data-testid="hint-color-glyphs"[^>]*opacity/);
    expect(markup).toMatch(/data-testid="hint-color-glyphs"[^>]*background-color:var\(--color-bg\)/);
    expect(markup).toContain(`width="${hintGlyphSizeFor(88, 1)}"`);
    // Still no suit-identity marker on the glyph (D-15).
    expect(markup).not.toContain("data-glyph");
  });

  it("a number-only clue renders no glyph chip", () => {
    const markup = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts: NUMBER_ONLY, visible: true, width: 88, height: 100, testId: "hint-glyph-2" }),
    );
    expect(markup).not.toContain("hint-color-glyphs");
  });

  it("hintGlyphSizeFor: a fifth of the card width, never below 10px, and a row of glyphs fits inside the card", () => {
    expect(hintGlyphSizeFor(88, 1)).toBe(18);
    expect(hintGlyphSizeFor(64, 1)).toBe(13);
    expect(hintGlyphSizeFor(20, 1)).toBe(10);
    for (const width of [64, 88]) {
      for (let count = 1; count <= 6; count += 1) {
        const size = hintGlyphSizeFor(width, count);
        expect(size).toBeGreaterThanOrEqual(10);
        expect(size).toBeLessThanOrEqual(hintGlyphSizeFor(width, 1));
        if (count <= 4) expect(count * size + (count - 1) * 2 + 12).toBeLessThanOrEqual(width);
      }
    }
  });
});

// Panel round 2 (visual #1): on a teammate's FACE-UP tile the glyph chip
// covered rank bursts (the top-centre chip sat on rank 1-3 ray tips and,
// with two or three glyphs, on rank 4/5's corner bursts). Burst count is
// the face's only rank signal (owner, 06.1-07), so the chips now keep out
// of every burst disc.
describe("hint colour glyph chips on a face-up tile never cover a rank burst", () => {
  // TeammateCard's 64x78 face, seen from the hint overlay, which sits inside
  // the tile's 1px border.
  const W = 64;
  const H = 78;
  const RANKS = [1, 2, 3, 4, 5] as const;
  const COLORS = ["red", "yellow", "green", "blue", "white"] as const;

  function faceFor(rank: (typeof RANKS)[number]): FaceKeepClear {
    return { discs: burstKeepClearFor(rank, W, H, -1), width: W - 2, height: H - 2 };
  }

  function apart(a: { left: number; top: number; width: number; height: number }, b: typeof a): boolean {
    return a.left + a.width <= b.left || b.left + b.width <= a.left || a.top + a.height <= b.top || b.top + b.height <= a.top;
  }

  for (const rank of RANKS) {
    for (const count of [1, 2, 3]) {
      for (const withNumeral of [false, true]) {
        it(`rank ${rank}, ${count} glyph(s)${withNumeral ? " plus a number clue" : ""}: chips are inside the face, clear of every burst and of each other`, () => {
          const face = faceFor(rank);
          const avoid = withNumeral ? [numeralChipBox(W, H)] : [];
          const chips = clueGlyphChipsFor(count, face, avoid);
          expect(chips.reduce((sum, chip) => sum + chip.count, 0)).toBe(count);
          for (const chip of chips) {
            expect(chip.glyphSize).toBeGreaterThanOrEqual(8);
            expect(chip.left).toBeGreaterThanOrEqual(0);
            expect(chip.top).toBeGreaterThanOrEqual(0);
            expect(chip.left + chip.width).toBeLessThanOrEqual(face.width);
            expect(chip.top + chip.height).toBeLessThanOrEqual(face.height);
            for (const disc of face.discs) expect(boxTouchesDisc(chip, disc)).toBe(false);
            for (const box of avoid) expect(apart(chip, box)).toBe(true);
          }
          for (let i = 0; i < chips.length; i += 1) {
            for (let j = i + 1; j < chips.length; j += 1) expect(apart(chips[i]!, chips[j]!)).toBe(true);
          }
        });
      }
    }
  }

  it("a single colour clue keeps the full 10px glyph on ranks 2-5; rank 1's tile-filling burst leaves room for 9px corners", () => {
    for (const rank of [2, 3, 4, 5] as const) {
      expect(clueGlyphChipsFor(1, faceFor(rank)).map((chip) => chip.glyphSize)).toEqual([FACE_GLYPH_SIZES[0]]);
    }
    expect(clueGlyphChipsFor(1, faceFor(1)).map((chip) => chip.glyphSize)).toEqual([FACE_GLYPH_SIZES[1]]);
  });

  it("four or five colours on one rainbow tile still render every glyph inside the face", () => {
    for (const rank of RANKS) {
      for (const count of [4, 5]) {
        const face = faceFor(rank);
        const chips = clueGlyphChipsFor(count, face);
        expect(chips.reduce((sum, chip) => sum + chip.count, 0)).toBe(count);
        for (const chip of chips) {
          expect(chip.left + chip.width).toBeLessThanOrEqual(face.width);
          expect(chip.top + chip.height).toBeLessThanOrEqual(face.height);
        }
      }
    }
  });

  it("renders the placed chips on the teammate tile, and leaves the own-hand chip top-centre", () => {
    const facts = factsFor({ positiveClues: COLORS.slice(0, 3).map((value) => ({ type: "color" as const, value })) });
    const face = faceFor(5);
    const teammate = renderToStaticMarkup(
      createElement(TeammateHintIndicator, {
        facts,
        visible: true,
        width: W,
        height: H,
        testId: "hint-face-1",
        accumulate: true,
        keepClear: face,
      }),
    );
    const boxes = [...teammate.matchAll(/data-chip-box="(\d+),(\d+),(\d+),(\d+)"/g)].map((m) => ({
      left: Number(m[1]),
      top: Number(m[2]),
      width: Number(m[3]),
      height: Number(m[4]),
    }));
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      for (const disc of face.discs) expect(boxTouchesDisc(box, disc)).toBe(false);
    }
    expect((teammate.match(/<svg/g) ?? []).length).toBe(3);
    expect(teammate).not.toContain("translateX(-50%)");
    expect(teammate).not.toContain("data-glyph");

    const own = renderToStaticMarkup(
      createElement(OwnHintIndicator, { facts, visible: true, width: 88, height: 100, testId: "hint-face-2", accumulate: true }),
    );
    expect(own).toContain("translateX(-50%)");
    expect(own).not.toContain("data-chip-box");
  });
});
