// 2026-12-05 (owner: "So you didnt use pixellab for the art of the tiles"):
// guards for the shipped PixelLab sprites — every path the components name
// exists under public/, is a small PNG of the size the code assumes, is
// credited, and the card back's sky carries no suit hue (D-10).
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CLUE_TOKEN_SPRITE_SRC } from "../components/hanabi/ClueTokenArt";
import { CARD_BACK_SKY_SRC } from "../components/hanabi/FireworkCard";
import { FUSE_TOKEN_SPRITE_SRC } from "../components/hanabi/FuseTokenArt";
import { TOKEN_DISC_PX } from "./layout-budget";

const PUBLIC_DIR = fileURLToPath(new URL("../public", import.meta.url));
const publicFile = (src: string) => `${PUBLIC_DIR}${src}`;

interface PngInfo {
  width: number;
  height: number;
  colorType: number;
  palette: [number, number, number][];
}

/** Reads a PNG's header and (for an indexed PNG) its palette, no decoding. */
function readPng(path: string): PngInfo {
  const buf = readFileSync(path);
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let offset = 8;
  const info: PngInfo = { width: 0, height: 0, colorType: -1, palette: [] };
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      info.width = data.readUInt32BE(0);
      info.height = data.readUInt32BE(4);
      info.colorType = data[9]!;
    } else if (type === "PLTE") {
      for (let i = 0; i < data.length; i += 3) info.palette.push([data[i]!, data[i + 1]!, data[i + 2]!]);
    }
    offset += 12 + length;
  }
  return info;
}

describe("hanabi-art-assets", () => {
  const sprites = [
    { src: CARD_BACK_SKY_SRC, size: 32 },
    { src: CLUE_TOKEN_SPRITE_SRC, size: TOKEN_DISC_PX },
    { src: FUSE_TOKEN_SPRITE_SRC, size: TOKEN_DISC_PX },
  ];

  it("every sprite the components name exists under public/hanabi, at the size the code assumes, and is small", () => {
    for (const { src, size } of sprites) {
      expect(src.startsWith("/hanabi/")).toBe(true);
      const path = publicFile(src);
      expect(existsSync(path)).toBe(true);
      const png = readPng(path);
      expect([png.width, png.height]).toEqual([size, size]);
      expect(statSync(path).size).toBeLessThan(2048);
    }
  });

  it("the token sprites are exactly TOKEN_DISC_PX so they draw 1:1 in their slots", () => {
    expect(TOKEN_DISC_PX).toBe(27);
  });

  it("D-10: the card-back sky is an indexed PNG of low-chroma navy and silver only (no suit hue)", () => {
    const png = readPng(publicFile(CARD_BACK_SKY_SRC));
    expect(png.colorType).toBe(3);
    expect(png.palette.length).toBeGreaterThan(0);
    expect(png.palette.length).toBeLessThanOrEqual(8);
    for (const [r, g, b] of png.palette) {
      // Chroma (max - min channel) stays low: every suit hue token is far
      // more saturated (--color-suit-blue alone has a chroma of 144).
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(48);
      // Navy-leaning: blue is the largest channel, never red or green.
      expect(b).toBeGreaterThanOrEqual(r);
      expect(b).toBeGreaterThanOrEqual(g);
    }
  });

  it("every shipped sprite is credited in public/hanabi/CREDITS.md", () => {
    const credits = readFileSync(publicFile("/hanabi/CREDITS.md"), "utf-8");
    expect(credits).toContain("PixelLab");
    for (const { src } of sprites) {
      expect(credits).toContain(`## ${src.replace("/hanabi/", "")}`);
    }
  });
});
