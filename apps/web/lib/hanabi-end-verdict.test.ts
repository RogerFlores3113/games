import { describe, expect, it } from "vitest";
import { scoreBand } from "@games/rules";
import { endVerdictFor } from "./hanabi-end-verdict";

describe("endVerdictFor", () => {
  it("has a line for every band the engine can produce, each starting with the band word", () => {
    const bands = new Set<string>();
    for (const max of [25, 30, 35]) {
      for (let score = 0; score <= max; score += 1) bands.add(scoreBand(score, max));
    }
    expect(bands.size).toBeGreaterThanOrEqual(7);
    for (const band of bands) {
      const verdict = endVerdictFor(band);
      expect(verdict.startsWith(band.replace(/!$/, ""))).toBe(true);
      expect(verdict.length).toBeGreaterThan(band.length);
    }
  });

  it("falls back to the band word for a band it does not know", () => {
    expect(endVerdictFor("Cosmic")).toBe("Cosmic");
  });
});
