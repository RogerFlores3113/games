// Hand-cleans the raw PixelLab outputs in ./source into the shipped Hanabi
// sprites under public/hanabi/ (see public/hanabi/CREDITS.md):
//
//   node apps/web/art/hanabi/clean-sprites.mjs
//
// Only a palette remap and a crop: nothing is redrawn.
import path from "node:path";
import sharp from "sharp";

const web = path.resolve(import.meta.dirname, "../..");
const source = path.join(import.meta.dirname, "source");
const out = path.join(web, "public/hanabi");

const rgb = (h) => {
  const n = parseInt(h, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const key = (data, i) => [data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");
const luminance = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const raw = (file) => sharp(path.join(source, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

// 1. Card-back night sky: keep PixelLab's mottling and star positions, remap
// the purple-grey sky to three navy shades and the stars to three muted
// silvers, none near a suit hue.
{
  const { data, info } = await raw("sky3.png");
  const sky = ["0D1122", "10152A", "131A32"].map(rgb);
  const stars = ["2A3048", "58607A", "9AA2B8"].map(rgb);
  for (let i = 0; i < data.length; i += 4) {
    const l = luminance(data[i], data[i + 1], data[i + 2]);
    const c =
      l < 0.118 ? sky[0] : l < 0.125 ? sky[1] : l < 0.16 ? sky[2] : l < 0.26 ? stars[0] : l < 0.45 ? stars[1] : stars[2];
    [data[i], data[i + 1], data[i + 2], data[i + 3]] = [...c, 255];
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ palette: true, colours: 16, compressionLevel: 9 })
    .toFile(path.join(out, "back/night-sky-32.png"));
}

// 2. Tokens: crop the 24px disc (source bbox 2..25) into a 27x27 canvas at
// (1,1), the board's TOKEN_DISC_PX slot, and remap a few colours.
const tokens = [
  {
    src: "clue1.png",
    dest: "clue-token-27.png",
    remap: {
      // grey face darkened toward the owner's "black disc"
      "353535": "1C1C1E",
      "262626": "141416",
      "292928": "161618",
      "383837": "1E1E20",
      "060505": "000000",
      "686767": "2A2B30",
      "7b7b7d": "2A2B30",
      "474f55": "30343A",
      "454a4d": "30343A",
      // grey rim highlight turned light blue so the whole rim reads as the
      // blue outline (UAT gap 4); rim blues lifted toward --color-suit-blue
      "9fa1a7": "9CC8FF",
      a4a7ad: "9CC8FF",
      "99a9b9": "9CC8FF",
      "91acc4": "9CC8FF",
      "0e64c3": "3F86E6",
      "2c8be3": "5A9BF5",
      "3897e9": "6FA8FF",
      "2180db": "4A90EE",
    },
  },
  {
    src: "fuse2.png",
    dest: "fuse-token-27.png",
    remap: {
      "1d1d1d": "121212",
      "211f1f": "121212",
      "1e1b19": "121212",
      "242323": "161616",
      "454644": "26262A",
      "4e4f4e": "26262A",
    },
  },
];
for (const { src, dest, remap } of tokens) {
  const { data, info } = await raw(src);
  const buf = Buffer.alloc(27 * 27 * 4);
  for (let y = 2; y <= 25; y++) {
    for (let x = 2; x <= 25; x++) {
      const i = (y * info.width + x) * 4;
      if (data[i + 3] < 128) continue;
      const k = key(data, i);
      const c = remap[k] ? rgb(remap[k]) : [data[i], data[i + 1], data[i + 2]];
      const o = ((y - 1) * 27 + (x - 1)) * 4;
      [buf[o], buf[o + 1], buf[o + 2], buf[o + 3]] = [...c, 255];
    }
  }
  await sharp(buf, { raw: { width: 27, height: 27, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(out, "tokens", dest));
}
