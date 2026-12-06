import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { devPanelEnabled } from "./dev-gate";

describe("devPanelEnabled", () => {
  it("is off in production", () => {
    expect(devPanelEnabled({ NODE_ENV: "production" })).toBe(false);
  });
  it("is on in development", () => {
    expect(devPanelEnabled({ NODE_ENV: "development" })).toBe(true);
  });
  it("is on in production when the flag is 1", () => {
    expect(devPanelEnabled({ NODE_ENV: "production", NEXT_PUBLIC_DEV_MODE: "1" })).toBe(true);
  });
  it("stays off when the flag is 0", () => {
    expect(devPanelEnabled({ NODE_ENV: "production", NEXT_PUBLIC_DEV_MODE: "0" })).toBe(false);
  });
});

describe("DEV_PANEL_ENABLED", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  for (const [NODE_ENV, NEXT_PUBLIC_DEV_MODE] of [
    ["production", ""],
    ["production", "1"],
    ["development", ""],
    ["test", "0"],
  ] as const) {
    it(`matches devPanelEnabled for NODE_ENV=${NODE_ENV}, NEXT_PUBLIC_DEV_MODE=${NEXT_PUBLIC_DEV_MODE || "(unset)"}`, async () => {
      vi.stubEnv("NODE_ENV", NODE_ENV);
      vi.stubEnv("NEXT_PUBLIC_DEV_MODE", NEXT_PUBLIC_DEV_MODE);
      vi.resetModules();
      const gate = await import("./dev-gate");
      expect(gate.DEV_PANEL_ENABLED).toBe(devPanelEnabled({ NODE_ENV, NEXT_PUBLIC_DEV_MODE }));
    });
  }
});

/** The gate as two literal env reads. Next inlines both (next.config.ts
 * defines NEXT_PUBLIC_DEV_MODE even when unset), and only a condition
 * written in the importing module itself folds to `false` there, so a
 * production build emits no dev-tools chunk at all. (An imported constant
 * does not fold across modules: the chunk would still ship, unreachable.) */
const LITERAL_GATE = 'process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_DEV_MODE === "1"';

describe("the build-time env the gate reads", () => {
  it("next.config.ts defines NEXT_PUBLIC_DEV_MODE even when it is unset", () => {
    const config = readFileSync(fileURLToPath(new URL("../../next.config.ts", import.meta.url)), "utf-8");
    expect(config).toContain('env: { NEXT_PUBLIC_DEV_MODE: process.env.NEXT_PUBLIC_DEV_MODE ?? "" }');
  });
});

// The dev tools (toolbar, panel, right-click menu, Play solo) only ever load
// through a dynamic import behind the dev gate, so a production build never
// ships or mounts them.
describe("the dev tools' only entry points", () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const sources = ["app", "components", "lib"].flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true, encoding: "utf-8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .map((file) => join(dir, file)),
  );
  const devModule = /["'](?:\.\.?\/)+(?:components\/)?dev\/(?:DevPanel|PlaySoloButton)["']|["']\.\/dev-picks["']/;
  const outsideDevTools = sources.filter((file) => !file.startsWith(join("components", "dev")) && !file.endsWith("dev-picks.ts"));

  it("are the room page, the Expedition and Hanabi start pages and the Phaser mount", () => {
    const importers = outsideDevTools.filter((file) => devModule.test(readFileSync(join(root, file), "utf-8")));
    expect(importers.sort()).toEqual([
      join("app", "room", "[code]", "RoomClient.tsx"),
      join("components", "expedition", "phaser", "ExpeditionPhaserMount.tsx"),
      join("components", "start", "ExpeditionStart.tsx"),
      join("components", "start", "FestivalStart.tsx"),
    ]);
  });

  it("import the dev tools only dynamically, behind the gate", () => {
    for (const file of outsideDevTools) {
      const lines = readFileSync(join(root, file), "utf-8").split("\n");
      lines.forEach((line, i) => {
        if (!devModule.test(line)) return;
        expect(line, `${file}:${i + 1}`).toMatch(/import\(/);
        expect(lines.slice(Math.max(0, i - 2), i + 1).join("\n"), `${file}:${i + 1}`).toMatch(/DEV_PANEL_ENABLED|process\.env\.NODE_ENV === "development" \|\| process\.env\.NEXT_PUBLIC_DEV_MODE === "1"/);
      });
    }
  });

  it("the room page and the Play-solo start pages gate on the literal env reads, so no dev chunk ships", () => {
    for (const file of [
      join("app", "room", "[code]", "RoomClient.tsx"),
      join("components", "start", "ExpeditionStart.tsx"),
      join("components", "start", "FestivalStart.tsx"),
    ]) {
      const lines = readFileSync(join(root, file), "utf-8").split("\n");
      const at = lines.findIndex((line) => devModule.test(line));
      expect(lines.slice(at - 2, at + 1).join("\n"), file).toContain(LITERAL_GATE);
    }
  });

  // The one dev hook outside a dynamic import: seat tabs (`?seat=2`) in
  // lib/seat-token.ts, behind the same literal check, so a production build
  // keeps only the plain `room:CODE` key.
  it("seat tabs reach seat tokens only behind the dev-build check", () => {
    const source = readFileSync(join(root, "lib", "seat-token.ts"), "utf-8");
    const body = source.slice(source.indexOf("export function seatTokenKey"));
    const check = `if (${LITERAL_GATE}) {`;
    expect(body.indexOf(check)).toBeGreaterThan(-1);
    expect(body.indexOf("devSeatKey(")).toBeGreaterThan(body.indexOf(check));
    expect(body.split("devSeatKey(")).toHaveLength(2);
  });
});
