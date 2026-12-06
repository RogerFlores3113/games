// The Hanabi start page's festival theme (2026-12 polish pass): the create
// page uses FestivalStart (dark pixel-art fireworks night) instead of
// ClassicStart's light panel on a daylight photo, and the variant fieldset
// is a three-card segmented control that keeps the e2e radio contract.
//
// FestivalStart itself needs next/font and the app router, which this Node
// test project does not provide, so it is checked by source scan; the
// variant fieldset is pure and is server-rendered.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HanabiCreateSettings } from "../components/hanabi/HanabiCreateSettings";

function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf-8");
}

const catalog = read("../components/game-catalog.ts");
const festivalStart = read("../components/start/FestivalStart.tsx");
const globalsCss = read("../app/globals.css");

function cssRule(selector: string): string {
  const escaped = selector.replace(/[-/\\^$*+?.()|[\]{}:]/g, "\\$&");
  const match = new RegExp(`${escaped}\\s*{([\\s\\S]*?)}`).exec(globalsCss);
  expect(match, `no ${selector} rule`).not.toBeNull();
  return match![1]!;
}

describe("Hanabi start page (festival theme)", () => {
  it("the catalog routes Hanabi's start page to FestivalStart, and Expedition keeps ExpeditionStart", () => {
    expect(catalog).toMatch(/hanabi:\s*{[\s\S]*?Start:\s*FestivalStart,/);
    expect(catalog).toMatch(/expedition:\s*{[\s\S]*?Start:\s*ExpeditionStart,/);
  });

  it("FestivalStart posts the same native form and uses the dark festival classes, not the light landing palette", () => {
    expect(festivalStart).toContain('method="post"');
    expect(festivalStart).toContain('action="/api/room"');
    expect(festivalStart).toContain('name="gameId"');
    expect(festivalStart).toContain('name="displayName"');
    expect(festivalStart).toContain("Create room");
    expect(festivalStart).toContain("festival-backdrop");
    expect(festivalStart).not.toContain("--color-landing-");
    expect(festivalStart).not.toContain("landing-backdrop");
  });

  it(".festival-backdrop is the pixel-art fireworks night under a dark scrim, with no hex literal", () => {
    const rule = cssRule(".festival-backdrop");
    expect(rule).toMatch(/url\(["']\/backgrounds\/hanabi-fireworks-pixel\.png["']\)/);
    expect(rule).toMatch(/rgba\(11,\s*15,\s*26,/);
    expect(rule).toContain("color-scheme: dark");
    expect(rule).not.toMatch(/#[0-9A-Fa-f]{3,8}/);
  });

  it("the variant fieldset renders three real radios named Base/Rainbow/Black, Base checked, under the form's field name", () => {
    const markup = renderToStaticMarkup(createElement(HanabiCreateSettings, { name: "config.hanabi" }));
    const inputs = markup.match(/<input [^>]*>/g) ?? [];
    expect(inputs).toHaveLength(3);
    ["Base", "Rainbow", "Black"].forEach((label, i) => {
      const input = inputs[i]!;
      expect(input).toContain('type="radio"');
      expect(input).toContain('name="config.hanabi"');
      expect(input).toContain(`value="${label.toLowerCase()}"`);
      expect(input).toContain(`aria-label="${label}"`);
      expect(input.includes('checked=""')).toBe(label === "Base");
    });
    expect((markup.match(/class="festival-variant"/g) ?? []).length).toBe(3);
    // Full-size transparent radio, never sr-only (e2e clicks the radio itself).
    expect(markup).not.toContain("sr-only");
    expect(markup).not.toContain("--color-landing-");
  });

  it("the checked variant card is styled from :has(:checked), so it shows before hydration", () => {
    expect(cssRule(".festival-variant:has(:checked)")).toContain("var(--color-festival-gold)");
    expect(cssRule(".festival-variant:has(:focus-visible)")).toContain("outline");
  });
});
