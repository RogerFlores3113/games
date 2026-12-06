// D-09/D-10/D-11 (ART-01, plan 06.1-02): render-contract guards for the
// firework-burst card components. Mirrors own-hand-render.test.ts's
// renderToStaticMarkup pattern (server-render, string-assert the DOM) since
// these are the components that will sit behind the D-15 own-hand identity
// boundary once wired into the table in a later plan.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  CARD_BACK_SKY_SRC,
  CARD_BACK_SKY_TILE_PX,
  CARD_FACE_HAIRLINE,
  FireworkCardBack,
  type FireworkCardBackProps,
  FireworkCardFace,
} from "../components/hanabi/FireworkCard";
import { SuitGlyph } from "../components/hanabi/SuitGlyph";
import { CARD_BACK_ART } from "./suit-visuals";

const SOURCE_PATH = fileURLToPath(new URL("../components/hanabi/FireworkCard.tsx", import.meta.url));
const source = readFileSync(SOURCE_PATH, "utf-8");

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

/** Art v2: React 19's static renderer hoists a `<link rel="preload"
 * as="image">` for each sprite ahead of the markup. Tests that anchor on
 * the face's own outer `<span` strip those first. */
function withoutPreloads(markup: string): string {
  const stripped = markup.replace(/^(<link rel="preload" as="image"[^>]*\/>)+/, "");
  expect(stripped.startsWith("<span")).toBe(true);
  return stripped;
}

