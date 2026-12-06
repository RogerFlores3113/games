import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { devModeEnabled } from "./dev-mode";

describe("dev-mode gate (worker half)", () => {
  it("is on only for DEV_MODE 1 or true", () => {
    expect(devModeEnabled({})).toBe(false);
    expect(devModeEnabled({ DEV_MODE: "" })).toBe(false);
    expect(devModeEnabled({ DEV_MODE: "0" })).toBe(false);
    expect(devModeEnabled({ DEV_MODE: "false" })).toBe(false);
    expect(devModeEnabled({ DEV_MODE: "1" })).toBe(true);
    expect(devModeEnabled({ DEV_MODE: "true" })).toBe(true);
  });

  it("is never set by wrangler.jsonc, so a plain deploy has it off", () => {
    const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url).pathname, "utf-8");
    expect(config).not.toContain("DEV_MODE");
  });

  it("is supplied by the dev script, not by the deploy build", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url).pathname, "utf-8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts.dev).toContain("--var DEV_MODE:1");
    expect(pkg.scripts.build).not.toContain("DEV_MODE");
  });

  it("is turned on by the root `npm run dev` launcher only through the worker's dev script", () => {
    const root = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url).pathname, "utf-8")) as {
      scripts: Record<string, string>;
    };
    expect(root.scripts.dev).toBe("node scripts/dev.mjs");
    expect(root.scripts["dev:worker"]).toBe("npm run dev --workspace apps/worker");
    for (const [name, script] of Object.entries(root.scripts)) {
      if (name.startsWith("build") || name.startsWith("deploy")) expect(script, name).not.toContain("DEV_MODE");
    }
    const launcher = readFileSync(new URL("../../../scripts/dev.mjs", import.meta.url).pathname, "utf-8");
    expect(launcher).toContain('["run", "dev", "--workspace", "apps/worker"]');
    expect(launcher).not.toMatch(/deploy|build/);
  });
});
