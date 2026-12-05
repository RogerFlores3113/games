// Art v2 (owner, 2026-12-05: "So you didnt use pixellab for the art of the
// tiles"): the card-face bursts are PixelLab pixel-art sprites, one PNG per
// suit under public/hanabi/bursts/. These tests pin the asset contract:
// every suit has its own file, the files are real, distinct and square, the
// art stays inside the keep-clear disc the clue chips avoid, the seven
// silhouettes differ with colour ignored (D-08), and rainbow is really
// multicoloured (06.1-07 owner override).
//
// A minimal PNG reader (8-bit RGBA, non-interlaced: what the sprite cleanup
// writes) is kept local to this file rather than adding a dependency.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ALL_SUITS, type Suit } from "@games/rules";
import { FireworkCardFace } from "../components/hanabi/FireworkCard";
import { BURST_REACH_FRACTION, BURST_SPRITES, burstImageRenderingFor, burstSpriteFor } from "./suit-visuals";

const PUBLIC_DIR = new URL("../public/", import.meta.url);

function spritePath(suit: Suit): string {
  return fileURLToPath(new URL(BURST_SPRITES[suit].src.replace(/^\//, ""), PUBLIC_DIR));
}

interface Rgba {
  width: number;
  height: number;
  pixels: Uint8Array;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(buffer: Buffer): Rgba {
  expect(buffer.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      expect(data[8], "bit depth").toBe(8);
      expect(data[9], "colour type RGBA").toBe(6);
      expect(data[12], "non-interlaced").toBe(0);
    } else if (type === "IDAT") {
      idat.push(data);
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const value = raw[y * (stride + 1) + 1 + x]!;
      const left = x >= 4 ? pixels[y * stride + x - 4]! : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x]! : 0;
      const upLeft = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4]! : 0;
      const predictor = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter]!;
      pixels[y * stride + x] = (value + predictor) & 0xff;
    }
  }
  return { width, height, pixels };
}

const decoded = Object.fromEntries(ALL_SUITS.map((suit) => [suit, decodePng(readFileSync(spritePath(suit)))])) as Record<
  Suit,
  Rgba
>;

function alpha(image: Rgba, x: number, y: number): number {
  return image.pixels[(y * image.width + x) * 4 + 3]!;
}

/** The sprite's alpha mask resampled to a fixed grid, for comparing
 * silhouettes of different native sizes. */