describe("firework-card-render", () => {
  it("FireworkCardFace with exposeSuit renders exactly one data-glyph, rank bursts, and an accessible label with suit and rank (no visible numeral)", () => {
    const markup = renderToStaticMarkup(
      createElement(FireworkCardFace, { suit: "red", rank: 3, width: 64, height: 84, exposeSuit: true }),
    );
    expect(countOccurrences(markup, 'data-glyph="red"')).toBe(1);
    // Art v2 (owner, 2026-12-05): each burst is a PixelLab sprite <img>.
    expect(countOccurrences(markup, "<img")).toBe(3);
    // Owner override (06.1-07 Task 3): no corner numeral at any size — rank
    // reads from burst count only, plus this accessible label for
    // screen readers / e2e selectors.
    expect(markup).toContain('aria-label="Red 3"');
    expect(markup).not.toMatch(/>3</);
  });

  it("FireworkCardFace without exposeSuit emits no data-glyph and no accessible rank/suit label", () => {
    const markup = renderToStaticMarkup(
      createElement(FireworkCardFace, { suit: "blue", rank: 2, width: 64, height: 84 }),
    );
    expect(markup).not.toContain("data-glyph");
    expect(markup).not.toContain("aria-label");
    expect(markup).not.toMatch(/>2</);
  });

  it("FireworkCardFace with showBurstCount false renders exactly one burst and no visible numeral", () => {
    const markup = renderToStaticMarkup(
      createElement(FireworkCardFace, {
        suit: "green",
        rank: 5,
        width: 48,
        height: 64,
        showBurstCount: false,
      }),
    );
    expect(countOccurrences(markup, "<img")).toBe(1);
    expect(markup).not.toMatch(/>5</);
  });

  it("every rank 1-5 renders exactly rank bursts when showBurstCount is true", () => {
    for (const rank of [1, 2, 3, 4, 5] as const) {
      const markup = renderToStaticMarkup(
        createElement(FireworkCardFace, { suit: "white", rank, width: 88, height: 112 }),
      );
      expect(countOccurrences(markup, "<img")).toBe(rank);
      expect(markup).not.toContain("<svg");
    }
  });

  it("FireworkCardBack renders byte-identical markup across two renders with no identity signal", () => {
    const first = renderToStaticMarkup(createElement(FireworkCardBack, { width: 88, height: 112 }));
    const second = renderToStaticMarkup(createElement(FireworkCardBack, { width: 88, height: 112 }));
    expect(first).toBe(second);
    expect(first).not.toContain("data-glyph");
    expect(first).not.toContain("--color-suit-");
    expect(first).not.toContain("card-identity");
  });

  it("FireworkCardBack renders a flat tile fill plus a picture-frame double outline (outer edge + inset), no card-like emblem/glow", () => {
    // Owner override (06.1-07 Task 3): first "make it the outline of a
    // rectangle - this is too cardlike, it should be tilelike", then "the
    // cards have the outline, then the back has another outline inside it.
    // like a picture frame" — replaces the old unlit-shell-emblem + glow-arc
    // card back with a tile fill plus TWO concentric outlines and an empty
    // interior.
    const markup = renderToStaticMarkup(createElement(FireworkCardBack, { width: 88, height: 112 }));
    expect(countOccurrences(markup, "<path")).toBe(3);
    expect(countOccurrences(markup, 'fill-rule="evenodd"')).toBe(2);
    expect(markup).toContain("var(--color-bg)");
    // 2026-12 polish pass: the two frame lines moved from --color-border
    // (about 1.4:1 on --color-bg, invisible) to --color-text-muted at partial
    // opacity, the outer edge stronger than the inner mat.
    expect(countOccurrences(markup, "var(--color-text-muted)")).toBe(2);
    expect(markup).toContain('opacity="0.7"');
    expect(markup).toContain('opacity="0.45"');
    expect(markup).not.toContain("var(--color-border)");
    expect(markup).not.toContain("var(--color-card-glow)");
  });

  it("FireworkCard.tsx source contains no hex colour literal", () => {
    const withoutComments = source
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
    const hexMatches = withoutComments.match(/#[0-9A-Fa-f]{3,8}/g) ?? [];
    expect(hexMatches.length).toBe(0);
  });

  it("art v2: a Rainbow face draws the multicolour rainbow sprite (pixel colours are pinned in burst-sprites.test.ts)", () => {
    const markup = renderToStaticMarkup(
      createElement(FireworkCardFace, { suit: "rainbow", rank: 1, width: 64, height: 84, exposeSuit: true }),
    );
    expect(countOccurrences(markup, '<img src="/hanabi/bursts/rainbow.png"')).toBe(1);
    expect(markup).not.toMatch(/#[0-9A-Fa-f]{3,8}/);
  });

  it("art v2: if a sprite fails to load, BurstSprite falls back to the suit's vector SuitGlyph", () => {
    const burstSource = readFileSync(
      fileURLToPath(new URL("../components/hanabi/BurstSprite.tsx", import.meta.url)),
      "utf-8",
    );
    expect(burstSource).toMatch(/onError=\{\(\) => setFailed\(true\)\}/);
    expect(burstSource).toMatch(/if \(failed\) return <SuitGlyph suit=\{suit\} size=\{size\} \/>/);
  });

  it("the vector fallback for Rainbow (SuitGlyph) is a multicolour linearGradient fill, not a flat single-tone fill", () => {
    const markup = renderToStaticMarkup(createElement(SuitGlyph, { suit: "rainbow", size: 64 }));
    expect(markup).toContain("<linearGradient");
    expect(countOccurrences(markup, "<stop")).toBe(5);
    expect(markup).toContain("url(#");
    // Every stop must be one of the existing suit hue tokens (D-11: no new
    // hex literals for the owner's "actually rainbow" override).
    expect(markup).not.toMatch(/#[0-9A-Fa-f]{3,8}/);
  });

  it("owner report (2026-09-19): a rank-1 burst's centre is within 1px of the tile's own content-box centre, and the identity outline is never on the same element the burst position is computed against", () => {
    // Regression for the containing-block bug: the burst wrapper span must
    // carry no border of its own (a border there would shift the absolute-
    // positioned burst's containing block by the border width, see this
    // component's own header comment) — the border lives on a separate
    // `inset: 0` overlay instead.
    const width = 50;
    const height = 65;
    const markup = withoutPreloads(
      renderToStaticMarkup(createElement(FireworkCardFace, { suit: "red", rank: 1, width, height })),
    );
    const wrapperStyle = markup.match(/^<span[^>]*style="([^"]*)"/)?.[1] ?? "";
    expect(wrapperStyle).not.toMatch(/border/);
    const overlayStyle = markup.match(/style="([^"]*border[^"]*)"/)?.[1] ?? "";
    expect(overlayStyle).toContain("border:2px solid var(--color-token-disc)");

    // Rank 1 is a single full-size burst (cx=0.5, cy=0.5, scale=1) — its
    // computed left/top must place its centre within 1px of (width/2,
    // height/2), the tile's own content-box centre.
    const burstMatch = markup.match(/<span aria-hidden="true" class="absolute" style="left:([-\d.]+)(?:px)?;top:([-\d.]+)(?:px)?"/);
    expect(burstMatch).not.toBeNull();
    const left = Number(burstMatch?.[1]);
    const top = Number(burstMatch?.[2]);
    const burstSize = Math.min(width, height); // scale 1
    const burstCenterX = left + burstSize / 2;
    const burstCenterY = top + burstSize / 2;
    expect(Math.abs(burstCenterX - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(burstCenterY - height / 2)).toBeLessThanOrEqual(1);
  });

  it("multiple rainbow fallback glyphs get distinct gradient ids (no DOM id collision)", () => {
    // If a rank-5 rainbow card's sprite failed, five SuitGlyph fallbacks
    // render on one card — each instance must mint its own gradient id via
    // useId().
    const markup = renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        ...[0, 1, 2, 3, 4].map((key) => createElement(SuitGlyph, { key, suit: "rainbow", size: 22 })),
      ),
    );
    const ids = [...markup.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBe(5);
    expect(new Set(ids).size).toBe(5);
  });

  // Panel round 2 (visual #5) removed a pixel-art PNG overlay that duplicated
  // the SVG frame (uneven at the board's non-integer zoom, clipped by the
  // rounded corners). 2026-12-05 (owner asked for PixelLab art): the frame
  // stays the vector CARD_BACK_ART, and only the picture INSIDE the mat line
  // is a PixelLab night-sky sprite, as a CSS background over the SVG's own
  // fill, so a failed load leaves the plain vector back.
  it("FireworkCardBack keeps the vector frame and paints the PixelLab sky only inside the mat line, at a fixed 2x", () => {
    for (const size of [
      { width: 88, height: 100 },
      { width: 64, height: 78 },
      { width: 20, height: 28 },
    ]) {
      const markup = renderToStaticMarkup(createElement(FireworkCardBack, size));
      expect(countOccurrences(markup, "<svg")).toBe(1);
      expect(markup).toContain('opacity="0.7"');
      expect(countOccurrences(markup, "url(")).toBe(1);
      expect(markup).toContain(`background-image:url(${CARD_BACK_SKY_SRC})`);
      expect(markup).toContain("left:18%;top:18%;width:64%;height:64%");
      expect(markup).toContain(`background-size:${CARD_BACK_SKY_TILE_PX}px ${CARD_BACK_SKY_TILE_PX}px`);
      expect(markup).toContain("image-rendering:pixelated");
      expect(markup).not.toContain("data-glyph");
      // The sky layer comes after the SVG, so it paints over the SVG's fill
      // and never under it.
      expect(markup.indexOf("</svg>")).toBeLessThan(markup.indexOf(CARD_BACK_SKY_SRC));
    }
    // The sky's 18%..82% box is exactly the inner edge of CARD_BACK_ART's
    // mat ring, so the sky never covers a frame line or reaches a corner.
    expect(CARD_BACK_ART.layers[2]!.d).toContain("M18 18H82V82H18Z");
  });

  it("D-10: FireworkCardBack takes no identity input and renders the same sky for every card", () => {
    expectTypeOf<keyof FireworkCardBackProps>().toEqualTypeOf<"width" | "height">();
    const a = renderToStaticMarkup(createElement(FireworkCardBack, { width: 88, height: 100 }));
    const b = renderToStaticMarkup(createElement(FireworkCardBack, { width: 88, height: 100 }));
    expect(a).toBe(b);
    expect(a).not.toContain("--color-suit-");
    expect(a).not.toContain("aria-label");
    expect(a).not.toContain("title=");
    // Every size differs only in its own width/height and corner radius.
    const small = renderToStaticMarkup(createElement(FireworkCardBack, { width: 64, height: 78 }));
    const withoutSize = (m: string) =>
      m.replace(/width:\d+px;height:\d+px/, "SIZE").replace(/width="\d+" height="\d+"/, "SIZE");
    expect(withoutSize(small)).toBe(withoutSize(a));
  });

  it("panel round 2: a face carries a light 1px hairline outside its unchanged black outline", () => {
    const markup = withoutPreloads(
      renderToStaticMarkup(createElement(FireworkCardFace, { suit: "red", rank: 3, width: 64, height: 78 })),
    );
    const outer = /^<span[^>]*style="([^"]*)"/.exec(markup)![1]!;
    expect(outer).toContain("box-shadow:0 0 0 1px color-mix(in srgb, var(--color-text) 24%, transparent)");
    expect(CARD_FACE_HAIRLINE).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(markup).toContain("border:2px solid var(--color-token-disc)");
  });
});