function silhouetteMask(image: Rgba, grid = 16): boolean[] {
  const mask: boolean[] = [];
  for (let gy = 0; gy < grid; gy++)
    for (let gx = 0; gx < grid; gx++) {
      const x = Math.min(image.width - 1, Math.floor(((gx + 0.5) * image.width) / grid));
      const y = Math.min(image.height - 1, Math.floor(((gy + 0.5) * image.height) / grid));
      mask.push(alpha(image, x, y) > 0);
    }
  return mask;
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("burst sprites (art v2, PixelLab)", () => {
  it("every suit has its own sprite file under public/hanabi/bursts", () => {
    for (const suit of ALL_SUITS) {
      expect(BURST_SPRITES[suit].src).toBe(`/hanabi/bursts/${suit}.png`);
      expect(existsSync(spritePath(suit)), suit).toBe(true);
      expect(burstSpriteFor(suit)).toBe(BURST_SPRITES[suit]);
    }
  });

  it("the seven sprites are seven distinct files", () => {
    const srcs = ALL_SUITS.map((suit) => BURST_SPRITES[suit].src);
    expect(new Set(srcs).size).toBe(ALL_SUITS.length);
    const hashes = ALL_SUITS.map((suit) => createHash("sha256").update(readFileSync(spritePath(suit))).digest("hex"));
    expect(new Set(hashes).size).toBe(ALL_SUITS.length);
  });

  it("each sprite is a small square PNG whose size matches its recorded nativePx", () => {
    for (const suit of ALL_SUITS) {
      const image = decoded[suit];
      expect(image.width, suit).toBe(BURST_SPRITES[suit].nativePx);
      expect(image.height, suit).toBe(image.width);
      expect(image.width).toBeGreaterThanOrEqual(24);
      expect(image.width).toBeLessThanOrEqual(40);
      expect(readFileSync(spritePath(suit)).length).toBeLessThan(4096);
    }
  });

  it("each sprite has a transparent background, crisp (all-or-nothing) alpha and its art centred", () => {
    for (const suit of ALL_SUITS) {
      const image = decoded[suit];
      const last = image.width - 1;
      for (const [x, y] of [
        [0, 0],
        [last, 0],
        [0, last],
        [last, last],
      ] as const) {
        expect(alpha(image, x, y), `${suit} corner`).toBe(0);
      }
      let minX = image.width;
      let maxX = -1;
      let minY = image.height;
      let maxY = -1;
      for (let y = 0; y < image.height; y++)
        for (let x = 0; x < image.width; x++) {
          const a = alpha(image, x, y);
          expect([0, 255]).toContain(a);
          if (a === 0) continue;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      // Art centre within one pixel of the canvas centre on both axes.
      expect(Math.abs((minX + maxX + 1) / 2 - image.width / 2), suit).toBeLessThanOrEqual(1);
      expect(Math.abs((minY + maxY + 1) / 2 - image.height / 2), suit).toBeLessThanOrEqual(1);
    }
  });

  it("no sprite pixel reaches past BURST_REACH_FRACTION, so teammate clue chips still keep clear of the bursts", () => {
    for (const suit of ALL_SUITS) {
      const image = decoded[suit];
      const half = image.width / 2;
      for (let y = 0; y < image.height; y++)
        for (let x = 0; x < image.width; x++) {
          if (alpha(image, x, y) === 0) continue;
          expect(Math.hypot(x + 0.5 - half, y + 0.5 - half) / half, suit).toBeLessThanOrEqual(BURST_REACH_FRACTION);
        }
    }
  });

  it("D-08: the seven silhouettes differ pairwise with colour ignored", () => {
    const masks = ALL_SUITS.map((suit) => silhouetteMask(decoded[suit]));
    for (let i = 0; i < masks.length; i++)
      for (let j = i + 1; j < masks.length; j++) {
        const differing = masks[i]!.filter((cell, k) => cell !== masks[j]![k]).length;
        // At least 20 of the 256 cells differ between any two suits. The
        // closest pair is yellow vs green (25 at art v2): the same round
        // outline, told apart by green's hollow centre.
        expect(differing, `${ALL_SUITS[i]} vs ${ALL_SUITS[j]}`).toBeGreaterThanOrEqual(20);
      }
  });

  it("rainbow's sprite is really multicoloured (06.1-07 owner override); every other suit is one hue family", () => {
    function hueBuckets(image: Rgba): Set<number> {
      const buckets = new Set<number>();
      for (let i = 0; i < image.pixels.length; i += 4) {
        if (image.pixels[i + 3] === 0) continue;
        const r = image.pixels[i]! / 255;
        const g = image.pixels[i + 1]! / 255;
        const b = image.pixels[i + 2]! / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max - min < 0.25 || max < 0.3) continue; // greys, whites, darks carry no hue
        let hue: number;
        if (max === r) hue = ((g - b) / (max - min) + 6) % 6;
        else if (max === g) hue = (b - r) / (max - min) + 2;
        else hue = (r - g) / (max - min) + 4;
        buckets.add(Math.floor(hue)); // six 60-degree buckets
      }
      return buckets;
    }
    expect(hueBuckets(decoded.rainbow).size).toBeGreaterThanOrEqual(5);
    for (const suit of ["red", "yellow", "green", "blue", "white", "black"] as const) {
      expect(hueBuckets(decoded[suit]).size, suit).toBeLessThanOrEqual(2);
    }
  });

  it("D-09: a face draws exactly `rank` sprites, all of its own suit, for every suit and rank", () => {
    for (const suit of ALL_SUITS) {
      for (const rank of [1, 2, 3, 4, 5] as const) {
        const markup = renderToStaticMarkup(createElement(FireworkCardFace, { suit, rank, width: 64, height: 78 }));
        expect(countOccurrences(markup, "<img"), `${suit} ${rank}`).toBe(rank);
        expect(countOccurrences(markup, `<img src="${BURST_SPRITES[suit].src}"`)).toBe(rank);
        expect(countOccurrences(markup, "data-burst-sprite")).toBe(rank);
      }
    }
  });

  it("enlarged sprites render pixelated; ones shrunk below their own size use the smooth default", () => {
    expect(burstImageRenderingFor(64, 32)).toBe("pixelated");
    expect(burstImageRenderingFor(32, 32)).toBe("pixelated");
    expect(burstImageRenderingFor(11.55, 32)).toBe("auto");
    // Teammate rank 1 (64px) is enlarged; a 33px discard tile's rank-5
    // corner bursts (about 11.5px) are shrunk.
    const teammate = renderToStaticMarkup(createElement(FireworkCardFace, { suit: "blue", rank: 1, width: 64, height: 78 }));
    expect(teammate).toContain("image-rendering:pixelated");
    const discard = renderToStaticMarkup(createElement(FireworkCardFace, { suit: "blue", rank: 5, width: 33, height: 45 }));
    expect(discard).not.toContain("image-rendering:pixelated");
    expect(countOccurrences(discard, "image-rendering:auto")).toBe(5);
  });

  it("the sprite images carry no identity marker or accessible name of their own", () => {
    const markup = renderToStaticMarkup(
      createElement(FireworkCardFace, { suit: "green", rank: 3, width: 64, height: 78, exposeSuit: true }),
    );
    const images = [...markup.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    expect(images.length).toBe(3);
    for (const image of images) {
      expect(image).toContain('alt=""');
      expect(image).toContain('aria-hidden="true"');
      expect(image).toContain('draggable="false"');
      expect(image).not.toContain("data-glyph");
      expect(image).not.toContain("aria-label");
    }
    // The wrapper still carries the single identity marker and label.
    expect(countOccurrences(markup, 'data-glyph="green"')).toBe(1);
    expect(markup).toContain('aria-label="Green 3"');
  });

  it("CREDITS.md records the sprites as PixelLab-made for this project", () => {
    const credits = readFileSync(fileURLToPath(new URL("hanabi/bursts/CREDITS.md", PUBLIC_DIR)), "utf-8");
    expect(credits).toMatch(/PixelLab/);
    for (const suit of ALL_SUITS) expect(credits).toContain(`${suit}.png`);
  });
});
